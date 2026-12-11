import type { FrameTemplate } from "@/types/booth";

/**
 * Data dummy sementara (Tahap 2) sebelum integrasi Supabase pada Tahap 3.
 * Koordinat JSON selaras dengan area transparan file PNG 1200 × 1800 px di public/frames/.
 */
export const DUMMY_FRAMES: readonly FrameTemplate[] = [
  {
    id: "swayanaka-1-photo",
    name: "Swayanaka Classic 4R",
    subtitle: "1 pose penuh berbingkai bersih",
    badge: "1 Foto · 4R Penuh",
    photoCount: 1,
    frameUrl: "/frames/swayanaka-1-photo.png",
    slots: [{ x: 72, y: 84, width: 1056, height: 1460 }],
  },
  {
    id: "swayanaka-2-strip",
    name: "Swayanaka Light Twin",
    subtitle: "2 pose beruntun (2 strip kembar)",
    badge: "2 Foto · Strip Kembar",
    photoCount: 2,
    frameUrl: "/frames/swayanaka-2-strip.png",
    slots: [
      { x: 45, y: 80, width: 510, height: 680 },
      { x: 45, y: 800, width: 510, height: 680 },
    ],
  },
  {
    id: "swayanaka-3-strip",
    name: "Swayanaka Teal Twin",
    subtitle: "3 pose beruntun (2 strip kembar)",
    badge: "3 Foto · Strip Kembar",
    photoCount: 3,
    frameUrl: "/frames/swayanaka-3-strip.png",
    slots: [
      { x: 45, y: 66, width: 510, height: 468 },
      { x: 45, y: 564, width: 510, height: 468 },
      { x: 45, y: 1062, width: 510, height: 468 },
    ],
  },
] as const;
