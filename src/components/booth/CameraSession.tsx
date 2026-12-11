"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { CapturedPhoto, PhotoCountMode } from "@/types/booth";

export interface RawShotCapturedEvent {
  poseNumber: number;
  takeNumber: number;
  dataUrl: string;
}

interface CameraSessionProps {
  totalPhotos: PhotoCountMode;
  retakeIndex: number | null;
  existingPhotos: CapturedPhoto[];
  initialTakeCounts: number[];
  onRawShotCaptured?: (shot: RawShotCapturedEvent) => void;
  onComplete: (photos: CapturedPhoto[], takeCounts: number[]) => void;
  onBack: () => void;
}

type CameraStatus = "loading" | "ready" | "error";
type CapturePhase = "ready" | "countdown" | "review-shot";

function mapCameraError(err: unknown): string {
  if (!(err instanceof Error)) {
    return "Gagal mengakses kamera. Pastikan izin kamera aktif dan coba lagi.";
  }

  switch (err.name) {
    case "NotAllowedError":
    case "PermissionDeniedError":
      return "Izin akses kamera ditolak. Mohon izinkan kamera pada browser Anda lalu klik Coba Lagi.";
    case "NotFoundError":
    case "DevicesNotFoundError":
      return "Kamera tidak ditemukan. Pastikan webcam atau kamera eksternal sudah terhubung.";
    case "NotReadableError":
    case "TrackStartError":
      return "Kamera sedang digunakan aplikasi lain. Tutup aplikasi lain yang memakai kamera lalu coba lagi.";
    case "OverconstrainedError":
      return "Resolusi kamera tidak didukung. Klik Coba Lagi untuk menggunakan pengaturan standar.";
    default:
      return `Gagal mengakses kamera (${err.name}). Pastikan aplikasi dibuka via HTTPS atau localhost.`;
  }
}

export function CameraSession({
  totalPhotos,
  retakeIndex,
  existingPhotos,
  initialTakeCounts,
  onRawShotCaptured,
  onComplete,
  onBack,
}: CameraSessionProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const runIdRef = useRef(0);
  const timersRef = useRef<number[]>([]);
  const takeCountsRef = useRef<number[]>(
    Array.from({ length: totalPhotos }, (_, idx) => initialTakeCounts[idx] ?? 0),
  );

  const [cameraStatus, setCameraStatus] = useState<CameraStatus>("loading");
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);
  const [selectedDeviceId, setSelectedDeviceId] = useState<string>("");
  const [retryNonce, setRetryNonce] = useState(0);

  const [currentSlotIndex, setCurrentSlotIndex] = useState<number>(
    retakeIndex !== null ? retakeIndex : 0,
  );
  const [phase, setPhase] = useState<CapturePhase>("ready");
  const [countdown, setCountdown] = useState<number | null>(null);
  const [pendingShot, setPendingShot] = useState<CapturedPhoto | null>(null);
  const [pendingTakeNumber, setPendingTakeNumber] = useState<number>(1);
  const [flashKey, setFlashKey] = useState(0);
  const [showFlash, setShowFlash] = useState(false);

  const [sessionPhotos, setSessionPhotos] = useState<(CapturedPhoto | null)[]>(
    () => {
      if (retakeIndex !== null && existingPhotos.length === totalPhotos) {
        return existingPhotos.map((photo, idx) =>
          idx === retakeIndex ? null : photo,
        );
      }
      return Array.from({ length: totalPhotos }, () => null);
    },
  );

  const activePoseNumber = currentSlotIndex + 1;
  const isFinalPoseStep =
    retakeIndex !== null || currentSlotIndex >= totalPhotos - 1;

  const clearScheduledTimers = useCallback(() => {
    for (const id of timersRef.current) {
      window.clearTimeout(id);
    }
    timersRef.current = [];
  }, []);

  const waitMs = useCallback((ms: number, runId: number) => {
    return new Promise<boolean>((resolve) => {
      const id = window.setTimeout(() => {
        timersRef.current = timersRef.current.filter((timerId) => timerId !== id);
        resolve(runIdRef.current === runId);
      }, ms);
      timersRef.current.push(id);
    });
  }, []);

  // Initialize camera stream via getUserMedia and keep stream alive across shots/retakes
  useEffect(() => {
    let cancelled = false;
    let activeStream: MediaStream | null = null;
    const videoEl = videoRef.current;

    async function startCamera() {
      if (
        typeof navigator === "undefined" ||
        !navigator.mediaDevices ||
        !navigator.mediaDevices.getUserMedia
      ) {
        if (!cancelled) {
          setCameraError(
            "Browser tidak mendukung akses kamera atau halaman tidak dibuka melalui HTTPS / localhost.",
          );
          setCameraStatus("error");
        }
        return;
      }

      const primaryVideoConstraints: MediaTrackConstraints = selectedDeviceId
        ? {
            deviceId: { exact: selectedDeviceId },
            width: { ideal: 1920 },
            height: { ideal: 1080 },
          }
        : {
            facingMode: "user",
            width: { ideal: 1920 },
            height: { ideal: 1080 },
          };

      try {
        try {
          activeStream = await navigator.mediaDevices.getUserMedia({
            video: primaryVideoConstraints,
            audio: false,
          });
        } catch (firstError) {
          if (
            firstError instanceof Error &&
            (firstError.name === "OverconstrainedError" ||
              firstError.name === "NotFoundError")
          ) {
            activeStream = await navigator.mediaDevices.getUserMedia({
              video: selectedDeviceId
                ? { deviceId: selectedDeviceId }
                : true,
              audio: false,
            });
          } else {
            throw firstError;
          }
        }

        if (cancelled) {
          activeStream.getTracks().forEach((track) => track.stop());
          return;
        }

        if (videoEl) {
          videoEl.srcObject = activeStream;
          try {
            await videoEl.play();
          } catch {
            // Autoplay may be interrupted if component unmounts immediately
          }
        }

        if (navigator.mediaDevices.enumerateDevices) {
          const allDevices = await navigator.mediaDevices.enumerateDevices();
          if (!cancelled) {
            const videoInputs = allDevices.filter(
              (device) => device.kind === "videoinput",
            );
            setDevices(videoInputs);
          }
        }

        if (!cancelled) {
          setCameraError(null);
          setCameraStatus("ready");
        }
      } catch (err) {
        if (!cancelled) {
          setCameraError(mapCameraError(err));
          setCameraStatus("error");
        }
      }
    }

    void startCamera();

    return () => {
      cancelled = true;
      runIdRef.current += 1;
      clearScheduledTimers();

      if (activeStream) {
        activeStream.getTracks().forEach((track) => track.stop());
      }
      if (videoEl) {
        videoEl.srcObject = null;
      }
    };
  }, [selectedDeviceId, retryNonce, clearScheduledTimers]);

  // Capture a normal (non-mirrored) full-resolution frame from the live <video> element
  const captureNormalFrame = useCallback((poseNumber: number): CapturedPhoto | null => {
    const video = videoRef.current;
    const canvas = canvasRef.current;
    if (!video || !canvas || video.videoWidth === 0 || video.videoHeight === 0) {
      return null;
    }

    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;

    const ctx = canvas.getContext("2d");
    if (!ctx) {
      return null;
    }

    // Explicitly draw with identity transform (non-mirrored) while preview remains mirrored via CSS
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);

    const dataUrl = canvas.toDataURL("image/jpeg", 0.95);
    const now = Date.now();

    return {
      id: `pose-${poseNumber}-${now}`,
      poseNumber,
      dataUrl,
      width: canvas.width,
      height: canvas.height,
      capturedAt: now,
    };
  }, []);

  // Manual single-shot trigger: countdown 3s -> flash -> capture -> instant review
  const handleTakeSinglePhoto = useCallback(async () => {
    if (cameraStatus !== "ready" || phase !== "ready") {
      return;
    }

    runIdRef.current += 1;
    const runId = runIdRef.current;
    clearScheduledTimers();

    setPhase("countdown");
    setPendingShot(null);

    for (const sec of [3, 2, 1]) {
      setCountdown(sec);
      const stillActive = await waitMs(1000, runId);
      if (!stillActive) return;
    }

    setCountdown(null);

    // Trigger full-screen white flash + capture full-quality normal frame
    setFlashKey((prev) => prev + 1);
    setShowFlash(true);

    const poseNumber = currentSlotIndex + 1;
    const captured = captureNormalFrame(poseNumber);

    if (captured) {
      const nextTake = (takeCountsRef.current[currentSlotIndex] ?? 0) + 1;
      takeCountsRef.current[currentSlotIndex] = nextTake;
      setPendingTakeNumber(nextTake);

      // Langsung simpan foto mentah ke folder lokal di latar belakang (dipakai maupun retake)
      onRawShotCaptured?.({
        poseNumber,
        takeNumber: nextTake,
        dataUrl: captured.dataUrl,
      });
    }

    const afterFlash = await waitMs(380, runId);
    if (!afterFlash) return;
    setShowFlash(false);

    if (captured) {
      setPendingShot(captured);
      setPhase("review-shot");
    } else {
      setPhase("ready");
      setCameraError("Gagal menangkap gambar dari kamera. Silakan coba lagi.");
    }
  }, [
    cameraStatus,
    phase,
    clearScheduledTimers,
    waitMs,
    currentSlotIndex,
    captureNormalFrame,
    onRawShotCaptured,
  ]);

  const handleRetakeCurrentShot = useCallback(() => {
    setPendingShot(null);
    setPhase("ready");
  }, []);

  const handleConfirmShot = useCallback(() => {
    if (!pendingShot) return;

    const updatedPhotos = sessionPhotos.map((item, idx) =>
      idx === currentSlotIndex ? pendingShot : item,
    );

    setSessionPhotos(updatedPhotos);
    setPendingShot(null);

    if (retakeIndex !== null || currentSlotIndex >= totalPhotos - 1) {
      const finalized = updatedPhotos.filter(
        (item): item is CapturedPhoto => item !== null,
      );
      if (finalized.length === totalPhotos) {
        onComplete(finalized, [...takeCountsRef.current]);
      } else {
        // Fallback: jump to the first remaining empty slot
        const nextEmpty = updatedPhotos.findIndex((item) => item === null);
        if (nextEmpty >= 0) {
          setCurrentSlotIndex(nextEmpty);
          setPhase("ready");
        }
      }
    } else {
      setCurrentSlotIndex((prev) => prev + 1);
      setPhase("ready");
    }
  }, [
    pendingShot,
    sessionPhotos,
    currentSlotIndex,
    retakeIndex,
    totalPhotos,
    onComplete,
  ]);

  // Allow pressing Space or Enter to trigger shot when ready
  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (cameraStatus !== "ready" || phase !== "ready") return;
      if (event.code === "Space" || event.code === "Enter") {
        const target = event.target as HTMLElement | null;
        if (
          target &&
          (target.tagName === "SELECT" ||
            target.tagName === "BUTTON" ||
            target.tagName === "INPUT")
        ) {
          return;
        }
        event.preventDefault();
        void handleTakeSinglePhoto();
      }
    }

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [cameraStatus, phase, handleTakeSinglePhoto]);

  const handleRetryCamera = () => {
    setCameraStatus("loading");
    setCameraError(null);
    setRetryNonce((prev) => prev + 1);
  };

  const handleSelectDevice = (deviceId: string) => {
    if (phase !== "ready" || deviceId === selectedDeviceId) return;
    setCameraStatus("loading");
    setCameraError(null);
    setSelectedDeviceId(deviceId);
  };

  const handleCancelAndBack = () => {
    runIdRef.current += 1;
    clearScheduledTimers();
    setPhase("ready");
    setCountdown(null);
    setShowFlash(false);
    setPendingShot(null);
    onBack();
  };

  const isReviewingShot = phase === "review-shot" && pendingShot !== null;

  return (
    <div className="relative flex min-h-0 flex-1 flex-col items-center justify-between gap-4 px-4 pb-5 pt-2 sm:px-8 sm:pb-6">
      {/* Hidden offscreen canvas used strictly for non-mirrored photo capture */}
      <canvas ref={canvasRef} className="hidden" aria-hidden="true" />

      {/* Fullscreen white flash overlay */}
      {showFlash && (
        <div
          key={flashKey}
          aria-hidden="true"
          className="animate-booth-flash pointer-events-none fixed inset-0 z-50 bg-white"
        />
      )}

      {/* Main camera / shot review viewport */}
      <div className="relative flex min-h-0 w-full max-w-5xl flex-1 items-center justify-center overflow-hidden rounded-3xl border border-border-accent bg-brand-navy shadow-[0_20px_60px_rgba(44,62,80,0.18)]">
        {/* Live video stays mounted even during review so retake returns instantly */}
        <video
          ref={videoRef}
          autoPlay
          playsInline
          muted
          className={`h-full w-full -scale-x-100 object-cover transition-opacity duration-200 ${
            cameraStatus === "ready" && !isReviewingShot
              ? "opacity-100"
              : "pointer-events-none opacity-0"
          }`}
        />

        {/* Instant non-mirrored review overlay after each capture */}
        {isReviewingShot && pendingShot && (
          <div className="absolute inset-0 z-20 flex items-center justify-center bg-brand-navy">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={pendingShot.dataUrl}
              alt={`Pratinjau Foto ${activePoseNumber}`}
              className="h-full w-full object-contain"
            />
            <div className="pointer-events-none absolute inset-x-4 top-4 flex items-center justify-between gap-3 sm:inset-x-6 sm:top-6">
              <div className="inline-flex items-center gap-2 rounded-full border border-white/20 bg-primary/95 px-4 py-1.5 text-xs font-semibold text-white shadow-md backdrop-blur-md">
                Pratinjau Foto {activePoseNumber} dari {totalPhotos} · Take #
                {pendingTakeNumber}
              </div>
              <div className="hidden rounded-full border border-white/20 bg-brand-navy/80 px-3.5 py-1.5 text-xs font-medium text-white backdrop-blur-md sm:inline-flex">
                Hasil Normal (Tidak Mirror)
              </div>
            </div>
          </div>
        )}

        {/* Subtle corner viewfinder brackets during live preview */}
        {cameraStatus === "ready" && !isReviewingShot && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-4 sm:inset-6"
          >
            <div className="absolute left-0 top-0 h-8 w-8 rounded-tl-xl border-l-2 border-t-2 border-white/40" />
            <div className="absolute right-0 top-0 h-8 w-8 rounded-tr-xl border-r-2 border-t-2 border-white/40" />
            <div className="absolute bottom-0 left-0 h-8 w-8 rounded-bl-xl border-b-2 border-l-2 border-white/40" />
            <div className="absolute bottom-0 right-0 h-8 w-8 rounded-br-xl border-b-2 border-r-2 border-white/40" />
          </div>
        )}

        {/* Top overlay pills inside live camera frame */}
        {cameraStatus === "ready" && !isReviewingShot && (
          <div className="pointer-events-none absolute inset-x-4 top-4 flex items-center justify-between gap-3 sm:inset-x-6 sm:top-6">
            <div className="inline-flex items-center gap-2 rounded-full border border-white/20 bg-brand-navy/80 px-3.5 py-1.5 text-xs font-medium text-white backdrop-blur-md">
              <span className="h-2 w-2 rounded-full bg-accent" />
              {retakeIndex !== null
                ? `Ulang Foto ${activePoseNumber} dari ${totalPhotos}`
                : `Foto ${activePoseNumber} dari ${totalPhotos} · Preview Mirror`}
            </div>

            {devices.length > 1 && phase === "ready" && (
              <label className="pointer-events-auto inline-flex items-center gap-2 rounded-full border border-white/20 bg-brand-navy/80 px-3 py-1.5 text-xs text-white backdrop-blur-md">
                <span className="sr-only">Pilih Kamera</span>
                <select
                  value={selectedDeviceId}
                  onChange={(e) => handleSelectDevice(e.target.value)}
                  className="max-w-[180px] cursor-pointer bg-transparent text-xs text-white focus:outline-none"
                >
                  <option value="" className="bg-brand-navy text-white">
                    Kamera Default
                  </option>
                  {devices.map((device, index) => (
                    <option
                      key={device.deviceId || index}
                      value={device.deviceId}
                      className="bg-brand-navy text-white"
                    >
                      {device.label || `Kamera ${index + 1}`}
                    </option>
                  ))}
                </select>
              </label>
            )}
          </div>
        )}

        {/* Large centered 3-second countdown overlay */}
        {countdown !== null && (
          <div
            key={`countdown-${activePoseNumber}-${countdown}`}
            className="animate-countdown-pop pointer-events-none absolute inset-0 z-30 flex flex-col items-center justify-center bg-brand-navy/25"
          >
            <span className="text-[8rem] font-bold leading-none tracking-tight text-white drop-shadow-[0_10px_40px_rgba(44,62,80,0.85)] sm:text-[11rem]">
              {countdown}
            </span>
            <span className="mt-2 rounded-full bg-primary/90 px-4 py-1 text-sm font-semibold tracking-wider text-primary-foreground uppercase shadow-md backdrop-blur-sm">
              Foto {activePoseNumber} / {totalPhotos}
            </span>
          </div>
        )}

        {/* Loading state */}
        {cameraStatus === "loading" && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 px-6 text-center">
            <div className="h-10 w-10 animate-spin rounded-full border-2 border-secondary/35 border-t-accent" />
            <p className="text-sm font-semibold text-white">
              Menghubungkan ke kamera...
            </p>
            <p className="max-w-sm text-xs text-secondary">
              Jika muncul permintaan izin kamera di browser, silakan klik{" "}
              <span className="font-semibold text-white">Izinkan (Allow)</span>.
            </p>
          </div>
        )}

        {/* Error state */}
        {cameraStatus === "error" && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-4 px-6 text-center">
            <div className="flex h-14 w-14 items-center justify-center rounded-2xl border border-destructive/40 bg-destructive/15 text-white">
              <svg
                xmlns="http://www.w3.org/2000/svg"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.8"
                className="h-7 w-7"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M15.75 10.5l4.72-4.72a.75.75 0 011.28.53v11.38a.75.75 0 01-1.28.53l-4.72-4.72M4.5 18.75h9a2.25 2.25 0 002.25-2.25v-9a2.25 2.25 0 00-2.25-2.25h-9A2.25 2.25 0 002.25 7.5v9a2.25 2.25 0 002.25 2.25z"
                />
                <path strokeLinecap="round" strokeLinejoin="round" d="M3 3l18 18" />
              </svg>
            </div>
            <div className="max-w-md space-y-1.5">
              <h2 className="text-lg font-bold text-white">
                Kamera Tidak Tersedia
              </h2>
              <p className="text-sm leading-relaxed text-secondary">
                {cameraError}
              </p>
            </div>
            <div className="mt-2 flex flex-wrap items-center justify-center gap-3">
              <button
                type="button"
                onClick={handleRetryCamera}
                className="cursor-pointer rounded-full bg-accent px-6 py-2.5 text-sm font-semibold text-accent-foreground shadow-md shadow-accent/25 transition hover:bg-accent-hover"
              >
                Coba Lagi
              </button>
              <button
                type="button"
                onClick={handleCancelAndBack}
                className="cursor-pointer rounded-full border border-white/30 bg-white/10 px-6 py-2.5 text-sm font-semibold text-white transition hover:bg-white hover:text-brand-navy"
              >
                Kembali
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Bottom control bar + mini shot progress */}
      <div className="flex w-full max-w-5xl flex-col items-center justify-between gap-3 sm:flex-row">
        {/* Left: Back button */}
        <div className="flex w-full items-center justify-between sm:w-auto sm:justify-start">
          <button
            type="button"
            disabled={phase === "countdown"}
            onClick={handleCancelAndBack}
            className="cursor-pointer rounded-full border border-primary bg-surface px-5 py-2.5 text-sm font-semibold text-primary transition hover:bg-primary hover:text-primary-foreground disabled:cursor-not-allowed disabled:opacity-45"
          >
            ← {retakeIndex !== null ? "Batal Ulang" : "Ganti Frame"}
          </button>

          {/* Compact progress dots on mobile */}
          <div className="flex items-center gap-2 sm:hidden">
            {sessionPhotos.map((photo, idx) => (
              <div
                key={idx}
                className={`h-2.5 w-2.5 rounded-full transition ${
                  photo
                    ? "bg-primary"
                    : currentSlotIndex === idx
                      ? "bg-accent ring-2 ring-accent/40"
                      : "bg-secondary"
                }`}
              />
            ))}
          </div>
        </div>

        {/* Center: Manual shutter button OR instant review actions */}
        {isReviewingShot ? (
          <div className="flex w-full flex-wrap items-center justify-center gap-3 sm:w-auto">
            <button
              type="button"
              onClick={handleRetakeCurrentShot}
              className="inline-flex h-13 flex-1 cursor-pointer items-center justify-center gap-2 rounded-full border-2 border-primary bg-surface px-6 text-sm font-semibold text-primary transition hover:bg-primary hover:text-primary-foreground sm:flex-none sm:text-base"
            >
              Ulangi Foto Ini (Retake)
            </button>

            <button
              type="button"
              onClick={handleConfirmShot}
              className="inline-flex h-13 flex-1 cursor-pointer items-center justify-center gap-2 rounded-full bg-accent px-8 text-sm font-semibold text-accent-foreground shadow-lg shadow-accent/25 transition hover:bg-accent-hover sm:flex-none sm:text-base"
            >
              {isFinalPoseStep ? "Pakai & Lihat Hasil →" : "Pakai & Lanjut →"}
            </button>
          </div>
        ) : (
          <button
            type="button"
            disabled={cameraStatus !== "ready" || phase !== "ready"}
            onClick={() => void handleTakeSinglePhoto()}
            className="inline-flex h-14 min-w-[240px] cursor-pointer items-center justify-center gap-3 rounded-full bg-accent px-8 text-base font-semibold text-accent-foreground shadow-lg shadow-accent/25 transition hover:bg-accent-hover disabled:cursor-not-allowed disabled:opacity-45"
          >
            <span className="flex h-4 w-4 items-center justify-center rounded-full border-2 border-accent-foreground">
              <span
                className={`h-2 w-2 rounded-full bg-accent-foreground ${
                  phase === "countdown" ? "animate-ping" : ""
                }`}
              />
            </span>
            {phase === "countdown"
              ? `Bersiap Foto ${activePoseNumber}/${totalPhotos}...`
              : retakeIndex !== null
                ? `Ambil Foto ${activePoseNumber}`
                : totalPhotos === 1
                  ? "Ambil Foto"
                  : `Ambil Foto ${activePoseNumber} dari ${totalPhotos}`}
          </button>
        )}

        {/* Right: Mini shot strip indicators on desktop */}
        <div className="hidden items-center gap-2 sm:flex">
          {sessionPhotos.map((photo, idx) => {
            const isActiveSlot = currentSlotIndex === idx;
            const previewImg =
              isActiveSlot && isReviewingShot && pendingShot
                ? pendingShot.dataUrl
                : photo?.dataUrl ?? null;

            return (
              <div
                key={idx}
                className={`relative h-12 w-16 overflow-hidden rounded-xl border transition ${
                  isActiveSlot
                    ? "border-accent bg-surface ring-2 ring-accent/30"
                    : photo
                      ? "border-primary bg-surface"
                      : "border-border-accent bg-surface-muted"
                }`}
              >
                {previewImg ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={previewImg}
                    alt={`Thumbnail foto ${idx + 1}`}
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <div className="flex h-full w-full items-center justify-center text-xs font-semibold text-muted-foreground">
                    {idx + 1}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
