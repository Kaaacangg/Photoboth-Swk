export type PhotoCountMode = 1 | 2 | 3;

export type BoothStep = "select-frame" | "camera" | "preview";

export interface PhotoSlotCoordinate {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface FrameTemplate {
  id: string;
  name: string;
  subtitle: string;
  badge: string;
  photoCount: PhotoCountMode;
  frameUrl: string;
  /**
   * Koordinat slot foto dalam kanvas 1200 × 1800 px (4R, 300 DPI).
   * Khusus mode 2 & 3 foto (strip kembar), hanya menyimpan koordinat strip kiri (x: 0–600 px);
   * engine Canvas otomatis menduplikasi ke strip kanan (x + 600 px).
   */
  slots: PhotoSlotCoordinate[];
}

export interface CapturedPhoto {
  id: string;
  poseNumber: number;
  dataUrl: string;
  width: number;
  height: number;
  capturedAt: number;
}
