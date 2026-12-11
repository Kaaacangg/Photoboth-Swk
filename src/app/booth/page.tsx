import type { Metadata } from "next";
import { Suspense } from "react";
import { io } from "next/cache";
import { redirect } from "next/navigation";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import {
  mapFrameRecordToTemplate,
  type CollectionRecord,
  type FrameRecord,
} from "@/types/database";
import { BoothExperience } from "@/components/booth/BoothExperience";

export const metadata: Metadata = {
  title: "Booth",
  description: "Mode Photobooth Layar Penuh — Photo by Swayanaka.",
};

async function BoothContent() {
  await io();
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login?next=/booth");
  }

  const { data: collectionsData, error: collectionsError } = await supabase
    .from("collections")
    .select("*")
    .order("created_at", { ascending: false });

  if (collectionsError) {
    return (
      <BoothExperience
        initialCollections={[]}
        initialActiveCollection={null}
        initialFrames={[]}
        initialLoadError={collectionsError.message}
      />
    );
  }

  const collections = (collectionsData ?? []) as CollectionRecord[];
  const activeCollection = collections.find((col) => col.is_active) ?? null;

  if (!activeCollection) {
    return (
      <BoothExperience
        initialCollections={collections}
        initialActiveCollection={null}
        initialFrames={[]}
        initialLoadError={null}
      />
    );
  }

  const { data: framesData, error: framesError } = await supabase
    .from("frames")
    .select("*")
    .eq("collection_id", activeCollection.id)
    .order("created_at", { ascending: true });

  const mappedFrames = framesError
    ? []
    : ((framesData ?? []) as FrameRecord[]).map(mapFrameRecordToTemplate);

  return (
    <BoothExperience
      initialCollections={collections}
      initialActiveCollection={activeCollection}
      initialFrames={mappedFrames}
      initialLoadError={framesError?.message ?? null}
    />
  );
}

export default function BoothPage() {
  return (
    <Suspense
      fallback={
        <div className="flex h-dvh w-screen flex-col items-center justify-center gap-3 bg-background text-foreground">
          <div className="h-9 w-9 animate-spin rounded-full border-2 border-secondary border-t-primary" />
          <p className="text-sm font-medium text-muted-foreground">
            Menyiapkan mode photobooth Photo by Swayanaka...
          </p>
        </div>
      }
    >
      <BoothContent />
    </Suspense>
  );
}
