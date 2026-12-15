'use strict';

/**
 * src/config/portfolioSupabase.js
 * ─────────────────────────────────────────────────────────────
 * Client Supabase KEDUA — terhubung ke project/akun Supabase
 * yang BERBEDA dari database utama bot pencatat pengeluaran.
 *
 * Digunakan khusus untuk fitur Owner (!owner, !sertif, !project,
 * dst) yang mengelola konten website portofolio: tabel
 * `certificates` dan `projects`.
 *
 * PENTING: file ini sengaja dipisah dari config/supabase.js
 * (client pertama) agar:
 * 1. Kredensial dua project tidak tercampur dalam satu file.
 * 2. Jika salah satu project diganti/dihapus di masa depan,
 * cukup ubah file ini tanpa menyentuh logika bot utama.
 * 3. Import jelas menunjukkan database mana yang dipakai:
 * require('../config/supabase')            → DB utama
 * require('../config/portfolioSupabase')   → DB portofolio
 * ─────────────────────────────────────────────────────────────
 */

require('dotenv').config();
const { createClient } = require('@supabase/supabase-js');
const WebSocket = require('ws'); // <--- 1. TAMBAHKAN LIBRARY INI

const PORTFOLIO_SUPABASE_URL = process.env.PORTFOLIO_SUPABASE_URL;
const PORTFOLIO_SUPABASE_KEY = process.env.PORTFOLIO_SUPABASE_KEY;

// Validasi env saat startup — sama seperti client pertama.
// Jika fitur portfolio tidak dipakai, ENV ini tetap wajib diisi
// karena modul ini di-require oleh ownerService.js saat bot start.
if (!PORTFOLIO_SUPABASE_URL || !PORTFOLIO_SUPABASE_KEY) {
    console.error('[FATAL] PORTFOLIO_SUPABASE_URL atau PORTFOLIO_SUPABASE_KEY tidak ditemukan di file .env');
    console.error('        Variabel ini WAJIB diisi untuk fitur Owner (!sertif, !project, dst).');
    process.exit(1);
}

const portfolioSupabase = createClient(PORTFOLIO_SUPABASE_URL, PORTFOLIO_SUPABASE_KEY, {
    auth: {
        autoRefreshToken: false,
        persistSession: false,
        detectSessionInUrl: false,
    },
    realtime: {                 // <--- 2. TAMBAHKAN PENGATURAN INI
        transport: WebSocket
    }
});

module.exports = portfolioSupabase;