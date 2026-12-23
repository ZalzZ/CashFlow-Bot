'use strict';

/**
- src/services/pengeluaranService.js
- ─────────────────────────────────────────────────────────────
- Semua operasi database terkait tabel `pengeluaran`.
- ─────────────────────────────────────────────────────────────
 */

const supabase = require('../config/supabase');

/**
- Simpan satu record pengeluaran ke database.
- @param {{ whatsapp_number: string, nominal: number, tujuan: string, kategori: string }} payload
- @returns {Promise<{ data: object|null, error: any }>}
 */
async function simpanPengeluaran(payload) {
    try {
        const { data, error } = await supabase
            .from('pengeluaran')
            .insert({
                whatsapp_number: payload.whatsapp_number,
                nominal:         payload.nominal,
                tujuan:          payload.tujuan,
                kategori:        payload.kategori,
                tanggal:         new Date().toISOString(),
            })
            .select() // kembalikan row yang baru disimpan
            .single();

        if (error) {
            console.error('[pengeluaranService.simpanPengeluaran] Supabase error:', error.message);
            return { data: null, error };
        }

        return { data, error: null };
    } catch (err) {
        console.error('[pengeluaranService.simpanPengeluaran] Unexpected error:', err.message);
        return { data: null, error: err };
    }
}

/**
- Ambil rekap pengeluaran 7 hari terakhir milik user.
- @param {string} waNumber
- @returns {Promise<{ rows: Array, dateFrom: Date, dateTo: Date, error: any }>}
 */
async function rekapMinggu(waNumber) {
    const now      = new Date();
    const dateTo   = new Date(now);
    const dateFrom = new Date(now);
    dateFrom.setDate(dateFrom.getDate() - 6); // 7 hari: hari ini + 6 hari sebelumnya
    dateFrom.setHours(0, 0, 0, 0);
    dateTo.setHours(23, 59, 59, 999);

    return _queryPengeluaran(waNumber, dateFrom, dateTo);
}

/**
- Ambil rekap pengeluaran bulan berjalan milik user.
- @param {string} waNumber
- @returns {Promise<{ rows: Array, dateFrom: Date, dateTo: Date, error: any }>}
 */
async function rekapBulan(waNumber) {
    const now      = new Date();
    const dateFrom = new Date(now.getFullYear(), now.getMonth(), 1, 0, 0, 0, 0);  // tanggal 1 bulan ini
    const dateTo   = new Date(now.getFullYear(), now.getMonth() + 1, 0, 23, 59, 59, 999); // hari terakhir bulan ini

    return _queryPengeluaran(waNumber, dateFrom, dateTo);
}

/**
- Query pembantu: SELECT pengeluaran berdasarkan nomor WA & rentang tanggal.
- @private
 */
async function _queryPengeluaran(waNumber, dateFrom, dateTo) {
    try {
        const { data, error } = await supabase
            .from('pengeluaran')
            .select('id, nominal, tujuan, kategori, tanggal')
            .eq('whatsapp_number', waNumber)
            .gte('tanggal', dateFrom.toISOString()) // tanggal >= dateFrom
            .lte('tanggal', dateTo.toISOString())   // tanggal <= dateTo
            .order('tanggal', { ascending: true });

        if (error) {
            console.error('[pengeluaranService._queryPengeluaran] Supabase error:', error.message);
            return { rows: [], dateFrom, dateTo, error };
        }

        return { rows: data || [], dateFrom, dateTo, error: null };
    } catch (err) {
        console.error('[pengeluaranService._queryPengeluaran] Unexpected error:', err.message);
        return { rows: [], dateFrom, dateTo, error: err };
    }
}

// ─────────────────────────────────────────────────────────────────────────────
// EXPORT EXCEL (!export) — RENTANG WAKTU ZONA LOKAL & PAGINATION
// ─────────────────────────────────────────────────────────────────────────────

const EXPORT_PAGE_SIZE = 1000;

/**
- Hitung offset zona waktu (ms) pada saat `date` tertentu tanpa library eksternal.
- @private
 */
function _getTimeZoneOffsetMs(date, timeZone) {
    const formatter = new Intl.DateTimeFormat('en-US', {
        timeZone,
        year:      'numeric',
        month:     '2-digit',
        day:       '2-digit',
        hour:      '2-digit',
        minute:    '2-digit',
        second:    '2-digit',
        hourCycle: 'h23',
    });

    const parts = {};
    for (const part of formatter.formatToParts(date)) {
        if (part.type !== 'literal') parts[part.type] = part.value;
    }

    const asUtc = Date.UTC(
        Number(parts.year),
        Number(parts.month) - 1,
        Number(parts.day),
        Number(parts.hour),
        Number(parts.minute),
        Number(parts.second)
    );
    const utcSeconds = Math.floor(date.getTime() / 1000) * 1000;
    return asUtc - utcSeconds;
}

/**
- Ambil komponen tanggal (year, month 1–12, day 1–31) sesuai zona waktu lokal.
- @private
 */
function _getLocalDateParts(date, timeZone) {
    const formatter = new Intl.DateTimeFormat('en-US', {
        timeZone,
        year:  'numeric',
        month: '2-digit',
        day:   '2-digit',
    });

    const parts = {};
    for (const part of formatter.formatToParts(date)) {
        if (part.type !== 'literal') parts[part.type] = part.value;
    }

    return {
        year:  Number(parts.year),
        month: Number(parts.month),
        day:   Number(parts.day),
    };
}

/**
- Konversi tanggal/jam dinding di `timeZone` ke instant UTC (`Date`).
- @private
 */
function _zonedBoundaryToUtc(year, month, day, hour, minute, second, ms, timeZone) {
    const naiveUtc  = Date.UTC(year, month - 1, day, hour, minute, second, ms);
    const offset1   = _getTimeZoneOffsetMs(new Date(naiveUtc), timeZone);
    const candidate = naiveUtc - offset1;
    const offset2   = _getTimeZoneOffsetMs(new Date(candidate), timeZone);
    return new Date(naiveUtc - offset2);
}

/**
- Tentukan batas dateFrom & dateTo (UTC) sesuai filter `!export` dalam zona waktu
- `process.env.TIMEZONE || 'Asia/Jakarta'` agar akurat di server Docker/UTC.
- @private
 */
function _hitungRentangExport(filter) {
    const timeZone = process.env.TIMEZONE || 'Asia/Jakarta';
    const now      = new Date();

    if (filter.type === 'all') {
        return { dateFrom: null, dateTo: null };
    }

    if (filter.type === 'minggu') {
        const today    = _getLocalDateParts(now, timeZone);
        const startUtc = new Date(Date.UTC(today.year, today.month - 1, today.day - 6));
        return {
            dateFrom: _zonedBoundaryToUtc(
                startUtc.getUTCFullYear(),
                startUtc.getUTCMonth() + 1,
                startUtc.getUTCDate(),
                0, 0, 0, 0, timeZone
            ),
            dateTo: _zonedBoundaryToUtc(today.year, today.month, today.day, 23, 59, 59, 999, timeZone),
        };
    }

    if (filter.type === 'bulan') {
        const today   = _getLocalDateParts(now, timeZone);
        const lastDay = new Date(Date.UTC(today.year, today.month, 0)).getUTCDate();
        return {
            dateFrom: _zonedBoundaryToUtc(today.year, today.month, 1, 0, 0, 0, 0, timeZone),
            dateTo:   _zonedBoundaryToUtc(today.year, today.month, lastDay, 23, 59, 59, 999, timeZone),
        };
    }

    if (filter.type === 'periode') {
        const lastDay = new Date(Date.UTC(filter.year, filter.month, 0)).getUTCDate();
        return {
            dateFrom: _zonedBoundaryToUtc(filter.year, filter.month, 1, 0, 0, 0, 0, timeZone),
            dateTo:   _zonedBoundaryToUtc(filter.year, filter.month, lastDay, 23, 59, 59, 999, timeZone),
        };
    }

    throw new Error(`Filter export tidak dikenali: ${filter?.type}`);
}

/**
- Ambil seluruh data pengeluaran milik `waNumber` untuk kebutuhan `!export`
- menggunakan pagination `.range()` per 1.000 baris agar tidak terpotong batas
- default Supabase (PostgREST).
 *
- @param {string} waNumber
- @param {{ type: 'all'|'minggu'|'bulan'|'periode', month?: number, year?: number }} filter
- @returns {Promise<{ rows: Array, dateFrom: Date|null, dateTo: Date|null, error: any }>}
 */
async function ambilPengeluaranExport(waNumber, filter) {
    let dateFrom = null;
    let dateTo   = null;

    try {
        ({ dateFrom, dateTo } = _hitungRentangExport(filter));

        const allRows = [];
        let from = 0;

        while (true) {
            let query = supabase
                .from('pengeluaran')
                .select('id, nominal, tujuan, kategori, tanggal')
                .eq('whatsapp_number', waNumber);

            if (dateFrom) query = query.gte('tanggal', dateFrom.toISOString());
            if (dateTo)   query = query.lte('tanggal', dateTo.toISOString());

            // Tie-breaker `id` mencegah baris duplikat/terlewat di batas halaman
            const { data, error } = await query
                .order('tanggal', { ascending: true })
                .order('id', { ascending: true })
                .range(from, from + EXPORT_PAGE_SIZE - 1);

            if (error) {
                console.error('[pengeluaranService.ambilPengeluaranExport] Supabase error:', error.message);
                return { rows: [], dateFrom, dateTo, error };
            }

            const batch = data || [];
            allRows.push(...batch);

            if (batch.length < EXPORT_PAGE_SIZE) {
                break;
            }

            from += EXPORT_PAGE_SIZE;
        }

        return { rows: allRows, dateFrom, dateTo, error: null };
    } catch (err) {
        console.error('[pengeluaranService.ambilPengeluaranExport] Unexpected error:', err.message);
        return { rows: [], dateFrom, dateTo, error: err };
    }
}

/**
- Hapus satu record pengeluaran milik user berdasarkan ID.
 *
- KEAMANAN: query difilter GANDA — id AND whatsapp_number.
- Artinya user hanya bisa menghapus catatannya sendiri,
- meski dia menebak ID milik user lain sekalipun.
 *
- @param {string} waNumber    - Nomor WA pengirim perintah hapus
- @param {string} idTransaksi - UUID dari kolom `id` tabel pengeluaran
- @returns {Promise<{ deleted: boolean, error: any }>}
 */
async function hapusPengeluaran(waNumber, idTransaksi) {
    try {
        const { data, error } = await supabase
            .from('pengeluaran')
            .delete()
            .eq('id', idTransaksi)           // filter 1: pastikan ID cocok
            .eq('whatsapp_number', waNumber) // filter 2: pastikan milik pengirim
            .select('id')                    // kembalikan baris yang terhapus
            .maybeSingle();                  // null jika tidak ada yang cocok

        if (error) {
            console.error('[pengeluaranService.hapusPengeluaran] Supabase error:', error.message);
            return { deleted: false, error };
        }

        // data === null berarti tidak ada baris yang cocok (ID salah / bukan miliknya)
        const deleted = data !== null;
        if (!deleted) {
            console.warn(`[pengeluaranService.hapusPengeluaran] Tidak ditemukan | id=${idTransaksi} | wa=${waNumber}`);
        } else {
            console.info(`[pengeluaranService.hapusPengeluaran] Berhasil dihapus | id=${idTransaksi} | wa=${waNumber}`);
        }

        return { deleted, error: null };
    } catch (err) {
        console.error('[pengeluaranService.hapusPengeluaran] Unexpected error:', err.message);
        return { deleted: false, error: err };
    }
}

/**
- Cari semua pengeluaran milik user yang UUID-nya berawalan `shortId`.
 *
- Digunakan oleh fitur !hapus [8_karakter]:
-  - Ambil SEMUA pengeluaran milik waNumber dari DB.
-  - Filter di sisi JS dengan startsWith() agar tidak perlu
-    fitur SQL LIKE yang tidak tersedia langsung di Supabase JS client
-    dengan cara yang bersih.
-  - Kembalikan array cocok: kosong (tidak ada), 1 item (hapus langsung),
-    atau >1 item (collision — perlu disambiguasi ke user).
 *
- @param {string} waNumber - Nomor WA pengirim
- @param {string} shortId  - 8 karakter pertama UUID yang diketik user
- @returns {Promise<{ matches: Array, error: any }>}
 */
async function cariPengeluaranByShortId(waNumber, shortId) {
    try {
        const { data, error } = await supabase
            .from('pengeluaran')
            .select('id, nominal, tujuan, kategori, tanggal')
            .eq('whatsapp_number', waNumber)
            .order('tanggal', { ascending: false }); // terbaru dulu

        if (error) {
            console.error('[pengeluaranService.cariPengeluaranByShortId] Supabase error:', error.message);
            return { matches: [], error };
        }

        // Filter di sisi JavaScript: id yang dimulai dengan shortId
        const matches = (data || []).filter(row =>
            String(row.id).toLowerCase().startsWith(shortId.toLowerCase())
        );

        console.info(`[cariPengeluaranByShortId] shortId="${shortId}" | cocok: ${matches.length} baris`);
        return { matches, error: null };
    } catch (err) {
        console.error('[pengeluaranService.cariPengeluaranByShortId] Unexpected error:', err.message);
        return { matches: [], error: err };
    }
}

/**
- Hapus pengeluaran berdasarkan UUID penuh (dipanggil setelah disambiguasi).
- Tetap menyertakan filter whatsapp_number sebagai lapisan keamanan.
 *
- @param {string} waNumber  - Nomor WA pengirim
- @param {string} uuidPenuh - UUID lengkap (36 karakter)
- @returns {Promise<{ deleted: boolean, error: any }>}
 */
async function hapusByUuidPenuh(waNumber, uuidPenuh) {
    try {
        const { data, error } = await supabase
            .from('pengeluaran')
            .delete()
            .eq('id', uuidPenuh)
            .eq('whatsapp_number', waNumber) // keamanan: pastikan milik pengirim
            .select('id')
            .maybeSingle();

        if (error) {
            console.error('[pengeluaranService.hapusByUuidPenuh] Supabase error:', error.message);
            return { deleted: false, error };
        }

        const deleted = data !== null;
        console.info(`[hapusByUuidPenuh] ${deleted ? 'Berhasil' : 'Tidak ditemukan'} | id=${uuidPenuh}`);
        return { deleted, error: null };
    } catch (err) {
        console.error('[pengeluaranService.hapusByUuidPenuh] Unexpected error:', err.message);
        return { deleted: false, error: err };
    }
}

module.exports = {
    simpanPengeluaran,
    rekapMinggu,
    rekapBulan,
    ambilPengeluaranExport,
    hapusPengeluaran,        // tetap ada — kompatibilitas ke belakang
    cariPengeluaranByShortId,
    hapusByUuidPenuh,
};