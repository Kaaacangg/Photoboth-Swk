import type { Metadata } from "next";
import { Suspense } from "react";
import { io } from "next/cache";
import { redirect } from "next/navigation";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import type { CollectionRecord, FrameRecord } from "@/types/database";
import { AdminDashboard } from "@/components/admin/AdminDashboard";

export const metadata: Metadata = {
  title: "Admin",
  description:
    "Panel Admin Koleksi, Editor Koordinat Frame 4R, dan PIN — Photo by Swayanaka.",
};

async function AdminContent() {
  await io();
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login?next=/admin");
  }

  const [collectionsRes, framesRes, settingsRes] = await Promise.all([
    supabase
      .from("collections")
      .select("*")
      .order("created_at", { ascending: false }),
    supabase
      .from("frames")
      .select("*")
      .order("created_at", { ascending: true }),
    supabase
      .from("app_settings")
      .select("updated_at")
      .eq("id", 1)
      .maybeSingle(),
  ]);

  const setupError =
    collectionsRes.error?.message ??
    framesRes.error?.message ??
    settingsRes.error?.message ??
    null;

  return (
    <AdminDashboard
      userEmail={user.email ?? "Tim Swayanaka"}
      initialCollections={(collectionsRes.data ?? []) as CollectionRecord[]}
      initialFrames={(framesRes.data ?? []) as FrameRecord[]}
      initialPinUpdatedAt={settingsRes.data?.updated_at ?? null}
      setupError={setupError}
    />
  );
}

export default function AdminPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-dvh flex-col items-center justify-center gap-3 bg-background text-foreground">
          <div className="h-9 w-9 animate-spin rounded-full border-2 border-secondary border-t-primary" />
          <p className="text-sm font-medium text-muted-foreground">
            Memuat panel admin Photo by Swayanaka...
          </p>
        </div>
      }
    >
      <AdminContent />
    </Suspense>
  );
}
