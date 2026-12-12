"""Separate the source image's plot fills and associate visually read labels."""
from collections import defaultdict

import numpy as np
from PIL import Image
from scipy import ndimage

from layout_index import INDEX

COLORS = {"A": "#80c9b5", "B": "#f4c06c", "C": "#a2bbec", "D": "#c9a1f0"}
# 1-based component IDs in scan order, one component per identifier in numerical order.
# B63 is the southern of the two source cells printed B83 and is a sequence hypothesis.
COMPONENTS = {
    "A": [20,18,16,15,11,12,13,17,19,21,24,26,29,31,33,32,30,28,27,25,
          14,10,9,8,7,6,5,4,3,2,1,23,22],
    "B": [37,35,33,32,29,27,26,25,28,30,31,34,36,38,55,57,60,63,61,62,
          59,56,54,53,52,46,24,18,15,11,8,4,1,5,12,16,19,21,23,20,14,9,6,2,
          3,7,10,13,17,22,58,64,67,70,74,77,83,85,87,88,86,84,82,75,72,68,65,
          49,50,48,47,51,44,43,42,41,40,66,71,76,73,69,80,78,81,79,45,39],
    "C": [97,96,91,86,79,72,61,50,39,28,17,14,26,37,49,60,71,78,85,90,
          84,77,70,59,48,38,27,13,10,23,33,45,55,66,67,56,44,34,22,9,
          5,15,24,35,46,58,69,68,57,47,36,25,16,6,4,12,21,31,42,53,64,75,82,
          89,83,76,65,54,43,32,20,11,3,2,8,18,30,40,51,63,74,80,87,92,94,
          95,93,88,81,73,62,52,41,29,19,7,1,102,103,105,106,104,101,
          120,116,113,111,119,122,124,123,121,112,109,115,118,117,114,110,
          99,100,108,107,98],
    "D": [1],
}


def extract(image):
    pixels = np.asarray(Image.open(image).convert("RGB"), dtype=float)
    roads = defaultdict(list)
    for road, intervals in INDEX.items():
        for interval in intervals.split():
            first, _, last = interval.partition("-")
            for number in range(int(first[1:]), int((last or first)[1:]) + 1):
                roads[f"{first[0]}{number}"].append(road)
    result = []
    for (kind, color), tolerance in zip(COLORS.items(), (37, 45, 35, 32)):
        rgb = {"A": (127,198,180), "B": (244,190,100), "C": (160,184,229), "D": (200,161,240)}[kind]
        mask = np.square(pixels - rgb).sum(axis=2) < tolerance**2
        mask[:195] = mask[915:] = False
        mask[:, 675:] = False
        labels, _ = ndimage.label(mask)
        counts = np.bincount(labels.ravel())
        components = np.flatnonzero((counts >= 115) & (counts <= 1250))
        indices = COMPONENTS[kind]
        assert sorted(indices) == list(range(1, len(components) + 1)), (kind, len(components))
        centers = ndimage.center_of_mass(mask, labels, components)
        for number, index in enumerate(indices, start=1):
            y, x = centers[index - 1]
            identifier = f"{kind}{number}"
            assert len(roads[identifier]) == 1
            result.append(dict(id=identifier, category=kind, image_x=round(x, 2), image_y=round(y, 2),
                               source_label="B83" if identifier == "B63" else identifier,
                               road=roads[identifier][0]))
    assert len(result) == len(roads) == 246
    return result
