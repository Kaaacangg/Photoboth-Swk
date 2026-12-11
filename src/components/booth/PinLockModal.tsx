"use client";

import { useEffect, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import type { CollectionRecord } from "@/types/database";

interface PinLockModalProps {
  collections: CollectionRecord[];
  activeCollectionId: string | null;
  localFolderSupported: boolean;
  localFolderName: string | null;
  onSelectLocalFolder: () => Promise<{
    ok: boolean;
    cancelled?: boolean;
    error?: string;
  }>;
  onClearLocalFolder: () => void;
  onClose: () => void;
  onCollectionActivated: () => Promise<void>;
}

const KEYPAD_DIGITS = ["1", "2", "3", "4", "5", "6", "7", "8", "9"] as const;

export function PinLockModal({
  collections,
  activeCollectionId,
  localFolderSupported,
  localFolderName,
  onSelectLocalFolder,
  onClearLocalFolder,
  onClose,
  onCollectionActivated,
}: PinLockModalProps) {
  const router = useRouter();

  const [pin, setPin] = useState("");
  const [isVerifying, setIsVerifying] = useState(false);
  const [isUnlocked, setIsUnlocked] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [selectedId, setSelectedId] = useState<string>(
    activeCollectionId ?? collections[0]?.id ?? "",
  );
  const [isSwitching, setIsSwitching] = useState(false);
  const [switchStatus, setSwitchStatus] = useState<string | null>(null);
  const [isPickingFolder, setIsPickingFolder] = useState(false);
  const [folderFeedback, setFolderFeedback] = useState<{
    type: "error" | "success";
    text: string;
  } | null>(null);

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        onClose();
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onClose]);

  const appendDigit = (digit: string) => {
    if (isVerifying) return;
    setErrorMsg(null);
    setPin((prev) => (prev.length < 6 ? prev + digit : prev));
  };

  const handleBackspace = () => {
    if (isVerifying) return;
    setErrorMsg(null);
    setPin((prev) => prev.slice(0, -1));
  };

  const handleVerifyPin = async (event?: FormEvent) => {
    if (event) event.preventDefault();
    if (pin.length < 4 || pin.length > 6) {
      setErrorMsg("Masukkan PIN Admin 4–6 digit angka.");
      return;
    }

    setIsVerifying(true);
    setErrorMsg(null);

    try {
      const response = await fetch("/api/pin/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pin }),
      });

      const payload = (await response.json().catch(() => null)) as {
        valid?: boolean;
        message?: string;
      } | null;

      if (!response.ok || !payload?.valid) {
        setErrorMsg(payload?.message ?? "PIN Admin salah. Silakan coba lagi.");
        setPin("");
        return;
      }

      setIsUnlocked(true);
      setPin("");
    } catch {
      setErrorMsg("Gagal memverifikasi PIN. Periksa koneksi internet.");
    } finally {
      setIsVerifying(false);
    }
  };

  const handleActivateSelected = async () => {
    if (!selectedId) return;
    setIsSwitching(true);
    setSwitchStatus(null);
    setErrorMsg(null);

    try {
      const response = await fetch(`/api/admin/collections/${selectedId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "activate" }),
      });

      const payload = (await response.json().catch(() => null)) as {
        error?: string;
      } | null;

      if (!response.ok) {
        throw new Error(
          payload?.error ?? "Gagal mengganti Koleksi Aktif di Supabase.",
        );
      }

      await onCollectionActivated();
      setSwitchStatus("Koleksi aktif berhasil diperbarui untuk /booth.");
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : "Gagal mengganti Koleksi Aktif di Supabase.",
      );
    } finally {
      setIsSwitching(false);
    }
  };

  const handleRefreshOnly = async () => {
    setIsSwitching(true);
    setSwitchStatus(null);
    setErrorMsg(null);
    try {
      await onCollectionActivated();
      setSwitchStatus("Daftar frame berhasil dimuat ulang dari Supabase.");
    } catch {
      setErrorMsg("Gagal memuat ulang frame dari Supabase.");
    } finally {
      setIsSwitching(false);
    }
  };

  const handlePickFolderClick = async () => {
    setIsPickingFolder(true);
    setFolderFeedback(null);
    const result = await onSelectLocalFolder();
    setIsPickingFolder(false);

    if (result.cancelled) return;

    if (result.ok) {
      setFolderFeedback({
        type: "success",
        text: "Folder penyimpanan lokal terhubung. Semua jepretan & hasil FINAL-4R akan tersimpan otomatis.",
      });
    } else if (result.error) {
      setFolderFeedback({
        type: "error",
        text: result.error,
      });
    }
  };

  const handleGoToAdmin = () => {
    router.push("/admin");
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={isUnlocked ? "Menu Operator Booth" : "Kunci PIN Admin"}
      className="no-print fixed inset-0 z-50 flex items-center justify-center bg-brand-navy/60 p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="max-h-[92dvh] w-full max-w-md overflow-y-auto rounded-3xl border border-border-accent bg-surface p-6 shadow-[0_24px_70px_rgba(44,62,80,0.30)] sm:p-7"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <span className="inline-flex rounded-full bg-primary/10 px-3 py-0.5 text-[11px] font-semibold tracking-wider text-primary uppercase">
              {isUnlocked ? "Operator Terverifikasi" : "Akses Operator"}
            </span>
            <h2 className="mt-2 text-xl font-bold text-foreground">
              {isUnlocked ? "Menu Operator Booth" : "Masukkan PIN Admin"}
            </h2>
            <p className="mt-0.5 text-xs text-muted-foreground">
              {isUnlocked
                ? "Kelola folder simpan otomatis, koleksi aktif, atau buka halaman admin."
                : "Masukkan PIN 4–6 digit untuk membuka pengaturan atau ke /admin."}
            </p>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup modal"
            className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-full border border-border bg-background text-muted-foreground transition hover:border-foreground hover:text-foreground"
          >
            ✕
          </button>
        </div>

        {!isUnlocked ? (
          <form
            onSubmit={(e) => void handleVerifyPin(e)}
            className="mt-5 space-y-4"
          >
            <input
              type="password"
              inputMode="numeric"
              autoFocus
              maxLength={6}
              value={pin}
              onChange={(e) => {
                setErrorMsg(null);
                setPin(e.target.value.replace(/\D/g, "").slice(0, 6));
              }}
              placeholder="••••"
              className="h-13 w-full rounded-2xl border border-border-accent bg-background text-center font-mono text-2xl tracking-[0.55em] text-foreground focus:border-primary focus:bg-surface focus:outline-none focus:ring-2 focus:ring-primary/20"
            />

            {/* Touch-friendly numeric keypad */}
            <div className="grid grid-cols-3 gap-2">
              {KEYPAD_DIGITS.map((digit) => (
                <button
                  key={digit}
                  type="button"
                  onClick={() => appendDigit(digit)}
                  className="h-11 cursor-pointer rounded-xl border border-border-accent bg-background text-base font-bold text-foreground transition hover:border-primary hover:bg-background-subtle"
                >
                  {digit}
                </button>
              ))}
              <button
                type="button"
                onClick={() => {
                  setPin("");
                  setErrorMsg(null);
                }}
                className="h-11 cursor-pointer rounded-xl border border-border-accent bg-background text-xs font-semibold text-muted-foreground transition hover:border-foreground hover:text-foreground"
              >
                Hapus
              </button>
              <button
                type="button"
                onClick={() => appendDigit("0")}
                className="h-11 cursor-pointer rounded-xl border border-border-accent bg-background text-base font-bold text-foreground transition hover:border-primary hover:bg-background-subtle"
              >
                0
              </button>
              <button
                type="button"
                onClick={handleBackspace}
                className="h-11 cursor-pointer rounded-xl border border-border-accent bg-background text-sm font-bold text-foreground transition hover:border-primary hover:text-primary"
              >
                ⌫
              </button>
            </div>

            {errorMsg && (
              <div className="rounded-xl border border-destructive/25 bg-destructive/10 px-3.5 py-2.5 text-center text-xs font-medium text-destructive">
                {errorMsg}
              </div>
            )}

            <button
              type="submit"
              disabled={isVerifying || pin.length < 4}
              className="inline-flex h-12 w-full cursor-pointer items-center justify-center rounded-full bg-accent px-6 text-sm font-semibold text-accent-foreground shadow-md shadow-accent/25 transition hover:bg-accent-hover disabled:cursor-not-allowed disabled:opacity-50"
            >
              {isVerifying ? "Memverifikasi..." : "Buka Kunci"}
            </button>
          </form>
        ) : (
          <div className="mt-5 space-y-4">
            {/* Local Folder Auto-Save Section (File System Access API) */}
            <div className="rounded-2xl border border-border-accent bg-background-subtle/60 p-4">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-foreground">
                  Penyimpanan Otomatis Folder Lokal
                </span>
                <span
                  className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                    localFolderName
                      ? "bg-primary/15 text-primary"
                      : "bg-surface-muted text-muted-foreground"
                  }`}
                >
                  <span
                    className={`h-1.5 w-1.5 rounded-full ${
                      localFolderName ? "bg-primary" : "bg-muted-foreground"
                    }`}
                  />
                  {localFolderName ? "Terhubung" : "Belum dipilih"}
                </span>
              </div>

              {!localFolderSupported ? (
                <p className="mt-2 rounded-xl border border-accent/25 bg-accent/10 px-3 py-2 text-[11px] leading-relaxed text-foreground">
                  Browser ini belum mendukung File System Access API (gunakan
                  Google Chrome / Edge desktop). Aplikasi tetap berjalan normal
                  tanpa simpan lokal otomatis.
                </p>
              ) : (
                <div className="mt-2 space-y-2.5">
                  <p className="text-[11px] leading-relaxed text-muted-foreground">
                    {localFolderName ? (
                      <>
                        Folder aktif:{" "}
                        <span className="font-mono font-semibold text-foreground">
                          {localFolderName}
                        </span>
                        . Setiap jepretan (termasuk retake) dan hasil FINAL-4R
                        disimpan otomatis tanpa pop-up download.
                      </>
                    ) : (
                      "Belum ada folder dipilih. Pilih folder di laptop agar semua foto raw & hasil FINAL-4R tersimpan otomatis."
                    )}
                  </p>

                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      disabled={isPickingFolder}
                      onClick={() => void handlePickFolderClick()}
                      className="flex-1 cursor-pointer rounded-full bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground transition hover:bg-primary-hover disabled:opacity-50"
                    >
                      {isPickingFolder
                        ? "Membuka Pemilih..."
                        : localFolderName
                          ? "Ganti Folder Lokal"
                          : "Pilih Folder Penyimpanan Lokal"}
                    </button>

                    {localFolderName && (
                      <button
                        type="button"
                        onClick={() => {
                          onClearLocalFolder();
                          setFolderFeedback(null);
                        }}
                        className="cursor-pointer rounded-full border border-border-accent bg-surface px-3.5 py-2 text-xs font-semibold text-muted-foreground transition hover:border-destructive hover:text-destructive"
                      >
                        Putuskan
                      </button>
                    )}
                  </div>
                </div>
              )}

              {folderFeedback && (
                <p
                  className={`mt-2 text-[11px] font-medium ${
                    folderFeedback.type === "error"
                      ? "text-destructive"
                      : "text-primary"
                  }`}
                >
                  {folderFeedback.text}
                </p>
              )}
            </div>

            {/* Switch active collection directly from /booth */}
            <div className="rounded-2xl border border-border-accent bg-background-subtle/60 p-4">
              <label
                htmlFor="booth-switch-collection"
                className="block text-xs font-semibold text-foreground"
              >
                Ganti Koleksi Aktif di Booth
              </label>

              {collections.length === 0 ? (
                <p className="mt-2 text-xs text-muted-foreground">
                  Belum ada koleksi di database. Buka halaman Admin untuk
                  membuat koleksi dan mengunggah frame.
                </p>
              ) : (
                <div className="mt-2 space-y-2.5">
                  <select
                    id="booth-switch-collection"
                    value={selectedId}
                    onChange={(e) => setSelectedId(e.target.value)}
                    className="h-11 w-full rounded-xl border border-border-accent bg-surface px-3 text-sm text-foreground focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20"
                  >
                    {collections.map((col) => (
                      <option key={col.id} value={col.id}>
                        {col.name}
                        {col.id === activeCollectionId ? " (Aktif)" : ""}
                      </option>
                    ))}
                  </select>

                  <div className="flex gap-2">
                    <button
                      type="button"
                      disabled={isSwitching || !selectedId}
                      onClick={() => void handleActivateSelected()}
                      className="flex-1 cursor-pointer rounded-full bg-primary px-4 py-2.5 text-xs font-semibold text-primary-foreground transition hover:bg-primary-hover disabled:opacity-50"
                    >
                      {isSwitching ? "Menyimpan..." : "Terapkan Koleksi"}
                    </button>
                    <button
                      type="button"
                      disabled={isSwitching}
                      onClick={() => void handleRefreshOnly()}
                      className="cursor-pointer rounded-full border border-border-accent bg-surface px-4 py-2.5 text-xs font-semibold text-foreground transition hover:border-primary hover:text-primary disabled:opacity-50"
                    >
                      Muat Ulang
                    </button>
                  </div>
                </div>
              )}
            </div>

            {errorMsg && (
              <div className="rounded-xl border border-destructive/25 bg-destructive/10 px-3.5 py-2.5 text-xs font-medium text-destructive">
                {errorMsg}
              </div>
            )}

            {switchStatus && (
              <div className="rounded-xl border border-primary/25 bg-primary/10 px-3.5 py-2.5 text-xs font-medium text-primary">
                {switchStatus}
              </div>
            )}

            <div className="flex flex-col gap-2.5 pt-1">
              <button
                type="button"
                onClick={handleGoToAdmin}
                className="inline-flex h-12 w-full cursor-pointer items-center justify-center gap-2 rounded-full bg-accent px-6 text-sm font-semibold text-accent-foreground shadow-md shadow-accent/25 transition hover:bg-accent-hover"
              >
                Buka Halaman /admin →
              </button>

              <button
                type="button"
                onClick={onClose}
                className="inline-flex h-11 w-full cursor-pointer items-center justify-center rounded-full border border-border-accent bg-surface px-6 text-xs font-semibold text-muted-foreground transition hover:border-foreground hover:text-foreground"
              >
                Kembali ke Mode Customer
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
