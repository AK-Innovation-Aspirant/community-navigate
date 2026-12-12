"""Reconcile the Sterling source plot register with OSM candidate footprints."""
import argparse
import csv
import json
import sys
from collections import Counter
from math import cos, radians
from pathlib import Path
from xml.etree import ElementTree as ET

import numpy as np
from scipy.optimize import linear_sum_assignment
from scipy.spatial import Delaunay
from shapely.geometry import LineString, Point, Polygon
from shapely.ops import nearest_points, unary_union

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from alignment import LANES
from osm_audit import BOUNDARY, LAT0, LON0, local_xy, refs, tags

from layout import extract

# Coordinates refer to the original PNG. Correspondences use matching road
# order/connectivity or identifiable landmarks; all are image readings.
CONTROLS = [
    *((f"Lane {name} tip", "North", pixel, (node,)) for name, pixel, node in LANES),
    ("Lane 12 junction", "North", (224, 406), ("6753219973",)),
    ("Lane 14 junction", "North", (362, 360), ("6753219971",)),
    ("Clubhouse centre", "Centre", (362, 424), ("club",)),
    ("Lake centre", "Centre", (362, 544), ("lake",)),
    ("West radial crossing", "Centre", (169, 533), ("6753219977",)),
    ("East radial and main drive", "Centre", (558, 533), ("6753219966", "6753219945")),
    ("Entrance barrier pair midpoint", "East", (766, 532), ("6753244888", "11171843916")),
    ("Lane 02 west junction", "East", (602, 533), ("6753219944", "6753219943")),
    ("Lane 02 east junction", "East", (667, 533), ("6753219942", "6753219941")),
    ("Lane 02 east tip", "East", (668, 647), ("7398254863",)),
    ("Lane 07 north junction", "South", (271, 686), ("14162097344",)),
    ("Lane 06 north junction", "South", (352, 700), ("7398254870",)),
    ("Lane 05 north junction", "South", (422, 692), ("7398254868",)),
    ("Lane 05 southeast bend", "South", (460, 790), ("7398254869",)),
    ("Lane 06 south junction", "South", (404, 843), ("7398254871",)),
    ("Lane 07 south junction", "South", (349, 886), ("14162097343",)),
    ("Lane 08 southwest bend", "South", (293, 919), ("14162097348",)),
]

# Candidate OSM correspondence for each printed road label. Lane 02 is printed twice.
ROAD_WAYS = {
    "11": ("759785459", "759785460"), "12": ("759785461",),
    "13": ("759785462",), "14": ("759785468",), "15": ("759785469",),
    "16": ("759785470",), "17": ("759785471",), "18": ("759785472",),
    "02": ("719349573", "719349572", "791378205", "791378210"),
    "03": ("791378210",), "05": ("791378207", "791378206"),
    "06": ("791378208",), "07": ("791378209",), "08": ("791378207",),
    "Inner radial": ("719349575",),
    "Outer radial": ("759785458", "759785464", "759785465", "759785466",
                     "759785467", "759785477", "759785478", "759785479",
                     "791378210", "1278979349"),
    "Main drive": ("719349576", "719349577", "719349578", "1278979349"),
}
# OSM splits and named schematic segments are different. Cut at OSM junctions.
SECTIONS = {
    ("02", "791378210"): ("7398254878", "6753219943"),
    ("03", "791378210"): ("7398254880", "7398254878"),
    ("Outer radial", "791378210"): ("6753219977", "7398254880"),
    ("08", "791378207"): ("14162097345", "14162097343"),
    ("05", "791378207"): ("7398254871", "7398254868"),
}
ANNOTATIONS = {
    "11": (161, 340), "12": (225, 333), "13": (291, 332), "14": (362, 323),
    "15": (436, 315), "16": (498, 310), "17": (563, 296), "18": (631, 298),
    "02": (602, 596), "03": (547, 628), "05": (439, 743), "06": (370, 765),
    "07": (303, 765), "08": (219, 754), "Inner radial": (363, 608),
    "Outer radial": (343, 692), "Main drive": (715, 540),
}


def design(points):
    points = np.atleast_2d(points)
    return np.column_stack((points, np.ones(len(points))))


def fit_models(source, target):
    affine = np.linalg.lstsq(design(source), target, rcond=None)[0]
    triangulation = Delaunay(source)
    transforms = [np.linalg.solve(design(source[triangle]), target[triangle])
                  for triangle in triangulation.simplices]

    def transform(points, model):
        points = np.atleast_2d(points)
        result = design(points) @ affine
        if model == "Regional":
            for i, point in enumerate(points):
                weights = (1 + np.square(np.linalg.norm(source - point, axis=1) / 110))**-1.5
                w = np.sqrt(weights[:, None])
                result[i] = design(point) @ np.linalg.lstsq(w * design(source), w * target, rcond=None)[0]
        if model == "Piecewise":
            for i, triangle in enumerate(triangulation.find_simplex(points)):
                if triangle >= 0:
                    result[i] = design(points[i]) @ transforms[triangle]
        return result

    return transform, affine, triangulation, transforms


def geographic(xy):
    x, y = xy
    return [round(LON0 + x / (111_320 * cos(radians(LAT0))), 7), round(LAT0 + y / 110_630, 7)]


def analyse(snapshot, image):
    root = ET.parse(snapshot).getroot()
    nodes = {n.get("id"): local_xy(n) for n in root.findall("node")}
    ways = {w.get("id"): w for w in root.findall("way")}

    def line(key):
        return LineString([nodes[n] for n in refs(ways[key])])

    boundary = Polygon(line(BOUNDARY))
    lake, club = [Polygon(line(key)) for key in ("251483868", "1235776027")]
    landmarks = {"lake": lake.centroid.coords[0], "club": club.centroid.coords[0]}
    source = np.array([p for _, _, p, _ in CONTROLS])
    target = np.array([np.mean([landmarks[k] if k in landmarks else nodes[k] for k in keys], axis=0)
                       for _, _, _, keys in CONTROLS])
    transform, affine, triangulation, transforms = fit_models(source, target)
    errors = []
    for i, (label, region, _, _) in enumerate(CONTROLS):
        keep = np.arange(len(source)) != i
        holdout, _, hull, _ = fit_models(source[keep], target[keep])
        errors.append(dict(control=label, region=region, inside_training_hull=bool(hull.find_simplex(source[i]) >= 0),
                           **{model: round(float(np.linalg.norm(holdout(source[i], model)[0] - target[i])), 2)
                              for model in ("Affine", "Regional", "Piecewise")}))
    regional_holdouts = {}
    regions = np.array([region for _, region, _, _ in CONTROLS])
    for region in dict.fromkeys(regions):
        keep = regions != region
        holdout, _, _, _ = fit_models(source[keep], target[keep])
        regional_holdouts[region] = {
            model: float(np.sqrt(np.mean(np.sum(np.square(
                holdout(source[~keep], model) - target[~keep]), axis=1))))
            for model in ("Affine", "Regional", "Piecewise")
        }
    footprints, osm_roads = {}, {}
    for key, way in ways.items():
        t = tags(way)
        ids = refs(way)
        if len(ids) < 2 or any(n not in nodes for n in ids):
            continue
        geom = line(key)
        if "highway" in t and boundary.buffer(40).intersects(geom):
            osm_roads[key] = (geom, t["highway"])
        if key != "1235776027" and "building" in t and geom.is_ring:
            polygon = Polygon(geom)
            if polygon.is_valid and boundary.covers(polygon.representative_point()):
                footprints[key] = polygon
    corridors = {}
    for name, keys in ROAD_WAYS.items():
        sections = []
        for key in keys:
            ids = refs(ways[key])
            if (name, key) in SECTIONS:
                first, last = SECTIONS[name, key]
                ids = ids[ids.index(first):ids.index(last)+1]
            sections.append(LineString([nodes[n] for n in ids]))
        corridors[name] = unary_union(sections)
    villas = extract(image)
    pixel = np.array([[v["image_x"], v["image_y"]] for v in villas])
    estimate = transform(pixel, "Regional")
    affine_estimate = transform(pixel, "Affine")
    piecewise_estimate = transform(pixel, "Piecewise")

    # Route-side and corridor continuity are candidate evidence. An overlap
    # with an actual footprint is required for publication as a provisional match.
    keys = list(footprints)
    costs = np.full((len(villas), len(keys) + len(villas)), 18.0)
    costs[:, :len(keys)] = 1_000_000
    candidates = {}
    for i, (villa, prediction) in enumerate(zip(villas, estimate)):
        point = Point(prediction)
        corridor = corridors[villa["road"]]
        road_offset = point.distance(corridor)
        road_point = nearest_points(corridor, point)[0]
        side = prediction - np.array(road_point.coords[0])
        agreement = max(np.linalg.norm(prediction - p) for p in (affine_estimate[i], piecewise_estimate[i]))
        row = []
        for j, key in enumerate(keys):
            polygon = footprints[key]
            centre = np.array(polygon.centroid.coords[0])
            if np.linalg.norm(prediction - centre) > 25:
                continue
            candidate = Point(centre)
            candidate_offset = candidate.distance(corridor)
            candidate_projection = nearest_points(corridor, candidate)[0]
            candidate_side = centre - np.array(candidate_projection.coords[0])
            if np.dot(side, candidate_side) <= 0 or candidate_offset > max(32, road_offset + 9):
                continue
            frontage_gap = road_point.distance(candidate_projection)
            if frontage_gap > 16:
                continue
            gap = point.distance(polygon)
            cost = gap + 0.35 * point.distance(candidate) + 0.25 * frontage_gap
            if gap <= 9 and cost < 18:
                row.append((j, cost, gap, max(Point(p).distance(polygon) for p in
                             (affine_estimate[i], estimate[i], piecewise_estimate[i]))))
        row.sort(key=lambda candidate: candidate[1])
        candidates[i] = row
        if villa["id"] not in {"B63", "B83"}:
            for j, cost, _, _ in row:
                costs[i, j] = cost
        villa["model_spread_m"] = round(float(agreement), 2)
    rows, cols = linear_sum_assignment(costs)
    all_buildings = unary_union(list(footprints.values()))
    for i, j in zip(rows, cols):
        villa = villas[i]
        row = candidates[i]
        nearest_gaps = [Point(p).distance(all_buildings)
                        for p in (affine_estimate[i], estimate[i], piecewise_estimate[i])]
        villa.update(status="Unmatched", osm_way="", lon="", lat="", candidate_count=len(row),
                      nearest_any_building_m=round(float(min(nearest_gaps)), 2),
                      apparent_footprint_gap=False)
        if villa["id"] in {"B63", "B83"}:
            villa.update(status="Unresolved", reason="Two source plots appear to print B83; B63 is inferred from sequence.")
        elif j >= len(keys):
            villa["reason"] = "No admissible candidate" if not row else "Candidate competes for a footprint"
            villa["apparent_footprint_gap"] = bool(not row and min(nearest_gaps) >= 14
                                                  and villa["model_spread_m"] <= 10)
        else:
            best, cost, gap, maximum_gap = row[0]
            margin = row[1][1] - cost if len(row) > 1 else 18 - cost
            contenders = sum(any(k == j and c <= cost + 2 for k, c, _, _ in cs)
                             for index, cs in candidates.items() if index != i)
            if j != best or gap > 3 or maximum_gap > 6 or margin < 3 or contenders:
                villa.update(status="Unresolved", reason="Footprint association is ambiguous or alignment-sensitive")
                continue
            polygon = footprints[keys[j]]
            lon, lat = geographic(polygon.representative_point().coords[0])
            villa.update(status="Inferred", osm_way=keys[j], lon=lon, lat=lat,
                         reason="One-to-one OSM footprint candidate; identity and entrance unverified")
    # Audit along-lane ordering on the eight near-linear northern lanes.
    # Source and OSM frontage are projected independently onto the same OSM line.
    ordering = []
    for label, _, _ in LANES:
        road = line(ROAD_WAYS[label][0])
        if label == "18":
            road = LineString(list(road.coords)[-2:])
        groups = {True: [], False: []}
        for i, villa in enumerate(villas):
            if villa["road"] != label or not villa["osm_way"]:
                continue
            point = Point(estimate[i])
            centre = footprints[villa["osm_way"]].centroid
            delta = np.array(road.coords[-1]) - np.array(road.coords[0])
            offset = estimate[i] - np.array(road.coords[0])
            side = bool(delta[0] * offset[1] - delta[1] * offset[0] > 0)
            groups[side].append((road.project(point), road.project(centre), villa["id"]))
        comparisons = sum(len(group) * (len(group) - 1) // 2 for group in groups.values())
        inversions = [(a[2], b[2]) for group in groups.values() for a in group for b in group
                      if a[0] < b[0] and a[1] > b[1]]
        ordering.append((label, comparisons, inversions))
    return dict(ordering=ordering, regional_holdouts=regional_holdouts, villas=villas, footprints=footprints, boundary=boundary, lake=lake, club=club,
                roads=osm_roads, corridors=corridors, transform=transform, affine=affine,
                errors=errors, source=source, target=target,
                barriers=[nodes[k] for k in ("6753244888", "11171843916")])


def write_data(result, out):
    discrepancies = {
        "02": "Printed twice. East leg ends in OSM; west leg continues into lane 03.",
        "05": "Short mapped spur east of the main lane requires inspection.",
        "08": "OSM west segment ends near the southern plots, leaving an apparent gap to the radial road.",
    }
    with (out / "road-crosswalk.csv").open("w", newline="") as stream:
        writer = csv.writer(stream)
        writer.writerow(("schematic_road", "osm_ways", "status", "topology_note"))
        for label, ways in ROAD_WAYS.items():
            note = discrepancies.get(label, "")
            writer.writerow((label, " ".join(ways), "Discrepancy to review" if note else "Candidate", note))

    entrance = {"id": "main-gate", "label": "Main gate",
                "physical_entrances": 1, "verification": "Confirmed by project owner",
                "barrier_roles": "Inferred from OSM one-way direction; operation unverified",
                "barriers": [
                    {"osm_node": "6753244888", "osm_way": "719349578", "candidate_role": "Entry",
                     "coordinates": geographic(result["barriers"][0])},
                    {"osm_node": "11171843916", "osm_way": "719349576", "candidate_role": "Exit",
                     "coordinates": geographic(result["barriers"][1])}
                ]}
    (out / "entrance.json").write_text(json.dumps(entrance, indent=2) + "\n")

    for name in ("villas", "errors"):
        rows = result[name]
        with (out / f"{name}.csv").open("w", newline="") as stream:
            writer = csv.DictWriter(stream, fieldnames=rows[0])
            writer.writeheader()
            writer.writerows(rows)

    counts = Counter(v["status"] for v in result["villas"])
    lines = [f"Villa match counts: {dict(counts)}", f"Verified villa identities: {counts['Verified']}",
             f"Unassigned mapped building rings excluding clubhouse: {len(result['footprints']) - counts['Inferred']}",
             f"Apparent footprint gaps (visual follow-up): {', '.join(
                 v['id'] for v in result['villas'] if v['apparent_footprint_gap']
             )}",
             f"Barrier spacing: {np.linalg.norm(np.diff(result['barriers'], axis=0)):.1f} m"]
    for region in ("All", "North", "Centre", "East", "South"):
        errors = [e for e in result["errors"] if region == "All" or e["region"] == region]
        for model in ("Affine", "Regional", "Piecewise"):
            distances = [e[model] for e in errors]
            lines.append(f"{region:6} {model:9} n={len(errors):2} RMS {np.sqrt(np.mean(np.square(distances))):5.1f} m  max {max(distances):5.1f} m")
    lines.append(f"Piecewise holdouts using affine fallback: {sum(not e['inside_training_hull'] for e in result['errors'])}")
    for region, models in result["regional_holdouts"].items():
        lines.append(f"Held out entire {region}: " + ", ".join(f"{name} RMS {rms:.1f} m" for name, rms in models.items()))
    for category in "ABCD":
        lines.append(f"Type {category}: {dict(Counter(v['status'] for v in result['villas'] if v['category'] == category))}")
    lines.extend(f"Lane {label} ordering: {comparisons} inferred same-side pairs, "
                 f"{len(inversions)} inversions {inversions}"
                 for label, comparisons, inversions in result["ordering"])
    (out / "summary.txt").write_text("\n".join(lines) + "\n")

    # GeoJSON contains accepted inference geometries only. Full source register is in CSV.
    features = []
    for villa in result["villas"]:
        key = villa["osm_way"]
        if not key:
            continue
        footprint = result["footprints"][key]
        features.append(dict(type="Feature", geometry=dict(type="Polygon",
                             coordinates=[[geographic(p) for p in footprint.exterior.coords]]),
                             properties={k: villa[k] for k in ("id", "category", "road", "status", "osm_way")}))
    (out / "inferred-footprints.geojson").write_text(json.dumps(
        dict(type="FeatureCollection", attribution="© OpenStreetMap contributors, ODbL 1.0",
             features=features), ensure_ascii=False, indent=2) + "\n")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("snapshot", type=Path)
    parser.add_argument("--image", type=Path, default=Path("data/sterling.png"))
    parser.add_argument("--out", type=Path, default=Path(__file__).resolve().parent)
    args = parser.parse_args()
    args.out.mkdir(parents=True, exist_ok=True)
    result = analyse(args.snapshot, args.image)
    write_data(result, args.out)
    from render import render
    render(result, args.image, args.out)
