import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { normalizeSlots } from "@/types/database";
import type { PhotoCountMode } from "@/types/booth";

function slugifyFileName(name: string): string {
  const base = name.replace(/\.png$/i, "");
  const clean = base
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return clean || "frame";
}

export async function POST(request: Request) {
  try {
    const supabase = await createSupabaseServerClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json(
        { error: "Sesi login berakhir. Silakan login kembali." },
        { status: 401 },
      );
    }

    const formData = await request.formData();
    const file = formData.get("file");
    const collectionId = String(formData.get("collection_id") ?? "").trim();
    const name = String(formData.get("name") ?? "").trim();
    const modeNum = Number(formData.get("mode"));
    const slotsRaw = String(formData.get("slots_json") ?? "[]");

    if (!(file instanceof File)) {
      return NextResponse.json(
        { error: "File PNG frame wajib diunggah." },
        { status: 400 },
      );
    }

    if (!collectionId || !name) {
      return NextResponse.json(
        { error: "Koleksi tujuan dan nama frame wajib diisi." },
        { status: 400 },
      );
    }

    const mode: PhotoCountMode =
      modeNum === 1 || modeNum === 2 || modeNum === 3 ? modeNum : 1;

    let parsedSlots: unknown = [];
    try {
      parsedSlots = JSON.parse(slotsRaw);
    } catch {
      parsedSlots = [];
    }
    const normalizedSlots = normalizeSlots(parsedSlots, mode);

    const storagePath = `${collectionId}/${Date.now()}-${slugifyFileName(
      file.name,
    )}.png`;

    const arrayBuffer = await file.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);

    const { error: uploadError } = await supabase.storage
      .from("frames")
      .upload(storagePath, buffer, {
        contentType: "image/png",
        cacheControl: "3600",
        upsert: false,
      });

    if (uploadError) {
      console.error("[POST /api/admin/frames] storage upload error:", uploadError);
      return NextResponse.json(
        { error: `Gagal mengunggah PNG ke Storage: ${uploadError.message}` },
        { status: 500 },
      );
    }

    const { data: publicUrlData } = supabase.storage
      .from("frames")
      .getPublicUrl(storagePath);

    const { data: inserted, error: insertError } = await supabase
      .from("frames")
      .insert({
        collection_id: collectionId,
        name,
        mode,
        png_url: publicUrlData.publicUrl,
        slots_json: normalizedSlots,
      })
      .select("*")
      .single();

    if (insertError || !inserted) {
      await supabase.storage.from("frames").remove([storagePath]);
      console.error("[POST /api/admin/frames] insert error:", insertError);
      return NextResponse.json(
        {
          error:
            insertError?.message ?? "Gagal menyimpan data frame ke database.",
        },
        { status: 500 },
      );
    }

    return NextResponse.json({ frame: inserted }, { status: 201 });
  } catch (err) {
    console.error("[POST /api/admin/frames] unexpected error:", err);
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "Terjadi kesalahan saat mengunggah frame.",
      },
      { status: 500 },
    );
  }
}
