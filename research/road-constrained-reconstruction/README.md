# Sterling road-constrained reconstruction

The reconstructed map places **241 of 246 villa identifiers** using the original category colours. It contains 158 inferred OSM footprint associations and 83 additional plot-only placements. A schematic-derived polygon is available under every inferred OSM match as a separate layer. Five identifiers have no reliable plot geometry. B63 and B83 have plotted source cells but remain an identity conflict. The historic [footprint-only baseline](../reconstruction/README.md) remains reproducible.

| Exhibit | Contents |
| --- | --- |
| [Full reconstruction](full-reconstruction.svg) | Colour-coded villa map with road names, one entrance, lake, clubhouse and source-only facility labels. |
| [Southern close-up](southern-close-up.svg) | Lanes 05–08 and nearby radial links at larger scale. Forty-three of 44 southern IDs have plots. |
| [Before and after](comparison.html) | Previous 112-footprint baseline and current map at the same geographic scale and orientation. |
| [Confidence and provenance](confidence-provenance.svg) | Solid outline for inferred identity on mapped OSM building geometry, dashed outline for approximate plot, red question mark for unplaced source projection. Stars flag ambiguous source identifiers. Rings flag A4, A8 and C123, where the estimated plot centres differ from the global affine by more than 12 m. |
| [Withheld-footprint validation](withheld-validation.svg) | Source-only predicted plots, withheld OSM references and positional residuals. |
| [Offline interactive reviewer](review.html) | Search 246 IDs and toggle independent plot, footprint, approach, validation, baseline and provider layers. |

## Data and validation

- [Villa register](villas.csv) records the 246 identifiers, source locations, road associations, same-side sequence, projected chainage, method and blockers. Left and right refer to the configured direction along each branch, independent of traffic direction. All 17 road labels have candidate geographic corridors. See [Sterling branch configuration](sterling.json).
- [Approximate plots](estimated-plots.geojson) are diagram-derived polygons aligned to roads. They have qualitative uncertainty and an offset from the global affine as a model discrepancy indicator, not an accuracy bound. Clipping enforces a nominal visual separation from mapped centre lines. That buffer is not a surveyed road width or parcel setback.
- [OSM matches](osm-footprint-matches.geojson) preserve existing building outlines, with provisional identifier associations. The previous 112 matches were compared after prediction. Ninety-five kept the same outline, two switched, 15 lacked enough evidence in the new pass, and 61 are newly proposed. Review A18 and B8 in particular.
- [Candidate approaches](candidate-approaches.geojson) are approximate chainages on mapped road centrelines. There are 233, all unverified. They are independent of whether a building outline exists and do not encode stopping safety, entrance side, visitor permission or navigation eligibility. Field-verified entrances total zero. [Single-entrance model](../reconstruction/entrance.json).
- [Evaluation](evaluation.txt) and [48 held-out comparisons](withheld-validation.csv) are against provisional prior OSM identities. Road-constrained centre predictions had 5.51 m median, 5.83 m RMS, 7.31 m p90 and 13.15 m maximum offset from building centroids. All 48 agree on side and there are zero same-side ordering inversions. 47 estimated plots intersect the withheld building, 38 contain its centroid, and median intersection covers 52% of each building's area. Building centres can sit off-centre in plots, and the previous matching method preferred easily identifiable structures, so these are neither survey errors nor a statistically representative estimate for the south.

The experiment isolates plot construction from building comparison. It builds a road correspondence using source junctions, endpoints, prior landmark controls and geographic centreline runs. It extracts simplified convex outlines from the source colour fills and transports the shapes using interpolated chainage, side and an oriented local basis. Visual road setbacks and pairwise clipping resolve overlaps and remove unsuitable shapes. A global affine fallback recovers two plots after independent road-side and geometry checks. OSM buildings enter only after this step, except the clubhouse used as an independent landmark.

The matcher groups candidates by corridor and side, uses sequence alignment with gaps, and scores proximity, chainage, footprint overlap and a small baseline penalty adjustment. It rejects weak and competing candidates, including matches for the B63/B83 conflict. The extra 61 matches are review candidates. None has an independent identity label in OSM. A common global affine is almost as accurate on held-out centroids and has a smaller worst-case error, so road-relative placement is justified mainly by ordering and the ability to constrain approximate geometry.

## Supplementary footprints

[Coverage output](supplementary-coverage.txt) and [site subset](supplementary-footprints.geojson) show actual detections on 2026-12-11. Coverage first filters by representative point within the audit's OSM perimeter. An additional detection has less than 20% of its area overlapping OSM footprints. A southern overlap means at least 20% of the detection's area intersects an estimated plot on lanes 05–08. Fragments, annexes and inaccurate detections can count as separate shapes. Detections are not villa counts.

- **Overture Maps Foundation**, buildings release 2026-11-18.0, ODbL 1.0. The returned Sterling polygons cite OSM and Google Open Buildings. This is a combined source, so its Google detections do not corroborate the Google dataset independently. [Release and download documentation](https://docs.overturemaps.org/getting-data/), [attribution and licences](https://docs.overturemaps.org/attribution/).
- **Google Research Open Buildings V3**, public S2 level-6 partition `3baf`, CC BY 4.0 used here. The model inference date is May 2023. Imagery dates may vary and scores measure detection confidence, not polygon or villa identity accuracy. [Dataset documentation](https://developers.google.com/earth-engine/datasets/catalog/GOOGLE_Research_open-buildings_v3_polygons), [public tile](https://storage.googleapis.com/open-buildings-data/v3/polygons_s2_level_6_gzip_no_header/3baf_buildings.csv.gz).
- **Microsoft Global ML Building Footprints** returned zero in the perimeter. A complete pass over 1,063,849 tile features found the nearest first vertex about 1.7 km away, supporting a local coverage gap in this release. India quadkey `123303312`, release index dated 2026-11-12. CDLA Permissive 2.0 under Microsoft's release terms. This is imagery-derived footprint geometry and its release date is distinct from the underlying capture date. [Microsoft release and licence](https://github.com/microsoft/GlobalMLBuildingFootprints), [release index](https://bfppub.blob.core.windows.net/%24web/2026-11-12/dataset-links.csv).
- **OpenBuildingMap** is an additional open candidate for simplified retrieval. It combines the same providers and is lower priority as independent evidence. Separate source provenance remains necessary. [OpenBuildingMap](https://www.openbuildingmap.org/).

## Reproduce

Use the [recorded OSM snapshot and named Conda environment](../README.md), which includes Pillow and SciPy. The published hash and original image are unchanged. Run from the repository root:

```sh
python -B research/road-constrained-reconstruction/run.py \
  /tmp/community-navigate-sterling-full.osm
```

The default reviewer includes the checked-in local site subset. To repeat acquisition, keep full downloads outside Git. Use the official Overture CLI, direct Open Buildings tile and Microsoft URL from the indicated release index. Inspect release versions and licences before refreshing any source.

```sh
overturemaps download --bbox=77.7553,13.0103,77.7604,13.0153 -f geojson --type=building \
  -o /tmp/sterling-overture.geojson
python -B research/road-constrained-reconstruction/supplementary.py \
  /tmp/community-navigate-sterling-full.osm --overture /tmp/sterling-overture.geojson \
  --google /tmp/sterling-google-buildings.csv.gz --microsoft /tmp/sterling-ms-complete.csv.gz
```

Rerun the renderer using the first command after changing the site subset. Raw input SHA-256 hashes from this run:

| Source file | SHA-256 |
| --- | --- |
| Overture CLI GeoJSON | `a50c878748a5dd31d5cab054fb5116dce34504f61a1e26caee283e7e1330d3c2` |
| Google gzip | `6d34787da55d3a395fd888c9d4bf5c98d891790b7aaab0a4bda5f87bef2da137` |
| Microsoft gzip | `79f81307599aba401f2fb6019a8c2c8e20aba3994cf4c58e5fa52c52baf1817a` |

The bulk imagery-derived downloads are kept outside the repo. OSM-derived data and exhibits include attribution under ODbL 1.0, with separately documented terms for the schematic and supplementary data. Scripts are MIT.

See the [software and data licences](../../DATA-LICENSE.md) for release attribution and the Sterling image permission.
