import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { extractStoragePathFromPublicUrl } from "@/types/database";

interface RouteContext {
  params: Promise<{ id: string }>;
}

export async function DELETE(_request: Request, context: RouteContext) {
  try {
    const { id } = await context.params;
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

    const { data: existing } = await supabase
      .from("frames")
      .select("png_url")
      .eq("id", id)
      .maybeSingle();

    if (existing?.png_url) {
      const storagePath = extractStoragePathFromPublicUrl(
        existing.png_url as string,
      );
      if (storagePath) {
        await supabase.storage.from("frames").remove([storagePath]);
      }
    }

    const { error } = await supabase.from("frames").delete().eq("id", id);
    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    return NextResponse.json({ ok: true });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "Gagal menghapus frame di Supabase.",
      },
      { status: 500 },
    );
  }
}
