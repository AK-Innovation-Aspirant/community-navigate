# Sterling geographic experiments

Run from the repo root with the named Conda environment described in the [setup guide](../docs/navigation-poc.md). The original input is [the Sterling layout](../data/sterling.png) (806 × 1280, SHA-256 `fa14c9bf573486dc483bdccc477b3289be9d0097094f814b45c6ebe1bee81dad`). The project owner provided permission to publish the image. See the report for scope and limitations.

The OpenStreetMap read-only API extract was retrieved on 2026-12-11. Its bounding box is west 77.754, south 13.0098, east 77.761, north 13.0158. The raw snapshot remains outside the repo because it contains contributor metadata and unrelated nearby features. Extracts are live, so reruns may differ from the recorded SHA-256 and output. The generated map, alignment graphic and OSM-derived experiment data are attributed to OpenStreetMap contributors under [ODbL 1.0](https://www.openstreetmap.org/copyright). The experiment code is MIT. [Software and data licences](../DATA-LICENSE.md).

```sh
conda activate community-navigate
curl -fsSL 'https://api.openstreetmap.org/api/0.6/map?bbox=77.754,13.0098,77.761,13.0158' \
  -o /tmp/community-navigate-sterling-full.osm
python -B research/layout_index.py
python -B research/osm_audit.py \
  /tmp/community-navigate-sterling-full.osm --route 6753244888 7398254865
python -B research/alignment.py \
  /tmp/community-navigate-sterling-full.osm
```

- [OSM map and sample route](sterling-osm.svg) and [coverage output](osm-results.txt). NetworkX uses directed edges between shared OSM nodes, honours the mapped one-way tags in the tested graph, and restricts segments to the mapped perimeter. It deliberately models connection geometry before visitor permissions, turn relations, gates, and actual usability are reviewed. The sample starts at a mapped lift gate and ends at a road node.
- [Landmark comparison](sterling-alignment.svg) and [fit errors](alignment-results.txt). Pixel locations and feature matches are visual interpretations. The fit compares approximate local metres and leaves out the intermediate northern road tips in the affine experiment. It is a correspondence test, with no independent surveyed controls or southern holdouts.

## Full-community follow-up

The owner confirmed a single physical entrance. The two interior OSM lift-gate nodes are likely inbound and outbound barriers at that entrance. The topology results above are reachability from each barrier, not from two community entrances. See the [full geographic reconstruction](reconstruction/README.md) for the updated entrance model, full-site overlay, villa status register and offline interactive reviewer.

## Road-constrained follow-up

The [road-constrained reconstruction](road-constrained-reconstruction/README.md) adds approximate plot geometry from the schematic even on streets with no OSM building outlines. It includes a blind northern validation, southern close-up, before-and-after maps and source-specific footprint evidence.

## Building provider comparison

The [provider comparison](provider-footprint-comparison/README.md) holds the road-constrained placement fixed while comparing OSM, Overture and direct Google Open Buildings. Its recommended map uses Overture building footprints, OSM road geometry and a conservative footprint and plot fallback.

## Rebuild the app data

The pipeline is [schematic reconstruction](reconstruction/README.md), [road-constrained plots and provider coverage](road-constrained-reconstruction/README.md), [provider comparison](provider-footprint-comparison/README.md), then the [application exporter](../tools/prepare_sterling.py). The comparison and exporter use the checked-in intermediate layers. Run the exporter against the recorded OSM extract to reproduce the app bundle without fetching new building data:

```sh
conda activate community-navigate
python -B tools/prepare_sterling.py /tmp/community-navigate-sterling-full.osm
```

The original OSM snapshot hash is `f0c31fbceb454e76a468faf61e901ef219672f30ba5e70588745816fe95f17a9`. For bit-for-bit research reproduction, retain the original snapshot and pinned upstream inputs outside Git. A fresh download can differ. The released community package and the reproducible experiment outputs remain available in the repository.

The [approach recovery experiment](approach-recovery/README.md) documents the local follow-up on 14 unrouted villas, with same-extent visual comparisons and a 246-villa routing audit.

The [schematic topology review](topology-review/README.md) investigates the eight remaining cases and documents the inferred B63 and B83 numbering and provisional routes.

The [road-relative destination study](destination-estimation/README.md) estimates the remaining roadside locations independently of footprint placement and distinguishes villa-specific estimates from directions to a lane end or junction.

The [endpoint review](endpoint-recovery/README.md) tests constrained, villa-specific destinations for C21, C123 and C124 and compares them against the earlier road-only previews.

The [visual completeness study](visual-completeness/README.md) compares polygon hypotheses for A19 and C122 and documents separate estimated map markers without changing the routes.
