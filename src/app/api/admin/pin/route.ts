import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";

const PIN_REGEX = /^[0-9]{4,6}$/;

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
      pin?: unknown;
    } | null;
    const pin = typeof body?.pin === "string" ? body.pin.trim() : "";

    if (!PIN_REGEX.test(pin)) {
      return NextResponse.json(
        { error: "PIN Admin harus terdiri dari 4 hingga 6 digit angka (0–9)." },
        { status: 400 },
      );
    }

    const nowIso = new Date().toISOString();
    const { error } = await supabase.from("app_settings").upsert(
      {
        id: 1,
        admin_pin: pin,
        updated_at: nowIso,
      },
      { onConflict: "id" },
    );

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    return NextResponse.json({ ok: true, updated_at: nowIso });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "Gagal memperbarui PIN Admin di Supabase.",
      },
      { status: 500 },
    );
  }
}
