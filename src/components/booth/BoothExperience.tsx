"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import {
  buildEmailFilenamePrefix,
  compressImageForEmail,
  type ComposedPrintResult,
} from "@/lib/canvasCompositor";
import {
  generateSessionId,
  isFileSystemAccessSupported,
  pickLocalDirectory,
  saveDataUrlToDirectory,
  type LocalDirectoryHandle,
} from "@/lib/localStorageFolder";
import type {
  BoothStep,
  CapturedPhoto,
  FrameTemplate,
} from "@/types/booth";
import {
  mapFrameRecordToTemplate,
  type CollectionRecord,
  type FrameRecord,
} from "@/types/database";
import {
  CameraSession,
  type RawShotCapturedEvent,
} from "@/components/booth/CameraSession";
import {
  PhotoPreview,
  type SendEmailRequest,
} from "@/components/booth/PhotoPreview";
import { PinLockModal } from "@/components/booth/PinLockModal";

interface EmailToastState {
  id: number;
  status: "sending" | "success" | "error";
  title: string;
  detail: string;
}

interface BoothExperienceProps {
  initialCollections: CollectionRecord[];
  initialActiveCollection: CollectionRecord | null;
  initialFrames: FrameTemplate[];
  initialLoadError: string | null;
}

const STEP_LABELS: Record<BoothStep, string> = {
  "select-frame": "Pilih Frame",
  camera: "Sesi Kamera",
  preview: "Pratinjau & Cetak",
};

const emptySubscribe = () => () => {};

export function BoothExperience({
  initialCollections,
  initialActiveCollection,
  initialFrames,
  initialLoadError,
}: BoothExperienceProps) {
  const [collections, setCollections] =
    useState<CollectionRecord[]>(initialCollections);
  const [activeCollection, setActiveCollection] =
    useState<CollectionRecord | null>(initialActiveCollection);
  const [frames, setFrames] = useState<FrameTemplate[]>(initialFrames);
  const [loadError, setLoadError] = useState<string | null>(initialLoadError);

  const [step, setStep] = useState<BoothStep>("select-frame");
  const [selectedFrameId, setSelectedFrameId] = useState<string>(
    initialFrames[0]?.id ?? "",
  );
  const [capturedPhotos, setCapturedPhotos] = useState<CapturedPhoto[]>([]);
  const [retakeIndex, setRetakeIndex] = useState<number | null>(null);
  const [sessionId, setSessionId] = useState<string>("");
  const [takeCounts, setTakeCounts] = useState<number[]>([]);

  const [isFullscreen, setIsFullscreen] = useState(false);
  const [isPinModalOpen, setIsPinModalOpen] = useState(false);

  // Local folder auto-save (File System Access API)
  const localFolderSupported = useSyncExternalStore(
    emptySubscribe,
    () => isFileSystemAccessSupported(),
    () => true,
  );
  const [localDirHandle, setLocalDirHandle] =
    useState<LocalDirectoryHandle | null>(null);
  const savedFinalKeysRef = useRef<Set<string>>(new Set());

  // Non-blocking background email toast
  const [emailToast, setEmailToast] = useState<EmailToastState | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const latestToastIdRef = useRef(0);

  const selectedFrame =
    frames.find((frame) => frame.id === selectedFrameId) ?? frames[0] ?? null;

  useEffect(() => {
    return () => {
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
    };
  }, []);

  const dismissEmailToast = useCallback(() => {
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
      toastTimerRef.current = null;
    }
    setEmailToast(null);
  }, []);

  const scheduleToastAutoDismiss = useCallback((toastId: number, ms: number) => {
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      if (latestToastIdRef.current === toastId) {
        setEmailToast(null);
      }
      toastTimerRef.current = null;
    }, ms);
  }, []);

  const handleSelectLocalFolder = useCallback(async () => {
    const result = await pickLocalDirectory();
    if (result.handle) {
      setLocalDirHandle(result.handle);
      return { ok: true };
    }
    return {
      ok: false,
      cancelled: result.cancelled,
      error: result.error,
    };
  }, []);

  const handleClearLocalFolder = useCallback(() => {
    setLocalDirHandle(null);
  }, []);

  // Auto-save every raw camera shot (both kept and retaken) in full resolution
  const handleRawShotCaptured = useCallback(
    (shot: RawShotCapturedEvent) => {
      if (!localDirHandle) return;
      const activeSession = sessionId || generateSessionId();
      const filename = `${activeSession}_foto${shot.poseNumber}_take${shot.takeNumber}.jpg`;
      void saveDataUrlToDirectory(localDirHandle, filename, shot.dataUrl);
    },
    [localDirHandle, sessionId],
  );

  // Auto-save final 4R composed Canvas output in full quality
  const handleFinal4RComposed = useCallback(
    (result: ComposedPrintResult, compositionKey: string) => {
      if (!localDirHandle) return;
      if (savedFinalKeysRef.current.has(compositionKey)) return;
      savedFinalKeysRef.current.add(compositionKey);

      const activeSession = sessionId || generateSessionId();
      const filename = `${activeSession}_FINAL-4R.jpg`;
      void saveDataUrlToDirectory(localDirHandle, filename, result.dataUrl);
    },
    [localDirHandle, sessionId],
  );

  // Compress & send 1 final 4R + individual used photos (excluding retakes) in background
  const handleSendEmailInBackground = useCallback(
    (request: SendEmailRequest) => {
      latestToastIdRef.current += 1;
      const toastId = latestToastIdRef.current;

      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
        toastTimerRef.current = null;
      }

      const totalFiles = 1 + request.usedPhotos.length;

      setEmailToast({
        id: toastId,
        status: "sending",
        title: "Mengirim Softcopy...",
        detail: `Mengompresi & mengirim ${totalFiles} foto ke ${request.email} di latar belakang.`,
      });

      void (async () => {
        try {
          const prefix = buildEmailFilenamePrefix();

          const [compressedFinal4R, compressedIndividuals] = await Promise.all([
            compressImageForEmail(request.final4RDataUrl, {
              quality: 0.82,
            }),
            Promise.all(
              request.usedPhotos.map(async (photo) => ({
                filename: `${prefix}_foto${photo.poseNumber}.jpg`,
                contentBase64: await compressImageForEmail(photo.dataUrl, {
                  maxDimension: 1200,
                  quality: 0.82,
                }),
              })),
            ),
          ]);

          const attachments = [
            {
              filename: `${prefix}_FINAL-4R.jpg`,
              contentBase64: compressedFinal4R,
            },
            ...compressedIndividuals,
          ];

          const response = await fetch("/api/send-email", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              email: request.email,
              attachments,
            }),
          });

          const result = (await response.json().catch(() => null)) as {
            ok?: boolean;
            error?: string;
            attachmentCount?: number;
          } | null;

          if (!response.ok || !result?.ok) {
            throw new Error(
              result?.error ?? "Gagal mengirim email. Periksa koneksi internet.",
            );
          }

          if (latestToastIdRef.current === toastId) {
            setEmailToast({
              id: toastId,
              status: "success",
              title: "Email Softcopy Terkirim!",
              detail: `${result.attachmentCount ?? attachments.length} foto berhasil dikirim ke ${request.email}.`,
            });
            scheduleToastAutoDismiss(toastId, 6500);
          }
        } catch (err) {
          const reason =
            err instanceof Error
              ? err.message
              : "Koneksi internet terganggu saat mengirim email.";
          if (latestToastIdRef.current === toastId) {
            setEmailToast({
              id: toastId,
              status: "error",
              title: "Email Gagal Terkirim",
              detail: `${reason} (Hasil cetak tetap aman.)`,
            });
            scheduleToastAutoDismiss(toastId, 9500);
          }
        }
      })();
    },
    [scheduleToastAutoDismiss],
  );

  useEffect(() => {
    function handleFullscreenChange() {
      setIsFullscreen(Boolean(document.fullscreenElement));
    }

    document.addEventListener("fullscreenchange", handleFullscreenChange);
    return () => {
      document.removeEventListener("fullscreenchange", handleFullscreenChange);
    };
  }, []);

  const toggleFullscreen = async () => {
    try {
      if (!document.fullscreenElement) {
        await document.documentElement.requestFullscreen();
      } else {
        await document.exitFullscreen();
      }
    } catch {
      // Ignore if browser blocks fullscreen toggle
    }
  };

  const reloadActiveCollection = useCallback(async () => {
    const response = await fetch("/api/admin/collections", {
      cache: "no-store",
    });

    const payload = (await response.json().catch(() => null)) as {
      collections?: CollectionRecord[];
      frames?: FrameRecord[];
      error?: string;
    } | null;

    if (!response.ok || !payload) {
      setLoadError(
        payload?.error ?? "Gagal memuat ulang koleksi dari Supabase.",
      );
      return;
    }

    const nextCollections = payload.collections ?? [];
    const nextActive = nextCollections.find((col) => col.is_active) ?? null;

    setCollections(nextCollections);
    setActiveCollection(nextActive);

    if (!nextActive) {
      setFrames([]);
      setSelectedFrameId("");
      setCapturedPhotos([]);
      setRetakeIndex(null);
      setStep("select-frame");
      setLoadError(null);
      return;
    }

    const mappedFrames = (payload.frames ?? [])
      .filter((frame) => frame.collection_id === nextActive.id)
      .map(mapFrameRecordToTemplate);

    setFrames(mappedFrames);
    setSelectedFrameId(mappedFrames[0]?.id ?? "");
    setCapturedPhotos([]);
    setRetakeIndex(null);
    setStep("select-frame");
    setLoadError(null);
  }, []);

  const handleStartCamera = (frame: FrameTemplate) => {
    setSelectedFrameId(frame.id);
    setSessionId(generateSessionId());
    setTakeCounts(Array.from({ length: frame.photoCount }, () => 0));
    setCapturedPhotos([]);
    setRetakeIndex(null);
    setStep("camera");
  };

  const handleCaptureComplete = (
    photos: CapturedPhoto[],
    updatedTakeCounts: number[],
  ) => {
    setCapturedPhotos(photos);
    setTakeCounts(updatedTakeCounts);
    setRetakeIndex(null);
    setStep("preview");
  };

  const handleRetakeAll = () => {
    setCapturedPhotos([]);
    setRetakeIndex(null);
    setStep("camera");
  };

  const handleRetakeSingle = (index: number) => {
    setRetakeIndex(index);
    setStep("camera");
  };

  const handleCameraBack = () => {
    if (
      selectedFrame &&
      retakeIndex !== null &&
      capturedPhotos.length === selectedFrame.photoCount
    ) {
      setRetakeIndex(null);
      setStep("preview");
    } else {
      setCapturedPhotos([]);
      setRetakeIndex(null);
      setStep("select-frame");
    }
  };

  const handleChangeFrame = () => {
    setCapturedPhotos([]);
    setRetakeIndex(null);
    setStep("select-frame");
  };

  const previewSessionKey = selectedFrame
    ? `${sessionId}-${selectedFrame.id}-${capturedPhotos
        .map((photo) => photo.id)
        .join("-")}`
    : "empty";

  return (
    <div className="relative flex h-dvh w-screen flex-col overflow-hidden bg-background text-foreground select-none print:block print:h-auto print:w-auto print:overflow-visible print:bg-white">
      {/* Subtle Swayanaka brand backdrop */}
      <div
        aria-hidden="true"
        className="no-print pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_top_left,rgba(0,90,106,0.08),transparent_48%),radial-gradient(circle_at_bottom_right,rgba(176,196,222,0.28),transparent_50%)]"
      />

      {/* Minimal customer-friendly header */}
      <header className="no-print relative z-10 flex shrink-0 items-center justify-between border-b border-border bg-surface/95 px-5 py-3.5 backdrop-blur-md sm:px-8 sm:py-4">
        <div className="flex items-center gap-3">
          <div className="flex items-center gap-2.5">
            <span
              aria-hidden="true"
              className="h-2.5 w-2.5 rounded-full bg-primary"
            />
            <span className="text-base font-bold tracking-tight text-foreground sm:text-lg">
              Photo by <span className="text-primary">Swayanaka</span>
            </span>
          </div>
          <span className="hidden h-4 w-px bg-border sm:inline-block" />
          <span className="hidden rounded-full bg-primary/10 px-3 py-0.5 text-xs font-semibold text-primary sm:inline-block">
            {STEP_LABELS[step]}
          </span>
          {activeCollection && (
            <span className="hidden text-xs font-medium text-muted-foreground md:inline-block">
              · {activeCollection.name}
            </span>
          )}
        </div>

        <div className="flex items-center gap-2">
          {/* Subtle local-folder status indicator for operator */}
          <button
            type="button"
            onClick={() => setIsPinModalOpen(true)}
            title={
              localDirHandle
                ? `Auto-save lokal aktif: ${localDirHandle.name}`
                : localFolderSupported
                  ? "Folder simpan lokal belum dipilih (klik untuk atur via PIN)"
                  : "Simpan lokal tidak didukung browser ini"
            }
            className={`hidden cursor-pointer items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-medium transition sm:inline-flex ${
              localDirHandle
                ? "border-primary/25 bg-primary/8 text-primary hover:bg-primary/15"
                : "border-transparent text-muted-foreground/60 hover:border-border-accent hover:bg-background-subtle hover:text-foreground"
            }`}
          >
            <span
              className={`h-1.5 w-1.5 rounded-full ${
                localDirHandle ? "bg-primary" : "bg-muted-foreground/50"
              }`}
            />
            <span>{localDirHandle ? localDirHandle.name : "Lokal: Off"}</span>
          </button>

          <button
            type="button"
            onClick={() => void toggleFullscreen()}
            title={isFullscreen ? "Keluar Layar Penuh" : "Mode Layar Penuh"}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-border-accent bg-surface px-3.5 py-1.5 text-xs font-semibold text-foreground transition hover:border-primary hover:bg-primary hover:text-primary-foreground"
          >
            <svg
              xmlns="http://www.w3.org/2000/svg"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
              className="h-3.5 w-3.5"
            >
              {isFullscreen ? (
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M9 9V4.5M9 9H4.5M9 9L3.75 3.75M9 15v4.5M9 15H4.5M9 15l-5.25 5.25M15 9h4.5M15 9V4.5M15 9l5.25-5.25M15 15h4.5M15 15v4.5m0-4.5l5.25 5.25"
                />
              ) : (
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M3.75 3.75v4.5m0-4.5h4.5m-4.5 0L9 9M3.75 20.25v-4.5m0 4.5h4.5m-4.5 0L9 15M20.25 3.75h-4.5m4.5 0v4.5m0-4.5L15 9m5.25 11.25h-4.5m4.5 0v-4.5m0 4.5L15 15"
                />
              )}
            </svg>
            <span className="hidden sm:inline">
              {isFullscreen ? "Keluar Fullscreen" : "Fullscreen"}
            </span>
          </button>

          {/* Discreet operator lock trigger (requires 4–6 digit Admin PIN) */}
          <button
            type="button"
            onClick={() => setIsPinModalOpen(true)}
            title="Menu Operator / Admin (Wajib PIN)"
            aria-label="Buka Menu Operator dengan PIN Admin"
            className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-full border border-transparent text-muted-foreground/55 transition hover:border-border-accent hover:bg-background-subtle hover:text-primary"
          >
            <svg
              xmlns="http://www.w3.org/2000/svg"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
              className="h-4 w-4"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                d="M16.5 10.5V6.75a4.5 4.5 0 10-9 0v3.75m-.75 11.25h10.5a2.25 2.25 0 002.25-2.25v-6.75a2.25 2.25 0 00-2.25-2.25H6.75a2.25 2.25 0 00-2.25 2.25v6.75a2.25 2.25 0 002.25 2.25z"
              />
            </svg>
          </button>
        </div>
      </header>

      {/* Main content area */}
      <main className="relative z-10 flex min-h-0 flex-1 flex-col print:block">
        {step === "select-frame" && (
          <section className="no-print flex min-h-0 flex-1 flex-col items-center justify-center overflow-y-auto px-5 py-4 sm:px-8 sm:py-6">
            {loadError ? (
              <div className="flex w-full max-w-lg flex-col items-center rounded-3xl border border-destructive/25 bg-surface p-8 text-center shadow-sm">
                <span className="rounded-full bg-destructive/10 px-3.5 py-1 text-xs font-semibold text-destructive">
                  Konfigurasi Supabase
                </span>
                <h1 className="mt-4 text-2xl font-bold text-foreground">
                  Gagal Memuat Koleksi Booth
                </h1>
                <p className="mt-2 text-sm leading-relaxed text-body">
                  {loadError}. Pastikan file{" "}
                  <code className="rounded bg-background-subtle px-1.5 py-0.5 font-mono text-xs">
                    supabase/schema.sql
                  </code>{" "}
                  sudah dijalankan di SQL Editor Supabase.
                </p>
                <div className="mt-6 flex flex-wrap justify-center gap-3">
                  <button
                    type="button"
                    onClick={() => void reloadActiveCollection()}
                    className="cursor-pointer rounded-full bg-primary px-6 py-2.5 text-sm font-semibold text-primary-foreground hover:bg-primary-hover"
                  >
                    Coba Muat Ulang
                  </button>
                  <button
                    type="button"
                    onClick={() => setIsPinModalOpen(true)}
                    className="cursor-pointer rounded-full border border-border-accent bg-surface px-6 py-2.5 text-sm font-semibold text-foreground hover:border-primary hover:text-primary"
                  >
                    Menu Operator (PIN)
                  </button>
                </div>
              </div>
            ) : !activeCollection || frames.length === 0 ? (
              <div className="flex w-full max-w-lg flex-col items-center rounded-3xl border border-border-accent bg-surface p-8 text-center shadow-[0_14px_45px_rgba(44,62,80,0.08)] sm:p-10">
                <span className="rounded-full bg-primary/10 px-4 py-1 text-xs font-semibold text-primary">
                  Menunggu Persiapan Operator
                </span>
                <h1 className="mt-4 text-2xl font-bold tracking-tight text-foreground sm:text-3xl">
                  {!activeCollection
                    ? "Belum Ada Koleksi Aktif"
                    : `Koleksi "${activeCollection.name}" Belum Memiliki Frame`}
                </h1>
                <p className="mt-2.5 text-sm leading-relaxed text-body">
                  {!activeCollection
                    ? "Operator perlu mengaktifkan 1 koleksi terlebih dahulu sebelum sesi foto customer dapat dimulai."
                    : "Unggah minimal 1 desain frame PNG transparan pada koleksi ini di halaman Admin atau ganti ke koleksi lain yang sudah siap."}
                </p>
                <div className="mt-7 flex flex-wrap items-center justify-center gap-3">
                  <button
                    type="button"
                    onClick={() => setIsPinModalOpen(true)}
                    className="inline-flex h-12 cursor-pointer items-center justify-center rounded-full bg-accent px-7 text-sm font-semibold text-accent-foreground shadow-md shadow-accent/25 transition hover:bg-accent-hover"
                  >
                    Buka Menu Operator (PIN)
                  </button>
                  <button
                    type="button"
                    onClick={() => void reloadActiveCollection()}
                    className="inline-flex h-12 cursor-pointer items-center justify-center rounded-full border-2 border-primary bg-surface px-6 text-sm font-semibold text-primary transition hover:bg-primary hover:text-primary-foreground"
                  >
                    Muat Ulang
                  </button>
                </div>
              </div>
            ) : (
              <div className="flex w-full max-w-5xl flex-col items-center text-center">
                <span className="mb-2 inline-flex rounded-full bg-accent/12 px-4 py-1 text-[11px] font-semibold tracking-[0.18em] text-accent uppercase">
                  {activeCollection.name}
                </span>
                <h1 className="text-2xl font-bold tracking-tight text-foreground sm:text-4xl">
                  Pilih Desain Frame
                </h1>
                <p className="mt-1.5 max-w-xl text-sm text-body sm:text-base">
                  Pilih template frame favorit Anda bersama{" "}
                  <span className="font-semibold text-primary">
                    Photo by Swayanaka
                  </span>{" "}
                  untuk memulai sesi kamera.
                </p>

                <div
                  className={`mt-6 grid w-full gap-4 sm:mt-8 sm:gap-5 ${
                    frames.length === 1
                      ? "max-w-xs grid-cols-1"
                      : frames.length === 2
                        ? "max-w-2xl grid-cols-1 sm:grid-cols-2"
                        : "grid-cols-1 sm:grid-cols-2 lg:grid-cols-3"
                  }`}
                >
                  {frames.map((frame) => {
                    const isSelected = selectedFrame?.id === frame.id;
                    return (
                      <button
                        key={frame.id}
                        type="button"
                        onClick={() => setSelectedFrameId(frame.id)}
                        onDoubleClick={() => handleStartCamera(frame)}
                        className={`group flex cursor-pointer flex-col items-center rounded-2xl border bg-surface p-4 text-center transition duration-200 sm:p-5 ${
                          isSelected
                            ? "border-primary shadow-[0_14px_38px_rgba(0,90,106,0.18)] ring-2 ring-primary/25"
                            : "border-border-accent shadow-[0_8px_24px_rgba(44,62,80,0.06)] hover:border-primary/45 hover:shadow-[0_12px_32px_rgba(44,62,80,0.10)]"
                        }`}
                      >
                        <div className="relative aspect-2/3 w-36 overflow-hidden rounded-xl border border-border bg-[linear-gradient(135deg,#EFF3F8_0%,#DCE6F2_100%)] shadow-inner sm:w-40">
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img
                            src={frame.frameUrl}
                            alt={`Pratinjau ${frame.name}`}
                            className="h-full w-full object-contain"
                          />
                        </div>

                        <span className="mt-4 text-lg font-bold text-foreground">
                          {frame.name}
                        </span>
                        <span className="mt-0.5 text-xs text-muted-foreground sm:text-sm">
                          {frame.subtitle}
                        </span>
                        <span
                          className={`mt-3 rounded-full px-3.5 py-1 text-[11px] font-semibold tracking-wide transition ${
                            isSelected
                              ? "bg-primary text-primary-foreground"
                              : "bg-background-subtle text-primary"
                          }`}
                        >
                          {frame.badge}
                        </span>
                      </button>
                    );
                  })}
                </div>

                {selectedFrame && (
                  <button
                    type="button"
                    onClick={() => handleStartCamera(selectedFrame)}
                    className="mt-7 inline-flex h-13 cursor-pointer items-center justify-center gap-2.5 rounded-full bg-accent px-10 text-base font-semibold text-accent-foreground shadow-lg shadow-accent/25 transition hover:bg-accent-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring sm:mt-8"
                  >
                    Lanjut ke Kamera ({selectedFrame.photoCount} Foto)
                    <span aria-hidden="true">→</span>
                  </button>
                )}
              </div>
            )}
          </section>
        )}

        {step === "camera" && selectedFrame && (
          <div className="no-print flex min-h-0 flex-1 flex-col">
            <CameraSession
              key={`${sessionId}-${selectedFrame.id}-${retakeIndex ?? "all"}`}
              totalPhotos={selectedFrame.photoCount}
              retakeIndex={retakeIndex}
              existingPhotos={capturedPhotos}
              initialTakeCounts={takeCounts}
              onRawShotCaptured={handleRawShotCaptured}
              onComplete={handleCaptureComplete}
              onBack={handleCameraBack}
            />
          </div>
        )}

        {step === "preview" && selectedFrame && (
          <PhotoPreview
            key={previewSessionKey}
            frame={selectedFrame}
            photos={capturedPhotos}
            onFinal4RComposed={(result) =>
              handleFinal4RComposed(result, previewSessionKey)
            }
            onRetakeAll={handleRetakeAll}
            onRetakeSingle={handleRetakeSingle}
            onChangeFrame={handleChangeFrame}
            onSendEmailInBackground={handleSendEmailInBackground}
          />
        )}
      </main>

      {/* Non-blocking Background Email Toast Notification (never printed) */}
      {emailToast && (
        <div
          role="status"
          aria-live="polite"
          className={`no-print fixed bottom-5 right-5 z-50 flex w-[calc(100vw-2.5rem)] max-w-sm items-start gap-3 rounded-2xl border bg-surface p-4 shadow-[0_18px_48px_rgba(44,62,80,0.22)] ${
            emailToast.status === "error"
              ? "border-destructive/35"
              : emailToast.status === "success"
                ? "border-primary/40"
                : "border-border-accent"
          }`}
        >
          <div className="mt-0.5 shrink-0">
            {emailToast.status === "sending" ? (
              <div className="h-5 w-5 animate-spin rounded-full border-2 border-secondary border-t-primary" />
            ) : emailToast.status === "success" ? (
              <span className="flex h-5 w-5 items-center justify-center rounded-full bg-primary text-[11px] font-bold text-white">
                ✓
              </span>
            ) : (
              <span className="flex h-5 w-5 items-center justify-center rounded-full bg-destructive text-[11px] font-bold text-white">
                !
              </span>
            )}
          </div>

          <div className="min-w-0 flex-1">
            <p
              className={`text-xs font-bold ${
                emailToast.status === "error"
                  ? "text-destructive"
                  : emailToast.status === "success"
                    ? "text-primary"
                    : "text-foreground"
              }`}
            >
              {emailToast.title}
            </p>
            <p className="mt-0.5 text-xs leading-relaxed text-body">
              {emailToast.detail}
            </p>
          </div>

          <button
            type="button"
            onClick={dismissEmailToast}
            aria-label="Tutup notifikasi"
            className="shrink-0 cursor-pointer rounded-full p-1 text-xs text-muted-foreground transition hover:bg-background-subtle hover:text-foreground"
          >
            ✕
          </button>
        </div>
      )}

      {/* PIN Lock & Operator Menu Modal */}
      {isPinModalOpen && (
        <PinLockModal
          collections={collections}
          activeCollectionId={activeCollection?.id ?? null}
          localFolderSupported={localFolderSupported}
          localFolderName={localDirHandle?.name ?? null}
          onSelectLocalFolder={handleSelectLocalFolder}
          onClearLocalFolder={handleClearLocalFolder}
          onClose={() => setIsPinModalOpen(false)}
          onCollectionActivated={reloadActiveCollection}
        />
      )}
    </div>
  );
}
