import type {
  FrameTemplate,
  PhotoCountMode,
  PhotoSlotCoordinate,
} from "@/types/booth";

export interface CollectionRecord {
  id: string;
  name: string;
  is_active: boolean;
  created_at: string;
}

export interface FrameRecord {
  id: string;
  collection_id: string;
  name: string;
  mode: PhotoCountMode;
  png_url: string;
  slots_json: PhotoSlotCoordinate[];
  created_at: string;
}

export interface AppSettingsRecord {
  id: number;
  admin_pin: string;
  updated_at: string;
}

export function getDefaultSlotsForMode(
  mode: PhotoCountMode,
): PhotoSlotCoordinate[] {
  if (mode === 1) {
    return [{ x: 72, y: 84, width: 1056, height: 1460 }];
  }
  if (mode === 2) {
    return [
      { x: 45, y: 80, width: 510, height: 680 },
      { x: 45, y: 800, width: 510, height: 680 },
    ];
  }
  return [
    { x: 45, y: 66, width: 510, height: 468 },
    { x: 45, y: 564, width: 510, height: 468 },
    { x: 45, y: 1062, width: 510, height: 468 },
  ];
}

export function normalizeSlots(
  rawSlots: unknown,
  mode: PhotoCountMode,
): PhotoSlotCoordinate[] {
  if (!Array.isArray(rawSlots)) {
    return getDefaultSlotsForMode(mode);
  }

  const parsed = rawSlots
    .map((item) => {
      if (typeof item !== "object" || item === null) return null;
      const candidate = item as Record<string, unknown>;
      const x = Number(candidate.x);
      const y = Number(candidate.y);
      const width = Number(candidate.width);
      const height = Number(candidate.height);
      if (
        !Number.isFinite(x) ||
        !Number.isFinite(y) ||
        !Number.isFinite(width) ||
        !Number.isFinite(height) ||
        width <= 0 ||
        height <= 0
      ) {
        return null;
      }
      return {
        x: Math.round(x),
        y: Math.round(y),
        width: Math.round(width),
        height: Math.round(height),
      };
    })
    .filter((slot): slot is PhotoSlotCoordinate => slot !== null);

  if (parsed.length !== mode) {
    return getDefaultSlotsForMode(mode);
  }

  return parsed;
}

export function mapFrameRecordToTemplate(record: FrameRecord): FrameTemplate {
  const mode: PhotoCountMode =
    record.mode === 1 || record.mode === 2 || record.mode === 3
      ? record.mode
      : 1;

  const badge =
    mode === 1
      ? "1 Foto · 4R Penuh"
      : `${mode} Foto · Strip Kembar`;

  const subtitle =
    mode === 1
      ? "1 pose penuh 4R"
      : `${mode} pose beruntun (2 strip kembar)`;

  return {
    id: record.id,
    name: record.name,
    subtitle,
    badge,
    photoCount: mode,
    frameUrl: record.png_url,
    slots: normalizeSlots(record.slots_json, mode),
  };
}

/**
 * Mengekstrak path objek di bucket Storage "frames" dari public URL Supabase.
 */
export function extractStoragePathFromPublicUrl(
  publicUrl: string,
  bucketName = "frames",
): string | null {
  const marker = `/storage/v1/object/public/${bucketName}/`;
  const idx = publicUrl.indexOf(marker);
  if (idx === -1) return null;
  const rawPath = publicUrl.slice(idx + marker.length).split("?")[0];
  try {
    return decodeURIComponent(rawPath);
  } catch {
    return rawPath;
  }
}
