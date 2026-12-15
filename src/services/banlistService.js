'use strict';

/**
 * src/services/banlistService.js
 * ─────────────────────────────────────────────────────────────
 * Operasi database untuk tabel `banned_users` (database UTAMA,
 * sama dengan tabel `users` dan `pengeluaran` — bukan database
 * portfolio).
 *
 * Modul ini HANYA bertugas baca/tulis ke Supabase. Cache
 * in-memory (Set `bannedNumbers`) dikelola di handler, BUKAN
 * di sini, agar service layer tetap murni I/O tanpa state.
 * ─────────────────────────────────────────────────────────────
 */

const supabase = require('../config/supabase');

/**
 * Ambil SEMUA nomor yang diblokir dari database.
 * Dipanggil sekali saat bot startup (client.on('ready')) untuk
 * mengisi cache in-memory `bannedNumbers`.
 *
 * @returns {Promise<{ numbers: string[], error: any }>}
 */
async function getAllBannedNumbers() {
    try {
        const { data, error } = await supabase
            .from('banned_users')
            .select('whatsapp_number');

        if (error) {
            console.error('[banlistService.getAllBannedNumbers] Supabase error:', error.message);
            return { numbers: [], error };
        }

        const numbers = (data || []).map((row) => row.whatsapp_number);
        return { numbers, error: null };
    } catch (err) {
        console.error('[banlistService.getAllBannedNumbers] Unexpected error:', err.message);
        return { numbers: [], error: err };
    }
}

/**
 * Tambahkan satu nomor ke blacklist (INSERT).
 * @param {string} waNumber
 * @returns {Promise<{ success: boolean, error: any }>}
 */
async function tambahBanned(waNumber) {
    try {
        const { error } = await supabase
            .from('banned_users')
            .insert({ whatsapp_number: waNumber });

        if (error) {
            // 23505 = duplicate key (nomor sudah diban sebelumnya) — anggap sukses
            if (error.code === '23505') {
                console.warn('[banlistService.tambahBanned] Nomor sudah ada di blacklist:', waNumber);
                return { success: true, error: null };
            }
            console.error('[banlistService.tambahBanned] Supabase error:', error.message);
            return { success: false, error };
        }

        console.warn('[banlistService.tambahBanned] Nomor diblokir:', waNumber);
        return { success: true, error: null };
    } catch (err) {
        console.error('[banlistService.tambahBanned] Unexpected error:', err.message);
        return { success: false, error: err };
    }
}

/**
 * Hapus satu nomor dari blacklist (DELETE).
 * @param {string} waNumber
 * @returns {Promise<{ success: boolean, error: any }>}
 */
async function hapusBanned(waNumber) {
    try {
        const { error } = await supabase
            .from('banned_users')
            .delete()
            .eq('whatsapp_number', waNumber);

        if (error) {
            console.error('[banlistService.hapusBanned] Supabase error:', error.message);
            return { success: false, error };
        }

        console.info('[banlistService.hapusBanned] Nomor di-unban:', waNumber);
        return { success: true, error: null };
    } catch (err) {
        console.error('[banlistService.hapusBanned] Unexpected error:', err.message);
        return { success: false, error: err };
    }
}

module.exports = { getAllBannedNumbers, tambahBanned, hapusBanned };
