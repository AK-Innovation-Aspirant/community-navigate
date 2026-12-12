# Sterling Villa Grande geographic reconstruction

This research map covers the whole schematic and keeps its source positions, experimental associations and geographic shapes traceable.

| Exhibit | What to inspect |
| --- | --- |
| [Original layout](../../data/sterling.png) | Unmodified source. Shows the full community, facilities and road index. |
| [OSM geographic map](osm-geography.svg) | OSM roads, paths, perimeter, lake and footprint outlines. The grouped barrier symbols represent the single physical entrance. |
| [Whole-site alignment](full-alignment.svg) | Original map panel under a single affine transform. Roads and footprints are OSM. Red marks show geographic controls and their discrepancies. |
| [Colour-coded geographic reconstruction](geographic-reconstruction.svg) | Provisional villa IDs on OSM building shapes, the 17 road labels and identifiable landmarks. The villa register is below the map and includes unplaced IDs. |
| [Confidence map](confidence-map.svg) | Blue footprints are inferred. Grey and orange circles are projected source plots with unmatched and unresolved IDs respectively. Circles are visual review aids. |
| [Offline interactive reviewer](review.html) | Open directly in a browser. Search any of the 246 IDs, inspect match reasons, zoom and toggle the original overlay, OSM footprints, roads, labels, landmarks, controls and projected plots. |

The [villa register](villas.csv) contains 246 source positions, type, road, status and evidence. B63 and B83 are a source conflict. Two cells appear to print B83, and B63 is the provisional catalogue identifier for the lower cell based on sequence. Both rows remain unresolved. Longitude and latitude are blank for unplaced villas. The [GeoJSON](inferred-footprints.geojson) contains the 112 inferred **building footprints** with source OSM way identifiers. It is for review and does not contain villa entrances.

The [road crosswalk](road-crosswalk.csv) enumerates the 17 candidate correspondences and identifies likely topology differences. The [entrance record](entrance.json) models one owner-confirmed physical main gate with two OSM barriers on separate mapped one-way carriageways. Barrier roles follow digitized OSM direction. Validate day-to-day use before route publishing.

The [run summary](summary.txt) records match counts, alignment statistics by region, whole-region holdouts and same-side ordering checks. [Per-control residuals](errors.csv) compare to OSM, using approximate local metres. Their precision describes computations on the snapshot. It does not establish survey accuracy. Inference thresholds are research choices, not calibrated probabilities. See the [feasibility report](../../docs/technical-feasibility.md) for the proposed field workflow.

## Reproduce

Use the [OSM extract instructions and attribution](../README.md). The original snapshot hash is `f0c31fbceb454e76a468faf61e901ef219672f30ba5e70588745816fe95f17a9`. A later extract may change geometry and IDs. From the repo root, with the named `community-navigate` Conda environment active:

```sh
python -B research/reconstruction/reconstruct.py \
  /tmp/community-navigate-sterling-full.osm
```

The renderer writes the maps, registers and reviewer to this directory by default. Use `--out` for a separate output directory. The artifacts contain data from [OpenStreetMap contributors under ODbL 1.0](https://www.openstreetmap.org/copyright) and the owner-provided Sterling schematic. Its permission to include the image is recorded separately from OSM and the MIT experiment code.

See the [software and data licences](../../DATA-LICENSE.md) for release attribution and the Sterling image permission.
