"""Audit mapped geometry and test graph connectivity, without assuming visitor access."""
import argparse
from collections import Counter, defaultdict
from hashlib import sha256
from math import cos, radians, dist
from pathlib import Path
from xml.etree import ElementTree as ET

import networkx as nx
from shapely.geometry import LineString, Point, Polygon

BOUNDARY = "121107487"
LON0, LAT0 = 77.757, 13.013


def tags(element):
    return {tag.get("k"): tag.get("v") for tag in element.findall("tag")}


def refs(way):
    return [nd.get("ref") for nd in way.findall("nd")]


def local_xy(node):
    return ((float(node.get("lon")) - LON0) * 111_320 * cos(radians(LAT0)),
            (float(node.get("lat")) - LAT0) * 110_630)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("snapshot", type=Path)
    parser.add_argument("--svg", type=Path, default=Path("research/sterling-osm.svg"))
    parser.add_argument("--route", nargs=2, metavar=("START_NODE", "END_NODE"))
    args = parser.parse_args()
    snapshot = args.snapshot.read_bytes()
    root = ET.fromstring(snapshot)
    nodes = {n.get("id"): n for n in root.findall("node")}
    ways = {w.get("id"): w for w in root.findall("way")}
    xy = {key: local_xy(node) for key, node in nodes.items()}
    boundary = Polygon([xy[key] for key in refs(ways[BOUNDARY])])
    assert boundary.is_valid
    search_area = boundary.buffer(55)
    graph = nx.DiGraph()
    roads = defaultdict(list)
    buildings, water, gates = [], [], []
    mapped = Counter()
    road_tags = Counter()
    road_dates = Counter()
    adjacent_road_dates = Counter()
    road_m = 0
    for key, way in ways.items():
        node_ids = refs(way)
        if len(node_ids) < 2 or any(n not in xy for n in node_ids):
            continue
        line = LineString([xy[n] for n in node_ids])
        if not search_area.intersects(line):
            continue
        t = tags(way)
        if "highway" in t:
            kind = t["highway"]
            inside_m = boundary.intersection(line).length
            roads[kind].append(line)
            if not inside_m:
                adjacent_road_dates[way.get("timestamp")[:4]] += 1
            if inside_m:
                mapped[f"highway={kind}"] += 1
                road_m += inside_m
                road_tags.update(f"{k}={t[k]}" for k in ("access", "motor_vehicle", "foot", "oneway") if k in t)
                road_dates[way.get("timestamp")[:4]] += 1
            if kind in {"service", "residential", "unclassified", "living_street", "tertiary"}:
                one_way = t.get("oneway", "yes" if t.get("junction") == "roundabout" else "no")
                for a, b in zip(node_ids, node_ids[1:]):
                    if not boundary.covers(LineString([xy[a], xy[b]])):
                        continue
                    cost = dist(xy[a], xy[b])
                    if one_way != "-1":
                        graph.add_edge(a, b, weight=cost)
                    if one_way not in {"yes", "1", "true"}:
                        graph.add_edge(b, a, weight=cost)
        membership_point = (Polygon(line).representative_point()
                            if line.is_ring else line.interpolate(0.5, normalized=True))
        if boundary.covers(membership_point):
            if "building" in t and line.is_ring:
                buildings.append(line)
            if t.get("natural") == "water" and line.is_ring:
                water.append(line)
                print("Water", key, "center", Polygon(line).centroid.coords[:])
            for k in ("addr:housenumber", "entrance", "barrier"):
                if k in t:
                    mapped[f"way:{k}"] += 1
    for key, node in nodes.items():
        p = Point(xy[key])
        t = tags(node)
        if search_area.covers(p) and t.get("barrier") in {"gate", "lift_gate"}:
            gates.append((key, p))
            print("Barrier", key, node.get("lon"), node.get("lat"),
                  t.get("access"), "inside", boundary.covers(p), "in graph", key in graph)
        if boundary.covers(p):
            for k in ("addr:housenumber", "entrance", "barrier"):
                if k in t:
                    mapped[f"node:{k}"] += 1
    print("SHA-256", sha256(snapshot).hexdigest())
    print("Snapshot elements", dict(Counter(el.tag for el in root)))
    print("Boundary", BOUNDARY, ways[BOUNDARY].get("timestamp"),
          "centroid local metres", boundary.centroid.coords[:], "hectares", round(boundary.area / 10000, 2))
    print("Mapped", dict(sorted(mapped.items())), "building rings", len(buildings),
          "highway metres inside", round(road_m), "road tags", dict(road_tags))
    print("OSM highway edit years inside", sorted(road_dates.items()),
          "outside (within 55m search)", sorted(adjacent_road_dates.items()))
    print("Directed graph nodes", len(graph), "edges", graph.number_of_edges(),
          "weak components", sorted(map(len, nx.weakly_connected_components(graph)), reverse=True))
    for gate, _ in gates:
        if gate in graph:
            print("Nodes reachable from barrier", gate, len(nx.descendants(graph, gate)) + 1)
    route = []
    if args.route:
        start, end = args.route
        route = nx.shortest_path(graph, start, end, weight="weight")
        print("Route metres", round(nx.path_weight(graph, route, "weight"), 1), "nodes", route)

    xmin, ymin, xmax, ymax = search_area.bounds
    def points(line):
        return " ".join(f"{x-xmin:.1f},{ymax-y:.1f}" for x, y in line.coords)

    height, width = ymax - ymin, xmax - xmin
    parts = [f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 -45 {width:.1f} {height+95:.1f}" role="img" aria-label="Sterling OpenStreetMap coverage audit">',
             f'<rect x="0" y="-45" width="{width:.1f}" height="{height+95:.1f}" fill="#fcfbf8"/>',
             '<text x="10" y="-20" font-size="20" font-family="sans-serif">Sterling Villa Grande · OSM coverage audit</text>',
             f'<polygon points="{points(boundary.exterior)}" fill="#e6efde" stroke="#46764c" stroke-width="2"/>']
    for lines, color in [(buildings, "#d0bba8"), (water, "#9ad6e6")]:
        parts.extend(f'<polygon points="{points(line)}" fill="{color}"/>' for line in lines)
    for kind, lines in roads.items():
        color = "#7486aa" if kind in {"path", "footway", "steps"} else "#535861"
        parts.extend(f'<polyline points="{points(line)}" fill="none" stroke="{color}" stroke-width="2"/>' for line in lines)
    if route:
        line = LineString([xy[n] for n in route])
        parts.append(f'<polyline points="{points(line)}" fill="none" stroke="#aa2876" stroke-width="5"/>')
        for label, key in zip(("Start", "End"), (route[0], route[-1])):
            x, y = xy[key]
            parts.append(f'<text x="{x-xmin+6:.1f}" y="{ymax-y-6:.1f}" font-size="13" fill="#71134b">{label}</text>')
    main_gate_barriers = [p for key, p in gates if key in {"6753244888", "11171843916"}]
    for key, p in gates:
        color = "#d15136" if key in {"6753244888", "11171843916"} else "#857a72"
        parts.append(f'<circle cx="{p.x-xmin:.1f}" cy="{ymax-p.y:.1f}" r="3" fill="{color}"/>')
    if len(main_gate_barriers) == 2:
        first, second = main_gate_barriers
        x, y = (first.x + second.x) / 2 - xmin, ymax - (first.y + second.y) / 2
        parts.append(f'<circle cx="{x:.1f}" cy="{y:.1f}" r="9" fill="none" stroke="#b54832"/>')
        parts.append(f'<text x="{x-12:.1f}" y="{y+21:.1f}" text-anchor="end" font-size="12" fill="#963a25">One physical entrance</text>')
    parts.extend([f'<text x="10" y="{height+12:.1f}" font-size="12" font-family="sans-serif">Green boundary · grey roads · blue-grey paths · red paired barriers · purple test route</text>',
                  f'<a href="https://www.openstreetmap.org/copyright"><text x="10" y="{height+30:.1f}" font-size="12" font-family="sans-serif">© OpenStreetMap contributors · ODbL 1.0 · North up</text></a>',
                  "</svg>"])
    args.svg.write_text("\n".join(parts), encoding="utf-8")


if __name__ == "__main__":
    main()
