"""Measure the source-order and geographic hypotheses used in the topology review."""
import argparse
from collections import Counter
import csv
import json
from pathlib import Path
import sys

import numpy as np
from shapely.geometry import LineString, Point, Polygon
from shapely.ops import unary_union

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent / "approach-recovery"))
from exhibit import ROOT, PRIOR, local, read, prepare, extract, pixel_shapes, transform_plot
from geometry import measure


def investigate(snapshot, bundle):
    _, _, _, _, _, _, _, _, branches, project = prepare(snapshot, read(PRIOR / "sterling.json"))
    villas = extract(ROOT / "data/sterling.png")
    source = {v["id"]: v for v in villas}
    pixels = pixel_shapes(ROOT / "data/sterling.png", villas)
    register = {row["id"]: row for row in csv.DictReader((PRIOR / "villas.csv").read_text().splitlines())}
    existing = {f["properties"]["id"]: local(f["geometry"]) for file in ("plots", "footprints")
                for f in read(bundle / (file + ".geojson"))["features"]}
    approaches = {f["properties"]["id"]: local(f["geometry"]) for f in read(bundle/"approaches.geojson")["features"]}
    providers = [(f["properties"], local(f["geometry"])) for f in read(PRIOR/"supplementary-footprints.geojson")["features"]]

    def corridor(id):
        row = register[id]
        return next(b for b in branches[row["road"]] if b.key == row["road_branch"])

    def warped(id, method):
        v = source[id]
        xy = (v["image_x"], v["image_y"])
        if method == "Road-relative":
            return transform_plot(pixels[id], xy, corridor(id))
        return Polygon(project(list(pixels[id].exterior.coords), method))

    def projection(geometry, id):
        return [round(float(value), 2) for value in measure(corridor(id).ground, geometry.representative_point().coords[0])]

    counts = Counter(v["source_label"] for v in villas)
    labels = dict(duplicates={k:n for k,n in counts.items() if n > 1}, missing=sorted(set(source)-set(counts)))
    a4 = corridor("A4").ground
    lower, upper = [a4.project(approaches[id]) for id in ("A5", "A3")]
    centre = existing["A4"].representative_point()
    candidates = []
    for station in np.linspace(lower, upper, 480):
        connector = LineString([centre, a4.interpolate(station)])
        crossing = [id for id, geometry in existing.items() if id != "A4" and connector.intersects(geometry)]
        candidates.append(dict(distance_m=round(connector.length, 3), station_m=round(float(station), 3),
                               crosses=crossing))
    nearest = min(candidates, key=lambda row: row["distance_m"])
    clear = min((row for row in candidates if not row["crosses"]), key=lambda row: row["distance_m"], default=None)
    hypotheses = {}
    for id in ["A19", "C21", "C122", "C123", "C124"]:
        models = {method: warped(id, method) for method in ["Road-relative", "Affine", "Regional"]}
        envelope = unary_union(list(models.values()))
        hypotheses[id] = {
            "corridor_length_m": round(corridor(id).ground.length, 2),
            "published_station_and_side_m": projection(existing[id], id) if id in existing else None,
            "model_station_and_side_m": {method: projection(g, id) for method, g in models.items()},
            "affine_and_regional_conflicts_m2": {
                method: {other: round(g.intersection(shape).area, 2) for other, shape in existing.items()
                         if other != id and g.intersection(shape).area > .05}
                for method, g in models.items() if method != "Road-relative"
            },
            "provider_overlaps": dict(Counter(p["dataset"] for p,g in providers if g.intersection(envelope).area > .05))
        }
    neighbours = ["B22","B23","B24"]
    a19_source = {id: {other: round(pixels[id].distance(pixels[other]), 2) for other in neighbours}
                  for id in ["A19","A18"]}
    a19_candidates = {}
    for props, g in providers:
        key = props.get("source_id","")
        if key.startswith(("a0851bc3", "abec78b4", "f19e18af")):
            a19_candidates[key] = dict(station_and_side_m=projection(g, "A19"),
                                       distances_to_B_m={id:round(g.centroid.distance(existing[id].centroid), 2)
                                                         for id in neighbours})
    return dict(labels=labels, a4=dict(shortest=nearest, shortest_without_other_plot=clear,
                                       within_offset_limit=sum(row["distance_m"] <= 32 for row in candidates)),
                a19_source_outline_gaps_px=a19_source, a19_geographic_candidates=a19_candidates,
                hypotheses=hypotheses)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("snapshot", type=Path)
    parser.add_argument("bundle", type=Path)
    print(json.dumps(investigate(**vars(parser.parse_args())), indent=2))
