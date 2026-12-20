// Underwater realm assets (2026-12-20).
// Reuses the already-generated biome-themes/underwater atlas (coral / seaweed / shipwreck /
// shell / starfish / fish / jellyfish), animals sheet and env sheet (sand floor / bubbles /
// light shafts / sea pearls). The portal cards were generated once as a 2-view turnaround
// and sliced by undersea/slice_portal.py. The four landmark standees were generated as ONE
// papercraft sheet (undersea/_raw/海底地标.png) and cut with the skill's extract_cutouts.py.
// All are Vite static imports -> hashed URLs in dist.
import atlasUrl from '../biome-themes/underwater/atlas.webp';
import atlasJson from '../biome-themes/underwater/atlas.json';
import envUrl from '../biome-themes/underwater/env.webp';
import envJson from '../biome-themes/underwater/env.json';
import animalsUrl from '../biome-themes/underwater/animals.png';
import animalsJson from '../biome-themes/underwater/animals.json';
import portalFront from '../undersea/_full/portal_front.png';
import portalSide from '../undersea/_full/portal_side.png';
import coralCathedral from '../undersea/_cut_landmarks/coral_cathedral.png';
import giantClam from '../undersea/_cut_landmarks/giant_clam.png';
import kelpGrove from '../undersea/_cut_landmarks/kelp_grove.png';
import stoneArch from '../undersea/_cut_landmarks/stone_arch.png';
// Dragon Palace + mermaid (2026-12-21): one papercraft sheet each, cut by seaquest/slice_seaquest.py.
import dragonPalace from '../seaquest/_full/palace.png';
import mermaidFront from '../seaquest/_full/mermaid_front.png';
import mermaidSide from '../seaquest/_full/mermaid_side.png';
import mermaidBack from '../seaquest/_full/mermaid_back.png';

export const UNDERSEA = {
  atlasUrl, atlasJson, envUrl, envJson, animalsUrl, animalsJson,
  portal: { front: portalFront, side: portalSide },
  landmarks: {
    coral_cathedral: coralCathedral,
    giant_clam: giantClam,
    kelp_grove: kelpGrove,
    stone_arch: stoneArch,
  },
  landmarkRatios: {
    coral_cathedral: 615 / 679,
    giant_clam: 672 / 601,
    kelp_grove: 503 / 720,
    stone_arch: 671 / 624,
  },
};

export const PORTAL_RATIO = 897 / 881;   // front card w/h
export const PORTAL_SIDE_RATIO = 269 / 866;

// Dragon Palace landmark + mermaid NPC cards (whole-body die-cut cards).
export const SEAQUEST = {
  palace: dragonPalace,
  mermaid: { front: mermaidFront, side: mermaidSide, back: mermaidBack },
};
export const PALACE_RATIO = 1733 / 1654;   // w/h of the palace card
export const MERMAID_RATIO = 718 / 832;    // w/h of the normalized mermaid cards (new no-feet curled-tail sheet)
