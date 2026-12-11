import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";

const PIN_PATTERN = /^[0-9]{4,6}$/;

export async function POST(request: Request) {
  try {
    const supabase = await createSupabaseServerClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json(
        { valid: false, message: "Sesi login tidak ditemukan." },
        { status: 401 },
      );
    }

    const body = (await request.json().catch(() => null)) as {
      pin?: unknown;
    } | null;
    const inputPin = typeof body?.pin === "string" ? body.pin.trim() : "";

    if (!PIN_PATTERN.test(inputPin)) {
      return NextResponse.json(
        { valid: false, message: "PIN harus berupa 4–6 digit angka." },
        { status: 400 },
      );
    }

    const { data, error } = await supabase
      .from("app_settings")
      .select("admin_pin")
      .eq("id", 1)
      .maybeSingle();

    if (error) {
      return NextResponse.json(
        {
          valid: false,
          message:
            "Gagal memeriksa PIN Admin. Pastikan schema.sql sudah dijalankan di Supabase.",
        },
        { status: 500 },
      );
    }

    const expectedPin = data?.admin_pin ?? "1234";

    if (inputPin !== expectedPin) {
      return NextResponse.json(
        { valid: false, message: "PIN Admin salah. Silakan coba lagi." },
        { status: 403 },
      );
    }

    return NextResponse.json({ valid: true });
  } catch {
    return NextResponse.json(
      { valid: false, message: "Terjadi kesalahan saat memverifikasi PIN." },
      { status: 500 },
    );
  }
}
