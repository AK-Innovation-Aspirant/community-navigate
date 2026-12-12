"""Render high-resolution geographic exhibits and a local interactive review map."""
from html import escape
import json
from pathlib import Path

import numpy as np
from shapely.geometry import LineString, shape
from shapely.ops import transform

from layout import COLORS
from reconstruct import ANNOTATIONS
from osm_audit import LON0, LAT0
from math import cos, radians

MATCH = "#365d70"
ESTIMATE = "#735831"
GAP = "#a64442"
PROVIDERS = {
    "overture": ("#6e43b1", "Overture Maps Foundation · ODbL 1.0", "https://docs.overturemaps.org/attribution/"),
    "microsoft": ("#177c60", "Microsoft Global ML Building Footprints · CDLA Permissive 2.0", "https://github.com/microsoft/GlobalMLBuildingFootprints"),
    "google": ("#aa3a75", "Google Research Open Buildings V3 · CC BY 4.0", "https://sites.research.google/open-buildings/"),
}


def render(out, config, villas, register, baseline, validation, buildings, project,
           boundary, lake, clubhouse, roads, nodes, *, view_only=False):
    # Similarity rotation for presentation only. It makes the common frontage
    # rows horizontal/vertical without distorting geographic geometry.
    start, end = project([(0,0),(1,0)], "Affine")
    east = (end-start)/np.linalg.norm(end-start)
    down = np.array([east[1],-east[0]])

    def screen(point):
        return np.array([np.dot(point,east),np.dot(point,down)])

    def points(coords):
        return " ".join(f"{x:.2f},{y:.2f}" for x, y in (screen(p) for p in coords))

    def polygon(geometry, fill, line, extra=""):
        if geometry.geom_type != "Polygon":
            return "".join(polygon(p, fill, line, extra) for p in geometry.geoms)
        rings = [geometry.exterior, *geometry.interiors]
        path = " ".join("M " + points(ring.coords) + " Z" for ring in rings)
        return (f'<path d="{path}" fill="{fill}" fill-rule="evenodd" '
                f'stroke="{line}" stroke-width=".55" {extra}/>')

    def polyline(geometry, ink, width, extra=""):
        if geometry.geom_type != "LineString":
            return "".join(polyline(part, ink, width, extra) for part in getattr(geometry,"geoms",()))
        return (f'<polyline points="{points(geometry.coords)}" fill="none" stroke="{ink}" '
                f'stroke-width="{width}" {extra}/>')

    def label(point, name, size, ink="#253a31", extra=""):
        x, y = point
        return f'<text x="{x:.2f}" y="{y:.2f}" fill="{ink}" font-size="{size}" {extra}>{escape(name)}</text>'

    def dot(point, ink, radius=2, extra=""):
        x,y = screen(point)
        return f'<circle cx="{x:.3f}" cy="{y:.3f}" r="{radius}" fill="{ink}" {extra}/>'

    def group(name, content, on=True):
        return f'<g id="{name}" style="display:{"" if on else "none"}">{content}</g>'

    def bounds(geometries, buffer):
        coordinates = np.array([screen(p) for geom in geometries for p in geom.exterior.coords])
        return *tuple(coordinates.min(axis=0)-buffer), *tuple(coordinates.max(axis=0)+buffer)

    full = bounds([boundary], 20)
    southern = bounds([v["plot"] for v in villas if v["road"] in config["south_lanes"] and "plot" in v], 20)
    northern = bounds([buildings[v["osm_reference"]] for v in validation], 20) if validation else full
    halo = 'text-anchor="middle" paint-order="stroke" stroke="#fffdf7" stroke-width="1.15" stroke-linejoin="round"'

    def map_view(body, box, title, subtitle, width_px=3000, key="", credit=None):
        x,y,right,bottom = box
        w,h = right-x,bottom-y
        height_px = round(width_px*(h+63)/w)
        north = screen((0,1))*11
        nx,ny = right-16,y+17
        content = (
            f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="{x:.2f} {y-30:.2f} {w:.2f} {h+63:.2f}" '
            f'width="{width_px}" height="{height_px}" role="img" aria-label="{escape(title)}" font-family="system-ui,sans-serif">'
            f'<defs><clipPath id="extent{key}"><rect x="{x:.2f}" y="{y:.2f}" width="{w:.2f}" height="{h:.2f}"/></clipPath></defs>'
            f'<rect x="{x:.2f}" y="{y-30:.2f}" width="{w:.2f}" height="{h+63:.2f}" fill="#fcfbf5"/>'
            + label((x+5,y-15),title, min(13,w/38),extra='font-weight="700"')
            + label((x+5,y-5),subtitle,min(6,w/99))
            + f'<g clip-path="url(#extent{key})">{body}</g>'
            + f'<path d="M {nx} {ny} l {north[0]} {north[1]} M {x+5} {bottom+6} h 50" fill="none" stroke="#253a31" stroke-width="1"/>'
            + label((nx+north[0],ny+north[1]-2),"N",6,extra='text-anchor="middle"')
            + label((x+5,bottom+13),"50 m (approx.)",5)
            + label((x+5,bottom+22), credit or "© OpenStreetMap contributors · ODbL 1.0 · Sterling community schematic",min(5,w/104))
            + "</svg>"
        )
        return content

    backdrop = polygon(boundary,"#edf2e4","#879382")
    road_lines = "".join(polyline(geom, "#536268", 1.25 if kind not in {"path","footway"} else 0.7)
                         for geom, kind in roads)
    osm_outlines = "".join(polygon(f,"none","#9c9e99") for f in buildings.values())
    features = polygon(lake,"#aed8ed","#7aa4b8")+polygon(clubhouse,"#f19a8f","#b87468")
    for geom, name in [(lake,"SVG Lake"),(clubhouse,"Clubhouse¹")]:
        features += label(screen(geom.centroid.coords[0]),name,8,extra=halo)
    for name, pixel in config["facilities"]:
        features += label(screen(project([pixel],"Affine")[0]),name+"¹",6,"#456b48",halo)
    barrier_positions = [nodes[key] for key in ("6753244888","11171843916")]
    gates = "".join(dot(p,"#ae4c40",2.5) for p in barrier_positions)
    centre = np.mean(barrier_positions,axis=0)
    gates += dot(centre,"none",8,'stroke="#ae4c40" stroke-width=".9"')
    x,y = screen(centre)
    gates += label((x-10,y+20),"Main gate · one entrance",6.7,GAP,halo.replace('middle','end'))

    names = list(ANNOTATIONS.items()) + [("02",(668,596))]
    road_labels = "".join(label(screen(project([pixel],"Affine")[0]),name,6.9,"#223c43",
                                halo+' font-weight="700"') for name,pixel in names)
    if view_only:
        return dict(screen=screen, polygon=polygon, label=label, dot=dot, group=group,
                    full=full, southern=southern, map_view=map_view, backdrop=backdrop,
                    roads=road_lines, landmarks=features+gates, road_labels=road_labels)

    estimated, all_plots, matches, prior, missing, approaches, pv, errors, uncertain = ([] for _ in range(9))
    tagged = {v["id"]:v for v in register}
    validation_by_id = {v["id"]:v for v in validation}
    for v in villas:
        identifier = v["id"]
        g = tagged[identifier]
        typ = COLORS[v["category"]]
        node = v.get("osm_way")
        caption = identifier + ("*" if g["source_id_conflict"] else "")

        def villa_feature(geom, ink, dashed=False):
            pixel = screen(geom.representative_point().coords[0])
            return (f'<g data-villa="{identifier}"><title>{escape(identifier+" · "+g["road"]+" · "+g["status"])}</title>'
                    + polygon(geom,typ,ink,'stroke-dasharray="1.2 0.8"' if dashed else "")
                    + label(pixel,caption,5.4,extra=halo+' dominant-baseline="middle"')
                    + "</g>")

        if "plot" in v:
            if g["plot_confidence"] == "Large model disagreement":
                uncertain.append(dot(v["plot"].representative_point().coords[0], "none", 7.2,
                                     'stroke="#a64442" stroke-width="1.2"'))
            all_plots.append(villa_feature(v["plot"],ESTIMATE,True))
            if not node:
                estimated.append(all_plots[-1])
        else:
            xy = project([(v["image_x"],v["image_y"])],"Affine")[0]
            px,py = screen(xy)
            missing.append(f'<g data-villa="{identifier}"><title>{escape(g["blocker"])}</title>'
                           + dot(xy,"none",3.9,'stroke="#a64442" stroke-width="1.1"')
                           + label((px,py-4),identifier+"?",5.4,GAP,halo)+"</g>")
        if node:
            matches.append(villa_feature(buildings[node],MATCH))
        old_id = baseline[identifier]["osm_way"]
        if old_id in buildings:
            prior.append(villa_feature(buildings[old_id],MATCH))
        if "arrival" in v:
            approaches.append(f'<g data-villa="{identifier}"><title>{identifier} tentative road-centre approach</title>'
                              + dot(v["arrival"].coords[0],"#104d63",1.1)+"</g>")
        if identifier in validation_by_id:
            target = buildings[validation_by_id[identifier]["osm_reference"]]
            if "plot" in v:
                pv.append(villa_feature(v["plot"],ESTIMATE,True))
            errors.append(polygon(target,"none","#492a81"))
            errors.append(polyline(LineString([v["position"], target.centroid.coords[0]]),"#573487",0.85))
            errors.append(dot(target.centroid.coords[0],"#573487",1.35))

    def joined(items):
        return "".join(items)

    base = backdrop+features+road_lines+gates
    current = base+osm_outlines+joined(estimated)+joined(matches)+joined(missing)+road_labels
    legend = "A teal · B gold · C blue · D violet · dashed estimated plots · solid inferred OSM footprints · ? unplaced"
    exports = {
        "full-reconstruction.svg": (current, full, "Sterling Villa Grande · road-constrained reconstruction",legend+" · * source ID conflict · ¹ inferred or schematic facility"),
        "southern-close-up.svg": (current, southern, "Southern Sterling · lanes 05–08","Dashed plots from schematic and road geometry · ? plot unresolved · * source ID conflict"),
        "previous-baseline.svg": (base+osm_outlines+joined(prior)+road_labels, full, "Previous footprint-only baseline","112 provisional labels · same geographic view as the road-constrained reconstruction"),
        "withheld-validation.svg": (base+joined(pv)+joined(errors)+road_labels, northern, "Northern lanes · withheld-footprint validation",
                                   "Category fills show predictions made without the buildings · purple outlines and dots show references · lines show residuals"),
    }
    provenance = base+osm_outlines+joined(estimated)+joined(matches)+joined(missing)+road_labels+joined(uncertain)
    exports["confidence-provenance.svg"] = (provenance, full, "Sterling Villa Grande · confidence and provenance",
                  "Solid outlines: inferred OSM identity · dashed: schematic plot · red ?: unplaced · ring: model disagreement · * ID conflict · 0 verified")
    for filename, (body,box,title,subtitle) in exports.items():
        (out/filename).write_text(map_view(body,box,title,subtitle)+"\n")

    side_by_side = ('<!doctype html><html lang="en"><meta charset="utf-8"><title>Reconstruction comparison</title>'
                    '<style>body{font:16px system-ui;margin:1rem;background:#fcfbf5} main{display:grid;grid-template-columns:1fr 1fr;gap:1rem}'
                    'img{width:100%}@media(max-width:720px){main{grid-template-columns:1fr}}</style>'
                    '<h1>Sterling reconstruction comparison</h1><main>'
                    '<img src="previous-baseline.svg" alt="Previous footprint-only reconstruction">'
                    '<img src="full-reconstruction.svg" alt="New road-constrained full reconstruction"></main></html>')
    (out/"comparison.html").write_text(side_by_side+"\n")

    layers = [("roads","OSM roads and paths",road_lines,True),
              ("landmarks","Lake, clubhouse, entrance and schematic facility labels",features+gates,True),
              ("osm","All OSM building outlines",osm_outlines,True),
              ("plots","Estimated plots without footprint matches",joined(estimated),True),
              ("all-estimated","Every schematic-derived plot (including matched villas)",joined(all_plots),False),
              ("matched","Provisional OSM footprint matches",joined(matches),True),
              ("unplaced","Unplaced source projections",joined(missing),True),
              ("baseline","Previous provisional footprint matches",joined(prior),False),
              ("approaches","Candidate road-centre approaches",joined(approaches),False),
              ("uncertain","Large model disagreement (more than 12 m from affine)",joined(uncertain),False),
              ("names","Road labels",road_labels,True),
              ("validation","Withheld reference geometry and residuals",joined(errors),False)]

    credits = []
    supplemental = out/"supplementary-footprints.geojson"
    if supplemental.exists():
        features_open = json.loads(supplemental.read_text())["features"]
        for source, (color, credit, url) in PROVIDERS.items():
            polys = []
            for item in features_open:
                if item["properties"]["dataset"] != source:
                    continue
                geom = transform(lambda lon,lat: ((np.array(lon)-LON0)*111_320*cos(radians(LAT0)),
                                                   (np.array(lat)-LAT0)*110_630), shape(item["geometry"]))
                polys.append(polygon(geom,"none",color))
            if polys:
                layers.append((source,f"{source.title()} detections · {len(polys)}",joined(polys),False))
                credits.append(f'<li><a href="{url}">{credit}</a></li>')

    map_svg = map_view(backdrop+"".join(group(k,body,on) for k,_,body,on in layers),full,
                       "Sterling Villa Grande · geographic review",legend)
    options = "".join(f'<option value="{v["id"]}">{escape(v["road"])}</option>' for v in villas)
    controls = "".join(f'<label><input type="checkbox" data-layer="{k}" {"checked" if on else ""}> {escape(name)}</label>'
                       for k,name,_,on in layers)
    template = Path(__file__).with_name("review-template.html").read_text()
    (out/"review.html").write_text(template.replace("{{MAP}}",map_svg).replace("{{OPTIONS}}",options)
        .replace("{{LAYERS}}",controls).replace("{{CREDITS}}","".join(credits)).replace("{{DATA}}",json.dumps(register,ensure_ascii=False).replace("<","\\u003c")))
