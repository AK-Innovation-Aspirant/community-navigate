"""Provider comparisons using the baseline orientation, roads and category palette."""
from html import escape
import json

from compare import NAMES, ATTRIBUTION, PREVIOUS
from layout import COLORS
from render_next import render as base_render


def render(out, villas, catalogs, assignments, chosen, register, context):
    cfg,nodes,boundary,lake,club,roads,project = context
    view = base_render(out,cfg,villas,[],{},[],{},project,boundary,lake,club,roads,nodes,view_only=True)
    poly, text, screen, dot, frame = (view[k] for k in ("polygon","label","screen","dot","map_view"))
    backdrop = view["backdrop"]
    basemap = view["roads"] + view["landmarks"]
    dark = "#122119"
    halo = 'text-anchor="middle" paint-order="stroke" stroke="#fffefa" stroke-width="1.12" font-weight="750"'
    road_labels = view["road_labels"].replace('fill="#223c43"',f'fill="{dark}"').replace('font-weight="700"','font-weight="800"')
    labels = {r["id"]:r for r in register}
    by_id = {v["id"]:v for v in villas}
    ink = {"osm":"#1e6878","overture":"#57336b","google":"#a13d68"}
    credits = "OSM roads © OpenStreetMap contributors · ODbL 1.0"
    provider_layers = {}

    def feature(identifier, geom, provider, method=""):
        v = by_id[identifier]
        caption = identifier + ("*" if labels[identifier]["source_id_conflict"] else "")
        point = screen(geom.representative_point().coords[0])
        outline = ink[provider] if provider else "#886736"
        dash = 'stroke-dasharray="1.15 .75"' if not provider else ""
        return (f'<g data-villa="{identifier}"><title>{escape(identifier+" · "+v["road"]+" · "+method)}</title>'
                + poly(geom,COLORS[v["category"]],outline,dash)
                + text(point,caption,5.6,dark,halo+' dominant-baseline="middle"')
                + "</g>")

    for source, buildings in catalogs.items():
        outlines = "".join(poly(geom,"none","#a0a69f") for geom in buildings.values())
        matches = "".join(feature(v,buildings[key],source,NAMES[source]+" sequence association")
                          for v,key in assignments[source].items())
        provider_layers[source] = (outlines,matches)
        (out/f"{source}.svg").write_text(frame(backdrop+outlines+basemap+matches+road_labels,view["full"],
            f"Sterling Villa Grande · {NAMES[source]}",
            f"{len(assignments[source])} provisional villa associations · grey outlines show unmatched eligible buildings",
            credit=credits+" · "+ATTRIBUTION[source])+"\n")

    preferred, approximate, unplaced, provenance = [], [], [], []
    for v in villas:
        identifier = v["id"]
        if identifier in chosen:
            provider,key,method = chosen[identifier]
            geom = catalogs[provider][key]
            preferred.append(feature(identifier,geom,provider,NAMES[provider]+" · "+method))
            if method == "Unplaced-cell probe":
                provenance.append(dot(geom.representative_point().coords[0],"none",7.6,
                                      'stroke="#90531d" stroke-dasharray="1.3 1"'))
        elif "plot" in v:
            approximate.append(feature(identifier,v["plot"],None,"Estimated plot"))
        else:
            xy = project([(v["image_x"],v["image_y"])],"Affine")[0]
            x,y = screen(xy)
            unplaced.append(f'<g data-villa="{identifier}">'+dot(xy,"none",3.6,'stroke="#9d3f3b"')
                +text((x,y-4),identifier+"?",5.6,dark,halo)+"</g>")
    preferred, approximate, unplaced, provenance = map("".join,(preferred,approximate,unplaced,provenance))
    common = backdrop+basemap+preferred+approximate+unplaced+road_labels
    legend = "Original type colours · solid provisional building · dashed estimated plot · * label conflict · ? unplaced"
    for name, box, title, note, extra in [
        ("full-reconstruction",view["full"],"Sterling Villa Grande · Overture-first reconstruction",legend,""),
        ("southern-close-up",view["southern"],"Southern Sterling · lanes 05–08","Solid footprints and dashed estimated plots",""),
        ("confidence-provenance",view["full"],"Sterling Villa Grande · confidence and provenance",
         "Purple edge: Overture · teal edge: OSM fallback · dashed: estimated plot · ring: probe · ? unplaced",provenance)]:
        (out/f"{name}.svg").write_text(frame(common+extra,box,title,note,
            credit=credits+" · Overture Maps Foundation · ODbL 1.0")+"\n")

    layers = [("roads","OSM roads",view["roads"],True),
              ("landmarks","Gate and landmarks",view["landmarks"],True),
              ("names","Road labels",road_labels,True),
              ("preferred","Overture-first provisional footprints",preferred,True),
              ("plots","Estimated fallback plots",approximate,True),
              ("unplaced","Unplaced schematic projections",unplaced,True),
              ("probes","Unplaced-cell probe rings",provenance,False)]
    for source,(outlines,matches) in provider_layers.items():
        layers.extend([(source,NAMES[source]+" eligible outlines",outlines,False),
                       (source+"-matches",NAMES[source]+" sequence matches",matches,False)])
    groups = "".join(view["group"](key,body,on) for key,_,body,on in layers)
    options = "".join(f'<option value="{r["id"]}">{escape(r["road"])}</option>' for r in register)
    controls = "".join(f'<label><input type="checkbox" data-layer="{key}" {"checked" if on else ""}> {escape(name)}</label>'
                       for key,name,_,on in layers)
    template = (PREVIOUS/"review-template.html").read_text()
    template = template.replace("road-constrained review","provider comparison").replace(
        "Sterling geographic reconstruction review","Sterling footprint provider review")
    template = template.replace("record.blocker) parts.push(record.blocker);",
        "record.blocker && !record.provider) parts.push(record.blocker);\n  if (record.provider) parts.push(record.provider, record.method);\n"
        "  parts.push('Sequence candidates: ' + ['osm','overture','google'].filter(k => record[k+'_match']).join(', '));")
    template = template.replace("  parts.push(record.candidate_approach ? 'Candidate approach available for review' : 'No candidate approach');\n","")
    template = template.replace("record.osm_way ? 'matched' : record.plot_method ? 'plots' : 'unplaced'",
                                "record.provider ? 'preferred' : record.status === 'Estimated plot' ? 'plots' : 'unplaced'")
    svg = frame(backdrop+groups,view["full"],"Sterling Villa Grande · footprint provider review",legend,
                credit=credits+" · Overture Maps Foundation · Google Research Open Buildings")
    credit_links = ('<li><a href="https://www.openstreetmap.org/copyright">OpenStreetMap · ODbL 1.0</a></li>'
                    '<li><a href="https://docs.overturemaps.org/attribution/">Overture · ODbL 1.0</a></li>'
                    '<li><a href="https://sites.research.google/open-buildings/">Google Research Open Buildings V3 · CC BY 4.0</a></li>')
    values = {"MAP":svg,"OPTIONS":options,"LAYERS":controls,
              "CREDITS":credit_links,"DATA":json.dumps(register,ensure_ascii=False).replace("<","\\u003c")}
    for key,value in values.items():
        template = template.replace("{{"+key+"}}",value)
    (out/"review.html").write_text(template)
