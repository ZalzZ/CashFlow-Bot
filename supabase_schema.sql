-- ============================================================
-- SUPABASE DATABASE SCHEMA
-- Bot WhatsApp Manajemen Pengeluaran Harian - Multi User
-- ============================================================
-- Jalankan query ini di Supabase SQL Editor
-- Dashboard -> SQL Editor -> New Query -> Paste & Run
-- ============================================================


-- ============================================================
-- 1. TABEL USERS
-- ============================================================
CREATE TABLE IF NOT EXISTS public.users (
    whatsapp_number TEXT PRIMARY KEY,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Komentar tabel & kolom (opsional, untuk dokumentasi)
COMMENT ON TABLE  public.users                    IS 'Menyimpan daftar pengguna terdaftar berdasarkan nomor WhatsApp';
COMMENT ON COLUMN public.users.whatsapp_number    IS 'Nomor WhatsApp pengguna (Primary Key) — format: 6281234567890@c.us';
COMMENT ON COLUMN public.users.created_at         IS 'Waktu pendaftaran akun';


-- ============================================================
-- 2. TABEL PENGELUARAN
-- ============================================================
CREATE TABLE IF NOT EXISTS public.pengeluaran (
    id               UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
    whatsapp_number  TEXT        NOT NULL REFERENCES public.users(whatsapp_number) ON DELETE CASCADE,
    nominal          NUMERIC     NOT NULL CHECK (nominal > 0),
    tujuan           TEXT        NOT NULL,
    kategori         TEXT        NOT NULL DEFAULT 'Lainnya',
    tanggal          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Komentar tabel & kolom
COMMENT ON TABLE  public.pengeluaran                   IS 'Menyimpan catatan pengeluaran harian setiap pengguna';
COMMENT ON COLUMN public.pengeluaran.id                IS 'UUID unik setiap transaksi (auto-generated)';
COMMENT ON COLUMN public.pengeluaran.whatsapp_number   IS 'Foreign Key ke tabel users';
COMMENT ON COLUMN public.pengeluaran.nominal           IS 'Jumlah pengeluaran dalam Rupiah';
COMMENT ON COLUMN public.pengeluaran.tujuan            IS 'Deskripsi/tujuan pengeluaran dari user';
COMMENT ON COLUMN public.pengeluaran.kategori          IS 'Kategori otomatis hasil deteksi kata kunci';
COMMENT ON COLUMN public.pengeluaran.tanggal           IS 'Tanggal & waktu transaksi dicatat';


-- ============================================================
-- 3. INDEX — mempercepat query filter per user & tanggal
-- ============================================================
CREATE INDEX IF NOT EXISTS idx_pengeluaran_wa_number
    ON public.pengeluaran(whatsapp_number);

CREATE INDEX IF NOT EXISTS idx_pengeluaran_tanggal
    ON public.pengeluaran(tanggal);

CREATE INDEX IF NOT EXISTS idx_pengeluaran_wa_tanggal
    ON public.pengeluaran(whatsapp_number, tanggal);


-- ============================================================
-- 4. ROW LEVEL SECURITY (RLS) — Opsional tapi Disarankan
-- ============================================================
-- Aktifkan RLS pada kedua tabel agar data antar user terisolasi
ALTER TABLE public.users        ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pengeluaran  ENABLE ROW LEVEL SECURITY;

-- Policy: izinkan akses penuh bagi service_role (digunakan oleh backend/bot)
-- Bot kita menggunakan SUPABASE_SERVICE_KEY (bukan anon key), sehingga
-- policy berikut cukup untuk memastikan bot bisa baca/tulis semua data.
CREATE POLICY "service_role_full_access_users"
    ON public.users
    FOR ALL
    TO service_role
    USING (true)
    WITH CHECK (true);

CREATE POLICY "service_role_full_access_pengeluaran"
    ON public.pengeluaran
    FOR ALL
    TO service_role
    USING (true)
    WITH CHECK (true);


-- ============================================================
-- 5. VERIFIKASI — jalankan setelah CREATE TABLE untuk cek hasil
-- ============================================================
-- SELECT table_name, column_name, data_type
-- FROM   information_schema.columns
-- WHERE  table_schema = 'public'
--   AND  table_name   IN ('users', 'pengeluaran')
-- ORDER BY table_name, ordinal_position;


-- ============================================================
-- 6. MIGRASI — Tambah kolom is_owner (jalankan SEKALI saja)
-- ============================================================
-- Jalankan blok ini di Supabase SQL Editor → New Query → Run
-- Aman dijalankan berulang kali karena memakai IF NOT EXISTS
-- ============================================================

-- Langkah 1: Tambah kolom is_owner ke tabel users
ALTER TABLE public.users
    ADD COLUMN IF NOT EXISTS is_owner BOOLEAN NOT NULL DEFAULT FALSE;

COMMENT ON COLUMN public.users.is_owner
    IS 'TRUE = akun Owner (dapat menggunakan !start / !stop). Diubah manual di database.';

-- Langkah 2: Tandai akun Owner secara manual
-- GANTI nilai string di bawah ini dengan nomor WA Owner yang sebenarnya
-- Format: '628XXXXXXXXXX@c.us'  (tanpa spasi, tanpa tanda +)
UPDATE public.users
SET    is_owner = TRUE
WHERE  whatsapp_number = '6281234567890@c.us';  -- ← GANTI dengan nomor WA Owner

-- Langkah 3: Verifikasi hasilnya
-- Jalankan query ini untuk memastikan kolom dan data sudah benar:
-- SELECT whatsapp_number, is_owner, created_at
-- FROM   public.users
-- ORDER BY is_owner DESC, created_at;


-- ============================================================
-- 7. MIGRASI — Tabel banned_users (sistem blacklist)
-- ============================================================
-- Jalankan blok ini di database UTAMA (bukan project portfolio).
-- Aman dijalankan berulang kali karena memakai IF NOT EXISTS.
-- ============================================================

CREATE TABLE IF NOT EXISTS public.banned_users (
    whatsapp_number TEXT PRIMARY KEY,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

COMMENT ON TABLE  public.banned_users                  IS 'Daftar nomor WhatsApp yang diblokir (blacklist) — bot tidak merespons nomor di tabel ini';
COMMENT ON COLUMN public.banned_users.whatsapp_number  IS 'Nomor WA yang diblokir (Primary Key) — format: 628xxxxxxxxxx@c.us';
COMMENT ON COLUMN public.banned_users.created_at       IS 'Waktu nomor tersebut diblokir';

-- RLS — konsisten dengan tabel users & pengeluaran
ALTER TABLE public.banned_users ENABLE ROW LEVEL SECURITY;

CREATE POLICY "service_role_full_access_banned_users"
    ON public.banned_users
    FOR ALL
    TO service_role
    USING (true)
    WITH CHECK (true);

-- Verifikasi:
-- SELECT * FROM public.banned_users ORDER BY created_at DESC;
