import type {
  CapturedPhoto,
  FrameTemplate,
  PhotoSlotCoordinate,
} from "@/types/booth";

export const PRINT_CANVAS_WIDTH = 1200;
export const PRINT_CANVAS_HEIGHT = 1800;
export const TWIN_STRIP_OFFSET_X = 600;

export interface ComposedPrintResult {
  dataUrl: string;
  width: number;
  height: number;
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    if (!src.startsWith("data:")) {
      img.crossOrigin = "anonymous";
    }
    img.onload = () => resolve(img);
    img.onerror = () =>
      reject(new Error(`Gagal memuat gambar untuk compositing: ${src}`));
    img.src = src;
  });
}

/**
 * Menggambar gambar ke dalam kotak target menggunakan center-crop (object-fit: cover)
 * agar proporsi foto dari kamera tetap alami tanpa gepeng atau tertarik.
 */
export function drawImageCover(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  slot: PhotoSlotCoordinate,
): void {
  const sourceWidth = img.naturalWidth || img.width;
  const sourceHeight = img.naturalHeight || img.height;

  if (sourceWidth <= 0 || sourceHeight <= 0) {
    return;
  }

  const sourceRatio = sourceWidth / sourceHeight;
  const targetRatio = slot.width / slot.height;

  let sx = 0;
  let sy = 0;
  let sWidth = sourceWidth;
  let sHeight = sourceHeight;

  if (sourceRatio > targetRatio) {
    // Gambar lebih lebar dari slot: potong kiri dan kanan secara simetris
    sWidth = sourceHeight * targetRatio;
    sx = (sourceWidth - sWidth) / 2;
  } else {
    // Gambar lebih tinggi dari slot: potong atas dan bawah secara simetris
    sHeight = sourceWidth / targetRatio;
    sy = (sourceHeight - sHeight) / 2;
  }

  ctx.save();
  ctx.beginPath();
  ctx.rect(slot.x, slot.y, slot.width, slot.height);
  ctx.clip();
  ctx.drawImage(
    img,
    sx,
    sy,
    sWidth,
    sHeight,
    slot.x,
    slot.y,
    slot.width,
    slot.height,
  );
  ctx.restore();
}

/**
 * Menggabungkan foto hasil kamera dan overlay frame PNG transparan
 * pada kanvas HTML5 client-side berukuran 1200 × 1800 px (4R, 300 DPI).
 */
export async function compose4RCanvas(
  frame: FrameTemplate,
  photos: CapturedPhoto[],
): Promise<ComposedPrintResult> {
  if (photos.length < frame.slots.length) {
    throw new Error(
      `Jumlah foto (${photos.length}) kurang dari jumlah slot frame (${frame.slots.length}).`,
    );
  }

  const canvas = document.createElement("canvas");
  canvas.width = PRINT_CANVAS_WIDTH;
  canvas.height = PRINT_CANVAS_HEIGHT;

  const ctx = canvas.getContext("2d");
  if (!ctx) {
    throw new Error("Browser tidak mendukung HTML5 Canvas 2D.");
  }

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";

  // 1. Dasar putih kertas foto 4R
  ctx.fillStyle = "#FFFFFF";
  ctx.fillRect(0, 0, PRINT_CANVAS_WIDTH, PRINT_CANVAS_HEIGHT);

  // 2. Muat seluruh foto dan overlay frame secara paralel
  const [loadedPhotos, frameOverlay] = await Promise.all([
    Promise.all(
      frame.slots.map((_, index) => loadImage(photos[index].dataUrl)),
    ),
    loadImage(frame.frameUrl),
  ]);

  const isTwinStrip = frame.photoCount === 2 || frame.photoCount === 3;

  // 3. Render foto sesuai koordinat JSON (dengan center-crop cover)
  frame.slots.forEach((slot, index) => {
    const photoImg = loadedPhotos[index];
    drawImageCover(ctx, photoImg, slot);

    // Duplikasi otomatis ke strip kanan (x + 600 px) untuk mode 2 & 3 foto
    if (isTwinStrip) {
      drawImageCover(ctx, photoImg, {
        ...slot,
        x: slot.x + TWIN_STRIP_OFFSET_X,
      });
    }
  });

  // 4. Tempelkan layer frame PNG transparan di atas foto
  ctx.drawImage(
    frameOverlay,
    0,
    0,
    PRINT_CANVAS_WIDTH,
    PRINT_CANVAS_HEIGHT,
  );

  const dataUrl = canvas.toDataURL("image/jpeg", 0.95);

  return {
    dataUrl,
    width: PRINT_CANVAS_WIDTH,
    height: PRINT_CANVAS_HEIGHT,
  };
}

/**
 * Format nama file unduh lokal: photo-by-swayanaka-YYYY-MM-DD.jpg
 */
export function buildDownloadFilename(date: Date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `photo-by-swayanaka-${year}-${month}-${day}.jpg`;
}

/**
 * Prefix nama lampiran email: photo-by-swayanaka-YYYY-MM-DD
 */
export function buildEmailFilenamePrefix(date: Date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `photo-by-swayanaka-${year}-${month}-${day}`;
}

/**
 * Mengompresi gambar JPEG khusus untuk lampiran email agar total payload JSON
 * tetap jauh di bawah batas 4,5 MB Vercel tanpa memengaruhi kualitas cetak & simpan lokal.
 */
export async function compressImageForEmail(
  dataUrl: string,
  options: { maxDimension?: number; quality?: number } = {},
): Promise<string> {
  const { maxDimension, quality = 0.82 } = options;
  const img = await loadImage(dataUrl);

  const srcW = img.naturalWidth || img.width;
  const srcH = img.naturalHeight || img.height;
  if (srcW <= 0 || srcH <= 0) {
    return dataUrl;
  }

  let targetW = srcW;
  let targetH = srcH;

  if (maxDimension && Math.max(srcW, srcH) > maxDimension) {
    const scale = maxDimension / Math.max(srcW, srcH);
    targetW = Math.max(1, Math.round(srcW * scale));
    targetH = Math.max(1, Math.round(srcH * scale));
  }

  const canvas = document.createElement("canvas");
  canvas.width = targetW;
  canvas.height = targetH;

  const ctx = canvas.getContext("2d");
  if (!ctx) {
    return dataUrl;
  }

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  ctx.fillStyle = "#FFFFFF";
  ctx.fillRect(0, 0, targetW, targetH);
  ctx.drawImage(img, 0, 0, targetW, targetH);

  return canvas.toDataURL("image/jpeg", quality);
}
