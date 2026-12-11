"use client";

import { useRef, useState, type FormEvent } from "react";
import type { CollectionRecord, FrameRecord } from "@/types/database";

interface CollectionManagerProps {
  collections: CollectionRecord[];
  frames: FrameRecord[];
  selectedCollectionId: string;
  onSelectCollection: (id: string) => void;
  onDataMutated: () => Promise<void>;
  onOpenEditorForCollection: (collectionId: string) => void;
}

function getErrorText(err: unknown, fallback: string): string {
  if (err instanceof Error && err.message) return err.message;
  if (
    typeof err === "object" &&
    err !== null &&
    "message" in err &&
    typeof (err as { message?: unknown }).message === "string"
  ) {
    return (err as { message: string }).message;
  }
  return fallback;
}

export function CollectionManager({
  collections,
  frames,
  selectedCollectionId,
  onSelectCollection,
  onDataMutated,
  onOpenEditorForCollection,
}: CollectionManagerProps) {
  const newInputRef = useRef<HTMLInputElement | null>(null);
  const [newCollectionName, setNewCollectionName] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingName, setEditingName] = useState("");
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{
    type: "error" | "success";
    text: string;
  } | null>(null);

  const selectedCollection =
    collections.find((c) => c.id === selectedCollectionId) ??
    collections[0] ??
    null;

  const selectedFrames = selectedCollection
    ? frames.filter((f) => f.collection_id === selectedCollection.id)
    : [];

  const handleCreateCollection = async (event: FormEvent) => {
    event.preventDefault();
    const trimmed = newCollectionName.trim();

    if (!trimmed) {
      setFeedback({
        type: "error",
        text: "Ketik nama koleksi terlebih dahulu (misal: Event Wisuda).",
      });
      newInputRef.current?.focus();
      return;
    }

    setBusyKey("create");
    setFeedback(null);

    try {
      const response = await fetch("/api/admin/collections", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: trimmed }),
      });

      const payload = (await response.json().catch(() => null)) as {
        collection?: CollectionRecord;
        activated?: boolean;
        error?: string;
      } | null;

      if (!response.ok || !payload?.collection) {
        throw new Error(
          payload?.error ?? "Gagal membuat koleksi baru di Supabase.",
        );
      }

      setNewCollectionName("");
      await onDataMutated();
      onSelectCollection(payload.collection.id);
      setFeedback({
        type: "success",
        text: payload.activated
          ? `Koleksi "${trimmed}" dibuat dan langsung diaktifkan untuk Booth.`
          : `Koleksi "${trimmed}" berhasil dibuat.`,
      });
    } catch (err) {
      setFeedback({
        type: "error",
        text: getErrorText(err, "Gagal membuat koleksi baru."),
      });
    } finally {
      setBusyKey(null);
    }
  };

  const handleActivateCollection = async (collection: CollectionRecord) => {
    setBusyKey(`activate-${collection.id}`);
    setFeedback(null);

    try {
      const response = await fetch(`/api/admin/collections/${collection.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "activate" }),
      });

      const payload = (await response.json().catch(() => null)) as {
        ok?: boolean;
        error?: string;
      } | null;

      if (!response.ok) {
        throw new Error(
          payload?.error ?? "Gagal mengaktifkan koleksi untuk Booth.",
        );
      }

      await onDataMutated();
      setFeedback({
        type: "success",
        text: `Koleksi "${collection.name}" sekarang aktif untuk halaman /booth.`,
      });
    } catch (err) {
      setFeedback({
        type: "error",
        text: getErrorText(err, "Gagal mengaktifkan koleksi untuk Booth."),
      });
    } finally {
      setBusyKey(null);
    }
  };

  const handleSaveRename = async (collectionId: string) => {
    const trimmed = editingName.trim();
    if (!trimmed) {
      setFeedback({
        type: "error",
        text: "Nama koleksi tidak boleh kosong.",
      });
      return;
    }

    setBusyKey(`rename-${collectionId}`);
    setFeedback(null);

    try {
      const response = await fetch(`/api/admin/collections/${collectionId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: trimmed }),
      });

      const payload = (await response.json().catch(() => null)) as {
        error?: string;
      } | null;

      if (!response.ok) {
        throw new Error(payload?.error ?? "Gagal mengubah nama koleksi.");
      }

      setEditingId(null);
      setEditingName("");
      await onDataMutated();
      setFeedback({
        type: "success",
        text: `Nama koleksi diperbarui menjadi "${trimmed}".`,
      });
    } catch (err) {
      setFeedback({
        type: "error",
        text: getErrorText(err, "Gagal mengubah nama koleksi."),
      });
    } finally {
      setBusyKey(null);
    }
  };

  const handleDeleteCollection = async (collection: CollectionRecord) => {
    const relatedFrames = frames.filter(
      (f) => f.collection_id === collection.id,
    );
    const confirmed = window.confirm(
      `Hapus koleksi "${collection.name}" beserta ${relatedFrames.length} frame di dalamnya? Tindakan ini tidak dapat dibatalkan.`,
    );
    if (!confirmed) return;

    setBusyKey(`delete-${collection.id}`);
    setFeedback(null);

    try {
      const response = await fetch(`/api/admin/collections/${collection.id}`, {
        method: "DELETE",
      });

      const payload = (await response.json().catch(() => null)) as {
        error?: string;
      } | null;

      if (!response.ok) {
        throw new Error(payload?.error ?? "Gagal menghapus koleksi.");
      }

      await onDataMutated();
      setFeedback({
        type: "success",
        text: `Koleksi "${collection.name}" berhasil dihapus.`,
      });
    } catch (err) {
      setFeedback({
        type: "error",
        text: getErrorText(err, "Gagal menghapus koleksi."),
      });
    } finally {
      setBusyKey(null);
    }
  };

  const handleDeleteFrame = async (frame: FrameRecord) => {
    const confirmed = window.confirm(
      `Hapus frame "${frame.name}"? File PNG di storage juga akan dihapus.`,
    );
    if (!confirmed) return;

    setBusyKey(`delete-frame-${frame.id}`);
    setFeedback(null);

    try {
      const response = await fetch(`/api/admin/frames/${frame.id}`, {
        method: "DELETE",
      });

      const payload = (await response.json().catch(() => null)) as {
        error?: string;
      } | null;

      if (!response.ok) {
        throw new Error(payload?.error ?? "Gagal menghapus frame.");
      }

      await onDataMutated();
      setFeedback({
        type: "success",
        text: `Frame "${frame.name}" berhasil dihapus.`,
      });
    } catch (err) {
      setFeedback({
        type: "error",
        text: getErrorText(err, "Gagal menghapus frame."),
      });
    } finally {
      setBusyKey(null);
    }
  };

  return (
    <div className="space-y-4">
      {feedback && (
        <div
          role="status"
          className={`rounded-2xl border px-4 py-3 text-xs font-medium ${
            feedback.type === "error"
              ? "border-destructive/25 bg-destructive/10 text-destructive"
              : "border-primary/25 bg-primary/10 text-primary"
          }`}
        >
          {feedback.text}
        </div>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)]">
        {/* Kiri: Daftar & Form Koleksi */}
        <div className="flex flex-col gap-4 rounded-3xl border border-border-accent bg-surface p-5 shadow-sm sm:p-6">
          <div>
            <h2 className="text-base font-bold text-foreground">
              Manajemen Koleksi
            </h2>
            <p className="mt-0.5 text-xs text-muted-foreground">
              Kelompokkan frame per event atau operator. Hanya 1 koleksi yang
              aktif di halaman /booth dalam satu waktu.
            </p>
          </div>

          <form
            onSubmit={(e) => void handleCreateCollection(e)}
            className="flex gap-2"
          >
            <input
              ref={newInputRef}
              type="text"
              value={newCollectionName}
              onChange={(e) => setNewCollectionName(e.target.value)}
              placeholder="Nama koleksi baru (misal: Event Wisuda)"
              className="h-11 flex-1 rounded-xl border border-border-accent bg-background px-3.5 text-sm text-foreground placeholder:text-muted-foreground/70 focus:border-primary focus:bg-surface focus:outline-none focus:ring-2 focus:ring-primary/20"
            />
            <button
              type="submit"
              disabled={busyKey === "create"}
              className="inline-flex h-11 shrink-0 cursor-pointer items-center justify-center rounded-xl bg-accent px-4 text-xs font-semibold text-accent-foreground shadow-sm transition hover:bg-accent-hover disabled:cursor-not-allowed disabled:opacity-50"
            >
              {busyKey === "create" ? "Menambah..." : "+ Buat"}
            </button>
          </form>

          {collections.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-border-accent bg-background-subtle/50 p-6 text-center">
              <p className="text-sm font-semibold text-foreground">
                Belum ada koleksi
              </p>
              <p className="mt-1 text-xs text-muted-foreground">
                Buat koleksi pertama Anda di atas, lalu unggah desain frame PNG
                transparan.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {collections.map((collection) => {
                const count = frames.filter(
                  (f) => f.collection_id === collection.id,
                ).length;
                const isSelected = selectedCollection?.id === collection.id;
                const isEditing = editingId === collection.id;

                return (
                  <div
                    key={collection.id}
                    onClick={() => onSelectCollection(collection.id)}
                    className={`cursor-pointer rounded-2xl border p-4 transition ${
                      isSelected
                        ? "border-primary bg-background-subtle/60 ring-2 ring-primary/15"
                        : "border-border-accent bg-background hover:border-primary/40"
                    }`}
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      {isEditing ? (
                        <div
                          className="flex flex-1 items-center gap-2"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <input
                            type="text"
                            value={editingName}
                            onChange={(e) => setEditingName(e.target.value)}
                            className="h-9 flex-1 rounded-lg border border-primary bg-surface px-2.5 text-sm text-foreground focus:outline-none"
                          />
                          <button
                            type="button"
                            disabled={busyKey === `rename-${collection.id}`}
                            onClick={() => void handleSaveRename(collection.id)}
                            className="cursor-pointer rounded-lg bg-primary px-3 py-1.5 text-xs font-semibold text-white hover:bg-primary-hover"
                          >
                            Simpan
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setEditingId(null);
                              setEditingName("");
                            }}
                            className="cursor-pointer rounded-lg border border-border-accent bg-surface px-2.5 py-1.5 text-xs font-medium text-muted-foreground"
                          >
                            Batal
                          </button>
                        </div>
                      ) : (
                        <div>
                          <div className="flex flex-wrap items-center gap-2">
                            <h3 className="text-sm font-bold text-foreground">
                              {collection.name}
                            </h3>
                            {collection.is_active && (
                              <span className="rounded-full bg-primary px-2.5 py-0.5 text-[11px] font-semibold text-primary-foreground">
                                Aktif di Booth
                              </span>
                            )}
                          </div>
                          <p className="mt-0.5 text-xs text-muted-foreground">
                            {count} frame tersimpan
                          </p>
                        </div>
                      )}
                    </div>

                    {!isEditing && (
                      <div
                        className="mt-3 flex flex-wrap items-center gap-2"
                        onClick={(e) => e.stopPropagation()}
                      >
                        {!collection.is_active && (
                          <button
                            type="button"
                            disabled={busyKey === `activate-${collection.id}`}
                            onClick={() =>
                              void handleActivateCollection(collection)
                            }
                            className="cursor-pointer rounded-full bg-primary px-3.5 py-1.5 text-xs font-semibold text-primary-foreground transition hover:bg-primary-hover disabled:opacity-50"
                          >
                            {busyKey === `activate-${collection.id}`
                              ? "Mengaktifkan..."
                              : "Aktifkan untuk Booth"}
                          </button>
                        )}

                        <button
                          type="button"
                          onClick={() => {
                            setEditingId(collection.id);
                            setEditingName(collection.name);
                          }}
                          className="cursor-pointer rounded-full border border-border-accent bg-surface px-3 py-1.5 text-xs font-semibold text-foreground transition hover:border-primary hover:text-primary"
                        >
                          Ubah Nama
                        </button>

                        <button
                          type="button"
                          disabled={busyKey === `delete-${collection.id}`}
                          onClick={() => void handleDeleteCollection(collection)}
                          className="cursor-pointer rounded-full border border-destructive/25 bg-surface px-3 py-1.5 text-xs font-semibold text-destructive transition hover:bg-destructive hover:text-white disabled:opacity-50"
                        >
                          Hapus
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Kanan: Daftar Frame dalam Koleksi Terpilih */}
        <div className="flex flex-col gap-4 rounded-3xl border border-border-accent bg-surface p-5 shadow-sm sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-bold text-foreground">
                {selectedCollection
                  ? `Frame di "${selectedCollection.name}"`
                  : "Daftar Frame"}
              </h2>
              <p className="mt-0.5 text-xs text-muted-foreground">
                {selectedCollection
                  ? `${selectedFrames.length} desain PNG siap digunakan di kanvas 4R.`
                  : "Pilih koleksi di sisi kiri untuk melihat daftar frame."}
              </p>
            </div>

            {selectedCollection && (
              <button
                type="button"
                onClick={() => onOpenEditorForCollection(selectedCollection.id)}
                className="cursor-pointer rounded-full bg-accent px-4 py-2 text-xs font-semibold text-accent-foreground shadow-sm transition hover:bg-accent-hover"
              >
                + Upload Frame Baru
              </button>
            )}
          </div>

          {!selectedCollection ? (
            <div className="flex flex-1 items-center justify-center rounded-2xl border border-dashed border-border-accent bg-background-subtle/40 p-8 text-center text-xs text-muted-foreground">
              Belum ada koleksi yang dipilih.
            </div>
          ) : selectedFrames.length === 0 ? (
            <div className="flex flex-1 flex-col items-center justify-center gap-3 rounded-2xl border border-dashed border-border-accent bg-background-subtle/40 p-8 text-center">
              <p className="text-sm font-semibold text-foreground">
                Koleksi ini belum memiliki frame
              </p>
              <p className="max-w-xs text-xs text-muted-foreground">
                Unggah desain PNG transparan 1200 × 1800 px dan atur koordinat
                slot fotonya di Editor Koordinat.
              </p>
              <button
                type="button"
                onClick={() => onOpenEditorForCollection(selectedCollection.id)}
                className="cursor-pointer rounded-full bg-primary px-5 py-2 text-xs font-semibold text-primary-foreground hover:bg-primary-hover"
              >
                Buka Editor Upload Frame
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              {selectedFrames.map((frame) => (
                <div
                  key={frame.id}
                  className="flex flex-col overflow-hidden rounded-2xl border border-border-accent bg-background shadow-xs"
                >
                  <div className="flex items-center justify-center bg-background-subtle/70 p-4">
                    <div className="relative aspect-2/3 w-36 overflow-hidden rounded-lg border border-border bg-white shadow-xs">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={frame.png_url}
                        alt={frame.name}
                        className="h-full w-full object-contain"
                      />
                    </div>
                  </div>
                  <div className="flex flex-1 flex-col justify-between gap-2 p-3.5">
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <h3 className="truncate text-sm font-bold text-foreground">
                          {frame.name}
                        </h3>
                        <span className="shrink-0 rounded-full bg-primary/10 px-2.5 py-0.5 text-[11px] font-semibold text-primary">
                          {frame.mode} Foto
                        </span>
                      </div>
                      <p className="mt-1 font-mono text-[10px] text-muted-foreground">
                        {Array.isArray(frame.slots_json)
                          ? `${frame.slots_json.length} slot tersimpan`
                          : "Koordinat default"}
                        {frame.mode > 1 ? " · Strip kembar (+600px)" : ""}
                      </p>
                    </div>

                    <button
                      type="button"
                      disabled={busyKey === `delete-frame-${frame.id}`}
                      onClick={() => void handleDeleteFrame(frame)}
                      className="mt-1 w-full cursor-pointer rounded-full border border-destructive/25 bg-surface py-1.5 text-xs font-semibold text-destructive transition hover:bg-destructive hover:text-white disabled:opacity-50"
                    >
                      {busyKey === `delete-frame-${frame.id}`
                        ? "Menghapus..."
                        : "Hapus Frame"}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
