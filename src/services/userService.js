'use strict';

/**
 * src/services/userService.js
 * ─────────────────────────────────────────────────────────────
 * Semua operasi database terkait tabel `users`.
 * Setiap fungsi mengembalikan { data, error } agar pemanggil
 * bisa menangani error tanpa try-catch ganda.
 * ─────────────────────────────────────────────────────────────
 */

const supabase = require('../config/supabase');

/**
 * Cek apakah nomor WhatsApp sudah terdaftar di tabel users.
 * @param {string} waNumber - Nomor WA (misal: "6281234567890@c.us")
 * @returns {Promise<{ exists: boolean, error: any }>}
 */
async function cekUserTerdaftar(waNumber) {
    try {
        const { data, error } = await supabase
            .from('users')
            .select('whatsapp_number')
            .eq('whatsapp_number', waNumber)
            .maybeSingle(); // maybeSingle() tidak throw jika kosong

        if (error) {
            console.error('[userService.cekUserTerdaftar] Supabase error:', error.message);
            return { exists: false, error };
        }

        return { exists: data !== null, error: null };
    } catch (err) {
        console.error('[userService.cekUserTerdaftar] Unexpected error:', err.message);
        return { exists: false, error: err };
    }
}

/**
 * Daftarkan pengguna baru ke tabel users.
 * @param {string} waNumber
 * @returns {Promise<{ success: boolean, error: any }>}
 */
async function daftarUser(waNumber) {
    try {
        const { error } = await supabase
            .from('users')
            .insert({ whatsapp_number: waNumber });

        if (error) {
            // Kode 23505 = duplicate key (user sudah ada) — bukan error fatal
            if (error.code === '23505') {
                console.warn('[userService.daftarUser] User sudah terdaftar:', waNumber);
                return { success: true, error: null }; // anggap sukses
            }
            console.error('[userService.daftarUser] Supabase error:', error.message);
            return { success: false, error };
        }

        console.info('[userService.daftarUser] User baru terdaftar:', waNumber);
        return { success: true, error: null };
    } catch (err) {
        console.error('[userService.daftarUser] Unexpected error:', err.message);
        return { success: false, error: err };
    }
}

/**
 * Cek apakah nomor WA adalah Owner (is_owner = true di tabel users).
 *
 * Dipanggil HANYA saat pesan adalah !start atau !stop, bukan
 * setiap pesan masuk — sehingga tidak menambah beban query ke Supabase.
 *
 * @param {string} waNumber
 * @returns {Promise<{ isOwner: boolean, error: any }>}
 */
async function cekIsOwner(waNumber) {
    try {
        const { data, error } = await supabase
            .from('users')
            .select('is_owner')
            .eq('whatsapp_number', waNumber)
            .maybeSingle();

        if (error) {
            console.error('[userService.cekIsOwner] Supabase error:', error.message);
            return { isOwner: false, error };
        }

        // Jika user tidak terdaftar sama sekali (data null), bukan owner
        const isOwner = data?.is_owner === true;
        return { isOwner, error: null };
    } catch (err) {
        console.error('[userService.cekIsOwner] Unexpected error:', err.message);
        return { isOwner: false, error: err };
    }
}

module.exports = { cekUserTerdaftar, daftarUser, cekIsOwner };
