# Visual completeness for A19 and C122

The local bundle represents **246 villa identifiers** with **184 building polygons, 60 estimated plot polygons and two estimated villa-location markers**. All 246 navigation approaches and routes are unchanged. The markers are dashed, colour-coded villa badges. When selected, a short stem separates the badge from the villa-location dot and from the orange roadside destination. Both badges can be selected directly on the map. The currently selected villa's identifier also appears on polygon-backed villas when the camera zooms out to show the whole route.

[Before/after maps and original source crops](comparison.html) · [Geometry measurements](measurements.json) · [Point provenance](../../public/communities/sterling-villa-grande/villa-locations.geojson)

## A19

The original schematic puts A19 between A20 and A18 on Inner radial, near the seam between the B23 and B24 row. The existing roadside anchors bracket stations 174.86–200.77 m on the exact road section. All three plot projections agree on the side, but the original 212–222 m² outlines overlap the footprint currently assigned to A18 by 81.74–97.05 m². Removing the footprint leaves substantially different outer boundaries across the models. The common clear remainder is only 44.32 m², about 21% of the smallest original projection. Publishing that remainder as a plot would imply a boundary chosen by the disputed footprint.

The representative point of that common remainder falls at station 194.31 m. It is 19.99 m from the lane centreline, **20.02 m from the roadside destination** and 2.51 m outside the A18 outline. This supports a map-location hint within the row. It does not resolve the A18/A19 footprint assignment or establish property boundaries. The smaller Google-lineage detection and alternative Overture roof remain competing evidence, as documented in the [topology review](../topology-review/README.md#a19--inner-radial).

## C122

The schematic places C122 below C123 and before B51 in the western Lane 08 cluster. The existing C123 and B51 roadside points bracket stations 0–34.26 m. The road-relative polygon crosses the mapped road buffer by 57.37 m² and leaves disconnected 27.27 m² and 47.87 m² pieces. Affine and regional models place the cell on the source-assigned side, but overlap the existing B51 estimate by 16.52 m² and 19.71 m². The two broader fits share controls, and they have no clear polygon intersection with the road-relative model. Clipping their shared outline to B51 would derive a new boundary from an existing estimate.

The marker comes from the representative point of the 100.76 m² area where those broader fits agree after removing mapped geometry and the road buffer. It lies at station 21.86 m, inside the C123–B51 bracket, and **14.54 m from the roadside destination**. It is 4.13 m clear of B51, 9.99 m clear of the road buffer and 23.51 m inside the perimeter on the inner side of the mapped road. Reflecting that point across the mapped lane would place it outside the perimeter and outside all three source projections. The actual relationship between the schematic's western cells, the physical perimeter and the Lane 08 alignment still needs on-site verification.

## Geometry and route checks

- The two points lie within the perimeter and outside every existing villa shape and the mapped road and landmark buffer. Each is on the source-assigned side and inside its neighbouring roadside station bracket.
- The 244 existing polygons are byte-identical. Using a 0.05 m² reporting threshold, 41 existing pairs already overlap and zero existing polygons intersect the experiment's road or landmark buffer above that threshold. This work adds no polygon, overlap or road encroachment.
- The existing network, access, destination coordinates and route results match the released bundle. New data is a separate optional `villa-locations.geojson` file. Communities using the same schema can enable it with `villaLocationMarkers`. Existing polygons supersede any coincident visual fallback for the same ID.

## Reproduce

Use the same Conda environment and documented OSM extract from the [endpoint review](../endpoint-recovery/README.md#reproduce). Run from the repository root.

```sh
before=$(mktemp -d)
out=$(mktemp -d)
git archive 6448533 public/communities/sterling-villa-grande | tar -x -C "$before"
before="$before/public/communities/sterling-villa-grande"
cp "$before"/* "$out"/
python -B research/visual-completeness/reconstruct.py /tmp/community-navigate-endpoint.osm "$before" "$out"
python -B research/approach-recovery/exhibit.py /tmp/community-navigate-endpoint.osm "$before" "$out" --visual
node research/approach-recovery/audit.mjs "$before" public/communities/sterling-villa-grande
```

The source outline, OSM/Overture geometry and publisher credits remain covered by the [data licences](../../DATA-LICENSE.md). These are approximate map locations. Verify the A18/A19 doors, and the C122/C123 and B51 frontage cluster, before assigning physical building geometry.
