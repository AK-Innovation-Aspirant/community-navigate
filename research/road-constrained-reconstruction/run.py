"""Reconstruct schematic plot geometry before consulting any building footprint."""
import argparse
import csv
import json
from collections import Counter, defaultdict
from pathlib import Path
import sys
from xml.etree import ElementTree as ET

import numpy as np
from PIL import Image
from scipy.ndimage import label
from shapely import voronoi_polygons
from shapely.geometry import LineString, MultiPoint, Point, Polygon, mapping
from shapely.ops import linemerge, transform, unary_union

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent / "reconstruction"))
from reconstruct import CONTROLS, fit_models, geographic
from layout import extract
from osm_audit import BOUNDARY, local_xy, refs, tags
from geometry import Branch, clip_plot, measure, sequence_match, transform_plot


def pixel_shapes(image, villas):
    pixels = np.array(Image.open(image).convert("RGB"), dtype=float)
    shapes = {}
    for kind, rgb, tolerance in [
        ("A", (127,198,180), 37), ("B", (244,190,100), 45),
        ("C", (160,184,229), 35), ("D", (200,161,240), 32),
    ]:
        mask = np.square(pixels - rgb).sum(axis=2) < tolerance**2
        mask[:195] = mask[915:] = False
        mask[:, 675:] = False
        labels, _ = label(mask)
        counts = np.bincount(labels.ravel())
        components = np.flatnonzero((counts >= 115) & (counts <= 1250))
        for component in components:
            y, x = np.where(labels == component)
            polygon = MultiPoint(np.column_stack((x, y))).convex_hull.simplify(0.7)
            candidate = min((v for v in villas if v["category"] == kind),
                            key=lambda v: (v["image_x"] - x.mean())**2 + (v["image_y"] - y.mean())**2)
            assert candidate["id"] not in shapes
            shapes[candidate["id"]] = polygon
    assert len(shapes) == len(villas)
    return shapes


def prepare(snapshot, config):
    root = ET.parse(snapshot).getroot()
    nodes = {n.get("id"): local_xy(n) for n in root.findall("node")}
    ways = {w.get("id"): w for w in root.findall("way")}

    def line(key, start=None, end=None):
        identifiers = refs(ways[key])
        if start:
            a, b = identifiers.index(start), identifiers.index(end)
            identifiers = identifiers[a:b+1] if a < b else identifiers[b:a+1][::-1]
        return LineString([nodes[i] for i in identifiers])

    boundary = Polygon(line(BOUNDARY))
    lake = Polygon(line("251483868"))
    # This single landmark is allowed independently of the villa footprint holdout.
    clubhouse = Polygon(line("1235776027"))
    landmark = {"lake": lake.centroid.coords[0], "club": clubhouse.centroid.coords[0]}
    source = np.array([p for _, _, p, _ in CONTROLS])
    anchors = np.array([np.mean([landmark[k] if k in landmark else nodes[k] for k in keys], axis=0)
                        for _, _, _, keys in CONTROLS])
    project, affine, _, _ = fit_models(source, anchors)
    scale = float(np.sqrt(abs(np.linalg.det(affine[:2]))))

    def regional(pixel):
        return project(pixel, "Regional")

    branches = defaultdict(list)
    for name, key, start, end, *section in config["north"]:
        g = line(key, *section)
        branches[name].append(Branch.create(name, key, [start, end], g, regional, scale))
    for name, key, pixels, *section in config["branches"]:
        branches[name].append(Branch.create(name, key, pixels, line(key, *section), regional, scale))
    north = config["outer_north"]
    ground = linemerge([line(key) for key in north["ways"]])
    if Point(ground.coords[0]).distance(Point(regional(north["pixels"])[0])) > Point(ground.coords[-1]).distance(Point(regional(north["pixels"])[0])):
        ground = ground.reverse()
    branches[north["road"]].append(Branch.create(north["road"], "north arc", north["pixels"], ground, regional, scale))

    roads = []
    for key, way in ways.items():
        t = tags(way)
        identifiers = refs(way)
        if "highway" not in t or len(identifiers) < 2 or not all(n in nodes for n in identifiers):
            continue
        geometry = line(key).intersection(boundary.buffer(38))
        if not geometry.is_empty:
            roads.append((geometry, t["highway"]))
    road_space = unary_union([road.buffer(1.5 if kind in {"path", "footway"} else 2.0)
                              for road, kind in roads]).union(lake).union(clubhouse)
    return root, line, nodes, boundary, lake, clubhouse, roads, road_space, branches, project


def place(villas, shapes, branches, boundary, road_space, project):
    for villa in villas:
        pixel = (villa["image_x"], villa["image_y"])
        eligible = branches.get(villa["road"], [])
        if not eligible:
            villa["blocker"] = "No geographic corridor"
            continue
        branch = min(eligible, key=lambda b: b.pixels.distance(Point(pixel)))
        position, station, side = branch.locate(pixel)
        villa.update(branch=branch, position=position, station=station, source_side=side)
        if station < -10 or station > branch.ground.length + 10:
            villa["blocker"] = "Source plot extends beyond the supported corridor"
            continue
        shape = transform_plot(shapes[villa["id"]], pixel, branch)
        plot = clip_plot(shape, road_space, boundary, Point(position))
        if plot is None:
            villa["blocker"] = "Road, landmark or boundary conflict removes most of the plot"
            continue
        p = plot.representative_point()
        if measure(branch.ground, p.coords[0])[1] * side >= 0:
            villa["blocker"] = "Clipped plot crosses the source road side"
            continue
        villa.update(plot=plot, plot_method="Road-relative")
        if 0 <= station <= branch.ground.length:
            villa["arrival"] = branch.ground.interpolate(station)

    # Resolve overlaps with a local bisector between model centres. Unequal
    # shapes remain where they do not conflict. Drop cells mostly lost to clipping.
    eligible = [v for v in villas if "plot" in v]
    cells = voronoi_polygons(MultiPoint([v["plot"].representative_point() for v in eligible]),
                              extend_to=boundary.envelope, ordered=True)
    original = [v["plot"] for v in eligible]
    for i, v in enumerate(eligible):
        poly = original[i]
        if any(i != j and poly.intersection(other).area > 0.05 for j, other in enumerate(original)):
            clipped = poly.intersection(cells.geoms[i])
            if clipped.geom_type != "Polygon" or clipped.area < 0.60 * poly.area:
                v.pop("plot")
                v.pop("arrival", None)
                v["blocker"] = "Neighbour overlap cannot be resolved without losing most of the plot"
            else:
                v["plot"] = clipped
    # A global affine is competitive in the blind experiment and avoids
    # pathological turns in tight curves. Only try it where the local model
    # failed and independent road/overlap checks also accept the new shape.
    for v in villas:
        if "plot" in v or "branch" not in v:
            continue
        src = shapes[v["id"]]
        b = v["branch"]
        warped = Polygon(project(list(src.exterior.coords), "Affine"))
        plot = clip_plot(warped, road_space, boundary, warped.centroid)
        if plot is None:
            continue
        reference = plot.representative_point()
        if measure(b.ground, reference.coords[0])[1] * v["source_side"] >= 0:
            continue
        if any(plot.intersection(other["plot"]).area > 0.05 for other in villas if "plot" in other):
            continue
        v.update(plot=plot, plot_method="Affine fallback")
        v.pop("blocker", None)


def read_buildings(root, line, boundary):
    buildings = {}
    for way in root.findall("way"):
        key = way.get("id")
        ids = refs(way)
        if key == "1235776027" or "building" not in tags(way) or len(ids) < 4 or ids[0] != ids[-1]:
            continue
        try:
            polygon = Polygon(line(key))
        except KeyError:
            continue
        if polygon.is_valid and boundary.covers(polygon.representative_point()):
            buildings[key] = polygon
    return buildings


def evaluate(villas, buildings, baseline, project, labels):
    rows = []
    for v in villas:
        reference = baseline[v["id"]]["osm_way"]
        if v["road"] not in labels or reference not in buildings or "branch" not in v:
            continue
        b = v["branch"]
        footprint = buildings[reference]
        target = footprint.centroid
        station, target_side = measure(b.ground, target.coords[0])
        pixel = (v["image_x"], v["image_y"])
        row = dict(id=v["id"], road=v["road"], osm_reference=reference, side_correct=target_side * v["source_side"] < 0,
                   target_station=station, model_station=v["station"],
                   affine_m=Point(project([pixel],"Affine")[0]).distance(target),
                   regional_m=Point(project([pixel],"Regional")[0]).distance(target),
                   piecewise_m=Point(project([pixel],"Piecewise")[0]).distance(target),
                   road_m=Point(v["position"]).distance(target),
                   plot_present="plot" in v,
                   footprint_overlap_fraction=v["plot"].intersection(footprint).area / footprint.area if "plot" in v else 0,
                   centre_in_plot="plot" in v and v["plot"].covers(target),
                   road_side=int(np.sign(v["source_side"])))
        rows.append(row)
    return rows


def match(villas, buildings, prior_ids, ambiguous):
    """Return villa-to-footprint IDs for any footprint catalogue in local metres."""
    matches = {}
    groups = defaultdict(list)
    candidates = defaultdict(list)
    for v in villas:
        branch = v.get("branch")
        if "plot" not in v or v["id"] in ambiguous:
            continue
        groups[branch.key, branch.name, int(np.sign(v["source_side"]))].append(v)

    for group in groups.values():
        branch = group[0]["branch"]
        side = np.sign(group[0]["source_side"])
        rows = sorted(group, key=lambda v: v["station"])
        related = []
        for key, polygon in buildings.items():
            station, offset = measure(branch.ground, polygon.centroid.coords[0])
            if side * offset < 0 and abs(offset) < 31 and any(
                    abs(v["station"] - station) < 14 and polygon.distance(v["plot"]) < 4 for v in rows):
                related.append((station, key, polygon))
        related.sort()
        costs = np.full((len(rows),len(related)), np.inf)
        for i, v in enumerate(rows):
            for j, (station, key, f) in enumerate(related):
                chain = abs(v["station"] - station)
                separation = Point(v["position"]).distance(f.centroid)
                if chain > 11 or separation > 16:
                    continue
                overlap = v["plot"].intersection(f).area / f.area
                prior = key == prior_ids.get(v["id"])
                if overlap < (0.12 if prior else 0.25):
                    continue
                costs[i,j] = 0.45 * separation + 0.28 * chain + 3 * (1-overlap) - (0.6 if prior else 0)
        for i, j in sequence_match(rows, related, lambda i,j: costs[i,j]):
            score = costs[i,j]
            alternatives = np.delete(costs[i], j)
            if len(alternatives) and np.min(alternatives) - score < 1.3:
                continue
            _, key, _ = related[j]
            candidates[key].append((score, rows[i]))

    for key, group in candidates.items():
        group.sort(key=lambda pair: pair[0])
        if len(group) == 1 or group[1][0] - group[0][0] >= 2:
            matches[group[0][1]["id"]] = key
    return matches


def plain(value):
    return value.item() if isinstance(value, np.generic) else value


def write_csv(path, records):
    records = [{k: plain(v) for k, v in row.items()} for row in records]
    with path.open("w", newline="") as f:
        if records:
            writer = csv.DictWriter(f, fieldnames=records[0])
            writer.writeheader()
            writer.writerows(records)


def geo_geometry(geom):
    return mapping(transform(lambda x, y: tuple(np.array([geographic(p) for p in zip(x,y)]).T), geom))


def collection(path, records):
    features = [dict(type="Feature", properties=attrs, geometry=geo_geometry(geom)) for geom, attrs in records]
    path.write_text(json.dumps(dict(type="FeatureCollection", attribution="© OpenStreetMap contributors, ODbL 1.0",
                                    features=features), ensure_ascii=False) + "\n")


def stats(rows, field):
    errors = np.array([row[field] for row in rows])
    return [round(float(v),2) for v in (np.median(errors), np.sqrt((errors**2).mean()),
                                              np.percentile(errors,90), errors.max())]


def main(args):
    config = json.loads(args.config.read_text())
    villas = extract(args.image)
    shapes = pixel_shapes(args.image, villas)
    root, line, nodes, boundary, lake, clubhouse, roads, road_space, branches, project = prepare(args.snapshot, config)
    place(villas, shapes, branches, boundary, road_space, project)

    # Footprints and previous assignments first become visible at this stage.
    buildings = read_buildings(root, line, boundary)
    with args.baseline.open() as f:
        baseline = {v["id"]:v for v in csv.DictReader(f)}
    validation = evaluate(villas, buildings, baseline, project, config["validation_lanes"])
    matches = match(villas, buildings, {key: v["osm_way"] for key, v in baseline.items()},
                    config["ambiguous_labels"])
    for v in villas:
        if v["id"] in matches:
            v["osm_way"] = matches[v["id"]]
    out = args.out
    out.mkdir(parents=True, exist_ok=True)
    plot_records, arrival_records, building_records, register = [], [], [], []
    rows = defaultdict(list)
    for villa in villas:
        if "branch" in villa:
            branch = villa["branch"]
            rows[branch.name, branch.key, np.sign(villa["source_side"])].append(villa)
    order = {v["id"]:i for group in rows.values()
             for i, v in enumerate(sorted(group, key=lambda v: v["station"]), start=1)}
    for v in villas:
        if v["id"] in config["ambiguous_labels"]:
            v.pop("arrival", None)
        status = "OSM footprint inferred" if v.get("osm_way") else "Estimated plot" if "plot" in v else "Unresolved"
        props = {k:v[k] for k in ("id","source_label","category","road")}
        props.update(status=status, plot_method=v.get("plot_method","") if "plot" in v else "", source_id_conflict=v["id"] in config["ambiguous_labels"])
        if "plot" in v:
            affine_centre = project([(v["image_x"], v["image_y"])], "Affine")[0]
            estimate = v["plot"].centroid
            props["offset_from_affine_m"] = round(estimate.distance(Point(affine_centre)), 2)
            props["plot_confidence"] = "Approximate"
            if props["offset_from_affine_m"] > 12:
                props["plot_confidence"] = "Large model disagreement"
            if props["source_id_conflict"]:
                props["plot_confidence"] = "Source identifier conflict"
            plot_records.append((v["plot"], props | {
                "geometry_source":"Sterling schematic + OSM road corridor",
                "verified":False, "road_branch":v["branch"].key,
                "source_pixel":[v["image_x"],v["image_y"]],
                "uncertainty":"Schematic plot estimate; no surveyed boundary or per-plot error bound"}))
        else:
            props.update(offset_from_affine_m="", plot_confidence="Unplaced")
        if "arrival" in v:
            arrival_records.append((v["arrival"], props | {"geometry_source":"Station projected onto OSM road centreline", "verified":False,
                 "osm_road_reference":v["branch"].key, "station_m":round(v["station"],2),
                 "uncertainty":"Approximate road approach; visitor access and entrance location unverified"}))
        if v.get("osm_way"):
            building_records.append((buildings[v["osm_way"]], props | {"osm_way":v["osm_way"], "verified":False, "geometry_source":"OpenStreetMap",
                 "uncertainty":"Provisional attachment of schematic identifier to mapped footprint"}))
        register.append(props | dict(osm_way=v.get("osm_way",""), baseline_osm_way=baseline[v["id"]]["osm_way"],
          candidate_approach="arrival" in v, field_verified_entrance=False, road_branch=v["branch"].key if "branch" in v else "",
          corridor_side=("Right" if v["source_side"] > 0 else "Left") if "branch" in v else "",
          side_sequence=order.get(v["id"], ""),
          model_chainage_m=round(v["station"],2) if "branch" in v else "",
          source_pixel_x=v["image_x"], source_pixel_y=v["image_y"], blocker=v.get("blocker","")))
    write_csv(out/"villas.csv", register)
    write_csv(out/"withheld-validation.csv", validation)
    collection(out/"estimated-plots.geojson", plot_records)
    collection(out/"osm-footprint-matches.geojson", building_records)
    collection(out/"candidate-approaches.geojson", arrival_records)
    summary = [f"Plot methods: {dict(Counter(v["plot_method"] for v in register if v["plot_method"]))}",
               f"Overall: {dict(Counter(v['status'] for v in register))}",
               f"Estimated plots available (including beneath matched footprints): {len(plot_records)}",
               f"Road labels: {len(branches)}; source villa-to-road associations: {len(villas)}",
               f"Candidate approaches: {len(arrival_records)}; field-verified entrances: 0",
               f"Previous footprint matches: {sum(bool(v['osm_way']) for v in baseline.values())}",
               f"Retained same footprint: {sum(bool(v['osm_way']) and v['osm_way']==v['baseline_osm_way'] for v in register)}",
               f"Changed footprints: {sum(bool(v['osm_way'] and v['baseline_osm_way']) and v['osm_way']!=v['baseline_osm_way'] for v in register)}",
               f"New footprint associations: {sum(bool(v['osm_way']) and not v['baseline_osm_way'] for v in register)}",
               f"Southern lanes: {dict(Counter(v['status'] for v in register if v['road'] in config['south_lanes']))}",
               f"Validation n={len(validation)} (median, RMS, p90, max in metres)"]
    for field in ("affine_m","regional_m","piecewise_m","road_m"):
        summary.append(f"{field}: {stats(validation, field)}")
    for lane in config["validation_lanes"]:
        rows = [r for r in validation if r["road"] == lane]
        if rows:
            inversions = sum(a["model_station"] < b["model_station"] and a["target_station"] > b["target_station"]
                             for a in rows for b in rows if a["road_side"] == b["road_side"])
            summary.append(f"Lane {lane}: n={len(rows)}, road errors {stats(rows, 'road_m')}, side {sum(r['side_correct'] for r in rows)}/{len(rows)}, inversions {inversions}")
    summary.append(f"Road side correct {sum(r['side_correct'] for r in validation)}/{len(validation)}")
    summary.append(f"Plots intersect withheld footprint {sum(r['footprint_overlap_fraction']>0 for r in validation)}/{len(validation)}; "
                   f"contain its centroid {sum(r['centre_in_plot'] for r in validation)}/{len(validation)}")
    summary.append(f"Median fraction of each reference footprint covered: {np.median([r['footprint_overlap_fraction'] for r in validation]):.2f}")
    pairs = sum(p.intersection(q).area > 0.05 for i, (p, _) in enumerate(plot_records) for q, _ in plot_records[i+1:])
    intersections = sum(p.intersection(road_space).area > 0.05 for p, _ in plot_records)
    placed = [v for v in villas if "plot" in v]
    final_sides = [measure(v["branch"].ground, v["plot"].representative_point().coords[0])[1]
                   * v["source_side"] < 0 for v in placed]
    summary.append(f"Output polygon pairs with overlap >0.05 m²: {pairs}; road/landmark exclusion violations: {intersections}")
    summary.append(f"Final plot representative points on intended side: {sum(final_sides)}/{len(placed)}")
    assert pairs == intersections == 0 and all(final_sides)
    summary.append("Large model disagreement (>12 m from affine): " + ", ".join(
        v["id"] for v in register if v["plot_confidence"] == "Large model disagreement"))
    for v in register:
        if v["status"] == "Unresolved":
            summary.append(f"{v['id']} ({v['road']}): {v['blocker']}")
    (out/"evaluation.txt").write_text("\n".join(summary) + "\n")

    if not args.metrics_only:
        from render_next import render
        render(out, config, villas, register, baseline, validation, buildings, project, boundary,
               lake, clubhouse, roads, nodes)


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("snapshot", type=Path)
    p.add_argument("--image", type=Path, default=Path("data/sterling.png"))
    p.add_argument("--config", type=Path, default=HERE/"sterling.json")
    p.add_argument("--baseline", type=Path, default=HERE.parent/"reconstruction"/"villas.csv")
    p.add_argument("--out", type=Path, default=HERE)
    p.add_argument("--metrics-only", action="store_true")
    main(p.parse_args())
