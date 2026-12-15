'use strict';

/**
 * src/config/supabase.js
 * ─────────────────────────────────────────────────────────────
 * Modul koneksi Supabase yang dipisahkan agar kode utama bersih.
 * Ekspor satu instance client yang digunakan di seluruh aplikasi.
 * ─────────────────────────────────────────────────────────────
 */

require('dotenv').config();
const { createClient } = require('@supabase/supabase-js');
const WebSocket = require('ws');

const SUPABASE_URL = process.env.SUPABASE_URL;
const SUPABASE_KEY = process.env.SUPABASE_KEY;

// Validasi env saat startup — lebih baik crash sekarang daripada saat runtime
if (!SUPABASE_URL || !SUPABASE_KEY) {
    console.error('[FATAL] SUPABASE_URL atau SUPABASE_KEY tidak ditemukan di file .env');
    process.exit(1);
}

// Perbaikan ada di baris ini: menggunakan variabel SUPABASE_URL dan SUPABASE_KEY
const supabase = createClient(SUPABASE_URL, SUPABASE_KEY, {
    auth: {
        persistSession: false
    },
    realtime: {
        transport: WebSocket
    }
});

module.exports = supabase;
