"""Evaluate display-only location markers without changing the routing package."""
import argparse
import csv
import json
from itertools import combinations
from pathlib import Path
import sys

from shapely.geometry import Point, Polygon
from shapely.ops import unary_union

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent/"approach-recovery"))
from exhibit import ROOT, PRIOR, local, prepare, extract, pixel_shapes, transform_plot, read
from geometry import measure
from prepare_sterling import feature


def parts(g):
    return [part for part in getattr(g,"geoms",[g]) if part.geom_type=="Polygon" and not part.is_empty]


def main(snapshot,bundle,out):
    _, _, _, boundary, _, _, _, road_space, branches, project = prepare(snapshot,read(PRIOR/"sterling.json"))
    image=ROOT/"data/sterling.png"
    source=extract(image)
    pixels=pixel_shapes(image,source)
    cells={v["id"]:v for v in source}
    rows={v["id"]:v for v in csv.DictReader((PRIOR/"villas.csv").read_text().splitlines())}
    existing={f["properties"]["id"]:local(f["geometry"]) for name in ("footprints","plots")
              for f in read(bundle/(name+".geojson"))["features"]}
    approaches={f["properties"]["id"]:local(f["geometry"]) for f in read(bundle/"approaches.geojson")["features"]}
    clear=boundary.difference(road_space.union(unary_union(list(existing.values()))))
    review=read(HERE/"review.json")
    report={"baseline_polygon_checks": {
        "overlapping_pairs_above_0_05_m2": sum(a.intersection(b).area>.05 for a,b in combinations(existing.values(),2)),
        "polygons_overlapping_mapped_road_or_landmark_buffer_above_0_05_m2":
            sum(g.intersection(road_space).area>.05 for g in existing.values()),
    }}
    markers=[]
    for id, r in review.items():
        assert id not in existing
        cell,row=cells[id],rows[id]
        branch=next(b for b in branches[row["road"]] if b.key==row["road_branch"])
        pixel=(cell["image_x"],cell["image_y"])
        models={name:Polygon(project(list(pixels[id].exterior.coords),name)) for name in ("Affine","Regional")}
        models["Road-relative"]=transform_plot(pixels[id],pixel,branch)
        reviewed=models[r["models"][0]]
        for name in r["models"][1:]:
            reviewed=reviewed.intersection(models[name])
        remaining=reviewed.intersection(clear)
        target=max(parts(remaining),key=lambda part:part.area).representative_point()
        station,side=measure(branch.ground,target.coords[0])
        lower,upper=sorted(branch.ground.project(approaches[anchor]) for anchor in r["anchors"])
        assert lower < station < upper and (side<0)==(row["corridor_side"]=="Right")
        assert boundary.covers(target) and not road_space.intersects(target)
        assert not any(g.intersects(target) for g in existing.values())
        centreline=branch.ground.interpolate(station)
        other_side=Point(2*centreline.x-target.x,2*centreline.y-target.y)
        separate=target.distance(approaches[id])
        assert separate > 0
        markers.append(feature(target,id=id,category=cell["category"],kind="estimated-location",
                               confidence="approximate",source=r["evidence"],models=r["models"],anchors=r["anchors"],
                               sourcePixel=list(pixel),roadsideSeparationM=round(separate,2)))
        all_models=models["Affine"].intersection(models["Regional"]).intersection(models["Road-relative"])
        report[id]=dict(
            station_m=round(station,2),side_offset_m=round(side,2),roadside_separation_m=round(separate,2),
            anchor_station_interval_m=[round(lower,2),round(upper,2)],
            reflected_point_inside_perimeter=boundary.covers(other_side),
            reflected_point_supported_by_models=[name for name,g in models.items() if g.covers(other_side)],
            road_buffer_clearance_m=round(target.distance(road_space),2),
            perimeter_clearance_m=round(target.distance(boundary.boundary),2),
            nearest_villa_outline=dict(zip(("id","distance_m"),min(
                ((key,round(target.distance(g),2)) for key,g in existing.items()),key=lambda record:record[1]))),
            reviewed_models=r["models"],reviewed_clear_consensus_area_m2=round(remaining.area,2),
            all_models_clear_consensus_area_m2=round(all_models.intersection(clear).area,2),
            polygons={name:dict(area_m2=round(g.area,2),road_or_landmark_buffer_overlap_m2=round(g.intersection(road_space).area,2),
                                separate_clear_pieces_m2=sorted(round(c.area,2) for c in parts(g.intersection(clear))),
                                villa_overlaps_m2={key:round(g.intersection(other).area,2) for key,other in existing.items()
                                                   if g.intersection(other).area>.05})
                      for name,g in models.items()})
    (out/"villa-locations.geojson").write_text(json.dumps(dict(type="FeatureCollection",features=markers),
                                                         ensure_ascii=False,separators=(",",":"))+"\n")
    (HERE/"measurements.json").write_text(json.dumps(report,indent=2)+"\n")
    print(json.dumps(report,indent=2))


if __name__=="__main__":
    parser=argparse.ArgumentParser(description=__doc__)
    for name in ("snapshot","bundle","out"):
        parser.add_argument(name,type=Path)
    main(**vars(parser.parse_args()))
