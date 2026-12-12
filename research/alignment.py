"""Test tentative image-to-OSM landmark matches using spatial holdouts."""
import argparse
from pathlib import Path
from xml.etree import ElementTree as ET

import numpy as np
from shapely.geometry import Polygon

from osm_audit import local_xy, refs

# Hand-read from the original 806 x 1280 image. North-row matches use
# the order of dead ends on the ground graph and need field confirmation.
LANES = [
    ("11", (161, 254), "7398254865"),
    ("12", (224, 249), "7097646042"),
    ("13", (291, 242), "7398254864"),
    ("14", (363, 236), "7097646051"),
    ("15", (436, 228), "7398254953"),
    ("16", (499, 222), "7398254952"),
    ("17", (563, 216), "7398254951"),
    ("18", (630, 209), "7398254950"),
]


def design(points, similarity):
    x, y = points.T
    zeros, ones = np.zeros(len(x)), np.ones(len(x))
    if similarity:
        return np.column_stack((x, y, ones, zeros, -y, x, zeros, ones)).reshape(-1, 2, 4)
    return np.column_stack((x, y, ones, zeros, zeros, zeros, zeros, zeros, zeros, x, y, ones)).reshape(-1, 2, 6)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("snapshot", type=Path)
    parser.add_argument("--svg", type=Path, default=Path("research/sterling-alignment.svg"))
    args = parser.parse_args()
    root = ET.parse(args.snapshot).getroot()
    xy = {node.get("id"): local_xy(node) for node in root.findall("node")}
    lake = root.find("way[@id='251483868']")
    gate = np.mean([xy["6753244888"], xy["11171843916"]], axis=0)
    landmarks = [("lake center", (362, 544), Polygon([xy[n] for n in refs(lake)]).centroid.coords[0]),
                 ("gate midpoint", (766, 532), gate)]
    landmarks.extend((f"lane {label}", pixel, xy[node]) for label, pixel, node in LANES)
    labels, image, ground = zip(*landmarks)
    image, ground = np.array(image), np.array(ground)
    predictions = []
    for name, fit, similarity in [("Similarity", [0, 1], True),
                                  ("Affine", [0, 1, 2, 9], False)]:
        matrix = design(image, similarity)
        coefficients, _, rank, _ = np.linalg.lstsq(matrix[fit].reshape(-1, matrix.shape[-1]),
                                                    ground[fit].ravel(), rcond=None)
        assert rank == len(coefficients)
        predicted = matrix @ coefficients
        predictions.append(predicted)
        errors = np.linalg.norm(predicted - ground, axis=1)
        holdout_errors = [e for i, e in enumerate(errors) if i not in fit]
        print(f"{name} · fit {[labels[i] for i in fit]} · "
              f"holdout RMS {np.sqrt(np.mean(np.square(holdout_errors))):.1f} m")
        for i, (label, error) in enumerate(zip(labels, errors)):
            print(f"  {label:<14} {'fit' if i in fit else 'holdout':<7} {error:5.1f} m")

    all_points = np.vstack([ground, *predictions])
    left, bottom = all_points.min(axis=0) - 38
    right, top = all_points.max(axis=0) + 38
    width, height = right - left, top - bottom
    parts = [
        f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 -30 {width:.1f} {height+68:.1f}">',
        f'<rect y="-30" width="{width:.1f}" height="{height+68:.1f}" fill="#fcfbf8"/>',
        '<g font-family="sans-serif" font-size="10">',
        '<text x="10" y="-12" font-size="15">Sterling · schematic landmark alignment</text>',
    ]
    for label, (east, north), predicted_similarity, predicted_affine in zip(labels, ground, *predictions):
        x, y = east - left, top - north
        for point, color in [(predicted_similarity, "#bb491f"), (predicted_affine, "#2665b4")]:
            px, py = point[0] - left, top - point[1]
            parts.append(f'<line x1="{x:.1f}" y1="{y:.1f}" x2="{px:.1f}" y2="{py:.1f}" stroke="{color}"/>')
            parts.append(f'<circle cx="{px:.1f}" cy="{py:.1f}" r="2.6" fill="none" stroke="{color}"/>')
        parts.append(f'<circle cx="{x:.1f}" cy="{y:.1f}" r="1.5" fill="#202124"/>')
        parts.append(f'<text x="{x-5:.1f}" y="{y-8:.1f}">{label}</text>')
    parts.extend([
        f'<text x="10" y="{height+8:.1f}">Black OSM landmarks · orange similarity · blue affine · north up</text>',
        f'<a href="https://www.openstreetmap.org/copyright"><text x="10" y="{height+24:.1f}">© OpenStreetMap contributors · ODbL 1.0</text></a>',
        '</g></svg>',
    ])
    args.svg.write_text("\n".join(parts), encoding="utf-8")


if __name__ == "__main__":
    main()
