// Granny whole-body cards (2026-12-20).
// Three full-figure views generated together from one style-consistent turnaround sheet,
// sliced by granny/slice_triview.py. No runtime part assembly — the game just shows one
// whole card per bearing; the left-facing side is a mirror of the right-facing card.
// Vite imports these as static assets (copied to dist with hashed URLs at build).
import viewFront from '../granny/_full/front.png';
import viewSide from '../granny/_full/side.png';
import viewBack from '../granny/_full/back.png';

export const GRANNY_VIEWS = {
  front: viewFront,
  side: viewSide,
  back: viewBack,
};

// width/height of the normalized card canvas (slice_triview.py) — keeps aspect undistorted
export const GRANNY_CARD_RATIO = 465 / 892;
