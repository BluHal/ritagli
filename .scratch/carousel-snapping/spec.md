# Carousel snapping

Status: ready-for-agent

## Confirmed behavior

Align a grid to the left edge of a slide by moving it. Then drag the right resize handle until the grid reaches the slide's right edge. The handle snaps at that edge and can cross it when the pointer moves farther.

Apply snapping during move and resize gestures for grids, directly placed media, and frames. The initial alignment positions are left, right, top, bottom, and center.

## Snap targets and feedback

Each slide provides four edges and two centerlines. Snap targets are available even when Show Cuts is off. In this version, snapping applies to unrotated layers. A temporary guide marks the active alignment and disappears when the alignment releases or the gesture ends.

## Move and resize

While moving, align the layer center to a slide centerline and the layer edges to slide edges. While resizing, align the edge controlled by the handle to a slide edge or centerline, keeping the opposite side anchored.

Measure snap distances in screen pixels at the current zoom. Capture an alignment within 6 pixels and hold it until the pointer moves more than 12 pixels from the alignment position.

## Competing alignments

Choose the nearest alignment and prefer a slide edge at equal distances. Hold an active alignment until it releases. Both axes can snap together. When a fixed-aspect resize can satisfy only one new alignment, apply the nearer one.
