"""Evaluate and review constrained villa-specific destinations at mapped road ends."""
import argparse
import csv
import json
from pathlib import Path
import sys

from shapely.geometry import LineString, Point, shape
from shapely.ops import nearest_points, transform

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent / "destination-estimation"))
from estimate import investigate, read, statistics, write, xy

REVIEW = {
    "C21": ("Lane 12 entrance", "Lane 12 near C21", ["C22", "C23"]),
    "C123": ("Northern end of Lane 08", "Lane 08 near C123", ["C122", "B51", "B52"]),
    "C124": ("Western Main drive junction", "Main drive near C124", ["C1", "C124 footprint"]),
}

def local(geometry):
    def convert(xs, ys):
        return tuple(zip(*(xy(coord) for coord in zip(xs,ys))))
    return transform(convert,shape(geometry))


def main(snapshot, original, before, out=None):
    prior, held, context = investigate(snapshot,original)
    register, branch_for, edge_at, _, _ = context
    bundle = read(before/"approaches.geojson")
    points = {f["properties"]["id"]:f for f in bundle["features"]}
    network = read(before/"network.json")
    edges = {e["id"]:e for e in network["edges"]}
    lines = {id:LineString([xy(network["nodes"][e[k]]) for k in ("a","b")]) for id,e in edges.items()}
    geometry = {f["properties"]["id"]:local(f["geometry"]) for name in ("plots","footprints")
                for f in read(before/(name+".geojson"))["features"]}

    checks = []
    for row in held:
        villa = row["id"]
        branch = branch_for(register[villa])
        ref = Point(xy(points[villa]["geometry"]["coordinates"]))
        if row["method"] != "extrapolation":
            continue
        reference = branch.ground.project(ref)
        station = row["predicted"]
        endpoint = 0 if station < branch.ground.length/2 else branch.ground.length
        bracket = branch.ground.interpolate(endpoint)
        graph_edge = edge_at(branch,bracket)
        if graph_edge is None:
            continue
        graph_node=min((edges[graph_edge][k] for k in ("a","b")),
                       key=lambda k:bracket.distance(Point(xy(network["nodes"][k]))))
        if bracket.distance(Point(xy(network["nodes"][graph_node])))>0.15:
            continue
        degree=sum(graph_node in (e["a"],e["b"]) and e["access"] in {"allowed","admitted"} for e in edges.values())
        foot = geometry.get(villa)
        footprint_projects_here = bool(foot and branch.ground.project(foot.representative_point())==endpoint)
        checks.append(dict(villa=villa, degree=degree, predicted_m=station, endpoint_m=round(endpoint,3),
                           reference_m=round(reference,3), outside=row["outside"],
                           geometry_projects_to_endpoint=footprint_projects_here,
                           station_error_m=round(abs(reference-endpoint),3),
                           geographic_error_m=round(ref.distance(bracket),3)))
    metrics={}
    for name, group in [
        ("all_extrapolation_endpoint_probes",checks),
        ("out_of_section", [r for r in checks if r["outside"]]),
        ("connected_junctions",[r for r in checks if r["degree"]>=3]),
        ("geometry_projects_to_endpoint",[r for r in checks if r["geometry_projects_to_endpoint"]]),
    ]:
        if group:
            metrics[name]=dict(count=len(group),along=statistics([r["station_error_m"] for r in group]),
                               geographic=statistics([r["geographic_error_m"] for r in group]))
    report={}
    for id,(anchor_name,label,anchors) in REVIEW.items():
        f=points[id]
        old=f["properties"]
        assert old["status"]=="road-level"
        fraction=old["fraction"]
        assert fraction in (0,1)
        e=edges[old["edge"]]
        node=e["a"] if fraction==0 else e["b"]
        b=branch_for(register[id])
        point=Point(xy(network["nodes"][node]))
        assert point.distance(b.ground)<0.15
        assert e["access"] in {"allowed","admitted"}
        end=0 if fraction==0 else b.ground.length
        estimate=prior["proposals"][id]
        fitted={k:v["station"] for k,v in estimate["fits"].items()}
        if id=="C123":
            from estimate import fit, measure
            anchors_for_pair=[]
            for key in ["C122","B51"]:
                v=register[key]
                source=measure(b.pixels,(float(v["source_pixel_x"]),float(v["source_pixel_y"])))[0]
                anchors_for_pair.append((key,source,b.ground.project(Point(xy(points[key]["geometry"]["coordinates"])))))
            fitted["C122–B51"]=round(fit(estimate["source_station_px"],anchors_for_pair)[2],3)
        incident=[e for e in edges.values() if node in (e["a"],e["b"]) and e["access"] in {"allowed","admitted"}]
        footprint=geometry[id]
        centre=footprint.representative_point()
        candidates=[]
        for candidate in incident:
            segment=lines[candidate["id"]]
            q=nearest_points(segment,centre)[0]
            outline=nearest_points(segment,footprint)[0]
            candidates.append(dict(edge=candidate["id"],road=candidate["name"],point_gap_m=round(q.distance(centre),3),
                                   outline_gap_m=round(outline.distance(footprint),3),
                                   point_snap_from_node_m=round(q.distance(point),3),
                                   outline_snap_from_node_m=round(outline.distance(point),3)))
        assigned=next(x for x in candidates if x["edge"]==e["id"])
        assert assigned["point_snap_from_node_m"]==0
        assert assigned["outline_snap_from_node_m"]==0
        # Review confirms the cell and the assigned arm. Use the constrained projection
        # only if both the current geometry and the branch model support this mapped end.
        assert any(abs(end-s)>0 and (s<0 if fraction==0 else s>b.ground.length)
                   for s in fitted.values())
        report[id]=dict(node=node,endpoint_station_m=round(end,3),previous_estimates_m=fitted,
                        station_adjustments_m={k:round(end-s,3) for k,s in fitted.items()},
                        distance_from_prior_pin_m=0,candidates=candidates)
        old.update(status="approximate",label=label,endpointLabel=anchor_name,anchors=anchors,
                   source="Villa-specific roadside estimate constrained to the assigned mapped road end. "
                          "Schematic cell, neighbouring villas and incident-road projections reviewed. "
                          "Actual entrance and stopping point require field confirmation.")
    write(HERE,"results.json",dict(validation=metrics,villas=report))
    with (HERE/"withheld-endpoints.csv").open("w") as handle:
        writer=csv.DictWriter(handle,fieldnames=checks[0].keys(),lineterminator="\n")
        writer.writeheader()
        writer.writerows(checks)
    if out:
        write(out,"approaches.geojson",bundle)
    print(json.dumps(dict(validation=metrics,villas=report),indent=2))


if __name__=="__main__":
    parser=argparse.ArgumentParser(description=__doc__)
    for name in ("snapshot","original","before"):
        parser.add_argument(name,type=Path)
    parser.add_argument("--out",type=Path)
    main(**vars(parser.parse_args()))
