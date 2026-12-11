"use client";

import { useCallback, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import type { CollectionRecord, FrameRecord } from "@/types/database";
import { CollectionManager } from "@/components/admin/CollectionManager";
import { FrameCoordinateEditor } from "@/components/admin/FrameCoordinateEditor";
import { PinSettingsPanel } from "@/components/admin/PinSettingsPanel";

interface AdminDashboardProps {
  userEmail: string;
  initialCollections: CollectionRecord[];
  initialFrames: FrameRecord[];
  initialPinUpdatedAt: string | null;
  setupError: string | null;
}

type AdminTab = "collections" | "upload" | "pin";

export function AdminDashboard({
  userEmail,
  initialCollections,
  initialFrames,
  initialPinUpdatedAt,
  setupError,
}: AdminDashboardProps) {
  const router = useRouter();

  const [activeTab, setActiveTab] = useState<AdminTab>("collections");
  const [collections, setCollections] =
    useState<CollectionRecord[]>(initialCollections);
  const [frames, setFrames] = useState<FrameRecord[]>(initialFrames);
  const [selectedCollectionId, setSelectedCollectionId] = useState<string>(
    () =>
      initialCollections.find((c) => c.is_active)?.id ??
      initialCollections[0]?.id ??
      "",
  );
  const [pinUpdatedAt, setPinUpdatedAt] = useState<string | null>(
    initialPinUpdatedAt,
  );
  const [isLoggingOut, setIsLoggingOut] = useState(false);

  const refreshData = useCallback(async () => {
    const response = await fetch("/api/admin/collections", {
      cache: "no-store",
    });

    if (!response.ok) return;

    const payload = (await response.json().catch(() => null)) as {
      collections?: CollectionRecord[];
      frames?: FrameRecord[];
    } | null;

    if (payload?.collections) {
      const nextCols = payload.collections;
      setCollections(nextCols);
      setSelectedCollectionId((prev) =>
        nextCols.some((c) => c.id === prev)
          ? prev
          : nextCols.find((c) => c.is_active)?.id ?? nextCols[0]?.id ?? "",
      );
    }

    if (payload?.frames) {
      setFrames(payload.frames);
    }
  }, []);

  const handleFrameCreated = (newFrame: FrameRecord) => {
    setFrames((prev) => [...prev, newFrame]);
    setSelectedCollectionId(newFrame.collection_id);
  };

  const handleOpenEditorForCollection = (collectionId: string) => {
    setSelectedCollectionId(collectionId);
    setActiveTab("upload");
  };

  const handleLogout = async () => {
    setIsLoggingOut(true);
    const supabase = createSupabaseBrowserClient();
    await supabase.auth.signOut();
    router.replace("/login");
    router.refresh();
  };

  const activeCollection = collections.find((c) => c.is_active) ?? null;

  return (
    <div className="flex min-h-dvh flex-col bg-background text-foreground">
      {/* Top Admin Header */}
      <header className="sticky top-0 z-30 border-b border-border bg-surface/95 backdrop-blur-md">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3.5 sm:px-8">
          <div className="flex items-center gap-3">
            <span
              aria-hidden="true"
              className="h-2.5 w-2.5 rounded-full bg-primary"
            />
            <div>
              <h1 className="text-base font-bold tracking-tight text-foreground sm:text-lg">
                Photo by <span className="text-primary">Swayanaka</span>{" "}
                <span className="font-medium text-muted-foreground">
                  · Admin
                </span>
              </h1>
              <p className="text-[11px] text-muted-foreground">
                Masuk sebagai {userEmail}
                {activeCollection
                  ? ` · Booth Aktif: ${activeCollection.name}`
                  : " · Belum ada koleksi aktif"}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            <Link
              href="/booth"
              className="inline-flex h-10 items-center justify-center gap-1.5 rounded-full bg-accent px-5 text-xs font-semibold text-accent-foreground shadow-sm shadow-accent/25 transition hover:bg-accent-hover"
            >
              Buka Mode Booth →
            </Link>
            <button
              type="button"
              disabled={isLoggingOut}
              onClick={() => void handleLogout()}
              className="inline-flex h-10 cursor-pointer items-center justify-center rounded-full border border-border-accent bg-surface px-4 text-xs font-semibold text-foreground transition hover:border-destructive hover:text-destructive disabled:opacity-50"
            >
              {isLoggingOut ? "Keluar..." : "Keluar"}
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto flex w-full max-w-7xl flex-1 flex-col gap-6 px-4 py-6 sm:px-8 sm:py-8">
        {setupError && (
          <div className="rounded-2xl border border-destructive/30 bg-destructive/10 p-4 text-sm text-destructive">
            <p className="font-bold">Database Supabase belum siap</p>
            <p className="mt-1 text-xs leading-relaxed">
              {setupError} — Pastikan Anda sudah menjalankan file{" "}
              <code className="rounded bg-white/70 px-1.5 py-0.5 font-mono">
                supabase/schema.sql
              </code>{" "}
              di SQL Editor dashboard Supabase lalu muat ulang halaman ini.
            </p>
          </div>
        )}

        {/* Navigation Tabs */}
        <nav
          aria-label="Menu Admin"
          className="flex flex-wrap items-center gap-2 border-b border-border pb-3"
        >
          {(
            [
              {
                id: "collections",
                label: `Koleksi & Frame (${collections.length})`,
              },
              {
                id: "upload",
                label: "Upload PNG & Editor Koordinat",
              },
              {
                id: "pin",
                label: "Pengaturan PIN Admin",
              },
            ] as const
          ).map((tab) => {
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`cursor-pointer rounded-full px-5 py-2 text-xs font-semibold transition sm:text-sm ${
                  isActive
                    ? "bg-primary text-primary-foreground shadow-sm"
                    : "border border-border-accent bg-surface text-foreground hover:border-primary hover:text-primary"
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </nav>

        {/* Tab Views */}
        {activeTab === "collections" && (
          <CollectionManager
            collections={collections}
            frames={frames}
            selectedCollectionId={selectedCollectionId}
            onSelectCollection={setSelectedCollectionId}
            onDataMutated={refreshData}
            onOpenEditorForCollection={handleOpenEditorForCollection}
          />
        )}

        {activeTab === "upload" && (
          <FrameCoordinateEditor
            collections={collections}
            defaultCollectionId={selectedCollectionId}
            onFrameCreated={handleFrameCreated}
          />
        )}

        {activeTab === "pin" && (
          <PinSettingsPanel
            lastUpdatedAt={pinUpdatedAt}
            onPinUpdated={setPinUpdatedAt}
          />
        )}
      </main>
    </div>
  );
}
