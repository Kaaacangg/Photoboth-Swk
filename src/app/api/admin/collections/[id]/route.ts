import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { extractStoragePathFromPublicUrl } from "@/types/database";

interface RouteContext {
  params: Promise<{ id: string }>;
}

export async function PATCH(request: Request, context: RouteContext) {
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

    const body = (await request.json().catch(() => null)) as {
      action?: unknown;
      name?: unknown;
    } | null;

    if (body?.action === "activate") {
      const { error: rpcError } = await supabase.rpc("set_active_collection", {
        target_collection_id: id,
      });

      if (rpcError) {
        // Fallback jika fungsi RPC belum dibuat di SQL Editor
        const { error: resetErr } = await supabase
          .from("collections")
          .update({ is_active: false })
          .eq("is_active", true);
        if (resetErr) {
          return NextResponse.json(
            { error: resetErr.message },
            { status: 500 },
          );
        }

        const { error: setErr } = await supabase
          .from("collections")
          .update({ is_active: true })
          .eq("id", id);
        if (setErr) {
          return NextResponse.json({ error: setErr.message }, { status: 500 });
        }
      }

      return NextResponse.json({ ok: true });
    }

    const trimmedName =
      typeof body?.name === "string" ? body.name.trim() : "";
    if (!trimmedName) {
      return NextResponse.json(
        { error: "Nama koleksi baru tidak boleh kosong." },
        { status: 400 },
      );
    }

    const { data, error } = await supabase
      .from("collections")
      .update({ name: trimmedName })
      .eq("id", id)
      .select("*")
      .single();

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    return NextResponse.json({ collection: data });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "Gagal memperbarui koleksi di Supabase.",
      },
      { status: 500 },
    );
  }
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

    const { data: relatedFrames } = await supabase
      .from("frames")
      .select("png_url")
      .eq("collection_id", id);

    const storagePaths = (relatedFrames ?? [])
      .map((frame) => extractStoragePathFromPublicUrl(frame.png_url as string))
      .filter((path): path is string => path !== null);

    if (storagePaths.length > 0) {
      await supabase.storage.from("frames").remove(storagePaths);
    }

    const { error } = await supabase.from("collections").delete().eq("id", id);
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
            : "Gagal menghapus koleksi di Supabase.",
      },
      { status: 500 },
    );
  }
}
