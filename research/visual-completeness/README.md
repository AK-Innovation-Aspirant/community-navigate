# Visual completeness for A19 and C122

The local bundle represents **246 villa identifiers** with **184 building polygons, 60 estimated plot polygons and two estimated villa-location markers**. All 246 navigation approaches and routes are unchanged. The markers are dashed, colour-coded villa badges. When selected, a short stem separates the badge from the villa-location dot and from the orange roadside destination. Both badges can be selected directly on the map. The currently selected villa's identifier also appears on polygon-backed villas when the camera zooms out to show the whole route.

[Initial release comparisons and source crops](comparison.html) · [C122 correction comparison](c122-comparison.html) · [Geometry measurements](measurements.json) · [Point provenance](../../public/communities/sterling-villa-grande/villa-locations.geojson)

## A19

The original schematic puts A19 between A20 and A18 on Inner radial, near the seam between the B23 and B24 row. The existing roadside anchors bracket stations 174.86–200.77 m on the exact road section. All three plot projections agree on the side, but the original 212–222 m² outlines overlap the footprint currently assigned to A18 by 81.74–97.05 m². Removing the footprint leaves substantially different outer boundaries across the models. The common clear remainder is only 44.32 m², about 21% of the smallest original projection. Publishing that remainder as a plot would imply a boundary chosen by the disputed footprint.

The representative point of that common remainder falls at station 194.31 m. It is 19.99 m from the lane centreline, **20.02 m from the roadside destination** and 2.51 m outside the A18 outline. This supports a map-location hint within the row. It does not resolve the A18/A19 footprint assignment or establish property boundaries. The smaller Google-lineage detection and alternative Overture roof remain competing evidence, as documented in the [topology review](../topology-review/README.md#a19--inner-radial).

## C122

[Original crop and before-and-after maps](c122-comparison.html)

The schematic shows C123 then C122 down the western perimeter, on the opposite side of the road corridor from B51 and B52. The earlier marker used the area where affine and regional projections agreed. Both fits share control points and both put C122 east of mapped Lane 08. The previous check read the inherited `corridor_side` column, which assigned the same side to C122, C123, B51 and B52. It checked consistency with that model output and missed the contradiction in the image. Reflecting the old marker straight across the road also put it outside the mapped perimeter.

The road-relative C122 projection straddles Lane 08. It intersects 57.37 m² of the road buffer and leaves 27.27 m² west of the road and 47.87 m² east. The west piece is inside the mapped perimeter and avoids the existing villa polygons. The correction searches only that schematic-consistent side and uses the point with the most clearance from the remaining area's edges. It publishes a point only. The whole parcel outline remains unresolved.

The old marker was **11.99 m east** of the Lane 08 centreline at station 21.86 m. The corrected marker moves **15.62 m** to a position **3.16 m west** of Lane 08 at station 18.07 m, between C123’s roadside point at station 0 and B51’s at 34.26 m. It lies south of the full existing C123 polygon, 1.16 m clear of the modelled road buffer and 8.26 m inside the perimeter. The representative points for B51 and B52 lie on the opposite side. The existing C123 polygon is also approximate and sits across the extended road line near the terminal. Its representative point is 0.80 m east of that line. We preserved it and used C123’s roadside point to constrain the north-to-south order. On-site verification should check both C-type frontages and the Lane 08 termination.

C122’s roadside destination is on the admitted, connected Lane 08 centreline at station 13.65 m. It stays in the C123–B51 station interval and is 5.43 m from the corrected display point. The old marker and the roadside destination came from different models. The side error affected the marker, and the existing destination remains a defensible approximate stopping point. No entrance, driveway or road crossing is inferred.

## Geometry and route checks

- The two points lie within the perimeter and outside every existing villa shape and the mapped road and landmark buffer. Each is inside its neighbouring roadside station bracket. For C122, the schematic side is enforced independently of the inherited corridor-side column.
- The 244 existing polygons are byte-identical. Using a 0.05 m² reporting threshold, 41 existing pairs already overlap and zero existing polygons intersect the experiment's road or landmark buffer above that threshold. This work adds no polygon, overlap or road encroachment.
- The existing network, access, destination coordinates and route results match the released bundle. New data is a separate optional `villa-locations.geojson` file. Communities using the same schema can enable it with `villaLocationMarkers`. Existing polygons supersede any coincident visual fallback for the same ID.

## Reproduce

Use the same Conda environment and documented OSM extract from the [endpoint review](../endpoint-recovery/README.md#reproduce). Run from the repository root.

```sh
before=$(mktemp -d)
out=$(mktemp -d)
git archive 438e7ac public/communities/sterling-villa-grande | tar -x -C "$before"
before="$before/public/communities/sterling-villa-grande"
cp "$before"/* "$out"/
python -B research/visual-completeness/reconstruct.py /tmp/community-navigate-endpoint.osm "$before" "$out"
python -B research/approach-recovery/exhibit.py /tmp/community-navigate-endpoint.osm "$before" "$out" --marker-review
node research/approach-recovery/audit.mjs "$before" public/communities/sterling-villa-grande
```

The source outline, OSM/Overture geometry and publisher credits remain covered by the [data licences](../../DATA-LICENSE.md). These are approximate map locations. Verify the A18/A19 doors, and the C122/C123 and B51 frontage cluster, before assigning physical building geometry.
