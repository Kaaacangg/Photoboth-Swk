"use client";

import { useState, type FormEvent } from "react";

interface PinSettingsPanelProps {
  lastUpdatedAt: string | null;
  onPinUpdated: (updatedAt: string) => void;
}

const PIN_REGEX = /^[0-9]{4,6}$/;

export function PinSettingsPanel({
  lastUpdatedAt,
  onPinUpdated,
}: PinSettingsPanelProps) {
  const [newPin, setNewPin] = useState("");
  const [confirmPin, setConfirmPin] = useState("");
  const [isSaving, setIsSaving] = useState(false);
  const [feedback, setFeedback] = useState<{
    type: "error" | "success";
    text: string;
  } | null>(null);

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setFeedback(null);

    if (!PIN_REGEX.test(newPin)) {
      setFeedback({
        type: "error",
        text: "PIN Admin harus terdiri dari 4 hingga 6 digit angka (0–9).",
      });
      return;
    }

    if (newPin !== confirmPin) {
      setFeedback({
        type: "error",
        text: "Konfirmasi PIN tidak cocok. Silakan periksa kembali.",
      });
      return;
    }

    setIsSaving(true);

    try {
      const response = await fetch("/api/admin/pin", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pin: newPin }),
      });

      const payload = (await response.json().catch(() => null)) as {
        updated_at?: string;
        error?: string;
      } | null;

      if (!response.ok) {
        throw new Error(
          payload?.error ?? "Gagal memperbarui PIN Admin di Supabase.",
        );
      }

      setNewPin("");
      setConfirmPin("");
      onPinUpdated(payload?.updated_at ?? new Date().toISOString());
      setFeedback({
        type: "success",
        text: "PIN Admin berhasil diperbarui dan langsung berlaku di halaman /booth.",
      });
    } catch (err) {
      setFeedback({
        type: "error",
        text:
          err instanceof Error
            ? err.message
            : "Gagal memperbarui PIN Admin di Supabase.",
      });
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="mx-auto max-w-xl rounded-3xl border border-border-accent bg-surface p-6 shadow-sm sm:p-8">
      <span className="inline-flex rounded-full bg-primary/10 px-3 py-1 text-xs font-semibold text-primary">
        Keamanan Mode Booth
      </span>
      <h2 className="mt-3 text-xl font-bold text-foreground">
        Pengaturan PIN Admin (4–6 Digit)
      </h2>
      <p className="mt-1.5 text-sm leading-relaxed text-body">
        PIN ini digunakan untuk membuka menu operator di halaman{" "}
        <code className="rounded bg-background-subtle px-1.5 py-0.5 font-mono text-xs text-primary">
          /booth
        </code>{" "}
        saat ingin mengganti Koleksi Aktif atau berpindah ke{" "}
        <code className="rounded bg-background-subtle px-1.5 py-0.5 font-mono text-xs text-primary">
          /admin
        </code>
        . PIN bawaan awal adalah{" "}
        <span className="font-mono font-bold text-foreground">1234</span>.
      </p>

      {lastUpdatedAt && (
        <p className="mt-3 text-xs text-muted-foreground">
          Terakhir diperbarui:{" "}
          {new Date(lastUpdatedAt).toLocaleString("id-ID", {
            dateStyle: "medium",
            timeStyle: "short",
          })}
        </p>
      )}

      <form onSubmit={(e) => void handleSubmit(e)} className="mt-6 space-y-4">
        <div>
          <label
            htmlFor="admin-new-pin"
            className="block text-xs font-semibold text-foreground"
          >
            PIN Baru (4–6 digit angka)
          </label>
          <input
            id="admin-new-pin"
            type="password"
            inputMode="numeric"
            pattern="[0-9]{4,6}"
            maxLength={6}
            value={newPin}
            onChange={(e) => setNewPin(e.target.value.replace(/\D/g, ""))}
            placeholder="Contoh: 2745"
            className="mt-1.5 h-12 w-full rounded-xl border border-border-accent bg-background px-4 font-mono text-lg tracking-[0.35em] text-foreground focus:border-primary focus:bg-surface focus:outline-none focus:ring-2 focus:ring-primary/20"
          />
        </div>

        <div>
          <label
            htmlFor="admin-confirm-pin"
            className="block text-xs font-semibold text-foreground"
          >
            Ulangi PIN Baru
          </label>
          <input
            id="admin-confirm-pin"
            type="password"
            inputMode="numeric"
            pattern="[0-9]{4,6}"
            maxLength={6}
            value={confirmPin}
            onChange={(e) => setConfirmPin(e.target.value.replace(/\D/g, ""))}
            placeholder="Ulangi PIN"
            className="mt-1.5 h-12 w-full rounded-xl border border-border-accent bg-background px-4 font-mono text-lg tracking-[0.35em] text-foreground focus:border-primary focus:bg-surface focus:outline-none focus:ring-2 focus:ring-primary/20"
          />
        </div>

        {feedback && (
          <div
            className={`rounded-xl border px-4 py-3 text-xs font-medium ${
              feedback.type === "error"
                ? "border-destructive/25 bg-destructive/10 text-destructive"
                : "border-primary/25 bg-primary/10 text-primary"
            }`}
          >
            {feedback.text}
          </div>
        )}

        <button
          type="submit"
          disabled={isSaving}
          className="inline-flex h-12 w-full cursor-pointer items-center justify-center rounded-full bg-accent px-6 text-sm font-semibold text-accent-foreground shadow-lg shadow-accent/25 transition hover:bg-accent-hover disabled:cursor-not-allowed disabled:opacity-50"
        >
          {isSaving ? "Menyimpan PIN..." : "Simpan PIN Admin"}
        </button>
      </form>
    </div>
  );
}
