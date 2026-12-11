-- ============================================================================
-- Photo by Swayanaka — Supabase Database, Storage & RLS Schema (Tahap 3)
-- Jalankan seluruh skrip ini di Supabase SQL Editor.
-- Skrip bersifat idempotent (aman dijalankan ulang).
-- ============================================================================

create extension if not exists "pgcrypto";

-- ----------------------------------------------------------------------------
-- 1. Tabel collections
-- Mengelompokkan frame per event / operator. Maksimal 1 koleksi aktif di /booth.
-- ----------------------------------------------------------------------------
create table if not exists public.collections (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(trim(name)) > 0),
  is_active boolean not null default false,
  created_at timestamptz not null default now()
);

-- Jamin secara level database bahwa hanya 1 koleksi yang boleh bernilai is_active = true
create unique index if not exists collections_single_active_idx
  on public.collections (is_active)
  where (is_active = true);

-- ----------------------------------------------------------------------------
-- 2. Tabel frames
-- Menyimpan metadata desain frame PNG transparan 1200x1800 px & koordinat slot.
-- Khusus mode 2 & 3 (strip kembar), slots_json hanya menyimpan koordinat strip kiri (x: 0–600).
-- ----------------------------------------------------------------------------
create table if not exists public.frames (
  id uuid primary key default gen_random_uuid(),
  collection_id uuid not null references public.collections(id) on delete cascade,
  name text not null check (char_length(trim(name)) > 0),
  mode smallint not null check (mode in (1, 2, 3)),
  png_url text not null,
  slots_json jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists frames_collection_id_idx
  on public.frames (collection_id, created_at asc);

-- ----------------------------------------------------------------------------
-- 3. Tabel app_settings
-- Singleton row (id = 1) untuk menyimpan PIN Admin (4–6 digit angka).
-- ----------------------------------------------------------------------------
create table if not exists public.app_settings (
  id integer primary key default 1 check (id = 1),
  admin_pin text not null default '1234' check (admin_pin ~ '^[0-9]{4,6}$'),
  updated_at timestamptz not null default now()
);

insert into public.app_settings (id, admin_pin)
values (1, '1234')
on conflict (id) do nothing;

-- ----------------------------------------------------------------------------
-- 4. Fungsi RPC atomik untuk mengaktifkan 1 koleksi untuk /booth
-- ----------------------------------------------------------------------------
create or replace function public.set_active_collection(target_collection_id uuid)
returns void
language plpgsql
security invoker
set search_path = public
as $$
begin
  if not exists (select 1 from public.collections where id = target_collection_id) then
    raise exception 'Koleksi tidak ditemukan.';
  end if;

  update public.collections
  set is_active = false
  where is_active = true;

  update public.collections
  set is_active = true
  where id = target_collection_id;
end;
$$;

grant execute on function public.set_active_collection(uuid) to authenticated;

-- ----------------------------------------------------------------------------
-- 5. Row Level Security (RLS) untuk Tabel Aplikasi
-- Hanya user terautentikasi (akun tim bersama) yang boleh membaca/mengubah data.
-- ----------------------------------------------------------------------------
alter table public.collections enable row level security;
alter table public.frames enable row level security;
alter table public.app_settings enable row level security;

-- Policies: collections
drop policy if exists "Authenticated can read collections" on public.collections;
create policy "Authenticated can read collections"
  on public.collections
  for select
  to authenticated
  using (true);

drop policy if exists "Authenticated can insert collections" on public.collections;
create policy "Authenticated can insert collections"
  on public.collections
  for insert
  to authenticated
  with check (true);

drop policy if exists "Authenticated can update collections" on public.collections;
create policy "Authenticated can update collections"
  on public.collections
  for update
  to authenticated
  using (true)
  with check (true);

drop policy if exists "Authenticated can delete collections" on public.collections;
create policy "Authenticated can delete collections"
  on public.collections
  for delete
  to authenticated
  using (true);

-- Policies: frames
drop policy if exists "Authenticated can read frames" on public.frames;
create policy "Authenticated can read frames"
  on public.frames
  for select
  to authenticated
  using (true);

drop policy if exists "Authenticated can insert frames" on public.frames;
create policy "Authenticated can insert frames"
  on public.frames
  for insert
  to authenticated
  with check (true);

drop policy if exists "Authenticated can update frames" on public.frames;
create policy "Authenticated can update frames"
  on public.frames
  for update
  to authenticated
  using (true)
  with check (true);

drop policy if exists "Authenticated can delete frames" on public.frames;
create policy "Authenticated can delete frames"
  on public.frames
  for delete
  to authenticated
  using (true);

-- Policies: app_settings
drop policy if exists "Authenticated can read app_settings" on public.app_settings;
create policy "Authenticated can read app_settings"
  on public.app_settings
  for select
  to authenticated
  using (true);

drop policy if exists "Authenticated can insert app_settings" on public.app_settings;
create policy "Authenticated can insert app_settings"
  on public.app_settings
  for insert
  to authenticated
  with check (id = 1);

drop policy if exists "Authenticated can update app_settings" on public.app_settings;
create policy "Authenticated can update app_settings"
  on public.app_settings
  for update
  to authenticated
  using (id = 1)
  with check (id = 1);

-- ----------------------------------------------------------------------------
-- 6. Storage Bucket Publik "frames" & Kebijakan RLS Storage
-- File PNG bisa dibaca publik (untuk Canvas compositing),
-- tetapi upload/ubah/hapus hanya boleh dilakukan user yang sudah login.
-- ----------------------------------------------------------------------------
insert into storage.buckets (id, name, public)
values ('frames', 'frames', true)
on conflict (id) do update set public = true;

drop policy if exists "Public can view frame images" on storage.objects;
create policy "Public can view frame images"
  on storage.objects
  for select
  to public
  using (bucket_id = 'frames');

drop policy if exists "Authenticated can upload frame images" on storage.objects;
create policy "Authenticated can upload frame images"
  on storage.objects
  for insert
  to authenticated
  with check (bucket_id = 'frames');

drop policy if exists "Authenticated can update frame images" on storage.objects;
create policy "Authenticated can update frame images"
  on storage.objects
  for update
  to authenticated
  using (bucket_id = 'frames')
  with check (bucket_id = 'frames');

drop policy if exists "Authenticated can delete frame images" on storage.objects;
create policy "Authenticated can delete frame images"
  on storage.objects
  for delete
  to authenticated
  using (bucket_id = 'frames');
