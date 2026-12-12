"""Road-relative interpolation and ordered matching, in local metric coordinates."""
from dataclasses import dataclass

import numpy as np
from shapely.geometry import LineString, Point
from shapely import affinity


def vector(line, measure):
    start = line.interpolate(max(0, measure - 0.7))
    end = line.interpolate(min(line.length, measure + 0.7))
    delta = np.array(end.coords[0]) - np.array(start.coords[0])
    return delta / np.linalg.norm(delta)


def measure(line, point):
    station = line.project(Point(point))
    origin = np.array(line.interpolate(station).coords[0])
    tangent = vector(line, station)
    delta = np.array(point) - origin
    if station < 1e-6 or station > line.length - 1e-6:
        station += np.dot(delta, tangent)
    return station, float(np.dot(delta, [-tangent[1], tangent[0]]))


@dataclass
class Branch:
    name: str
    key: str
    pixels: LineString
    ground: LineString
    source_stations: np.ndarray
    ground_stations: np.ndarray
    lateral_scale: float

    @classmethod
    def create(cls, name, key, pixels, ground, regional, scale):
        pixel_line = LineString(pixels)
        distances = np.array([pixel_line.project(Point(p)) for p in pixels])
        stations = np.array([ground.project(Point(p)) for p in regional(pixels)])
        stations[0], stations[-1] = 0, ground.length
        # A projected bend becomes an interior control only when comfortably
        # within the ordered interval and reasonably close to normalized chainage.
        keep = [0]
        for i in range(1, len(stations) - 1):
            expected = distances[i] / distances[-1] * ground.length
            if stations[keep[-1]] + 2 < stations[i] < ground.length - 2 and abs(stations[i] - expected) < 16:
                keep.append(i)
        keep.append(len(stations)-1)
        return cls(name, key, pixel_line, ground, distances[keep], stations[keep], scale)

    def locate(self, point):
        source_s, side = measure(self.pixels, point)
        s = float(np.interp(source_s, self.source_stations, self.ground_stations))
        if source_s < 0:
            s = source_s * self.lateral_scale
        if source_s > self.pixels.length:
            s = self.ground.length + (source_s - self.pixels.length) * self.lateral_scale
        origin = np.array(self.ground.interpolate(max(0, min(s, self.ground.length))).coords[0])
        tangent = vector(self.ground, max(0, min(s, self.ground.length)))
        estimated = origin + tangent * (s - min(max(s, 0), self.ground.length))
        # Source image y increases downward, so side reverses in local XY.
        estimated -= np.array([-tangent[1], tangent[0]]) * side * self.lateral_scale
        return estimated, s, side


def transform_plot(plot, pixel_centre, branch):
    centre, station, side = branch.locate(pixel_centre)
    source_s = branch.pixels.project(Point(pixel_centre))
    source_tangent = vector(branch.pixels, source_s)
    ground_tangent = vector(branch.ground, max(0, min(station, branch.ground.length)))
    src = np.stack([source_tangent, [-source_tangent[1], source_tangent[0]]])
    dst = np.stack([ground_tangent, [ground_tangent[1], -ground_tangent[0]]])
    stretch = np.diag([branch.ground.length / branch.pixels.length, branch.lateral_scale])
    matrix = src.T @ stretch @ dst
    xoff, yoff = centre - np.array(pixel_centre) @ matrix
    return affinity.affine_transform(plot, [matrix[0,0], matrix[1,0], matrix[0,1], matrix[1,1], xoff, yoff])


def clip_plot(plot, road_space, acceptable_area, core):
    trimmed = plot.intersection(acceptable_area).difference(road_space)
    pieces = [trimmed] if trimmed.geom_type == "Polygon" else [
        piece for piece in getattr(trimmed, "geoms", ()) if piece.geom_type == "Polygon"]
    if not pieces:
        return None
    chosen = max(pieces, key=lambda piece: (piece.covers(core), piece.area))
    return chosen if chosen.area >= 0.45 * plot.area else None


def sequence_match(left, right, pair_cost, skip_left=9, skip_right=0):
    """Dynamic programming with deletions and insertions; return ordered index pairs."""
    cost = np.zeros((len(left) + 1, len(right) + 1))
    action = np.zeros_like(cost, dtype=np.int8)
    for i in range(len(left) + 1):
        for j in range(len(right) + 1):
            if i == j == 0:
                continue
            values = [float("inf")] * 3
            if i and j:
                values[0] = cost[i-1, j-1] + pair_cost(i-1, j-1)
            if i:
                values[1] = cost[i-1, j] + skip_left
            if j:
                values[2] = cost[i, j-1] + skip_right
            action[i, j] = min(range(3), key=values.__getitem__)
            cost[i, j] = values[action[i, j]]
    i, j = len(left), len(right)
    result = []
    while i or j:
        choice = action[i, j]
        if choice == 0:
            result.append((i-1, j-1))
        i -= choice != 2
        j -= choice != 1
    return result[::-1]
