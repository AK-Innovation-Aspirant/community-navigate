"""Render fixed-extent before/after maps and original source crops for the audit."""
import argparse
from base64 import b64encode
import csv
from html import escape
from io import BytesIO
from pathlib import Path
import sys

from PIL import Image, ImageDraw

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
sys.path.insert(0, str(ROOT / "tools"))
from prepare_sterling import PRIOR, prepare, read
from geometry import transform_plot
from osm_audit import local_xy as osm_xy
from run import extract, pixel_shapes
from shapely.geometry import LineString, Point, Polygon, box, shape
from shapely.ops import transform
from xml.etree.ElementTree import Element

IDS = "A2 A3 A4 A7 A19 B9 B63 B67 B83 C21 C122 C123 C124 D1".split()
PALETTE = dict(A="#83c9b7", B="#f2c16d", C="#a5bcec", D="#c6a5ed")


def local(geometry):
    def convert(xs, ys):
        xy = [osm_xy(Element("node", lon=str(x), lat=str(y))) for x, y in zip(xs, ys)]
        return tuple(zip(*xy))
    return transform(convert, shape(geometry))


def elements(g):
    if hasattr(g, "geoms"):
        for piece in g.geoms:
            yield from elements(piece)
    elif not g.is_empty:
        yield g


def panel(centre, roads, villas, approaches, key, probe, alternates, road_level=False, location=None):
    radius = 43
    extents = box(centre.x-radius,centre.y-radius,centre.x+radius,centre.y+radius)
    xy = lambda x, y: (round((x-centre.x+radius)*4.4,2), round((centre.y+radius-y)*4.4,2))
    shapes = ['<svg viewBox="0 0 378.4 378.4" role="img" aria-label="Map close-up">']

    def draw(g, fill, stroke, width=1, dash=""):
        for item in elements(g.intersection(extents)):
            if item.geom_type == "Point":
                x, y = xy(item.x,item.y)
                shapes.append(f'<circle cx="{x}" cy="{y}" r="4.5" fill="{fill}" stroke="{stroke}" stroke-width="{width}"/>')
            if item.geom_type not in {"Polygon","LineString"}:
                continue
            rings = [item.exterior,*item.interiors] if item.geom_type=="Polygon" else [item]
            segments = []
            for ring in rings:
                pairs = [f"{x},{y}" for x,y in (xy(*coord) for coord in ring.coords)]
                segments.append("M"+" L".join(pairs)+(" Z" if item.geom_type=="Polygon" else ""))
            paths = " ".join(segments)
            shapes.append(f'<path d="{paths}" fill="{fill}" fill-rule="evenodd" stroke="{stroke}" stroke-width="{width}" stroke-dasharray="{dash}"/>')

    def label(point, text, color="#25423a", anchor="middle"):
        if extents.covers(point):
            x, y = xy(point.x,point.y)
            shapes.append(f'<text x="{x}" y="{y}" fill="{color}" text-anchor="{anchor}">{escape(text)}</text>')

    names = {}
    for g, name, access, kind in roads:
        if g.intersects(extents):
            display = g.intersection(extents)
            draw(g,"none","#bdc7bd" if access in {"allowed","admitted"} else "#989b90",5 if kind=="service" else 3,
                 "" if access in {"allowed","admitted"} else "4 4")
            if name not in names or display.length > names[name].length:
                names[name] = display
    for name,g in names.items():
        if name and name != "Internal road" and g.length > 8:
            label(g.interpolate(.5,normalized=True),name,"#52675e")
    for name,g,kind,category in villas:
        if g.intersects(extents):
            draw(g,PALETTE[category],"#25423a" if name==key else "#839286",2.8 if name==key else .8,
                 "4 3" if kind=="estimate" else "")
            label(g.representative_point(),name)
    if probe is not None:
        draw(probe,"none","#974e9d",2,"5 4")
        label(probe.representative_point(),key+" probe","#823d89")
    for candidate in alternates:
        draw(candidate,"none","#aa7731",1.3,"3 2")
    for name, point in approaches.items():
        if name!=key:
            draw(point,"#7d9688","#ffffff",1)
    if key in approaches:
        draw(approaches[key],"#963d6d" if road_level else "#2462b7","#ffffff",1.5)
    if location is not None:
        draw(location,PALETTE[key[0]],"#25423a",2)
        label(Point(location.x,location.y+2.5),key+" estimated")
    shapes.append('<path d="M 21 351 v 10 h 44 v -10" fill="none" stroke="#263c34"/><text x="43" y="347" text-anchor="middle">10 m</text></svg>')
    return "".join(shapes)


def main(snapshot, baseline, recovered, topology=False, destination=False, endpoint=False, visual=False, marker_review=False):
    _, _, _, _, _, _, _, _, branches, project = prepare(snapshot,read(PRIOR/"sterling.json"))
    villas = extract(ROOT/"data/sterling.png")
    original = {v["id"]:v for v in villas}
    pixels = pixel_shapes(ROOT/"data/sterling.png",villas)
    image = Image.open(ROOT/"data/sterling.png").convert("RGB")
    register = {v["id"]:v for v in csv.DictReader((PRIOR/"villas.csv").read_text().splitlines())}
    roads = [(local(f["geometry"]),p["name"],p["access"],p["highway"])
             for f in read(recovered/"map.geojson")["features"] if (p:=f["properties"]).get("highway")]
    geometry = [(p["id"],local(f["geometry"]),p["kind"],p["category"])
                for file in ["plots","footprints"] for f in read(recovered/(file+".geojson"))["features"] for p in [f["properties"]]]
    footprint_by_id = {name:g for name,g,_,_ in geometry}
    points = [{f["properties"]["id"]:local(f["geometry"]) for f in read(directory/"approaches.geojson")["features"]}
              for directory in [baseline,recovered]]
    alternatives = [local(f["geometry"]) for f in read(PRIOR/"supplementary-footprints.geojson")["features"]
                    if f["properties"].get("source_id") in {
                        "a0851bc3-33bc-4c14-9e43-62fc82d25b65","abec78b4-f0ed-4def-b8bf-9c059042ec4f",
                        "f19e18af-2421-400c-a68d-b53d54344312"}]
    cards = []
    ids = [name for name in IDS if name not in {"A2","A3","A7","B9","B67","D1"}] if topology else IDS
    if destination:
        ids=["A4","A19","C21","C122","C123","C124"]
    if endpoint:
        ids=["C21","C123","C124"]
    if visual:
        ids=["A19","C122"]
    if marker_review:
        ids=["C122"]
    locations={f["properties"]["id"]:local(f["geometry"]) for f in
               read(recovered/"villa-locations.geojson")["features"]} if visual or marker_review else {}
    prior_locations={f["properties"]["id"]:local(f["geometry"]) for f in
                     read(baseline/"villa-locations.geojson")["features"]} if marker_review else {}
    previous_fallback={f["properties"]["id"] for f in read(baseline/"approaches.geojson")["features"]
                       if f["properties"]["status"]=="road-level"}
    fallback={f["properties"]["id"] for f in read(recovered/"approaches.geojson")["features"]
              if f["properties"]["status"]=="road-level"}
    for name in ids:
        v, row = original[name],register[name]
        x,y = v["image_x"],v["image_y"]
        crop = image.crop((int(x)-60,int(y)-60,int(x)+60,int(y)+60)).resize((360,360),Image.Resampling.NEAREST)
        ImageDraw.Draw(crop).ellipse((155,155,205,205),outline="#17293d",width=4)
        content = BytesIO()
        crop.save(content,format="PNG",optimize=True)
        url = b64encode(content.getvalue()).decode()
        probe = None
        if name in footprint_by_id:
            centre = footprint_by_id[name].representative_point()
            if name in points[1]:
                centre = centre.union(points[1][name]).centroid
        else:
            branch = next(b for b in branches[row["road"]] if b.key==row["road_branch"])
            probe = transform_plot(pixels[name],(x,y),branch)
            centre = probe.representative_point()
            if name in points[1]:
                centre = centre.union(points[1][name]).centroid
        if name in locations:
            centre = locations[name].union(points[1][name]).centroid
        if marker_review:
            centre = centre.union(prior_locations[name]).centroid
            probe = None
        candidates = alternatives if name=="A19" else []
        diagnostics = []
        if topology and name in {"C21","C122","C123"}:
            group = ["C122","C123"] if name.startswith("C12") else [name]
            diagnostics = [Polygon(project(list(pixels[key].exterior.coords),method))
                           for key in group for method in ["Affine","Regional"]]
        if topology and name in {"A4","C124"}:
            branch = next(b for b in branches[row["road"]] if b.key==row["road_branch"])
            diagnostic = branch.ground.interpolate(branch.ground.project(centre))
            diagnostics = [LineString([centre,diagnostic])]
        maps = [panel(centre,roads,geometry,points[0],name,probe,[] if topology else candidates,name in previous_fallback,prior_locations.get(name)),
                panel(centre,roads,geometry,points[1],name,probe,candidates+diagnostics,name in fallback,locations.get(name))]
        outcome = "Provisional approach recovered" if name in points[1] else "Still unresolved"
        before = "238-route baseline" if topology else "Published baseline"
        after = "Topology review" if topology else "Local recovery"
        if destination:
            before,after="240-route baseline","Road-relative destination"
            outcome="Road-level directions only" if name in fallback else "Estimated villa roadside point"
        if endpoint:
            before,after="Road-only preview","Estimated villa roadside point"
            outcome="Mapped endpoint selected from the assigned road and villa evidence"
        if visual:
            before,after="Published map and roadside approach","Local map with estimated villa location"
            outcome="Labelled map point in addition to the same roadside approach"
        if marker_review:
            before,after="Published marker on the B51 side","Local marker on the schematic perimeter side"
            outcome="C122 south of C123 and across Lane 08 from B51 and B52"
        cards.append(f'<section id="{name}"><h2>{name} · {escape(row["road"])}</h2><p>{outcome}</p><div class="panels">'
                     f'<figure><figcaption>Original Sterling layout</figcaption><img src="data:image/png;base64,{url}" alt="Source layout centred on {name}"></figure>'
                     f'<figure><figcaption>{before}</figcaption>{maps[0]}</figure>'
                     f'<figure><figcaption>{after}</figcaption>{maps[1]}</figure></div></section>')
    links = " ".join(f'<a href="#{name}">{name}</a>' for name in ids)
    directory = HERE.parent/"topology-review" if topology else HERE
    legend = ("Amber marks rejected affine/regional probes, connector trials or competing footprints." if topology
              else "Amber outlines show selected competing A19 footprint evidence.")
    if destination:
        directory=HERE.parent/"destination-estimation"
        legend="Magenta marks a road-level junction or lane end with no villa entrance claim. Amber outlines show competing A19 footprint evidence."
    if endpoint:
        directory=HERE.parent/"endpoint-recovery"
        legend="The prior magenta preview and new blue roadside marker share the same mapped endpoint. No villa geometry or road was moved."
    if visual:
        directory=HERE.parent/"visual-completeness"
        legend="The larger colour-coded point is the estimated villa location. The blue navigation destination stays at its original road point."
    if marker_review:
        directory=HERE.parent/"visual-completeness"
        legend="The outlined blue point represents the estimated villa location. The solid blue point on Lane 08 is the unchanged roadside destination."
    filename="c122-comparison.html" if marker_review else "comparison.html"
    (directory/filename).write_text(f'''<!doctype html>
<html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Sterling route recovery comparisons</title><style>
body{{max-width:1220px;margin:auto;padding:18px;background:#f0eee3;color:#25423a;font:16px/1.5 system-ui}}
nav{{display:flex;flex-wrap:wrap;gap:12px}} section{{margin:34px 0;border-top:1px solid #bfc8bb}}
.panels{{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px}}
figure{{margin:0}} img,svg{{display:block;width:100%;border-radius:6px;background:#f9f8ef}}
svg text{{font:bold 10px system-ui;paint-order:stroke;stroke:#fbfaf2;stroke-width:3px;stroke-linejoin:round}}
@media(max-width:760px){{.panels{{grid-template-columns:1fr}}}}
</style><main><h1>Sterling route recovery comparisons</h1>
<p>Geographic panels use the same north-up extent for each villa. Blue marks its proposed road approach and green marks neighbouring approaches. Dashed outlines mark estimated plots. Purple outlines show diagnostic source projections for unplaced villas. {legend}</p>
<nav aria-label="Villas">{links}</nav>{''.join(cards)}
<p>Original Sterling layout published with permission. Roads © <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>. Buildings include <a href="https://docs.overturemaps.org/attribution/">Overture Maps Foundation</a>, OpenStreetMap and Google Open Buildings lineage. <a href="../../DATA-LICENSE.md">Data licences</a>.</p></main></html>
''',encoding="utf8")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    for name in ["snapshot","baseline","recovered"]:
        parser.add_argument(name,type=Path)
    parser.add_argument("--topology",action="store_true",help="Render the eight-villa topology follow-up.")
    parser.add_argument("--destination",action="store_true",help="Render the six road-relative destination cases.")
    parser.add_argument("--endpoint",action="store_true",help="Render the three endpoint-review cases.")
    parser.add_argument("--visual",action="store_true",help="Render before-and-after maps for A19 and C122.")
    parser.add_argument("--marker-review",action="store_true",help="Compare the published and corrected C122 locations.")
    main(**vars(parser.parse_args()))
