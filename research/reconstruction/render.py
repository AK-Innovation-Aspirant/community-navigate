"""Build zoomable SVG exhibits and a self-contained geographic review page."""
from base64 import b64encode
from collections import Counter
from html import escape
from io import BytesIO
import json
from pathlib import Path

import numpy as np
from PIL import Image
from shapely.geometry import Point
from shapely.ops import nearest_points

from layout import COLORS

STATUS = {"Verified": "#117547", "Inferred": "#346f91", "Unmatched": "#6c7480", "Unresolved": "#9a4426"}
ATTRIBUTION = "© OpenStreetMap contributors · ODbL 1.0"


def render(result, image, out):
    from reconstruct import ANNOTATIONS

    left, bottom, right, top = result["boundary"].bounds
    left -= 42
    top += 50
    height, width = top - bottom + 38, right - left + 42

    def screen(x, y):
        return x - left, top - y

    def points(coords):
        return " ".join(f"{x:.2f},{y:.2f}" for x, y in (screen(*p) for p in coords))

    def polygon(geom, color, stroke):
        return (f'<polygon points="{points(geom.exterior.coords)}" fill="{color}" '
                f'stroke="{stroke}" stroke-width=".48"/>')

    def text(x, y, label, size=6, color="#242826", attrs=""):
        return (f'<text x="{x:.2f}" y="{y:.2f}" font-size="{size}" fill="{color}" '
                f'{attrs}>{escape(label)}</text>')

    source = Image.open(image).crop((0, 110, 806, 946))
    buffer = BytesIO()
    source.save(buffer, format="PNG")
    raster = b64encode(buffer.getvalue()).decode("ascii")
    a, b, origin = result["affine"]
    x, y = screen(*(origin + 110 * b))
    matrix = " ".join(f"{value:.7f}" for value in (a[0], -a[1], b[0], -b[1], x, y))
    overlay = (f'<image width="806" height="836" transform="matrix({matrix})" '
               f'href="data:image/png;base64,{raster}"/>')

    boundary = polygon(result["boundary"], "#ecf1e7", "#688374")
    lake = polygon(result["lake"], "#a4d5ed", "#5593b3")
    clubhouse = polygon(result["club"], "#ee9690", "#8e504a")
    footprints = "".join(polygon(p, "#e2e0da", "#aca69c") for p in result["footprints"].values())
    roads = "".join(
        f'<polyline points="{points(line.coords)}" fill="none" '
        f'stroke="{("#69766b" if kind in {"footway", "path"} else "#46575e")}" '
        f'stroke-width="{(0.9 if kind in {"footway", "path"} else 1.45)}"/>'
        for line, kind in result["roads"].values()
    )
    halo = 'paint-order="stroke" stroke="#fcfbf5" stroke-width="1.5" stroke-linejoin="round"'
    labels = []
    for road, pixel in ANNOTATIONS.items():
        corridors = result["corridors"]
        anchor = Point(result["transform"]([pixel], "Regional")[0])
        x, y = screen(*nearest_points(corridors[road], anchor)[0].coords[0])
        labels.append(text(x, y - 2, road, 6, "#24383d", halo + ' text-anchor="middle" font-weight="700"'))
    # The schematic prints 02 on both sides of the C98–C103 block.
    x, y = screen(*nearest_points(result["corridors"]["02"],
                                 Point(result["transform"]([(668, 596)], "Regional")[0]))[0].coords[0])
    labels.append(text(x+2, y-2, "02", 6, "#24383d", halo + ' font-weight="700"'))
    x, y = screen(*result["club"].centroid.coords[0])
    labels.append(text(x, y + 2, "Clubhouse¹", 6, "#633733", halo + ' text-anchor="middle"'))
    x, y = screen(*result["lake"].centroid.coords[0])
    labels.append(text(x, y + 2, "SVG Lake", 8, "#234f68", 'text-anchor="middle" font-weight="700"'))

    barriers = [screen(*p) for p in result["barriers"]]
    gate_x, gate_y = np.mean(barriers, axis=0)
    gate = "".join(f'<circle cx="{x:.2f}" cy="{y:.2f}" r="2" fill="#903d2d"/>' for x, y in barriers)
    gate += f'<circle cx="{gate_x:.2f}" cy="{gate_y:.2f}" r="9" fill="none" stroke="#903d2d" stroke-width=".9"/>'
    gate += text(gate_x - 8, gate_y + 16, "Main gate · one entrance", 7, "#793925", halo + ' text-anchor="end"')

    source_villas = []
    unplaced_villas = []
    matches = {False: [], True: []}
    for villa in result["villas"]:
        identifier = villa["id"]
        key = villa["osm_way"]
        x, y = screen(*(result["transform"]([(villa["image_x"], villa["image_y"])], "Affine")[0]))
        # These hollow dots are overlay-only source readings, never published as geographic matches.
        source_villas.append(f'<g data-villa="{identifier}"><circle cx="{x:.2f}" cy="{y:.2f}" r="4" fill="none" '
                             f'stroke="{STATUS[villa["status"]]}" stroke-width="1.3"/><title>{identifier} '
                             f'· schematic projection only · {villa["status"]}</title></g>')
        if not key:
            unplaced_villas.append(source_villas[-1])
            continue
        geom = result["footprints"][key]
        x, y = screen(*geom.representative_point().coords[0])
        for confidence in matches:
            color = "#a4c5d6" if confidence else COLORS[villa["category"]]
            matches[confidence].append(f'<g data-villa="{identifier}"><title>{identifier} · inferred · OSM way {key}'
                                       f'</title>{polygon(geom, color, STATUS["Inferred"])}'
                                       f'{text(x, y+1.6, identifier, 4.8, "#14212b", halo + chr(32) + "text-anchor=\"middle\"")}</g>')

    control = []
    for p, ground in zip(result["source"], result["target"]):
        x, y = screen(*ground)
        sx, sy = screen(*result["transform"]([p], "Affine")[0])
        control.append(f'<path d="M {sx:.2f} {sy:.2f} L {x:.2f} {y:.2f}" stroke="#a42338" stroke-width="1"/>'
                       f'<circle cx="{x:.2f}" cy="{y:.2f}" r="2" fill="#a42338"/>')

    def layer(name, content):
        return f'<g id="{name}" data-layer="{name}">{content}</g>'

    def frame(body, title, subtitle, extra_height=0, footer=""):
        return (f'<svg xmlns="http://www.w3.org/2000/svg" width="{round(width*3)}" '
                f'height="{round((height+extra_height+75)*3)}" '
                f'viewBox="0 -47 {width:.2f} {height+extra_height+75:.2f}" '
                f'role="img" aria-label="{escape(title)}" font-family="system-ui,sans-serif">'
                f'<rect y="-47" width="{width:.2f}" height="{height+extra_height+75:.2f}" fill="#fcfbf5"/>'
                + text(10, -28, title, 15, "#1c372f", 'font-weight="700"')
                + text(10, -12, subtitle, 6.6)
                + f'<defs><clipPath id="map-extent"><rect width="{width:.2f}" height="{height-12:.2f}"/></clipPath></defs>'
                + f'<g clip-path="url(#map-extent)">{body}</g>'
                + footer
                + f'<path d="M 18 {height-7:.2f} H 68" stroke="#293a40" stroke-width="1"/>'
                + text(18, height+3, "50 m (approx.)", 5.8)
                + text(width-29, 8, "↑ N", 8)
                + f'<a href="https://www.openstreetmap.org/copyright">{text(10, height+extra_height+18, ATTRIBUTION, 6)}</a>'
                + "</svg>")

    counts = Counter(v["status"] for v in result["villas"])

    def register(confidence):
        height_extra = 72
        body = text(10, height + 14, "All 246 identifiers · † no assigned footprint · ! unresolved", 7)
        for i, v in enumerate(result["villas"]):
            x = 10 + (i % 31) * (width - 15) / 31
            y = height + 23 + (i // 31) * 5.9
            mark = {"Inferred": "", "Unmatched": "†", "Unresolved": "!"}[v["status"]]
            color = STATUS[v["status"]] if confidence or not v["osm_way"] else "#203d37"
            body += text(x, y, v["id"] + mark, 4.6, color)
        return body, height_extra

    base = layer("perimeter", boundary) + layer("landmarks", lake + clubhouse)
    osm_title = "Sterling Villa Grande · OSM geography"
    (out / "osm-geography.svg").write_text(frame(base + layer("footprints", footprints) + layer("roads", roads)
        + layer("gate", gate), osm_title, "Existing OSM geometry · paired barriers at one physical entrance."))
    overlay_svg = frame(base + layer("footprints", footprints) + layer("schematic", overlay)
        .replace('id="schematic"', 'id="schematic" opacity=".64"')
        + layer("roads", roads) + layer("controls", "".join(control)) + layer("gate", gate),
        "Sterling Villa Grande · full-community alignment",
        "Full map panel under global affine transformation · OSM roads dark · control residuals red.")
    (out / "full-alignment.svg").write_text(overlay_svg)

    for confidence, filename in [(False, "geographic-reconstruction.svg"), (True, "confidence-map.svg")]:
        register_svg, extra = register(confidence)
        title = "Sterling Villa Grande · " + ("confidence map" if confidence else "geographic reconstruction")
        legend = (f"{counts['Verified']} verified villas · {counts['Inferred']} inferred (blue) · "
                  f"{counts['Unmatched']} unmatched (†) · {counts['Unresolved']} unresolved (!)"
                  if confidence else
                  "Villa types A teal · B gold · C blue · D violet · grey outlines unassigned")
        caption = (legend + " · ¹ clubhouse identification inferred. Source-only facilities in overlay.")
        body = base + layer("footprints", footprints) + layer("roads", roads)
        body += layer("villas", "".join(matches[confidence])) + layer("map-labels", "".join(labels))
        if confidence:
            body += layer("projected-unplaced", "".join(unplaced_villas))
            caption = legend + " · hollow dots are schematic projections only · ¹ inferred identification."
        body += layer("gate", gate)
        (out / filename).write_text(frame(body, title, caption, extra, register_svg))

    interactive = frame(base + layer("schematic", overlay).replace('id="schematic"', 'id="schematic" opacity=".55" style="display:none"')
        + layer("footprints", footprints).replace('id="footprints"', 'id="footprints" opacity=".6"')
        + layer("roads", roads) + layer("villas", "".join(matches[False]))
        + layer("map-labels", "".join(labels)) + layer("gate", gate)
        + layer("source-plots", "".join(source_villas)).replace('id="source-plots"', 'id="source-plots" style="display:none"')
        + layer("controls", "".join(control)).replace('id="controls"', 'id="controls" style="display:none"'),
        "Sterling Villa Grande · geographic review",
        "Villa fills use the original categories. Inferred OSM footprints require field confirmation.")
    html = Path(__file__).with_name("review-template.html")
    options = "".join(f'<option value="{v["id"]}">{v["road"]}</option>' for v in result["villas"])
    data = json.dumps(result["villas"], ensure_ascii=False).replace("<", "\\u003c")
    (out / "review.html").write_text(html.read_text().replace("{{MAP}}", interactive)
                                   .replace("{{OPTIONS}}", options).replace("{{DATA}}", data))
