"""Evaluate roadside chainage independently of villa outlines."""
import argparse
from collections import Counter
import csv
import json
from pathlib import Path
import sys

import numpy as np
from shapely.geometry import LineString, Point

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
sys.path.insert(0, str(ROOT / "tools"))
from prepare_sterling import PRIOR, feature, prepare, read, write
from geometry import measure
from osm_audit import local_xy
from xml.etree.ElementTree import Element

TARGETS = ["A4", "A19", "C21", "C122", "C123", "C124"]


def xy(coord):
    return local_xy(Element("node", lon=str(coord[0]), lat=str(coord[1])))


def fit(source, anchors):
    """Nearest bracketing anchors, or nearest outer pair for an endpoint test."""
    ordered = sorted(anchors, key=lambda item: item[1])
    left = [a for a in ordered if a[1] < source]
    right = [a for a in ordered if a[1] > source]
    if left and right:
        method, pair = "interpolation", (left[-1], right[0])
    elif len(left) >= 2:
        method, pair = "extrapolation", tuple(left[-2:])
    elif len(right) >= 2:
        method, pair = "extrapolation", tuple(right[:2])
    else:
        return None
    first, last = pair
    t = (source-first[1])/(last[1]-first[1])
    return method, pair, first[2]+t*(last[2]-first[2]), t


def statistics(values):
    values = np.asarray(values)
    return {key:round(float(val),3) for key, val in zip(
        ("median", "rms", "p90", "max"), (np.median(values), np.sqrt(np.mean(values**2)),
                                        np.percentile(values,90), np.max(values)))}


def investigate(snapshot, bundle):
    _, _, nodes, _, _, _, _, _, branches, _ = prepare(snapshot, read(PRIOR/"sterling.json"))
    register = {v["id"]:v for v in csv.DictReader((PRIOR/"villas.csv").read_text().splitlines())}
    manifest = read(bundle/"community.json")
    network = read(bundle/"network.json")
    known = {f["properties"]["id"]:f for f in read(bundle/"approaches.geojson")["features"]}
    edges = {e["id"]:e for e in network["edges"]}
    lines = {id:LineString([nodes[e["a"]],nodes[e["b"]]]) for id,e in edges.items()}
    reach = {manifest["entranceNode"]}
    while True:
        before = len(reach)
        for e in edges.values():
            if e["access"] not in {"admitted","allowed"}:
                continue
            if e["ab"] and e["a"] in reach:
                reach.add(e["b"])
            if e["ba"] and e["b"] in reach:
                reach.add(e["a"])
        if before == len(reach):
            break
    eligible = {id for id,e in edges.items() if e["access"] in {"admitted","allowed"} and
                ((e["ab"] and e["a"] in reach) or (e["ba"] and e["b"] in reach))}

    def branch_for(v):
        return next((b for b in branches[v["road"]] if b.key==v["road_branch"]),None)

    def position(v):
        b=branch_for(v)
        return measure(b.pixels,(float(v["source_pixel_x"]),float(v["source_pixel_y"])))[0]

    def edge_at(branch, point):
        # Only an edge on the configured section can receive a candidate.
        matches = sorted(id for id in eligible if lines[id].intersection(branch.ground).length>0
                         and lines[id].distance(point)<1e-6)
        return matches[0] if matches else None

    def anchors(v, opposite=False):
        b=branch_for(v)
        return [(key, position(row), b.ground.project(point)) for key,(row,point) in references.items()
                if key!=v["id"] and branch_for(row) is b and
                (opposite or row["corridor_side"]==v["corridor_side"])]

    references={}
    skipped={}
    for key,f in known.items():
        row=register[key]
        b=branch_for(row)
        point=Point(xy(f["geometry"]["coordinates"]))
        if b is None or point.distance(b.ground)>1.5:
            skipped[key]="published destination not on the recorded source section"
        else:
            references[key]=(row,point)
    comparisons=[]
    sensitivity=[]
    for id,(row,point) in references.items():
        b=branch_for(row)
        source=position(row)
        endpoint_pool=[("start",0,0),("end",b.pixels.length,b.ground.length)]
        for strategy,pool in [("both_sides",anchors(row,True)),("same_side_with_endpoints",anchors(row)+endpoint_pool)]:
            check=fit(source,pool)
            if check:
                predicted=check[2]
                sensitivity.append(dict(id=id,strategy=strategy,method=check[0],
                                        along_error=abs(b.ground.project(point)-predicted),
                                        outside=not 0<=predicted<=b.ground.length))
        result=fit(source,anchors(row))
        if not result:
            skipped[id]="fewer than two usable same-side anchors"
            continue
        method,pair,s,t=result
        ref=float(b.ground.project(point))
        outside=not 0<=s<=b.ground.length
        clamped=min(max(s,0),b.ground.length)
        proposed=b.ground.interpolate(clamped)
        nearer=[a[2] for a in pair if a[1]<position(row)]
        farther=[a[2] for a in pair if a[1]>position(row)]
        inversion=(any(s<=k for k in nearer) or any(s>=k for k in farther))
        predicted_edge=edge_at(b,proposed)
        reference_edge=known[id]["properties"]["edge"]
        road_mismatch=lines[reference_edge].intersection(b.ground).length<=0
        source_side=measure(b.pixels,(float(row["source_pixel_x"]),float(row["source_pixel_y"])))[1]
        side_mismatch=(source_side>0)!=(row["corridor_side"]=="Right")
        comparisons.append(dict(id=id,road=row["road"],side=row["corridor_side"],method=method,
                                anchors="/".join(a[0] for a in pair),predicted=round(s,3),reference=round(ref,3),
                                along_error=round(abs(ref-s),3),geographic_error=round(proposed.distance(point),3),
                                outside=outside,reachable=predicted_edge is not None,order_violation=inversion,
                                road_label_violation=road_mismatch,side_label_violation=side_mismatch))
    metrics={}
    for method in ["interpolation","extrapolation"]:
        rows=[r for r in comparisons if r["method"]==method]
        metrics[method]=dict(count=len(rows),along=statistics([r["along_error"] for r in rows]),
                             geographic=statistics([r["geographic_error"] for r in rows]),
                             outside=sum(r["outside"] for r in rows),order_violations=sum(r["order_violation"] for r in rows),
                             disconnected=sum(not r["reachable"] for r in rows),
                             incorrect_road=sum(r["road_label_violation"] for r in rows),
                             side_label_violations=sum(r["side_label_violation"] for r in rows))
    independent_ids={id for id,f in known.items() if f["properties"]["source"].startswith("Current villa geometry")}
    footprint_checks=[r for r in comparisons if r["id"] in independent_ids]
    metrics["later_geometry_based_references"]=dict(count=len(footprint_checks),
        along=statistics([r["along_error"] for r in footprint_checks]),
        geographic=statistics([r["geographic_error"] for r in footprint_checks]))
    for strategy in ["both_sides","same_side_with_endpoints"]:
        metrics[strategy]={}
        for method in ["interpolation","extrapolation"]:
            subset=[r for r in sensitivity if r["strategy"]==strategy and r["method"]==method]
            if subset:
                metrics[strategy][method]=dict(count=len(subset),
                    along=statistics([r["along_error"] for r in subset]),
                    outside=sum(r["outside"] for r in subset))

    proposals={}
    for id in TARGETS:
        v=register[id]
        b=branch_for(v)
        source=position(v)
        fits={}
        for label, pool in [("same_side",anchors(v)),("both_sides",anchors(v,True)),
                            ("same_side_with_endpoints",anchors(v)+[("section start",0,0),
                                                                  ("end of section",b.pixels.length,b.ground.length)])]:
            result=fit(source,pool)
            if result:
                method,pair,s,t=result
                fits[label]=dict(method=method,station=round(s,3),anchors=[a[0] for a in pair],
                                 anchor_stations=[round(a[2],3) for a in pair],fraction=round(t,3))
        if id=="A19":
            sensitivity=fit(source,[anchor for anchor in anchors(v) if anchor[0]!="A18"])
            fits["withhold_A18"]=dict(station=round(sensitivity[2],3),anchors=[a[0] for a in sensitivity[1]])
        proposals[id]=dict(road=v["road"],source_station_px=round(source,3),source_length_px=round(b.pixels.length,3),
                           road_length_m=round(b.ground.length,3),fits=fits,
                           local_experiment_station_m=float(v["model_chainage_m"]))
    return dict(metrics=metrics,skipped=skipped,proposals=proposals), comparisons, (register,branch_for,edge_at,lines,manifest)


def export_review(bundle, out, report, tools):
    register, branch_for, edge_at, lines, manifest = tools
    arrivals=read(bundle/"approaches.geojson")
    reviewed=read(HERE/"review.json")
    assert set(reviewed)==set(report["proposals"])
    for villa in manifest["villas"]:
        id=villa["id"]
        if id not in reviewed:
            continue
        assert villa["approach"] is None
        review=reviewed[id]
        proposal=report["proposals"][id]
        branch=branch_for(register[id])
        method=review["method"]
        if review["confidence"]=="approximate":
            estimate=proposal["fits"][method]
            station=estimate["station"]
            lower,upper=estimate["anchor_stations"]
            assert estimate["method"]=="interpolation" and lower<station<upper
            if method=="same_side_with_endpoints":
                alternate=proposal["fits"]["same_side"]
                assert 0<=alternate["station"]<=branch.ground.length
                assert edge_at(branch,branch.ground.interpolate(alternate["station"])) == edge_at(
                    branch,branch.ground.interpolate(station))
            evidence=dict(anchors=estimate["anchors"],anchorIntervalM=[lower,upper])
        else:
            assert method in {"start","end"}
            station=0 if method=="start" else branch.ground.length
            evidence=dict(anchors=[],anchorIntervalM=None)
        point=branch.ground.interpolate(station)
        edge=edge_at(branch,point)
        assert edge, f"{id} cannot reach the reviewed road point"
        fraction=round(lines[edge].project(point,normalized=True),7)
        properties=dict(id=id,edge=edge,fraction=fraction,status=review["confidence"],
                        source=review["evidence"],label=review["label"],**evidence)
        arrivals["features"].append(feature(point,**properties))
        proposal["reviewed_destination"]=dict(**properties,station_m=round(station,3))
        villa.update(approach=id,reason="")
    write(out,"community.json",manifest)
    write(out,"approaches.geojson",arrivals)


if __name__ == "__main__":
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("snapshot",type=Path)
    parser.add_argument("bundle",type=Path)
    parser.add_argument("--out",type=Path,help="Write two experimental bundle overlays into an existing directory.")
    args=parser.parse_args()
    report,rows,tools=investigate(args.snapshot,args.bundle)
    if args.out:
        export_review(args.bundle,args.out,report,tools)
    write(HERE,"estimates.json",report)
    with (HERE/"withheld.csv").open("w") as handle:
        csv_writer=csv.DictWriter(handle,fieldnames=rows[0].keys(),lineterminator="\n")
        csv_writer.writeheader()
        csv_writer.writerows(rows)
    print(json.dumps(report,indent=2))
