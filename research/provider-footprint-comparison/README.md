# Sterling footprint provider comparison

**Recommendation.** Use Overture as the first building source, preserve OpenStreetMap roads and access tags, and fall back to non-conflicting OSM building geometry and then to the road-constrained plot. Keep direct Google Open Buildings as a review layer. Overture already includes Google-derived features, so agreement with direct Google is not independent evidence. No additional dataset was introduced.

## Maps and data

- Standalone sequence-match maps at the same scale and orientation: [OSM](osm.svg), [Overture](overture.svg), [filtered Google Open Buildings](google.svg).
- [Overture-first full reconstruction](full-reconstruction.svg), [southern close-up](southern-close-up.svg), [confidence and provenance](confidence-provenance.svg).
- [Offline interactive reviewer](review.html) with toggleable eligible footprint outlines and provider-specific matches.
- [Recommended villa register](preferred-villas.csv), [footprint GeoJSON](preferred-footprints.geojson), [totals](summary.json). All footprint identities remain provisional. Roads, the gate, plot estimates and candidate approaches are inherited from the previous experiment.

## Controlled comparison

Each run uses a common 246-villa register, road association, source geometry, road-relative placement, OSM snapshot and matcher thresholds. The only changes are which catalog is supplied and the stated Google input quality screen. The sequence matcher retains its road-side, chainage, distance, overlap, ambiguity and one-to-one constraints. All three controlled runs disable the historical OSM-only score bonus. This accounts for the 155 controlled OSM associations versus 158 in the previous experiment. The earlier baseline remains intact.

| Catalog | Site shapes | Eligible shapes | Sequence matches | Southern matches | Matched among prior 83 estimated-only villas |
| --- | ---: | ---: | ---: | ---: | ---: |
| OSM | 202 | 201 | 155 | 0 | 1 |
| Overture | 390 | 389 | 189 | 30 | 39 |
| Google Open Buildings | 666 | 388 | 167 | 28 | 51 |

The controlled catalog counts exclude the known clubhouse and overlapping detections of it. Of the villas matched by both Overture and OSM, 140 of 150 have at least 0.50 intersection-over-union. For direct Google and OSM, 18 of 114 do. These are agreement measures rather than accuracy measurements. [Machine-readable comparison](comparison.csv).

## Parts, conflicts and fallback

- Direct Google screening rejected 274 detections below 28 m² or 0.72 detection confidence, in addition to four clubhouse detections. The [sensitivity experiment](google-filter-sensitivity.csv) found 169 matches and 157 plots with competing shapes before these floors. The chosen screen retained 167 matches and reduced competing-shape plots to 98. Tightening to 40 m² and 0.80 retained only 121 matches. These are Sterling-specific research thresholds. Confidence is a provider detection score, not villa identity confidence.
- The [candidate audit](multiple-candidates.csv) finds at least two candidate surfaces each overlapping a plot by 25% of the candidate surface area at 42 OSM, 85 Overture and 98 Google plots. Many involve nearby nonoverlapping parts, including four Overture shapes around C115. C115 stays an estimated plot. B53 has three near parts in both Overture and Google, and the recommendation maps a single provisional outline. These parts could be annexes, split roofs, misregistration or structures in adjacent parcels. The experiment neither merges them nor assumes each is a separate villa.
- In the recommended map, use Overture first but reject a non-OSM shape below 28 m² as a potential fragment. This flagged 19 Overture candidates. Prefer an OSM fallback when competing outlines for the same villa lack source-record agreement or at least 0.50 IoU. Cross-villa candidates with an intersection of 35% of the smaller footprint are blocked. Preserve the [rejection log](preferred-conflicts.csv) and the estimates. Strong Overture candidates cover **27 of the 83 prior estimated-only villas** under this policy. Four villas with footprint associations in the previous map now use their estimated plots.
- The separate [unplaced-cell audit](unplaced-probes.csv) recovers A2, A3 and B9 provisionally. Each had a unique OSM-derived Overture outline, on the expected side, within the station and road-clearance limits, with respectively 59%, 77% and 63% of its area inside the affine source probe. These are allowed to bypass the failed plot-clipping gate after checking for collisions with accepted footprints. The new map uses the existing outline and leaves the failed estimated plot absent.
- A19 remains ambiguous. Its candidate geometries include a Google-derived Overture shape and an OSM-derived outline already competing with A18, with additional direct Google detections in the source probe. C122 has no candidate intersecting the source probe even in the unfiltered Google run and still has a lane 08 geometry conflict. Neither gains a footprint or arrival point in this experiment.

The recommended map has **184 provisional associations** (169 Overture and 15 OSM), **60 estimated plot fallbacks**, and **two unplaced villas**. In lanes 05–08, 23 have provisional footprints, 20 have plot fallbacks and C122 is unplaced. A footprint is not a parcel boundary, a verified entrance or a change to road access.

## Targeted fragment check

The [fragment audit](fragment-audit.csv) measures the 19 rejected Overture candidates against the estimated plots and available OSM references. Their median area was 19.57 m². Eleven had another candidate within 4 m that also intersected the villa plot. Six had a provisional OSM reference for the same villa, and none of those six intersected its reference. These may include neighbouring roofs, annexes or assignment errors. The evidence supports withholding them from the preferred map and does not establish which detections are parts of the same building.

## Reproduce

Use the same [OSM snapshot and local supplementary subset](../road-constrained-reconstruction/README.md), including the source and acquisition records. Overture buildings carry ODbL 1.0 attribution. Direct Google Open Buildings used here is attributed under CC BY 4.0.

```sh
python -B research/provider-footprint-comparison/compare.py \
  /tmp/community-navigate-sterling-full.osm
```

Use `--out` to write to a fresh directory. The old road-constrained renderer still accepts its original inputs. The new renderer reuses its orientation, scale, roads, map extent and palette and adds bold dark villa and road text.

See the [software and data licences](../../DATA-LICENSE.md) for release attribution and the Sterling image permission.
