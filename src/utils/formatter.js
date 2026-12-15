'use strict';

/**
 * src/utils/formatter.js
 * ─────────────────────────────────────────────────────────────
 * Kumpulan fungsi pembantu untuk memformat angka dan pesan.
 * ─────────────────────────────────────────────────────────────
 */

/**
 * Format angka ke format Rupiah (tanpa simbol Rp agar lebih ringkas di WA).
 * @param {number} angka
 * @returns {string} Contoh: 50000 -> "50.000"
 */
function formatRupiah(angka) {
    return new Intl.NumberFormat('id-ID').format(angka);
}

/**
 * Format tanggal ke format lokal Indonesia.
 * @param {string|Date} tanggal
 * @returns {string} Contoh: "Senin, 13 Juni 2025 - 14:30"
 */
function formatTanggal(tanggal) {
    const date = new Date(tanggal);
    return date.toLocaleString('id-ID', {
        weekday: 'long',
        year:    'numeric',
        month:   'long',
        day:     'numeric',
        hour:    '2-digit',
        minute:  '2-digit',
        timeZone: process.env.TIMEZONE || 'Asia/Jakarta',
    });
}

/**
 * Format tanggal ringkas untuk rekap (tanpa hari, tanpa jam).
 * @param {string|Date} tanggal
 * @returns {string} Contoh: "13 Jun 2025"
 */
function formatTanggalRingkas(tanggal) {
    const date = new Date(tanggal);
    return date.toLocaleDateString('id-ID', {
        day:   '2-digit',
        month: 'short',
        year:  'numeric',
        timeZone: process.env.TIMEZONE || 'Asia/Jakarta',
    });
}

module.exports = { formatRupiah, formatTanggal, formatTanggalRingkas };
