# AGENTS.md — Photo by Swayanaka (Web Photobooth Terbatas)

## 1. Ringkasan Project
**Photo by Swayanaka** adalah aplikasi web photobooth terbatas berbasis browser yang digunakan di laptop lokasi event (dengan kamera eksternal/webcam dan printer 4R), sementara pengelolaan desain frame dilakukan secara online dari perangkat terpisah.

- **Nama Brand / Aplikasi:** `Photo by Swayanaka`

### Standar Color Palette Resmi (`swayanaka.org`)
Tema visual **Photo by Swayanaka** mengikuti standar warna resmi `https://swayanaka.org` (tema terang modern, bersih, dan hangat):

| Peran UI | Token CSS | Kode Hex | Penggunaan Utama |
| :--- | :--- | :--- | :--- |
| **Background (Utama)** | `--background` | `#F8F9FA` | Latar belakang utama halaman |
| **Background (Aksen Halus)** | `--background-subtle` | `#EFF3F8` | Latar seksi/blok bernuansa lembut (`#B0C4DE` 20% di atas putih) |
| **Surface / Card** | `--surface` | `#FFFFFF` | Kartu, header, kontainer panel |
| **Surface (Muted)** | `--surface-muted` | `#ECECF0` | Area pendukung/placeholder netral |
| **Primary (Brand)** | `--primary` | `#005A6A` | Identitas brand Deep Teal, tombol outline, indikator aktif, link (hover: `#004754`, teks di atasnya: `#FFFFFF`) |
| **Brand Dark / Navy** | `--brand-navy` | `#2C3E50` | Pendamping gelap gradien/header gelap & bingkai viewport kamera |
| **Secondary** | `--secondary` | `#B0C4DE` | Soft Steel Blue untuk aksen halus, tint ikon, border halus (`#E7EDF5`) |
| **Accent / CTA Utama** | `--accent` | `#FF6B35` | Coral Orange untuk tombol aksi utama / shutter / CTA (hover: `#E85D2A`, teks di atasnya: `#FFFFFF`) |
| **Destructive / Error** | `--destructive` | `#D4183D` | Status error & peringatan (teks di atasnya: `#FFFFFF`) |
| **Teks Utama / Heading** | `--foreground` | `#2C3E50` | Judul dan teks utama |
| **Teks Isi (Body)** | `--text-body` | `#364153` | Paragraf dan deskripsi |
| **Teks Sekunder (Muted)** | `--text-muted` | `#717182` | Label tambahan, caption, dan metadata |
| **Border Default** | `--border` | `#E6E6E6` | Garis pemisah tipis (`#0000001A` di atas `#FFFFFF`) |

## 2. Tech Stack
- **Framework:** Next.js (App Router, TypeScript, Tailwind CSS)
- **Database, Auth & Storage:** Supabase (Auth tanpa public sign-up, PostgreSQL, Storage untuk PNG frame)
- **Email Service:** Gmail SMTP (Nodemailer) via Next.js API Route (env: `GMAIL_USER`, `GMAIL_APP_PASSWORD`)
- **Image Compositing:** Client-side HTML5 Canvas (wajib di sisi browser agar cetak instan meski internet lambat)
- **Hosting:** Vercel (HTTPS wajib untuk izin kamera browser)

## 3. Struktur Akses & Keamanan
- **Single Shared Workspace:** 1 akun utama (dibuat manual di Supabase) digunakan bersama oleh tim. Tidak ada halaman Register/Sign Up publik.
- **Koleksi (Collections):** Frame dikelompokkan ke dalam koleksi masing-masing (misal per operator atau per event).
- **Mode Booth (`/booth`):** Operator memilih 1 Koleksi Aktif sebelum sesi dimulai. Tampilan layar penuh (*fullscreen*) yang bersih untuk customer.
- **Kunci PIN Admin:** Berpindah dari `/booth` ke `/admin` atau mengganti Koleksi Aktif wajib memasukkan PIN 4–6 digit.

## 4. Standar Cetak & Layout Frame (4R — 300 DPI)
- **Ukuran Kanvas Akhir:** `1200 × 1800 px` (kertas 4R, 4×6 inci).
- **Format Frame:** PNG dengan area kotak foto transparan.
- **3 Mode Layout:**
  1. **1 Foto:** 1 pose memenuhi kertas 4R (`1200 × 1800 px`).
  2. **2 Foto (Strip Kembar):** Mengambil 2 pose. Dirender di strip kiri (`x: 0–600 px`), lalu otomatis diduplikasi identik ke strip kanan (`x: +600 px`).
  3. **3 Foto (Strip Kembar):** Mengambil 3 pose. Dirender di strip kiri (`x: 0–600 px`), lalu otomatis diduplikasi identik ke strip kanan (`x: +600 px`).

## 5. Fitur Halaman `/admin`
- Login menggunakan akun Supabase.
- **Manajemen Koleksi:** Buat, ubah nama, dan hapus koleksi.
- **Upload Frame & Editor Koordinat Dinamis:**
  - Admin mengunggah file PNG transparan dan memilih mode (1, 2, atau 3 foto).
  - Tampilkan kanvas pratinjau agar admin bisa *drag & resize* kotak slot foto tepat di belakang area transparan desain.
  - Khusus mode 2 & 3 foto, admin cukup mengatur kotak di **strip kiri saja**; sistem otomatis menduplikasi koordinat (`x + 600 px`) untuk strip kanan.
  - Simpan koordinat ke database dalam format JSON: `[{ "x": number, "y": number, "width": number, "height": number }]`.
- Pengaturan PIN Admin.

## 6. Alur Halaman `/booth` (Customer)
1. **Pilih Frame:** Menampilkan daftar frame dari Koleksi Aktif.
2. **Sesi Kamera (Jepretan Manual & Retake Langsung per Foto):**
   - Akses kamera via `navigator.mediaDevices.getUserMedia`.
   - *Live preview* menggunakan efek mirror (dibalik horizontal), tetapi hasil tangkapan disimpan normal (tidak terbalik).
   - Customer menekan tombol **Ambil Foto** secara manual untuk setiap pose (`Foto 1`, `Foto 2`, `Foto 3` sesuai mode frame) — tidak otomatis beruntun.
   - Setelah hitung mundur 3 detik + efek kilatan layar (*flash*) + tangkapan gambar, langsung tampil pratinjau foto tersebut dengan 2 tombol: **Ulangi Foto Ini (Retake)** (hanya mengulang slot foto itu tanpa mengulang sesi dari awal) dan **Pakai & Lanjut** (atau **Pakai & Lihat Hasil** di foto terakhir).
3. **Penyimpanan Lokal Otomatis (File System Access API):**
   - Operator dapat memilih folder lokal perangkat lewat menu operator / modal PIN (`window.showDirectoryPicker()`).
   - Setiap customer mendapat ID sesi unik (`sesi-YYYYMMDD-HHMMSS`).
   - Setiap jepretan kamera (baik yang dipakai maupun yang di-retake) otomatis disimpan beresolusi/kualitas penuh ke folder lokal (`sesi-YYYYMMDD-HHMMSS_foto1_take1.jpg`, `foto1_take2.jpg`, dst.), dan hasil akhir Canvas 4R disimpan sebagai `sesi-YYYYMMDD-HHMMSS_FINAL-4R.jpg`.
4. **Pratinjau 4R & Retake:** Gabungkan foto + frame PNG di HTML5 Canvas sesuai koordinat JSON. Sediakan tombol **Foto Ulang (Retake)** (semua maupun per pose) atau lanjut cetak/email.
5. **Cetak & Email (Opsional tapi Direkomendasikan):**
   - Tampilkan kolom input email dengan teks ajakan mendapatkan *softcopy* gratis.
   - **Tombol Utama:** `Cetak & Kirim Email` (menjalankan print + mengirim email di latar belakang via API Route tanpa memblokir antrean).
   - Lampiran email berisi **1 hasil akhir frame 4R + setiap foto individual yang dipakai** (foto yang di-retake/dibuang tidak ikut dikirim), dikompresi ke JPEG (kualitas ~`0.82`, dimensi foto individual maks `1200 px`) agar payload aman di bawah batas `4,5 MB` Vercel, sedangkan file cetak & arsip lokal tetap kualitas penuh.
   - **Tombol Sekunder:** `Langsung Cetak Saja` (bisa langsung diklik tanpa mengisi email).
   - Format cetak disiapkan pas 4R agar kompatibel dengan Chrome `--kiosk-printing`.

## 7. Aturan Pengerjaan (Tahapan)
Kerjakan secara bertahap dan jangan bangun semua fitur sekaligus:
- **Tahap 1:** Setup Next.js + halaman `/booth` (kamera, mirror preview, countdown, flash, retake).
- **Tahap 2:** HTML5 Canvas compositing (1 foto & strip kembar 2/3 foto) + cetak 4R.
- **Tahap 3:** Integrasi Supabase (Auth, Tabel Koleksi & Frame, Storage) + halaman `/admin` dengan Editor Koordinat Dinamis & PIN Lock.
- **Tahap 4:** Integrasi pengiriman email (Gmail SMTP / Nodemailer) di latar belakang + deployment ke Vercel.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
