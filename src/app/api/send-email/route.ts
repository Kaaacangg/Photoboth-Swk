import { NextResponse } from "next/server";
import nodemailer from "nodemailer";
import { createSupabaseServerClient } from "@/lib/supabase/server";

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MAX_ATTACHMENTS = 4; // 1 hasil akhir frame 4R + maksimal 3 foto individual
const MAX_TOTAL_BYTES = 4 * 1024 * 1024; // Aman di bawah batas 4,5 MB payload Vercel

interface IncomingAttachment {
  filename?: unknown;
  contentBase64?: unknown;
}

interface SendEmailBody {
  email?: unknown;
  attachments?: unknown;
  // Kompatibilitas mundur format tunggal
  imageBase64?: unknown;
  filename?: unknown;
}

function getDefaultFilename(): string {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `photo-by-swayanaka-${year}-${month}-${day}_FINAL-4R.jpg`;
}

function sanitizeFilename(input: unknown, fallback: string): string {
  if (typeof input !== "string" || !input.trim()) {
    return fallback;
  }
  const cleaned = input
    .trim()
    .replace(/[^a-zA-Z0-9._-]/g, "-")
    .replace(/-+/g, "-");

  if (!cleaned) return fallback;
  return cleaned.toLowerCase().endsWith(".jpg") ||
    cleaned.toLowerCase().endsWith(".jpeg")
    ? cleaned
    : `${cleaned}.jpg`;
}

function buildEmailHtml(filenames: string[]): string {
  const extraCount = Math.max(0, filenames.length - 1);
  const fileListItems = filenames
    .map(
      (name) =>
        `<li style="margin:4px 0;color:#2C3E50;font-size:13px;"><strong>${name}</strong></li>`,
    )
    .join("");

  const summaryText =
    extraCount > 0
      ? `Softcopy <strong>1 hasil akhir frame 4R</strong> beserta <strong>${extraCount} foto individual</strong> yang dipakai sudah kami lampirkan di email ini.`
      : `Softcopy foto 4R Anda sudah kami lampirkan di email ini.`;

  return `<!DOCTYPE html>
<html lang="id">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>Ini hasil fotomu dari Photo by Swayanaka!</title>
  </head>
  <body style="margin:0;padding:24px;background-color:#F8F9FA;font-family:'Segoe UI',Arial,sans-serif;color:#2C3E50;">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:560px;margin:0 auto;background-color:#FFFFFF;border-radius:18px;overflow:hidden;border:1px solid #E7EDF5;">
      <tr>
        <td style="height:6px;background:linear-gradient(90deg,#005A6A 0%,#FF6B35 50%,#005A6A 100%);"></td>
      </tr>
      <tr>
        <td style="padding:32px 28px 18px 28px;text-align:center;">
          <div style="display:inline-block;padding:6px 14px;border-radius:999px;background-color:#EFF3F8;color:#005A6A;font-size:11px;font-weight:700;letter-spacing:1.4px;text-transform:uppercase;">
            Softcopy Foto 4R &amp; Individual
          </div>
          <h1 style="margin:16px 0 8px 0;font-size:24px;line-height:1.3;color:#2C3E50;">
            Ini hasil fotomu dari <span style="color:#005A6A;">Photo by Swayanaka</span>!
          </h1>
          <p style="margin:0;font-size:14px;line-height:1.65;color:#364153;">
            Terima kasih sudah mengabadikan momen spesial bersama kami. ${summaryText}
          </p>
        </td>
      </tr>
      <tr>
        <td style="padding:0 28px 28px 28px;">
          <div style="padding:16px 18px;border-radius:14px;background-color:#EFF3F8;border:1px solid #E7EDF5;">
            <p style="margin:0 0 8px 0;font-size:12px;font-weight:700;color:#005A6A;text-transform:uppercase;letter-spacing:0.6px;">
              Lampiran (${filenames.length} file):
            </p>
            <ul style="margin:0;padding-left:18px;">
              ${fileListItems}
            </ul>
          </div>
        </td>
      </tr>
      <tr>
        <td style="padding:18px 28px;background-color:#2C3E50;text-align:center;">
          <p style="margin:0;font-size:13px;font-weight:700;color:#FFFFFF;">
            Photo by Swayanaka
          </p>
          <p style="margin:4px 0 0 0;font-size:12px;color:#B0C4DE;">
            swayanaka.org · We Love, We Care, We Share
          </p>
        </td>
      </tr>
    </table>
  </body>
</html>`;
}

export async function POST(request: Request) {
  try {
    const supabase = await createSupabaseServerClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json(
        { ok: false, error: "Sesi login tidak ditemukan." },
        { status: 401 },
      );
    }

    const gmailUser = process.env.GMAIL_USER?.trim();
    const gmailAppPassword = process.env.GMAIL_APP_PASSWORD?.replace(
      /\s+/g,
      "",
    ).trim();

    if (!gmailUser || !gmailAppPassword) {
      return NextResponse.json(
        {
          ok: false,
          error:
            "Konfigurasi Gmail SMTP belum lengkap (GMAIL_USER dan GMAIL_APP_PASSWORD wajib diisi di .env.local).",
        },
        { status: 500 },
      );
    }

    const body = (await request.json().catch(() => null)) as SendEmailBody | null;
    const email = typeof body?.email === "string" ? body.email.trim() : "";

    if (!EMAIL_PATTERN.test(email)) {
      return NextResponse.json(
        { ok: false, error: "Alamat email tujuan tidak valid." },
        { status: 400 },
      );
    }

    // Normalisasi array lampiran (format multi-lampiran) atau fallback format tunggal
    let rawList: IncomingAttachment[] = [];
    if (Array.isArray(body?.attachments) && body.attachments.length > 0) {
      rawList = body.attachments as IncomingAttachment[];
    } else if (typeof body?.imageBase64 === "string" && body.imageBase64.trim()) {
      rawList = [
        {
          filename: body.filename ?? getDefaultFilename(),
          contentBase64: body.imageBase64,
        },
      ];
    }

    if (rawList.length === 0) {
      return NextResponse.json(
        { ok: false, error: "Minimal 1 lampiran foto wajib disertakan." },
        { status: 400 },
      );
    }

    if (rawList.length > MAX_ATTACHMENTS) {
      return NextResponse.json(
        {
          ok: false,
          error: `Maksimal ${MAX_ATTACHMENTS} lampiran foto per pengiriman.`,
        },
        { status: 400 },
      );
    }

    let totalBytes = 0;
    const mailAttachments: Array<{
      filename: string;
      content: Buffer;
      contentType: string;
    }> = [];

    for (let i = 0; i < rawList.length; i++) {
      const item = rawList[i];
      const base64Input =
        typeof item?.contentBase64 === "string"
          ? item.contentBase64.trim()
          : "";

      if (!base64Input) {
        return NextResponse.json(
          { ok: false, error: `Lampiran ke-${i + 1} kosong.` },
          { status: 400 },
        );
      }

      const base64Clean = base64Input.replace(
        /^data:image\/[a-zA-Z0-9.+-]+;base64,/,
        "",
      );
      const buffer = Buffer.from(base64Clean, "base64");
      if (buffer.byteLength === 0) {
        return NextResponse.json(
          { ok: false, error: `Format base64 lampiran ke-${i + 1} tidak valid.` },
          { status: 400 },
        );
      }

      totalBytes += buffer.byteLength;
      if (totalBytes > MAX_TOTAL_BYTES) {
        return NextResponse.json(
          {
            ok: false,
            error:
              "Total ukuran lampiran melebihi batas aman (4 MB). Coba ulangi sesi foto.",
          },
          { status: 413 },
        );
      }

      const fallbackName =
        i === 0 ? getDefaultFilename() : `photo-by-swayanaka-foto${i}.jpg`;

      mailAttachments.push({
        filename: sanitizeFilename(item?.filename, fallbackName),
        content: buffer,
        contentType: "image/jpeg",
      });
    }

    const transporter = nodemailer.createTransport({
      service: "gmail",
      auth: {
        user: gmailUser,
        pass: gmailAppPassword,
      },
    });

    const filenames = mailAttachments.map((att) => att.filename);
    const info = await transporter.sendMail({
      from: `Photo by Swayanaka <${gmailUser}>`,
      to: email,
      subject: "Ini hasil fotomu dari Photo by Swayanaka!",
      html: buildEmailHtml(filenames),
      text: `Halo! Terima kasih sudah berfoto bersama Photo by Swayanaka. Softcopy Anda (${filenames.join(", ")}) sudah terlampir di email ini. — swayanaka.org (We Love, We Care, We Share)`,
      attachments: mailAttachments,
    });

    return NextResponse.json({
      ok: true,
      id: info.messageId ?? null,
      attachmentCount: mailAttachments.length,
    });
  } catch (err) {
    console.error("[POST /api/send-email] Gmail SMTP error:", err);

    const smtpCode =
      typeof err === "object" &&
      err !== null &&
      "code" in err &&
      typeof (err as { code?: unknown }).code === "string"
        ? (err as { code: string }).code
        : null;

    if (smtpCode === "EAUTH") {
      return NextResponse.json(
        {
          ok: false,
          error:
            "Autentikasi Gmail SMTP gagal. Periksa kembali GMAIL_USER dan 16-digit GMAIL_APP_PASSWORD di .env.local.",
        },
        { status: 502 },
      );
    }

    return NextResponse.json(
      {
        ok: false,
        error:
          err instanceof Error
            ? err.message
            : "Terjadi kesalahan jaringan saat mengirim email via Gmail SMTP.",
      },
      { status: 500 },
    );
  }
}
