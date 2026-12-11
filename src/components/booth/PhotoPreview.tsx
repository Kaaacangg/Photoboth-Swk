"use client";

import { useEffect, useRef, useState } from "react";
import {
  buildDownloadFilename,
  compose4RCanvas,
  type ComposedPrintResult,
} from "@/lib/canvasCompositor";
import type { CapturedPhoto, FrameTemplate } from "@/types/booth";

export interface SendEmailRequest {
  email: string;
  final4RDataUrl: string;
  usedPhotos: CapturedPhoto[];
}

interface PhotoPreviewProps {
  frame: FrameTemplate;
  photos: CapturedPhoto[];
  onFinal4RComposed?: (result: ComposedPrintResult) => void;
  onRetakeAll: () => void;
  onRetakeSingle: (index: number) => void;
  onChangeFrame: () => void;
  onSendEmailInBackground: (payload: SendEmailRequest) => void;
}

const SIMPLE_EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function PhotoPreview({
  frame,
  photos,
  onFinal4RComposed,
  onRetakeAll,
  onRetakeSingle,
  onChangeFrame,
  onSendEmailInBackground,
}: PhotoPreviewProps) {
  const emailInputRef = useRef<HTMLInputElement | null>(null);
  const onFinal4RComposedRef = useRef(onFinal4RComposed);

  useEffect(() => {
    onFinal4RComposedRef.current = onFinal4RComposed;
  }, [onFinal4RComposed]);

  const [composed, setComposed] = useState<ComposedPrintResult | null>(null);
  const [composeError, setComposeError] = useState<string | null>(null);
  const [email, setEmail] = useState("");
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [emailError, setEmailError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;

    async function runCompositing() {
      try {
        const result = await compose4RCanvas(frame, photos);
        if (!cancelled) {
          setComposed(result);
          setComposeError(null);
          onFinal4RComposedRef.current?.(result);
        }
      } catch (err) {
        if (!cancelled) {
          setComposeError(
            err instanceof Error
              ? err.message
              : "Gagal menggabungkan foto ke kanvas 4R.",
          );
        }
      }
    }

    void runCompositing();

    return () => {
      cancelled = true;
    };
  }, [frame, photos]);

  const triggerPrint4R = () => {
    if (!composed) return;
    window.print();
  };

  const handlePrintAndEmail = () => {
    if (!composed) return;

    const trimmedEmail = email.trim();
    if (!trimmedEmail) {
      setEmailError(
        "Masukkan alamat email terlebih dahulu, atau klik Langsung Cetak Saja.",
      );
      emailInputRef.current?.focus();
      return;
    }

    if (!SIMPLE_EMAIL_PATTERN.test(trimmedEmail)) {
      setEmailError(
        "Format alamat email belum valid. Periksa kembali atau klik Langsung Cetak Saja.",
      );
      emailInputRef.current?.focus();
      return;
    }

    setEmailError(null);

    // Kirim frame 4R + foto individual terpakai secara paralel di latar belakang (non-blocking)
    onSendEmailInBackground({
      email: trimmedEmail,
      final4RDataUrl: composed.dataUrl,
      usedPhotos: photos,
    });

    setStatusMessage(
      `Cetak 4R dijalankan. Softcopy frame 4R + ${photos.length} foto individual sedang dikirim ke ${trimmedEmail} di latar belakang.`,
    );

    triggerPrint4R();
  };

  const handlePrintOnly = () => {
    if (!composed) return;
    setEmailError(null);
    setStatusMessage("Menjalankan cetak 4R langsung...");
    triggerPrint4R();
  };

  const handleDownload = () => {
    if (!composed) return;

    const link = document.createElement("a");
    link.href = composed.dataUrl;
    link.download = buildDownloadFilename();
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);

    setStatusMessage(`Foto diunduh sebagai ${link.download}`);
  };

  return (
    <>
      {/* Layar UI Booth (disembunyikan otomatis saat @media print) */}
      <div className="no-print flex min-h-0 flex-1 flex-col items-center justify-center overflow-y-auto px-4 py-4 sm:px-8 sm:py-5">
        <div className="grid w-full max-w-6xl grid-cols-1 items-center gap-6 lg:grid-cols-[minmax(0,1.05fr)_minmax(0,0.95fr)] lg:gap-8">
          {/* Kolom Kiri: Pratinjau Hasil Canvas 4R + Akses Ulang Per Pose */}
          <div className="flex flex-col items-center gap-4">
            <div className="relative flex items-center justify-center">
              <div className="relative aspect-2/3 w-full max-w-[330px] overflow-hidden rounded-2xl border border-border-accent bg-surface shadow-[0_20px_55px_rgba(44,62,80,0.16)] sm:max-w-[370px] lg:max-h-[calc(100dvh-13.5rem)] lg:w-auto">
                {composed ? (
                  <>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={composed.dataUrl}
                      alt={`Hasil cetak 4R ${frame.name}`}
                      className="h-full w-full object-contain"
                    />
                    <div className="absolute bottom-3 right-3 rounded-full bg-brand-navy/85 px-3 py-1 font-mono text-[11px] font-medium text-white backdrop-blur-md">
                      4R · {composed.width}×{composed.height} px
                    </div>
                  </>
                ) : composeError ? (
                  <div className="flex h-full w-full flex-col items-center justify-center gap-3 p-6 text-center">
                    <p className="text-sm font-semibold text-destructive">
                      Gagal Membuat Pratinjau 4R
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {composeError}
                    </p>
                  </div>
                ) : (
                  <div className="flex h-full min-h-[420px] w-[280px] flex-col items-center justify-center gap-3 p-6 text-center sm:w-[330px]">
                    <div className="h-9 w-9 animate-spin rounded-full border-2 border-secondary border-t-primary" />
                    <p className="text-sm font-semibold text-foreground">
                      Menggabungkan foto ke frame 4R...
                    </p>
                    <p className="text-xs text-muted-foreground">
                      Kanvas 1200 × 1800 px (300 DPI)
                    </p>
                  </div>
                )}
              </div>
            </div>

            {/* Thumbnail pose untuk Retake per foto pada mode strip kembar */}
            {frame.photoCount > 1 && (
              <div className="flex flex-wrap items-center justify-center gap-2.5">
                {photos.map((photo, index) => (
                  <button
                    key={photo.id}
                    type="button"
                    onClick={() => onRetakeSingle(index)}
                    className="group inline-flex cursor-pointer items-center gap-2 rounded-full border border-border-accent bg-surface py-1 pl-1.5 pr-3.5 text-xs font-semibold text-foreground shadow-xs transition hover:border-primary hover:text-primary"
                  >
                    <span className="h-7 w-7 overflow-hidden rounded-full border border-border bg-brand-navy">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={photo.dataUrl}
                        alt={`Pose ${photo.poseNumber}`}
                        className="h-full w-full object-cover"
                      />
                    </span>
                    <span>Ulang Pose {photo.poseNumber}</span>
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Kolom Kanan: Panel Cetak 4R, Email Softcopy (Gmail SMTP), Unduh & Retake */}
          <div className="flex flex-col gap-4 rounded-3xl border border-border-accent bg-surface p-6 shadow-[0_14px_45px_rgba(44,62,80,0.08)] sm:p-7">
            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center gap-2">
                <span className="rounded-full bg-primary/10 px-3 py-1 text-xs font-semibold text-primary">
                  {frame.badge}
                </span>
                <span className="rounded-full bg-background-subtle px-3 py-1 text-xs font-medium text-muted-foreground">
                  {frame.name}
                </span>
              </div>
              <h1 className="text-2xl font-bold tracking-tight text-foreground sm:text-3xl">
                Foto Anda Siap Dicetak!
              </h1>
              <p className="text-sm leading-relaxed text-body">
                Periksa hasil gabungan 4R di samping. Jika sudah sesuai, cetak
                sekarang dan dapatkan{" "}
                <span className="font-semibold text-primary">
                  softcopy gratis
                </span>{" "}
                (frame 4R + foto individual) ke email Anda.
              </p>
            </div>

            {/* Form Input Email Softcopy Gratis */}
            <div className="rounded-2xl border border-border-accent bg-background-subtle/70 p-4">
              <label
                htmlFor="customer-email"
                className="block text-sm font-semibold text-foreground"
              >
                Kirim Softcopy Gratis via Email{" "}
                <span className="font-normal text-muted-foreground">
                  (Opsional)
                </span>
              </label>
              <p className="mt-0.5 text-xs text-muted-foreground">
                Anda akan menerima hasil frame 4R beserta {photos.length} foto
                individual yang dipakai di dalam frame.
              </p>
              <input
                ref={emailInputRef}
                id="customer-email"
                type="email"
                value={email}
                onChange={(e) => {
                  setEmail(e.target.value);
                  if (emailError) setEmailError(null);
                }}
                placeholder="nama@email.com"
                autoComplete="email"
                className="mt-3 h-12 w-full rounded-xl border border-border-accent bg-surface px-4 text-sm text-foreground placeholder:text-muted-foreground/75 focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20"
              />
              {emailError && (
                <p className="mt-2 text-xs font-medium text-destructive">
                  {emailError}
                </p>
              )}
            </div>

            {/* Tombol Utama & Sekunder Cetak */}
            <div className="flex flex-col gap-2.5">
              <button
                type="button"
                disabled={!composed}
                onClick={handlePrintAndEmail}
                className="inline-flex h-13 w-full cursor-pointer items-center justify-center gap-2 rounded-full bg-accent px-6 text-base font-semibold text-accent-foreground shadow-lg shadow-accent/25 transition hover:bg-accent-hover disabled:cursor-not-allowed disabled:opacity-50"
              >
                Cetak &amp; Kirim Email
              </button>

              <button
                type="button"
                disabled={!composed}
                onClick={handlePrintOnly}
                className="inline-flex h-12 w-full cursor-pointer items-center justify-center gap-2 rounded-full border-2 border-primary bg-surface px-6 text-sm font-semibold text-primary transition hover:bg-primary hover:text-primary-foreground disabled:cursor-not-allowed disabled:opacity-50 sm:text-base"
              >
                Langsung Cetak Saja
              </button>
            </div>

            {statusMessage && (
              <div className="rounded-xl border border-primary/20 bg-primary/8 px-3.5 py-2.5 text-xs font-medium text-primary">
                {statusMessage}
              </div>
            )}

            {/* Baris Aksi Pendukung: Unduh (Testing), Foto Ulang, Ganti Frame */}
            <div className="grid grid-cols-1 gap-2.5 border-t border-border pt-4 sm:grid-cols-3">
              <button
                type="button"
                disabled={!composed}
                onClick={handleDownload}
                className="inline-flex h-11 cursor-pointer items-center justify-center gap-1.5 rounded-full border border-border-accent bg-background px-4 text-xs font-semibold text-foreground transition hover:border-primary hover:text-primary disabled:cursor-not-allowed disabled:opacity-50"
              >
                Unduh Foto
              </button>

              <button
                type="button"
                onClick={onRetakeAll}
                className="inline-flex h-11 cursor-pointer items-center justify-center gap-1.5 rounded-full border border-border-accent bg-background px-4 text-xs font-semibold text-foreground transition hover:border-accent hover:text-accent"
              >
                Foto Ulang (Retake)
              </button>

              <button
                type="button"
                onClick={onChangeFrame}
                className="inline-flex h-11 cursor-pointer items-center justify-center gap-1.5 rounded-full border border-border-accent bg-background px-4 text-xs font-semibold text-muted-foreground transition hover:border-foreground hover:text-foreground"
              >
                Ganti Frame
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Kontainer Eksklusif Cetak 4R (4x6 in, 0 margin, siap Chrome --kiosk-printing) */}
      {composed && (
        <div className="print-only-4r hidden">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={composed.dataUrl}
            alt="Cetak 4R Photo by Swayanaka"
          />
        </div>
      )}
    </>
  );
}
