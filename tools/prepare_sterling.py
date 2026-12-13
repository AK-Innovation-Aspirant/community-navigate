"""Export the reviewed Sterling research as a static POC community package."""
import argparse
import csv
from hashlib import sha256
import json
from math import cos, radians
from pathlib import Path
import sys

import numpy as np
from shapely.geometry import LineString, Point, shape
from shapely.ops import transform, unary_union

ROOT = Path(__file__).resolve().parents[1]
RESEARCH = ROOT / "research"
PRIOR = RESEARCH / "road-constrained-reconstruction"
PREFERRED = RESEARCH / "provider-footprint-comparison"
sys.path.insert(0, str(PRIOR))
from run import prepare, geo_geometry
from osm_audit import LAT0, LON0, tags, refs
from reconstruct import ANNOTATIONS, geographic
from geometry import measure
from recover_approaches import recover_approach, reviewed_numbering

SLUG = "sterling-villa-grande"
MOTOR_ROADS = {"service", "residential", "unclassified", "living_street", "tertiary"}


def read(path):
    return json.loads(path.read_text())


def feature(geometry, **props):
    return dict(type="Feature", geometry=geo_geometry(geometry), properties=props)


def write(out, name, data):
    (out / name).write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")) + "\n")


def collection(features):
    return dict(type="FeatureCollection", features=features)


def main(snapshot, out, *, baseline_approaches_only=False, without_numbering_inferences=False):
    config = read(PRIOR / "sterling.json")
    root, _, all_nodes, boundary, lake, clubhouse, roads, _, branches, project = prepare(snapshot, config)
    entrance = read(RESEARCH / "reconstruction/entrance.json")
    gate, exit_node = [barrier["osm_node"] for barrier in entrance["barriers"]]
    buildings = read(PREFERRED / "preferred-footprints.geojson")["features"]
    plots = read(PRIOR / "estimated-plots.geojson")["features"]
    old_points = read(PRIOR / "candidate-approaches.geojson")["features"]
    rows = list(csv.DictReader((PREFERRED / "preferred-villas.csv").read_text().splitlines()))
    old_register = {v["id"]:v for v in csv.DictReader((PRIOR / "villas.csv").read_text().splitlines())}
    footprints = {f["properties"]["id"]: f for f in buildings}
    plot_shapes = {f["properties"]["id"]: f for f in plots}

    def local(geometry):
        return transform(lambda x, y: ((np.asarray(x)-LON0)*111_320*cos(radians(LAT0)),
                                       (np.asarray(y)-LAT0)*110_630), shape(geometry))

    # Reject road lines running inside rendered roof interiors. Lake and known
    # landmarks are independently grounded. Plots are kept out of the graph.
    obstacles = unary_union([lake, clubhouse, *[local(f["geometry"]).buffer(-1.2) for f in buildings],
                              *[local(plot_shapes[v["id"]]["geometry"]) for v in rows
                                if v["id"] not in footprints and v["id"] in plot_shapes]])
    graph_nodes, edges, road_features = {}, [], []
    for way in root.findall("way"):
        attrs = tags(way)
        key = way.get("id")
        highway = attrs.get("highway")
        if highway not in MOTOR_ROADS | {"path","footway","steps","pedestrian"}:
            continue
        ids = refs(way)
        if any(n not in all_nodes for n in ids):
            continue
        access = next((attrs[k] for k in ("motorcar","motor_vehicle","vehicle","access") if k in attrs), None)
        conditional = any(k.endswith(":conditional") for k in attrs)
        direction = attrs.get("oneway:motor_vehicle", attrs.get("oneway", "yes" if attrs.get("junction")=="roundabout" else "no"))
        permission = ("admitted" if access in {"private","destination","customers"} else
                      "allowed" if access in {"yes","permissive","designated"} else "denied" if access == "no" else "unknown")
        if highway not in MOTOR_ROADS or conditional or direction not in {"yes","1","true","-1","no","0","false"}:
            permission = "unknown"
        for i, (a,b) in enumerate(zip(ids,ids[1:])):
            geom = LineString([all_nodes[a],all_nodes[b]])
            if not boundary.covers(geom) or geom.length < .05:
                continue
            mid = geom.interpolate(.5, normalized=True)
            names = [(branch.ground.distance(mid), name) for name, group in branches.items()
                     for branch in group if branch.key == key or branch.key == "north arc"]
            distance, name = min(names, default=(99,"Internal road"))
            if distance > 2.5:
                name = attrs.get("name","Internal road")
            elif name.isdecimal():
                name = f"Lane {name}"
            identifier = f"{key}:{i}"
            road_features.append(feature(geom, id=identifier, name=name, highway=highway, access=permission))
            if highway not in MOTOR_ROADS:
                continue
            if geom.intersection(obstacles).length > .6:
                permission_segment = "denied"
            else:
                permission_segment = permission
            graph_nodes[a], graph_nodes[b] = geographic(all_nodes[a]), geographic(all_nodes[b])
            edges.append(dict(id=identifier, way=key, a=a, b=b, length=round(geom.length,3), name=name,
                              access=permission_segment, ab=direction!="-1", ba=direction not in {"yes","1","true"}))
    assert gate in graph_nodes and exit_node in graph_nodes
    blocked_ways = {member.get("ref") for rel in root.findall("relation") if tags(rel).get("type") == "restriction"
                    for member in rel.findall("member") if member.get("type") == "way"}
    # The Sterling internal extract has no relevant turn relations. A future
    # import overlapping one requires review rather than silently ignoring it.
    relevant_turns = blocked_ways & {edge["way"] for edge in edges}
    assert not relevant_turns, f"Import needs explicit turn review: {relevant_turns}"

    reachable = {gate}
    while True:
        size = len(reachable)
        for edge in edges:
            if edge["access"] in {"allowed","admitted"}:
                if edge["ab"] and edge["a"] in reachable:
                    reachable.add(edge["b"])
                if edge["ba"] and edge["b"] in reachable:
                    reachable.add(edge["a"])
        if size == len(reachable):
            break
    line_by_edge = {e["id"]: LineString([all_nodes[e["a"]],all_nodes[e["b"]]]) for e in edges}
    source_points = {f["properties"]["id"]:f for f in old_points}
    villas, candidates, selected_shapes = [], [], []
    accepted = {}
    for row in rows:
        villa = row["id"]
        display = footprints.get(villa) or plot_shapes.get(villa)
        geometry = local(display["geometry"]) if display else None
        candidate = source_points.get(villa)
        approach_id = None
        reason = ""
        if row["source_id_conflict"] == "True":
            reason = "Villa numbering on the layout needs confirmation."
        elif geometry is None:
            reason = "Villa position has not been confirmed."
        elif not candidate:
            reason = "No reviewed road approach is available."
        else:
            point = local(candidate["geometry"])
            branch_key = candidate["properties"]["osm_road_reference"]
            branch = next((b for b in branches[row["road"]] if b.key == branch_key), None)
            branch_ways = set(config["outer_north"]["ways"]) if branch_key == "north arc" else {branch_key}
            nearby = [(line_by_edge[e["id"]].distance(point),e) for e in edges
                      if e["access"] in {"admitted","allowed"} and
                      ((e["ab"] and e["a"] in reachable) or (e["ba"] and e["b"] in reachable))
                      and e["way"] in branch_ways]
            gap, edge = min(nearby, key=lambda item: item[0], default=(float("inf"),None))
            connector = geometry.representative_point().distance(point)
            expected_side = -1 if old_register[villa]["corridor_side"] == "Right" else 1
            same_side = branch is not None and measure(branch.ground, geometry.representative_point().coords[0])[1] * expected_side > 0
            if gap > 1.5 or connector > 32 or not same_side:
                reason = "The inherited approach does not fit the current road and villa geometry."
            else:
                segment = line_by_edge[edge["id"]]
                fraction = segment.project(point, normalized=True)
                position = segment.interpolate(fraction, normalized=True)
                approach_id = villa
                accepted[villa] = position
                candidates.append(feature(position, id=villa, edge=edge["id"], fraction=round(fraction,7),
                                          status="provisional", source="Checked for road continuity, distance and road side against current geometry",
                                          geometryOffsetM=round(connector,1)))
        if display:
            selected_shapes.append(dict(type="Feature", geometry=display["geometry"], properties=dict(
                id=villa, category=row["category"], kind="footprint" if villa in footprints else "estimate",
                provider=row["provider"] or "Sterling schematic and OSM roads")))
        villas.append(dict(id=villa, category=row["category"], road=row["road"], approach=approach_id,
                           reason=reason, geometry=row["status"], provider=row["provider"]))

    if not baseline_approaches_only:
        labeling = {} if without_numbering_inferences else reviewed_numbering(
            old_register, read(RESEARCH / "topology-review" / "numbering-inferences.json"))
        shapes = {f["properties"]["id"]:local(f["geometry"]) for f in selected_shapes}
        eligible_edges = [e for e in edges if e["access"] in {"admitted","allowed"}
                          and ((e["ab"] and e["a"] in reachable) or (e["ba"] and e["b"] in reachable))]
        recovered = {}
        road_lines = [line for line, _ in roads]
        for record in villas:
            villa = record["id"]
            if record["approach"] or villa not in shapes:
                continue
            if old_register[villa]["source_id_conflict"] == "True" and villa not in labeling:
                continue
            result, reason = recover_approach(villa, shapes[villa], villa in footprints,
                old_register, branches, accepted | recovered, line_by_edge, eligible_edges, shapes,
                lake.union(clubhouse), boundary, road_lines)
            if not result:
                print(f"{villa}: {reason}")
                continue
            edge, position, offset, station = result
            fraction = line_by_edge[edge].project(position, normalized=True)
            record.update(approach=villa, reason="")
            recovered[villa] = position
            provenance = {"numbering": labeling[villa]} if villa in labeling else {}
            candidates.append(feature(position, id=villa, edge=edge, fraction=round(fraction,7),
                                      status="provisional", geometryOffsetM=round(offset,1),
                                      source="Current villa geometry projected onto schematic-assigned road; checked against road side, neighbours and admitted graph",
                                      **provenance))
            print(f"{villa}: recovered on {edge} at branch station {station:.2f} m")

    labels = [feature(Point(project([pixel],"Affine")[0]), label=name)
              for name,pixel in ANNOTATIONS.items()]
    landmarks = [feature(lake, label="SVG Lake", kind="lake"),
                 feature(clubhouse,label="Clubhouse",kind="building",provisional=True)]
    landmarks += [feature(Point(project([pixel],"Affine")[0]),label=name,kind="schematic",provisional=True)
                  for name,pixel in config["facilities"]]
    barriers = [feature(Point(all_nodes[item["osm_node"]]),label=f"{item['candidate_role']} barrier",
                        role=item["candidate_role"].lower(),physicalGate="main-gate",provisional=True)
                for item in entrance["barriers"]]
    out.mkdir(parents=True,exist_ok=True)
    west,south,east,north = boundary.bounds
    sw, ne = geographic((west,south)), geographic((east,north))
    write(out,"community.json",dict(schemaVersion=1,id=SLUG,name="Sterling Villa Grande",
          locality="Bengaluru", entranceNode=gate, exitNode=exit_node, bounds=[sw,ne], villas=villas,
          routingProfile="Admitted visitor · motor vehicle", physicalEntrances=1,
          provenance=dict(osmSnapshotSha256=sha256(snapshot.read_bytes()).hexdigest(),
                          footprintExperiment="Overture-first with OSM fallback", fieldVerifiedEntrances=0,
                          sourceDate="2026-12-11"), signage=[]))
    write(out,"network.json",dict(nodes=graph_nodes,edges=edges))
    write(out,"approaches.geojson",collection(candidates))
    write(out,"verified-arrivals.geojson",collection([]))
    write(out,"footprints.geojson",collection([f for f in selected_shapes if f["properties"]["kind"]=="footprint"]))
    write(out,"plots.geojson",collection([f for f in selected_shapes if f["properties"]["kind"]=="estimate"]))
    write(out,"map.geojson",collection([feature(boundary,kind="boundary"),*road_features,*labels,*landmarks,*barriers]))
    print(f"{len(villas)} villas, {len(edges)} road segments, {len(reachable)} reachable nodes, {len(candidates)} provisional approaches")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("snapshot",type=Path)
    parser.add_argument("--out",type=Path,default=ROOT/"public"/"communities"/SLUG)
    parser.add_argument("--baseline-approaches-only", action="store_true",
                        help="Reproduce the historical export using inherited candidates only.")
    parser.add_argument("--without-numbering-inferences", action="store_true",
                        help="Reproduce the 238-route bundle before the topology review.")
    args = parser.parse_args()
    main(args.snapshot,args.out,baseline_approaches_only=args.baseline_approaches_only,
         without_numbering_inferences=args.without_numbering_inferences)
