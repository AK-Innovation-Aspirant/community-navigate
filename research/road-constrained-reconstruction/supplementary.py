"""Clip open building datasets and compare them without assigning villa IDs."""
import argparse
from collections import Counter
import csv
import gzip
import json
from math import hypot
from pathlib import Path

from shapely import from_wkt
from shapely.geometry import Polygon, shape, mapping
from shapely.ops import unary_union

from run import BOUNDARY, refs, prepare, read_buildings, geo_geometry, HERE


ATTRIBUTION = {
    "overture": "Overture Maps Foundation and contributors · ODbL 1.0",
    "microsoft": "Microsoft Global ML Building Footprints · CDLA Permissive 2.0",
    "google": "Google Research Open Buildings V3 · CC BY 4.0",
}


def load(path, source, bounds, diagnostics):
    west, south, east, north = bounds
    if source == "overture":
        yield from json.loads(path.read_text())["features"]
    elif source == "microsoft":
        with gzip.open(path, "rt") as stream:
            nearest = float("inf")
            count = 0
            for line in stream:
                feature = json.loads(line)
                geometry = feature["geometry"]
                coords = geometry["coordinates"]
                count += 1
                lon, lat = (coords[0][0] if geometry["type"] == "Polygon" else coords[0][0][0])[:2]
                nearest = min(nearest, hypot((lon - (west+east)/2)*108_460,
                                             (lat - (south+north)/2)*110_630))
                # Generous margin allows for the extent of individual
                # buildings whose first vertex is outside the perimeter.
                if south-.002 <= lat <= north+.002 and west-.002 <= lon <= east+.002:
                    yield feature
            diagnostics.append(f"Microsoft tile features scanned: {count}; nearest first vertex "
                               f"to perimeter bbox centre: {nearest/1000:.2f} km.")
    else:
        with gzip.open(path, "rt") as stream:
            for lat, lon, area, confidence, wkt, plus_code in csv.reader(stream):
                if south - .0005 <= float(lat) <= north + .0005 and west - .0005 <= float(lon) <= east + .0005:
                    yield dict(geometry=mapping(from_wkt(wkt)),
                               properties=dict(confidence=float(confidence), plus_code=plus_code,
                                               detection_area_m2=float(area)))


def main(args):
    conf = json.loads((HERE/"sterling.json").read_text())
    root, line, _, boundary, _, clubhouse, *_ = prepare(args.snapshot, conf)
    records = {n.get("id"):(float(n.get("lon")),float(n.get("lat"))) for n in root.findall("node")}
    perimeter = root.find(f"way[@id='{BOUNDARY}']")
    geo_boundary = Polygon([records[k] for k in refs(perimeter)])
    osm = unary_union([shape(geo_geometry(f)) for f in [*read_buildings(root, line, boundary).values(), clubhouse]])
    rows = json.loads((args.out/"estimated-plots.geojson").read_text())["features"]
    south = {f["properties"]["id"]:shape(f["geometry"]) for f in rows if f["properties"]["road"] in conf["south_lanes"]}
    summary = []
    collection = []
    for source in ATTRIBUTION:
        path = getattr(args, source)
        if source not in ATTRIBUTION or path is None:
            continue
        inside = []
        southern_ids = set()
        provenance = Counter()
        extra = southern = 0
        diagnostics = []
        for feature in load(path, source, geo_boundary.bounds, diagnostics):
            footprint = shape(feature["geometry"])
            if not footprint.is_valid or footprint.is_empty or not geo_boundary.covers(footprint.representative_point()):
                continue
            # Compare area on the source footprint; parts or inaccurate shapes can count as separate detections.
            distinct = footprint.intersection(osm).area < .20 * footprint.area
            nearby = [key for key, plot in south.items() if footprint.intersection(plot).area >= .20 * footprint.area]
            extra += distinct
            southern += distinct and bool(nearby)
            if distinct:
                southern_ids.update(nearby)
            sources = feature["properties"].get("sources") or []
            provenance.update({value.get("dataset","unknown") for value in sources if isinstance(value,dict)})
            properties = feature["properties"] | {"dataset":source, "low_osm_overlap":distinct,
                                                    "southern_plot_intersections":len(nearby)}
            if feature.get("id"):
                properties["source_id"] = feature["id"]
            inside.append(dict(type="Feature", geometry=feature["geometry"], properties=properties))
        collection.extend(inside)
        summary.append(f"{source}: {len(inside)} inside; {extra} with <20% of detection area overlapping OSM; "
                       f"{southern} of those overlap southern estimates; {len(southern_ids)} distinct southern plot IDs touched.")
        summary.extend(diagnostics)
        if provenance:
            summary.append(f"{source} source records by dataset (can overlap): {dict(provenance)}")
    (args.out/"supplementary-footprints.geojson").write_text(json.dumps(
        dict(type="FeatureCollection", attribution=ATTRIBUTION, features=collection), ensure_ascii=False) + "\n")
    (args.out/"supplementary-coverage.txt").write_text("\n".join(summary) + "\n")


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("snapshot", type=Path)
    for source in ATTRIBUTION:
        p.add_argument("--"+source, type=Path)
    p.add_argument("--out", type=Path, default=HERE)
    main(p.parse_args())
