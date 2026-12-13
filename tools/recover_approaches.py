"""Provisional approach recovery on an independently assigned road corridor."""
from shapely.geometry import LineString

from geometry import measure


def spans_station(geometry, branch, station):
    polygons = geometry.geoms if geometry.geom_type == "MultiPolygon" else [geometry]
    for polygon in polygons:
        stations = [measure(branch.ground, xy)[0] for xy in polygon.exterior.coords]
        if min(stations) <= station <= max(stations):
            return True
    return False


def recover_approach(villa, geometry, is_footprint, register, branches, accepted, graph_lines,
                     eligible_edges, shapes, obstacles, boundary, roads):
    """Return a reachable edge and point, or the evidence that blocks recovery."""
    record = register[villa]
    road = record["road"]
    key = record["road_branch"]
    side = record["corridor_side"]
    branch = next((b for b in branches[road] if b.key == key), None)
    if branch is None or not side:
        return None, "No source road corridor or side"
    expected_side = -1 if side == "Right" else 1
    source_station = float(record["model_chainage_m"])
    centre = geometry.representative_point()
    station, lateral = measure(branch.ground, centre.coords[0])
    if lateral * expected_side <= 0:
        return None, "Current geometry is on the opposite road side"
    if not 0 <= station <= branch.ground.length:
        return None, "Current geometry projects outside the assigned road section"
    if not 0 <= source_station <= branch.ground.length:
        endpoint = 0 if source_station < 0 else branch.ground.length
        if not is_footprint or not spans_station(geometry, branch, endpoint):
            return None, "Source station lies outside the section without independent endpoint frontage"
    point = branch.ground.interpolate(station)
    # The corridor was selected from the schematic. An edge must also coincide
    # with the selected part of that corridor at the approach, not just its way.
    edges = []
    for edge in eligible_edges:
        overlap = graph_lines[edge["id"]].intersection(branch.ground)
        if overlap.length > 0:
            edges.append((overlap.distance(point), edge["id"]))
    edges.sort()
    if not edges or edges[0][0] > 1.5:
        return None, "No eligible connected road segment on the assigned section"
    edge = edges[0][1]
    snapped = graph_lines[edge].interpolate(graph_lines[edge].project(point))
    connector = LineString([centre, snapped])
    if connector.length > 32:
        return None, "Current geometry is more than 32 m from the approach"
    if not boundary.covers(connector) or connector.intersects(obstacles):
        return None, "Connector crosses the site boundary or landmark"
    if any(connector.intersects(other) for name, other in shapes.items() if name != villa):
        return None, "Connector crosses another villa"

    station = branch.ground.project(snapped)
    order = int(record["side_sequence"])
    anchors = sorted(
        (int(register[name]["side_sequence"]), branch.ground.project(position))
        for name, position in accepted.items()
        if register[name]["road"] == road and register[name]["road_branch"] == key
        and register[name]["corridor_side"] == side
    )
    lower = next((s for i, s in reversed(anchors) if i < order), None)
    upper = next((s for i, s in anchors if i > order), None)
    if (lower is None and upper is None) or (lower is not None and station <= lower) or (
        upper is not None and station >= upper
    ):
        return None, "Approach is unsupported by the same-side published villa order"

    # Intersection at the destination is allowed, including a shared graph node.
    endpoint = snapped.buffer(1e-6)  # Numerical tolerance for a shared road node.
    if any(not connector.intersection(line).difference(endpoint).is_empty for line in roads):
        return None, "Connector crosses a different road or runs along a road"
    return (edge, snapped, centre.distance(snapped), station), ""


def reviewed_numbering(register, review):
    """Validate reviewed source sequences before allowing a label-conflict recovery."""
    from collections import Counter

    printed_counts = Counter(row["source_label"] for row in register.values())
    results = {}
    for row in review["rows"]:
        inferred = row["inferred"]
        printed = row["printed"]
        if len(inferred) != len(printed) or len(set(inferred)) != len(inferred):
            raise ValueError("Numbering review must describe a one-to-one sequence")
        group = sorted(
            (int(item["side_sequence"]), key, item["source_label"])
            for key, item in register.items()
            if item["road"] == row["road"] and item["road_branch"] == row["roadBranch"]
            and item["corridor_side"] == row["side"]
        )
        first = row["firstSequence"]
        expected = list(zip(range(first, first + len(inferred)), inferred, printed))
        selected = [item for item in group if first <= item[0] < first + len(inferred)]
        if selected != expected:
            raise ValueError("Numbering review no longer agrees with the source row")
        inferred_counts = printed_counts.copy()
        inferred_counts.subtract(printed)
        inferred_counts.update(inferred)
        for key, source in zip(inferred, printed):
            if register[key]["source_id_conflict"] == "True":
                if printed_counts[source] < 2 or inferred_counts[source] != 1 or inferred_counts[key] != 1:
                    raise ValueError("Numbering review does not resolve a duplicated source identifier")
                results[key] = dict(status="inferred", printedLabel=source,
                                    evidence=review["evidence"])
    return results
