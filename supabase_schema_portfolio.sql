-- ============================================================
-- SUPABASE DATABASE SCHEMA — PROJECT KEDUA (PORTFOLIO)
-- ============================================================
-- PENTING: Jalankan file ini di project/akun Supabase yang
-- BERBEDA dari database utama bot (supabase_schema.sql).
--
-- Kredensial project ini diisi ke PORTFOLIO_SUPABASE_URL dan
-- PORTFOLIO_SUPABASE_KEY di file .env (lihat .env.example).
--
-- Dashboard project portfolio -> SQL Editor -> New Query -> Run
-- ============================================================


-- ============================================================
-- 1. TABEL CERTIFICATES
-- ============================================================
CREATE TABLE IF NOT EXISTS public.certificates (
    id          BIGINT      GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    "Img"       TEXT
);

COMMENT ON TABLE  public.certificates         IS 'Daftar sertifikat yang ditampilkan di website portofolio';
COMMENT ON COLUMN public.certificates.id      IS 'ID unik auto-increment (int8/bigint)';
COMMENT ON COLUMN public.certificates."Img"   IS 'Link/URL gambar sertifikat';


-- ============================================================
-- 2. TABEL PROJECTS
-- ============================================================
CREATE TABLE IF NOT EXISTS public.projects (
    id            BIGINT      GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    "Title"       TEXT,
    "Description" TEXT,
    "Img"         TEXT,
    "Link"        TEXT,
    "Github"      TEXT,
    "Features"    JSONB       NOT NULL DEFAULT '["Maintenance"]'::jsonb,
    "TechStack"   JSONB       NOT NULL DEFAULT '["Maintenance"]'::jsonb
);

COMMENT ON TABLE  public.projects              IS 'Daftar project yang ditampilkan di website portofolio';
COMMENT ON COLUMN public.projects.id           IS 'ID unik auto-increment (int8/bigint)';
COMMENT ON COLUMN public.projects."Title"      IS 'Judul/nama project';
COMMENT ON COLUMN public.projects."Description" IS 'Deskripsi singkat project';
COMMENT ON COLUMN public.projects."Img"        IS 'Link/URL gambar thumbnail project';
COMMENT ON COLUMN public.projects."Link"       IS 'Link demo/live project (opsional)';
COMMENT ON COLUMN public.projects."Github"     IS 'Link repository GitHub (opsional)';
COMMENT ON COLUMN public.projects."Features"   IS 'Array JSON fitur unggulan, contoh: ["Login","Checkout"]';
COMMENT ON COLUMN public.projects."TechStack"  IS 'Array JSON teknologi yang dipakai, contoh: ["React","Node.js"]';


-- ============================================================
-- 3. ROW LEVEL SECURITY (RLS) — Opsional tapi Disarankan
-- ============================================================
ALTER TABLE public.certificates ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.projects     ENABLE ROW LEVEL SECURITY;

-- Bot memakai PORTFOLIO_SUPABASE_KEY (service_role), sehingga
-- policy berikut cukup agar bot bisa baca/tulis semua data.
CREATE POLICY "service_role_full_access_certificates"
    ON public.certificates
    FOR ALL
    TO service_role
    USING (true)
    WITH CHECK (true);

CREATE POLICY "service_role_full_access_projects"
    ON public.projects
    FOR ALL
    TO service_role
    USING (true)
    WITH CHECK (true);


-- ============================================================
-- 4. VERIFIKASI
-- ============================================================
-- SELECT table_name, column_name, data_type
-- FROM   information_schema.columns
-- WHERE  table_schema = 'public'
--   AND  table_name   IN ('certificates', 'projects')
-- ORDER BY table_name, ordinal_position;
