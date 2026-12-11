"use client";

import { useEffect, useRef, useState, type ChangeEvent, type PointerEvent } from "react";
import {
  PRINT_CANVAS_HEIGHT,
  PRINT_CANVAS_WIDTH,
  TWIN_STRIP_OFFSET_X,
} from "@/lib/canvasCompositor";
import type { PhotoCountMode, PhotoSlotCoordinate } from "@/types/booth";
import {
  getDefaultSlotsForMode,
  type CollectionRecord,
  type FrameRecord,
} from "@/types/database";

interface FrameCoordinateEditorProps {
  collections: CollectionRecord[];
  defaultCollectionId: string;
  onFrameCreated: (frame: FrameRecord) => void;
}

type InteractionMode = "move" | "nw" | "ne" | "sw" | "se";

interface ActiveDragState {
  slotIndex: number;
  interaction: InteractionMode;
  startClientX: number;
  startClientY: number;
  initialSlot: PhotoSlotCoordinate;
  scaleX: number;
  scaleY: number;
}

const MIN_SLOT_SIZE = 60;

const SLOT_COLORS = [
  { fill: "bg-primary/35", border: "border-primary", badge: "bg-primary text-white" },
  { fill: "bg-accent/35", border: "border-accent", badge: "bg-accent text-white" },
  { fill: "bg-brand-navy/35", border: "border-brand-navy", badge: "bg-brand-navy text-white" },
] as const;

function clampSlot(
  slot: PhotoSlotCoordinate,
  isTwinStrip: boolean,
): PhotoSlotCoordinate {
  const maxRight = isTwinStrip ? TWIN_STRIP_OFFSET_X : PRINT_CANVAS_WIDTH;
  const width = Math.max(
    MIN_SLOT_SIZE,
    Math.min(Math.round(slot.width), maxRight),
  );
  const height = Math.max(
    MIN_SLOT_SIZE,
    Math.min(Math.round(slot.height), PRINT_CANVAS_HEIGHT),
  );
  const x = Math.max(0, Math.min(Math.round(slot.x), maxRight - width));
  const y = Math.max(0, Math.min(Math.round(slot.y), PRINT_CANVAS_HEIGHT - height));
  return { x, y, width, height };
}

export function FrameCoordinateEditor({
  collections,
  defaultCollectionId,
  onFrameCreated,
}: FrameCoordinateEditorProps) {
  const stageRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const dragRef = useRef<ActiveDragState | null>(null);

  const [collectionId, setCollectionId] = useState<string>(
    defaultCollectionId || collections[0]?.id || "",
  );
  const [frameName, setFrameName] = useState("");
  const [mode, setMode] = useState<PhotoCountMode>(3);
  const [slots, setSlots] = useState<PhotoSlotCoordinate[]>(() =>
    getDefaultSlotsForMode(3),
  );
  const [selectedSlotIndex, setSelectedSlotIndex] = useState(0);

  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [imageSize, setImageSize] = useState<{ w: number; h: number } | null>(
    null,
  );

  const [isSaving, setIsSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  // Clean up local Object URL on change/unmount
  useEffect(() => {
    return () => {
      if (previewUrl) {
        URL.revokeObjectURL(previewUrl);
      }
    };
  }, [previewUrl]);

  const effectiveCollectionId = collections.some((c) => c.id === collectionId)
    ? collectionId
    : defaultCollectionId && collections.some((c) => c.id === defaultCollectionId)
      ? defaultCollectionId
      : collections[0]?.id ?? "";

  const isTwinStrip = mode === 2 || mode === 3;
  const maxEditableWidth = isTwinStrip
    ? TWIN_STRIP_OFFSET_X
    : PRINT_CANVAS_WIDTH;

  const handleModeChange = (nextMode: PhotoCountMode) => {
    setMode(nextMode);
    setSlots(getDefaultSlotsForMode(nextMode));
    setSelectedSlotIndex(0);
    setSuccessMsg(null);
  };

  const handleFileSelect = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0] ?? null;
    setErrorMsg(null);
    setSuccessMsg(null);

    if (!file) return;

    if (file.type !== "image/png" && !file.name.toLowerCase().endsWith(".png")) {
      setErrorMsg("File frame wajib berformat PNG transparan (.png).");
      return;
    }

    if (previewUrl) {
      URL.revokeObjectURL(previewUrl);
    }

    const objectUrl = URL.createObjectURL(file);
    setSelectedFile(file);
    setPreviewUrl(objectUrl);

    if (!frameName.trim()) {
      const cleanedName = file.name
        .replace(/\.png$/i, "")
        .replace(/[-_]+/g, " ")
        .trim();
      setFrameName(cleanedName);
    }

    const probe = new Image();
    probe.onload = () => {
      setImageSize({ w: probe.naturalWidth, h: probe.naturalHeight });
    };
    probe.src = objectUrl;
  };

  const handleSlotPointerDown = (
    event: PointerEvent<HTMLElement>,
    slotIndex: number,
    interaction: InteractionMode,
  ) => {
    event.preventDefault();
    event.stopPropagation();

    const stageEl = stageRef.current;
    if (!stageEl) return;

    const rect = stageEl.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;

    setSelectedSlotIndex(slotIndex);

    dragRef.current = {
      slotIndex,
      interaction,
      startClientX: event.clientX,
      startClientY: event.clientY,
      initialSlot: { ...slots[slotIndex] },
      scaleX: PRINT_CANVAS_WIDTH / rect.width,
      scaleY: PRINT_CANVAS_HEIGHT / rect.height,
    };

    event.currentTarget.setPointerCapture(event.pointerId);
  };

  const handleSlotPointerMove = (event: PointerEvent<HTMLElement>) => {
    const drag = dragRef.current;
    if (!drag) return;

    event.preventDefault();

    const dx = Math.round((event.clientX - drag.startClientX) * drag.scaleX);
    const dy = Math.round((event.clientY - drag.startClientY) * drag.scaleY);

    const { x, y, width, height } = drag.initialSlot;
    const maxRight = isTwinStrip ? TWIN_STRIP_OFFSET_X : PRINT_CANVAS_WIDTH;

    let next: PhotoSlotCoordinate = { x, y, width, height };

    if (drag.interaction === "move") {
      next = clampSlot({ x: x + dx, y: y + dy, width, height }, isTwinStrip);
    } else if (drag.interaction === "se") {
      const nextWidth = Math.max(
        MIN_SLOT_SIZE,
        Math.min(width + dx, maxRight - x),
      );
      const nextHeight = Math.max(
        MIN_SLOT_SIZE,
        Math.min(height + dy, PRINT_CANVAS_HEIGHT - y),
      );
      next = { x, y, width: nextWidth, height: nextHeight };
    } else if (drag.interaction === "sw") {
      const rightEdge = x + width;
      const nextX = Math.max(0, Math.min(x + dx, rightEdge - MIN_SLOT_SIZE));
      const nextWidth = rightEdge - nextX;
      const nextHeight = Math.max(
        MIN_SLOT_SIZE,
        Math.min(height + dy, PRINT_CANVAS_HEIGHT - y),
      );
      next = { x: nextX, y, width: nextWidth, height: nextHeight };
    } else if (drag.interaction === "ne") {
      const bottomEdge = y + height;
      const nextWidth = Math.max(
        MIN_SLOT_SIZE,
        Math.min(width + dx, maxRight - x),
      );
      const nextY = Math.max(0, Math.min(y + dy, bottomEdge - MIN_SLOT_SIZE));
      const nextHeight = bottomEdge - nextY;
      next = { x, y: nextY, width: nextWidth, height: nextHeight };
    } else if (drag.interaction === "nw") {
      const rightEdge = x + width;
      const bottomEdge = y + height;
      const nextX = Math.max(0, Math.min(x + dx, rightEdge - MIN_SLOT_SIZE));
      const nextY = Math.max(0, Math.min(y + dy, bottomEdge - MIN_SLOT_SIZE));
      next = {
        x: nextX,
        y: nextY,
        width: rightEdge - nextX,
        height: bottomEdge - nextY,
      };
    }

    setSlots((prev) =>
      prev.map((item, idx) => (idx === drag.slotIndex ? next : item)),
    );
  };

  const handleSlotPointerUp = (event: PointerEvent<HTMLElement>) => {
    if (dragRef.current) {
      dragRef.current = null;
      if (event.currentTarget.hasPointerCapture(event.pointerId)) {
        event.currentTarget.releasePointerCapture(event.pointerId);
      }
    }
  };

  const updateNumericField = (
    slotIndex: number,
    field: keyof PhotoSlotCoordinate,
    rawValue: string,
  ) => {
    const parsed = Number(rawValue);
    if (!Number.isFinite(parsed)) return;

    setSlots((prev) =>
      prev.map((slot, idx) => {
        if (idx !== slotIndex) return slot;
        return clampSlot({ ...slot, [field]: parsed }, isTwinStrip);
      }),
    );
  };

  const handleSaveFrame = async () => {
    setErrorMsg(null);
    setSuccessMsg(null);

    if (!effectiveCollectionId) {
      setErrorMsg("Buat minimal 1 koleksi terlebih dahulu sebelum mengunggah frame.");
      return;
    }

    const trimmedName = frameName.trim();
    if (!trimmedName) {
      setErrorMsg("Nama frame wajib diisi.");
      return;
    }

    if (!selectedFile) {
      setErrorMsg("Pilih file frame PNG transparan terlebih dahulu.");
      return;
    }

    setIsSaving(true);

    try {
      const finalSlots = slots.map((slot) => clampSlot(slot, isTwinStrip));
      const formData = new FormData();
      formData.append("file", selectedFile);
      formData.append("collection_id", effectiveCollectionId);
      formData.append("name", trimmedName);
      formData.append("mode", String(mode));
      formData.append("slots_json", JSON.stringify(finalSlots));

      const response = await fetch("/api/admin/frames", {
        method: "POST",
        body: formData,
      });

      const payload = (await response.json().catch(() => null)) as {
        frame?: FrameRecord;
        error?: string;
      } | null;

      if (!response.ok || !payload?.frame) {
        throw new Error(
          payload?.error ?? "Gagal mengunggah dan menyimpan frame.",
        );
      }

      onFrameCreated(payload.frame);
      setSuccessMsg(`Frame "${trimmedName}" berhasil diunggah dan disimpan!`);
      setFrameName("");
      setSelectedFile(null);
      if (previewUrl) {
        URL.revokeObjectURL(previewUrl);
      }
      setPreviewUrl(null);
      setImageSize(null);
      if (fileInputRef.current) {
        fileInputRef.current.value = "";
      }
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : "Terjadi kesalahan saat menyimpan frame.",
      );
    } finally {
      setIsSaving(false);
    }
  };

  const activeSlot = slots[selectedSlotIndex] ?? slots[0];

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)]">
      {/* Kiri: Pratinjau Kanvas Interaktif 1200 x 1800 px */}
      <div className="flex flex-col items-center rounded-3xl border border-border-accent bg-surface p-5 shadow-sm sm:p-6">
        <div className="mb-4 flex w-full flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-bold text-foreground">
              Editor Koordinat Kanvas 4R
            </h2>
            <p className="text-xs text-muted-foreground">
              Skala proporsional 1200 × 1800 px · Geser &amp; ubah ukuran kotak
              di belakang area transparan PNG.
            </p>
          </div>
          <span className="rounded-full bg-primary/10 px-3 py-1 font-mono text-[11px] font-semibold text-primary">
            {isTwinStrip ? "Strip Kiri (0–600px) → Auto +600px" : "Full 4R (1200×1800)"}
          </span>
        </div>

        {/* Interactive 2:3 Proportional Stage */}
        <div
          ref={stageRef}
          className="relative aspect-2/3 w-full max-w-[400px] touch-none overflow-hidden rounded-xl border-2 border-border-accent shadow-inner select-none"
          style={{
            backgroundImage:
              "linear-gradient(45deg, #e7edf5 25%, transparent 25%), linear-gradient(-45deg, #e7edf5 25%, transparent 25%), linear-gradient(45deg, transparent 75%, #e7edf5 75%), linear-gradient(-45deg, transparent 75%, #e7edf5 75%)",
            backgroundSize: "18px 18px",
            backgroundPosition: "0 0, 0 9px, 9px -9px, -9px 0px",
            backgroundColor: "#f8f9fa",
          }}
        >
          {/* Layer 1 (z-10): Visual photo slot fills BEHIND the transparent PNG */}
          {slots.map((slot, index) => {
            const palette = SLOT_COLORS[index % SLOT_COLORS.length];
            const style = {
              left: `${(slot.x / PRINT_CANVAS_WIDTH) * 100}%`,
              top: `${(slot.y / PRINT_CANVAS_HEIGHT) * 100}%`,
              width: `${(slot.width / PRINT_CANVAS_WIDTH) * 100}%`,
              height: `${(slot.height / PRINT_CANVAS_HEIGHT) * 100}%`,
            };

            return (
              <div key={`fill-${index}`}>
                <div
                  style={style}
                  className={`pointer-events-none absolute z-10 ${palette.fill}`}
                />

                {/* Twin-strip mirror preview on right side (x + 600 px) */}
                {isTwinStrip && (
                  <div
                    style={{
                      left: `${((slot.x + TWIN_STRIP_OFFSET_X) / PRINT_CANVAS_WIDTH) * 100}%`,
                      top: style.top,
                      width: style.width,
                      height: style.height,
                    }}
                    className={`pointer-events-none absolute z-10 ${palette.fill} opacity-75`}
                  />
                )}
              </div>
            );
          })}

          {/* Layer 2 (z-20): Uploaded Transparent PNG Frame Overlay */}
          {previewUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={previewUrl}
              alt="Pratinjau overlay PNG frame"
              draggable={false}
              className="pointer-events-none absolute inset-0 z-20 h-full w-full object-fill"
            />
          ) : (
            <div className="pointer-events-none absolute inset-0 z-20 flex flex-col items-center justify-center p-6 text-center">
              <div className="rounded-2xl border border-dashed border-primary/40 bg-surface/90 px-4 py-3 shadow-xs backdrop-blur-xs">
                <p className="text-xs font-semibold text-foreground">
                  Belum ada PNG diunggah
                </p>
                <p className="mt-0.5 text-[11px] text-muted-foreground">
                  Pilih file PNG di panel kanan untuk memposisikan kotak slot.
                </p>
              </div>
            </div>
          )}

          {/* Center split guide for twin strip modes (x = 600 px) */}
          {isTwinStrip && (
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-y-0 left-1/2 z-25 w-0 border-l-2 border-dashed border-brand-navy/45"
            />
          )}

          {/* Layer 3 (z-30): Right-strip auto-duplicate ghost wireframes */}
          {isTwinStrip &&
            slots.map((slot, index) => (
              <div
                key={`ghost-${index}`}
                style={{
                  left: `${((slot.x + TWIN_STRIP_OFFSET_X) / PRINT_CANVAS_WIDTH) * 100}%`,
                  top: `${(slot.y / PRINT_CANVAS_HEIGHT) * 100}%`,
                  width: `${(slot.width / PRINT_CANVAS_WIDTH) * 100}%`,
                  height: `${(slot.height / PRINT_CANVAS_HEIGHT) * 100}%`,
                }}
                className="pointer-events-none absolute z-30 flex items-center justify-center border-2 border-dashed border-brand-navy/60 bg-brand-navy/5"
              >
                <span className="rounded bg-brand-navy/80 px-1.5 py-0.5 text-[10px] font-semibold text-white">
                  Auto #{index + 1}
                </span>
              </div>
            ))}

          {/* Layer 4 (z-40): Interactive Drag & Resize Slot Controls */}
          {slots.map((slot, index) => {
            const palette = SLOT_COLORS[index % SLOT_COLORS.length];
            const isSelected = selectedSlotIndex === index;

            return (
              <div
                key={`interactive-${index}`}
                role="button"
                tabIndex={0}
                aria-label={`Slot Foto ${index + 1}`}
                onClick={() => setSelectedSlotIndex(index)}
                onPointerDown={(e) => handleSlotPointerDown(e, index, "move")}
                onPointerMove={handleSlotPointerMove}
                onPointerUp={handleSlotPointerUp}
                style={{
                  left: `${(slot.x / PRINT_CANVAS_WIDTH) * 100}%`,
                  top: `${(slot.y / PRINT_CANVAS_HEIGHT) * 100}%`,
                  width: `${(slot.width / PRINT_CANVAS_WIDTH) * 100}%`,
                  height: `${(slot.height / PRINT_CANVAS_HEIGHT) * 100}%`,
                }}
                className={`absolute z-40 cursor-move border-2 transition-shadow ${palette.border} ${
                  isSelected
                    ? "ring-2 ring-white shadow-[0_0_0_2px_rgba(0,90,106,0.65)]"
                    : "opacity-90 hover:opacity-100"
                }`}
              >
                <span
                  className={`pointer-events-none absolute left-1.5 top-1.5 rounded px-1.5 py-0.5 text-[10px] font-bold shadow-xs ${palette.badge}`}
                >
                  Foto {index + 1}
                </span>

                {/* 4 Corner Resize Handles */}
                {(["nw", "ne", "sw", "se"] as const).map((corner) => {
                  const positionClass =
                    corner === "nw"
                      ? "-left-2 -top-2 cursor-nwse-resize"
                      : corner === "ne"
                        ? "-right-2 -top-2 cursor-nesw-resize"
                        : corner === "sw"
                          ? "-bottom-2 -left-2 cursor-nesw-resize"
                          : "-bottom-2 -right-2 cursor-nwse-resize";

                  return (
                    <span
                      key={corner}
                      onPointerDown={(e) =>
                        handleSlotPointerDown(e, index, corner)
                      }
                      onPointerMove={handleSlotPointerMove}
                      onPointerUp={handleSlotPointerUp}
                      className={`absolute h-4 w-4 rounded-full border-2 border-white bg-accent shadow-md ${positionClass}`}
                    />
                  );
                })}
              </div>
            );
          })}
        </div>

        <p className="mt-3 text-center text-[11px] text-muted-foreground">
          {isTwinStrip
            ? "Tip: Atur hanya kotak di sisi kiri (0–600 px). Kotak putus-putus kanan otomatis mengikuti (+600 px)."
            : "Tip: Tarik bagian tengah kotak untuk menggeser, atau tarik titik oranye di sudut untuk mengubah ukuran."}
        </p>
      </div>

      {/* Kanan: Form Upload, Pengaturan Mode & Fine-Tuning Koordinat */}
      <div className="flex flex-col gap-5 rounded-3xl border border-border-accent bg-surface p-5 shadow-sm sm:p-6">
        <div>
          <h2 className="text-base font-bold text-foreground">
            Upload Frame PNG &amp; Simpan Koordinat
          </h2>
          <p className="mt-0.5 text-xs text-muted-foreground">
            Gunakan PNG transparan berukuran 1200 × 1800 px (rasio 2:3, 4R 300
            DPI).
          </p>
        </div>

        {collections.length === 0 && (
          <div className="rounded-xl border border-accent/30 bg-accent/10 px-4 py-3 text-xs font-medium text-foreground">
            Belum ada koleksi. Buat koleksi baru terlebih dahulu di tab{" "}
            <span className="font-bold text-primary">Koleksi &amp; Frame</span>.
          </div>
        )}

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label
              htmlFor="editor-collection"
              className="block text-xs font-semibold text-foreground"
            >
              Koleksi Tujuan
            </label>
            <select
              id="editor-collection"
              value={effectiveCollectionId}
              onChange={(e) => setCollectionId(e.target.value)}
              disabled={collections.length === 0}
              className="mt-1.5 h-11 w-full rounded-xl border border-border-accent bg-background px-3 text-sm text-foreground focus:border-primary focus:bg-surface focus:outline-none focus:ring-2 focus:ring-primary/20"
            >
              {collections.map((col) => (
                <option key={col.id} value={col.id}>
                  {col.name} {col.is_active ? "(Aktif di Booth)" : ""}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="editor-frame-name"
              className="block text-xs font-semibold text-foreground"
            >
              Nama Frame
            </label>
            <input
              id="editor-frame-name"
              type="text"
              value={frameName}
              onChange={(e) => setFrameName(e.target.value)}
              placeholder="Misal: Wisuda Teal Strip 3"
              className="mt-1.5 h-11 w-full rounded-xl border border-border-accent bg-background px-3.5 text-sm text-foreground placeholder:text-muted-foreground/70 focus:border-primary focus:bg-surface focus:outline-none focus:ring-2 focus:ring-primary/20"
            />
          </div>
        </div>

        {/* Mode selector (1, 2, or 3 photos) */}
        <div>
          <span className="block text-xs font-semibold text-foreground">
            Mode Layout Foto
          </span>
          <div className="mt-1.5 grid grid-cols-3 gap-2.5">
            {([1, 2, 3] as const).map((optionMode) => {
              const active = mode === optionMode;
              return (
                <button
                  key={optionMode}
                  type="button"
                  onClick={() => handleModeChange(optionMode)}
                  className={`cursor-pointer rounded-xl border px-3 py-2.5 text-center transition ${
                    active
                      ? "border-primary bg-primary text-primary-foreground shadow-sm"
                      : "border-border-accent bg-background text-foreground hover:border-primary/50"
                  }`}
                >
                  <div className="text-sm font-bold">{optionMode} Foto</div>
                  <div
                    className={`text-[11px] ${
                      active ? "text-white/85" : "text-muted-foreground"
                    }`}
                  >
                    {optionMode === 1 ? "Full 4R" : "Strip Kembar"}
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* File input PNG */}
        <div>
          <label
            htmlFor="editor-png-file"
            className="block text-xs font-semibold text-foreground"
          >
            File Frame PNG Transparan
          </label>
          <div className="mt-1.5 flex flex-wrap items-center gap-3 rounded-xl border border-dashed border-primary/40 bg-background-subtle/50 p-3.5">
            <input
              ref={fileInputRef}
              id="editor-png-file"
              type="file"
              accept="image/png"
              onChange={handleFileSelect}
              className="block w-full text-xs text-body file:mr-3 file:cursor-pointer file:rounded-full file:border-0 file:bg-primary file:px-4 file:py-2 file:text-xs file:font-semibold file:text-white hover:file:bg-primary-hover"
            />
            {imageSize && (
              <p
                className={`text-[11px] font-medium ${
                  imageSize.w === PRINT_CANVAS_WIDTH &&
                  imageSize.h === PRINT_CANVAS_HEIGHT
                    ? "text-primary"
                    : "text-accent"
                }`}
              >
                Dimensi terdeteksi: {imageSize.w} × {imageSize.h} px
                {imageSize.w !== PRINT_CANVAS_WIDTH ||
                imageSize.h !== PRINT_CANVAS_HEIGHT
                  ? " (disarankan tepat 1200 × 1800 px agar tidak terdistorsi)"
                  : " ✓ Sesuai standar 4R 300 DPI"}
              </p>
            )}
          </div>
        </div>

        {/* Fine-tune numeric controls for active slot */}
        <div className="rounded-2xl border border-border-accent bg-background-subtle/60 p-4">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              {slots.map((_, idx) => (
                <button
                  key={idx}
                  type="button"
                  onClick={() => setSelectedSlotIndex(idx)}
                  className={`cursor-pointer rounded-full px-3 py-1 text-xs font-semibold transition ${
                    selectedSlotIndex === idx
                      ? "bg-primary text-primary-foreground"
                      : "bg-surface text-foreground hover:bg-primary/10"
                  }`}
                >
                  Foto {idx + 1}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => setSlots(getDefaultSlotsForMode(mode))}
              className="cursor-pointer text-xs font-semibold text-primary hover:underline"
            >
              Reset Default
            </button>
          </div>

          {activeSlot && (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              {(
                [
                  { key: "x", label: "X (px)", max: maxEditableWidth },
                  { key: "y", label: "Y (px)", max: PRINT_CANVAS_HEIGHT },
                  { key: "width", label: "Lebar (px)", max: maxEditableWidth },
                  { key: "height", label: "Tinggi (px)", max: PRINT_CANVAS_HEIGHT },
                ] as const
              ).map(({ key, label, max }) => (
                <div key={key}>
                  <label className="block text-[11px] font-semibold text-muted-foreground">
                    {label}
                  </label>
                  <input
                    type="number"
                    min={key === "width" || key === "height" ? MIN_SLOT_SIZE : 0}
                    max={max}
                    value={activeSlot[key]}
                    onChange={(e) =>
                      updateNumericField(selectedSlotIndex, key, e.target.value)
                    }
                    className="mt-1 h-9 w-full rounded-lg border border-border-accent bg-surface px-2.5 font-mono text-xs text-foreground focus:border-primary focus:outline-none"
                  />
                </div>
              ))}
            </div>
          )}

          <div className="mt-3">
            <span className="block text-[11px] font-semibold text-muted-foreground">
              Preview `slots_json` (yang disimpan ke database)
            </span>
            <pre className="mt-1 max-h-24 overflow-auto rounded-lg bg-brand-navy p-2.5 font-mono text-[11px] text-white">
              {JSON.stringify(slots)}
            </pre>
          </div>
        </div>

        {errorMsg && (
          <div className="rounded-xl border border-destructive/25 bg-destructive/10 px-4 py-3 text-xs font-medium text-destructive">
            {errorMsg}
          </div>
        )}

        {successMsg && (
          <div className="rounded-xl border border-primary/25 bg-primary/10 px-4 py-3 text-xs font-medium text-primary">
            {successMsg}
          </div>
        )}

        <button
          type="button"
          disabled={isSaving || collections.length === 0}
          onClick={() => void handleSaveFrame()}
          className="inline-flex h-12 w-full cursor-pointer items-center justify-center rounded-full bg-accent px-6 text-sm font-semibold text-accent-foreground shadow-lg shadow-accent/25 transition hover:bg-accent-hover disabled:cursor-not-allowed disabled:opacity-50"
        >
          {isSaving
            ? "Mengunggah PNG & Menyimpan..."
            : "Simpan Frame ke Koleksi"}
        </button>
      </div>
    </div>
  );
}
