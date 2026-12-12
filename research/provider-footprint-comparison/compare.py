"""Compare footprint providers using fixed OSM roads and unchanged plot placement."""
import argparse
from collections import Counter
import csv
import json
import sys
from pathlib import Path

import numpy as np
from shapely.geometry import Point, Polygon, shape
from shapely.ops import transform

HERE = Path(__file__).resolve().parent
PREVIOUS = HERE.parent / "road-constrained-reconstruction"
sys.path.insert(0, str(PREVIOUS))
from run import (extract, pixel_shapes, prepare, place, read_buildings, match,
                 geo_geometry, write_csv)
from geometry import measure
from osm_audit import LON0, LAT0
from math import cos, radians

NAMES = {"osm": "OSM", "overture": "Overture", "google": "Google Open Buildings"}
ATTRIBUTION = {"osm": "© OpenStreetMap contributors · ODbL 1.0",
               "overture": "Overture Maps Foundation · ODbL 1.0",
               "google": "Google Research Open Buildings V3 · CC BY 4.0"}


def local(geom):
    return transform(lambda x, y: ((np.asarray(x)-LON0)*111_320*cos(radians(LAT0)),
                                    (np.asarray(y)-LAT0)*110_630), geom)


def load_providers(supplement, osm, clubhouse, google_min_area=28, google_min_confidence=.72):
    catalogs = {"osm": dict(osm), "overture": {}, "google": {}}
    metadata = {"osm": {key: {"osm_way": key} for key in osm}, "overture": {}, "google": {}}
    excluded = Counter()
    for i, feature in enumerate(json.loads(supplement.read_text())["features"]):
        props = feature["properties"]
        provider = props["dataset"]
        if provider not in {"overture", "google"}:
            continue
        geom = local(shape(feature["geometry"]))
        if geom.intersection(clubhouse).area > .5 * geom.area:
            excluded[provider, "clubhouse overlap"] += 1
            continue
        if provider == "google" and (geom.area < google_min_area or props["confidence"] < google_min_confidence):
            excluded[provider, "below area/confidence floors"] += 1
            continue
        key = props.get("source_id") or props.get("plus_code") or str(i)
        if key in catalogs[provider]:
            key = f"{key}:{i}"
        source_records = props.get("sources") or []
        osm_way = next((s["record_id"].split("@")[0][1:] for s in source_records
                        if s["dataset"] == "OpenStreetMap" and (s.get("record_id") or "").startswith("w")), "")
        catalogs[provider][key] = geom
        metadata[provider][key] = {"osm_way": osm_way, "confidence": props.get("confidence"),
                                   "source_datasets": [s["dataset"] for s in source_records]}
    return catalogs, metadata, excluded


def overlap(a, b):
    intersection = a.intersection(b).area
    return intersection / (a.area + b.area - intersection)


def probes(villas, shapes, project, catalogs, road_space, boundary):
    """Review unplaced cells without promoting any new geometry into the common input."""
    rows = []
    for villa in villas:
        if "plot" in villa:
            continue
        probe = Polygon(project(list(shapes[villa["id"]].exterior.coords), "Affine"))
        branch = villa["branch"]
        for provider, buildings in catalogs.items():
            candidates = sorted(((poly.intersection(probe).area / poly.area, key, poly)
                                for key, poly in buildings.items() if probe.intersects(poly)),
                                key=lambda item: (-item[0], item[1]))
            for fraction, key, poly in candidates[:4]:
                if fraction < .08:
                    continue
                centroid = poly.centroid
                station, offset = measure(branch.ground, centroid.coords[0])
                rows.append(dict(villa=villa["id"], provider=provider, footprint_id=key,
                    footprint_in_affine_probe=round(fraction, 3),
                    centre_offset_m=round(centroid.distance(probe.centroid), 2),
                    on_expected_side=offset * villa["source_side"] < 0,
                    station_delta_m=round(abs(station-villa["station"]), 2),
                    road_overlap_fraction=round(poly.intersection(road_space).area/poly.area, 3),
                    within_perimeter=boundary.covers(poly.representative_point())))
    return rows


def diagnostics(villas, catalogs, assignments):
    rows = []
    for provider, buildings in catalogs.items():
        for v in villas:
            if "plot" not in v:
                continue
            nearby = [key for key, b in buildings.items()
                      if b.intersects(v["plot"]) and b.intersection(v["plot"]).area / b.area >= .25]
            if len(nearby) >= 2:
                candidates = [buildings[key] for key in nearby]
                # Two distinct mapped pieces may be roofs, annexes or false detections.
                distinct_pairs = sum(overlap(a,b) < .15 and a.distance(b) <= 4
                    for i,a in enumerate(candidates) for b in candidates[i+1:])
                rows.append(dict(provider=provider, villa=v["id"], road=v["road"],
                                 competing_shapes=len(nearby), nearby_distinct_pairs=distinct_pairs,
                                 chosen=assignments[provider].get(v["id"], ""),
                                 footprint_ids=" ".join(nearby)))
    return rows


def preferred_map(villas, catalogs, assignments, metadata, rescue):
    """Prefer Overture, retain non-conflicting OSM evidence, never merge fragments."""
    chosen = {}
    conflicts = []

    def admit(villa, source, key, method):
        footprint = catalogs[source][key]
        collisions = [(other, provider, ref) for other, (provider, ref, _) in chosen.items()
                      if other != villa and footprint.intersects(catalogs[provider][ref])
                      and footprint.intersection(catalogs[provider][ref]).area
                      >= .35 * min(footprint.area, catalogs[provider][ref].area)]
        if collisions:
            conflicts.append(dict(villa=villa, attempted_provider=source, attempted_id=key,
                                  conflicts_with=" ".join(other for other, _, _ in collisions)))
            return
        chosen[villa] = source, key, method

    # Carry forward exact source-record agreements before reviewing differing outlines.
    def overture_priority(item):
        villa, key = item
        return (metadata["overture"][key]["osm_way"] != assignments["osm"].get(villa), villa)
    for villa, key in sorted(assignments["overture"].items(), key=overture_priority):
        if not metadata["overture"][key]["osm_way"] and catalogs["overture"][key].area < 28:
            conflicts.append(dict(villa=villa, attempted_provider="overture", attempted_id=key,
                                  conflicts_with="non-OSM footprint below 28 m² fragment floor"))
            continue
        osm_key = assignments["osm"].get(villa)
        if osm_key and metadata["overture"][key]["osm_way"] != osm_key and overlap(
                catalogs["overture"][key], catalogs["osm"][osm_key]) < .5:
            conflicts.append(dict(villa=villa, attempted_provider="overture", attempted_id=key,
                                  conflicts_with="different OSM geometry for same villa"))
            continue
        admit(villa,"overture",key,"Sequence match")
    for villa, key in sorted(assignments["osm"].items()):
        if villa not in chosen:
            admit(villa,"osm",key,"OSM fallback")
    for villa in villas:
        identifier = villa["id"]
        if "plot" in villa:
            continue
        rows = [r for r in rescue if r["villa"] == identifier and r["provider"] == "overture"]
        rows.sort(key=lambda r: -r["footprint_in_affine_probe"])
        if not rows:
            continue
        first = rows[0]
        key = first["footprint_id"]
        osm_way = metadata["overture"][key]["osm_way"]
        if (not osm_way or first["footprint_in_affine_probe"] < .58 or not first["on_expected_side"]
                or first["centre_offset_m"] > 7 or first["station_delta_m"] > 9
                or first["road_overlap_fraction"] > .05
                or (len(rows) > 1 and first["footprint_in_affine_probe"] - rows[1]["footprint_in_affine_probe"] < .25)):
            continue
        admit(identifier,"overture",key,"Unplaced-cell probe")
    return chosen, conflicts


def geojson(path, provider, matches, buildings, metadata):
    features = [dict(type="Feature", geometry=geo_geometry(buildings[key]),
                     properties=dict(villa=villa, provider=provider, footprint_id=key, verified=False,
                                     **metadata[key])) for villa,key in matches.items()]
    path.write_text(json.dumps(dict(type="FeatureCollection", attribution=ATTRIBUTION[provider], features=features),
                               ensure_ascii=False) + "\n")


def main(args):
    cfg = json.loads((PREVIOUS/"sterling.json").read_text())
    villas = extract(args.image)
    shapes = pixel_shapes(args.image, villas)
    root, line, nodes, boundary, lake, club, roads, road_space, branches, project = prepare(args.snapshot, cfg)
    place(villas, shapes, branches, boundary, road_space, project)
    osm = read_buildings(root, line, boundary)
    catalogs, metadata, excluded = load_providers(args.supplement, osm, club)
    # No legacy preference in the controlled runs: every provider gets the same score and gates.
    assignments = {source: match(villas, cat, {}, cfg["ambiguous_labels"]) for source, cat in catalogs.items()}
    historic = {v["id"]:v for v in csv.DictReader((PREVIOUS/"villas.csv").read_text().splitlines())}
    raw = json.loads(args.supplement.read_text())["features"]
    raw_counts = Counter(f["properties"]["dataset"] for f in raw)
    raw_counts["osm"] = len(osm) + 1
    comparisons = []
    for source, result in assignments.items():
        south = sum(v["id"] in result and v["road"] in cfg["south_lanes"] for v in villas)
        added = sum(v in result and historic[v]["status"] == "Estimated plot" for v in historic)
        retained_ids = set(result) & set(assignments["osm"])
        agreement = sum(overlap(catalogs[source][result[v]], osm[assignments["osm"][v]]) >= .5
                        for v in retained_ids)
        comparisons.append(dict(provider=source, site_polygons=raw_counts[source],
            eligible_footprints=len(catalogs[source]), assigned=len(result), southern_assigned=south,
            historically_estimated_matched=added, shared_osm_villas=len(retained_ids),
            shared_osm_geometry_iou_at_least_half=agreement))
    multi = diagnostics(villas, catalogs, assignments)
    rescue = probes(villas, shapes, project, catalogs, road_space, boundary)
    google_raw = load_providers(args.supplement, osm, club, 0, 0)[0]["google"]
    google_strict = {key: g for key, g in catalogs["google"].items()
                     if g.area >= 40 and metadata["google"][key]["confidence"] >= .80}
    variants = [("No area or confidence floor", google_raw),
                ("28 m² and 0.72", catalogs["google"]), ("40 m² and 0.80", google_strict)]
    sensitivity = []
    for label, buildings in variants:
        variant = match(villas, buildings, {}, cfg["ambiguous_labels"])
        sensitivity.append(dict(filter=label, footprints=len(buildings), assigned=len(variant),
            southern_assigned=sum(v["id"] in variant and v["road"] in cfg["south_lanes"] for v in villas),
            plots_with_multiple_candidates=len(diagnostics(villas, {"google":buildings}, {"google":variant}))))
    unfiltered_probes = probes(villas, shapes, project, {"google_unfiltered":google_raw}, road_space, boundary)
    args.out.mkdir(parents=True, exist_ok=True)
    write_csv(args.out/"comparison.csv", comparisons)
    write_csv(args.out/"multiple-candidates.csv", multi)
    write_csv(args.out/"unplaced-probes.csv", rescue + unfiltered_probes)
    write_csv(args.out/"google-filter-sensitivity.csv", sensitivity)
    for source, result in assignments.items():
        geojson(args.out/f"{source}-matches.geojson", source, result, catalogs[source], metadata[source])
    chosen, conflicts = preferred_map(villas, catalogs, assignments, metadata, rescue)
    write_csv(args.out/"preferred-conflicts.csv", conflicts)
    by_id = {v["id"]:v for v in villas}
    fragments = []
    for conflict in conflicts:
        if "fragment floor" not in conflict["conflicts_with"]:
            continue
        identifier = conflict["villa"]
        geometry = catalogs["overture"][conflict["attempted_id"]]
        v = by_id[identifier]
        reference = osm.get(assignments["osm"].get(identifier))
        neighbours = [g for key, g in catalogs["overture"].items()
                      if key != conflict["attempted_id"] and g.distance(geometry) <= 4
                      and g.intersection(v["plot"]).area >= .25 * g.area]
        fragments.append(dict(villa=identifier, road=v["road"], overture_id=conflict["attempted_id"],
                              area_m2=round(geometry.area,2),
                              fraction_of_estimated_plot=round(geometry.intersection(v["plot"]).area/v["plot"].area,3),
                              nearby_candidates=len(neighbours),
                              osm_reference_area_m2=round(reference.area,2) if reference else "",
                              fraction_of_osm_reference=round(geometry.intersection(reference).area/reference.area,3)
                              if reference else ""))
    write_csv(args.out/"fragment-audit.csv", fragments)
    register = []
    map_features = []
    for v in villas:
        identifier = v["id"]
        source, key, method = chosen.get(identifier, ("", "", ""))
        state = "Provisional footprint" if key else "Estimated plot" if "plot" in v else "Unplaced"
        row = dict(id=identifier, road=v["road"], category=v["category"], status=state,
                   provider=source, footprint_id=key, method=method, verified=False,
                   source_id_conflict=identifier in cfg["ambiguous_labels"],
                   blocker=v.get("blocker",""),
                   osm_match=assignments["osm"].get(identifier,""),
                   overture_match=assignments["overture"].get(identifier,""),
                   google_match=assignments["google"].get(identifier,""))
        register.append(row)
        if key:
            map_features.append(dict(type="Feature",geometry=geo_geometry(catalogs[source][key]),
                properties=row | metadata[source][key]))
    write_csv(args.out/"preferred-villas.csv",register)
    (args.out/"preferred-footprints.geojson").write_text(json.dumps(
        dict(type="FeatureCollection",attribution={k:ATTRIBUTION[k] for k in ("osm","overture")},
             features=map_features),ensure_ascii=False)+"\n")
    summary = {
        "excluded":{f"{k}: {reason}":c for (k,reason),c in excluded.items()},
        "multiple_candidates":dict(Counter(r["provider"] for r in multi)),
        "close_nonoverlapping_pairs":dict(Counter(r["provider"] for r in multi if r["nearby_distinct_pairs"])),
        "preferred_status":dict(Counter(r["status"] for r in register)),
        "preferred_providers":dict(Counter(r["provider"] for r in register if r["provider"])),
        "rescued_by_probe":[r["id"] for r in register if r["method"]=="Unplaced-cell probe"],
        "remaining_unplaced":[r["id"] for r in register if r["status"]=="Unplaced"],
        "southern_preferred_footprints":sum(r["road"] in cfg["south_lanes"] and bool(r["footprint_id"]) for r in register),
        "historical_estimated_replaced":sum(historic[r["id"]]["status"]=="Estimated plot" and bool(r["footprint_id"]) for r in register),
        "historical_footprint_now_plot":sum(historic[r["id"]]["status"]=="OSM footprint inferred" and
                                             r["status"]=="Estimated plot" for r in register),
        "unplaced_probe_candidates_by_id":dict(Counter(r["villa"] for r in rescue)),
        "filtered_overture_small_detections":sum("fragment floor" in r["conflicts_with"] for r in conflicts),
    }
    (args.out/"summary.json").write_text(json.dumps(summary,indent=2)+"\n")
    return villas, catalogs, assignments, chosen, register, (
        cfg,nodes,boundary,lake,club,roads,project)


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("snapshot", type=Path)
    p.add_argument("--image", type=Path, default=Path("data/sterling.png"))
    p.add_argument("--supplement", type=Path, default=PREVIOUS/"supplementary-footprints.geojson")
    p.add_argument("--out", type=Path, default=HERE)
    p.add_argument("--metrics-only", action="store_true")
    args = p.parse_args()
    result = main(args)
    if not args.metrics_only:
        from exhibit import render
        render(args.out, *result)
