import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export async function GET() {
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

    const [colRes, frameRes] = await Promise.all([
      supabase
        .from("collections")
        .select("*")
        .order("created_at", { ascending: false }),
      supabase
        .from("frames")
        .select("*")
        .order("created_at", { ascending: true }),
    ]);

    if (colRes.error) {
      return NextResponse.json(
        { error: colRes.error.message },
        { status: 500 },
      );
    }

    if (frameRes.error) {
      return NextResponse.json(
        { error: frameRes.error.message },
        { status: 500 },
      );
    }

    return NextResponse.json({
      collections: colRes.data ?? [],
      frames: frameRes.data ?? [],
    });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "Gagal memuat data koleksi dari Supabase.",
      },
      { status: 500 },
    );
  }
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

    const body = (await request.json().catch(() => null)) as {
      name?: unknown;
    } | null;
    const trimmedName =
      typeof body?.name === "string" ? body.name.trim() : "";

    if (!trimmedName) {
      return NextResponse.json(
        { error: "Nama koleksi wajib diisi." },
        { status: 400 },
      );
    }

    const { count, error: countError } = await supabase
      .from("collections")
      .select("id", { count: "exact", head: true });

    if (countError) {
      console.error("[POST /api/admin/collections] count error:", countError);
      return NextResponse.json(
        { error: countError.message },
        { status: 500 },
      );
    }

    const shouldActivate = (count ?? 0) === 0;

    const { data, error } = await supabase
      .from("collections")
      .insert({ name: trimmedName, is_active: shouldActivate })
      .select("*")
      .single();

    if (error) {
      console.error("[POST /api/admin/collections] insert error:", error);
      return NextResponse.json(
        { error: error.message || "Gagal menyimpan koleksi ke Supabase." },
        { status: 500 },
      );
    }

    return NextResponse.json(
      { collection: data, activated: shouldActivate },
      { status: 201 },
    );
  } catch (err) {
    console.error("[POST /api/admin/collections] unexpected error:", err);
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "Terjadi kesalahan saat membuat koleksi baru.",
      },
      { status: 500 },
    );
  }
}
