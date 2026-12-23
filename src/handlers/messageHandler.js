'use strict';

/**
- src/handlers/messageHandler.js (Versi Baileys)
- ─────────────────────────────────────────────────────────────
- Pusat logika routing pesan WhatsApp.
 *
- URUTAN INTERCEPTOR di handleMessage() — JANGAN diubah urutannya:
-  [0] bannedNumbers.has() → silent return        (PALING ATAS — mutlak, tanpa kecuali)
-  [1] ownerSession aktif?  → continueOwnerSession()  (lolos meski bot mati)
-  [2] !owner / !sertif / dst (perintah owner) → cek is_owner → routeOwnerCommand()
-  [3] !start / !stop      → handleKillSwitch()        (lolos meski bot mati)
-  [4] !isBotActive         → silent return             (blokir semua pesan user umum)
-  [5] pendingDeletions     → handleKonfirmasiHapus()
-  [6] Routing normal       → handleUserBaru / handleUserTerdaftar
- ─────────────────────────────────────────────────────────────
 */

const ExcelJS = require('exceljs');

const { cekUserTerdaftar, daftarUser, cekIsOwner } = require('../services/userService');
const { simpanPengeluaran, rekapMinggu, rekapBulan, ambilPengeluaranExport,
        cariPengeluaranByShortId, hapusByUuidPenuh } = require('../services/pengeluaranService');
const { getAllBannedNumbers } = require('../services/banlistService');
const { tentukanKategori } = require('../utils/kategorizer');
const { formatTanggal, formatTanggalRingkas } = require('../utils/formatter');
const {
    isOwnerSessionActive,
    routeOwnerCommand,
    continueOwnerSession,
    unwrapMessage,
    hasImageMessage,
} = require('./ownerHandler');
const {
    MSG_WELCOME,
    MSG_AKUN_BERHASIL,
    MSG_PANDUAN,
    MSG_ERROR_DB,
    MSG_FORMAT_SALAH,
    MSG_USER_BELUM_DAFTAR,
    MSG_HAPUS_BERHASIL,
    MSG_HAPUS_GAGAL,
    MSG_HAPUS_FORMAT_SALAH,
    MSG_HAPUS_BATAL,
    MSG_EXPORT_PROSES,
    MSG_EXPORT_SEDANG_DIPROSES,
    MSG_EXPORT_FORMAT_SALAH,
    MSG_EXPORT_GAGAL,
    msgCatatBerhasil,
    msgRekap,
    msgInfo,
    msgHapusCollision,
    msgExportCooldown,
    msgExportKosong,
    msgExportBerhasil,
} = require('../utils/messages');

// Waktu startup proses (detik Unix) untuk mengabaikan pesan lama saat bot baru menyala
const BOT_START_TIME = Math.floor(Date.now() / 1000);

// ─────────────────────────────────────────────────────────────────────────────
// STATE: BLACKLIST (bannedNumbers)
// ─────────────────────────────────────────────────────────────────────────────

/** @type {Set<string>} */
const bannedNumbers = new Set();

/**
- Muat seluruh nomor dari tabel `banned_users` ke cache in-memory.
- Dipanggil SATU KALI saat connection === 'open' di src/index.js.
 *
- @returns {Promise<void>}
 */
async function loadBannedUsers() {
    const { numbers, error } = await getAllBannedNumbers();

    if (error) {
        console.error('[loadBannedUsers] Gagal memuat blacklist dari Supabase:', error.message);
        return;
    }

    bannedNumbers.clear();
    numbers.forEach((n) => bannedNumbers.add(n));

    console.info(`[loadBannedUsers] ${bannedNumbers.size} nomor diblokir berhasil dimuat ke cache.`);
}

/** @type {{add: (n:string)=>void, delete: (n:string)=>void}} */
const banlistCache = {
    add:    (n) => bannedNumbers.add(n),
    delete: (n) => bannedNumbers.delete(n),
};

// ─────────────────────────────────────────────────────────────────────────────
// STATE: PENDING DELETIONS, KILL SWITCH & EXPORT COOLDOWN
// ─────────────────────────────────────────────────────────────────────────────

const PENDING_TTL_MS = 5 * 60 * 1000;

/** @type {Map<string, { matches: Array, expiresAt: number }>} */
const pendingDeletions = new Map();

/** @type {boolean} */
let isBotActive = true;

const EXPORT_COOLDOWN_MS = 60 * 1000;
const EXPORT_TIMEZONE    = process.env.TIMEZONE || 'Asia/Jakarta';
const XLSX_MIMETYPE      = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
const NAMA_BULAN = [
    'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
    'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember',
];

/** @type {Map<string, number>} */
const exportCooldowns = new Map();

/** @type {Set<string>} */
const exportInProgress = new Set();

/**
- Cek apakah user punya sesi hapus aktif yang BELUM kadaluarsa.
- @param {string} waNumber
- @returns {boolean}
 */
function isPendingHapus(waNumber) {
    const entry = pendingDeletions.get(waNumber);
    if (!entry) return false;

    if (Date.now() > entry.expiresAt) {
        pendingDeletions.delete(waNumber);
        console.info(`[pendingDeletions] Sesi kadaluarsa dibersihkan untuk ${waNumber}`);
        return false;
    }

    return true;
}

// ─────────────────────────────────────────────────────────────────────────────
// HELPER BAILEYS (EKSTRAKSI TEKS & NORMALISASI JID)
// ─────────────────────────────────────────────────────────────────────────────

/**
- Ekstrak teks pesan dari struktur proto Baileys (termasuk pesan disappearing/ephemeral).
- @param {object} rawMsg
- @returns {string}
 */
function extractMessageText(rawMsg) {
    const content = unwrapMessage(rawMsg);
    if (!content) return '';

    return (
        content.conversation ||
        content.extendedTextMessage?.text ||
        content.imageMessage?.caption ||
        content.videoMessage?.caption ||
        content.documentMessage?.caption ||
        ''
    );
}

/**
- Ubah JID Baileys (@s.whatsapp.net / @lid via remoteJidAlt) ke format @c.us
- agar kompatibel dengan data existing di Supabase & ownerHandler.
- @param {object} rawMsg
- @returns {string}
 */
function resolveWaNumber(rawMsg) {
    const rawJid = rawMsg?.key?.remoteJidAlt || rawMsg?.key?.remoteJid || '';
    if (rawJid.endsWith('@s.whatsapp.net')) {
        return rawJid.replace('@s.whatsapp.net', '@c.us');
    }
    return rawJid;
}

// ─────────────────────────────────────────────────────────────────────────────
// REGEX
// ─────────────────────────────────────────────────────────────────────────────

const POLA_PENGELUARAN = /^(\d[\d.,]*)\s+(.+)$/;

const OWNER_COMMAND_PREFIXES = [
    '!owner',
    '!sertif',
    '!asertif',
    '!esertif',
    '!hsertif',
    '!project',
    '!aproject',
    '!eproject',
    '!hproject',
    '!exp',
    '!aexp',
    '!eexp',
    '!hexp',
    '!uproject',
    '!usertif',
    '!uexp',
    '!ban',
    '!unban',
    '!logs',
    '!restart',
    '!foto',
];

/**
- @param {string} bodyLower
- @returns {boolean}
 */
function isOwnerCommand(bodyLower) {
    const command = bodyLower.trim().split(/\s+/)[0];
    return OWNER_COMMAND_PREFIXES.includes(command);
}

const POLA_HAPUS = /^!hapus\s+([0-9a-f]{8})$/i;
const POLA_EXPORT = /^!export(?:\s+([\s\S]+))?$/i;
const POLA_EXPORT_BULAN_TAHUN = /^(\d{1,2})\/(\d{4})$/;

// ─────────────────────────────────────────────────────────────────────────────
// ENTRY POINT UTAMA
// ─────────────────────────────────────────────────────────────────────────────

/**
- Proses utama setiap pesan masuk dari Baileys.
 *
- @param {import('baileys').WASocket} sock
- @param {import('baileys').WAMessage} rawMsg
 */
async function handleMessage(sock, rawMsg) {
    // ── Guard: abaikan pesan dari bot sendiri & pesan grup ──────────────
    if (!rawMsg?.key || rawMsg.key.fromMe) return;

    const chatJid = rawMsg.key.remoteJid || '';
    if (!chatJid || chatJid.endsWith('@g.us') || chatJid === 'status@broadcast') return;

    // ── Guard: abaikan pesan lama sebelum bot menyala (cegah loop !restart) ──
    const rawTs = rawMsg.messageTimestamp;
    const msgTimestamp = rawTs && typeof rawTs.toNumber === 'function'
        ? rawTs.toNumber()
        : Number(rawTs || 0);
    if (msgTimestamp > 0 && msgTimestamp < BOT_START_TIME - 2) return;

    const waNumber  = resolveWaNumber(rawMsg);
    const body      = extractMessageText(rawMsg).trim();
    const bodyLower = body.toLowerCase();
    const hasImage  = hasImageMessage(rawMsg);

    // Izinkan pesan gambar tanpa caption lolos hanya saat sesi Owner aktif (untuk !foto)
    if (!body && (!hasImage || !isOwnerSessionActive(waNumber))) return;

    // Helper kirim balasan (quote) ke chat pengirim
    const reply = (text) => sock.sendMessage(chatJid, { text }, { quoted: rawMsg });

    // ═══════════════════════════════════════════════════════════════════
    // INTERCEPTOR [0] — BLACKLIST (bannedNumbers)
    // ═══════════════════════════════════════════════════════════════════
    if (bannedNumbers.has(waNumber)) {
        console.warn(`[BLACKLIST] Pesan dari nomor diblokir diabaikan: ${waNumber}`);
        return;
    }

    console.info(`[MSG] Dari: ${waNumber} | Pesan: "${body || '[FOTO]'}" | botAktif: ${isBotActive}`);

    try {
        // ═══════════════════════════════════════════════════════════════
        // INTERCEPTOR [1] — SESI OWNER SEDANG AKTIF?
        // ═══════════════════════════════════════════════════════════════
        if (isOwnerSessionActive(waNumber)) {
            await continueOwnerSession(sock, rawMsg, waNumber, body);
            return;
        }

        if (!body) return;

        // ═══════════════════════════════════════════════════════════════
        // INTERCEPTOR [2] — PERINTAH OWNER (!owner, !sertif, !project, dst)
        // ═══════════════════════════════════════════════════════════════
        if (isOwnerCommand(bodyLower)) {
            const { isOwner, error: errOwner } = await cekIsOwner(waNumber);

            if (errOwner) {
                await reply(MSG_ERROR_DB);
                return;
            }

            if (!isOwner) {
                await reply('❌ Perintah tidak dikenali.');
                console.warn(`[ownerHandler] Akses ditolak untuk ${waNumber} | pesan="${body}"`);
                return;
            }

            await routeOwnerCommand(sock, rawMsg, waNumber, body, bodyLower, banlistCache);
            return;
        }

        // ═══════════════════════════════════════════════════════════════
        // INTERCEPTOR [3] — KILL SWITCH (!start / !stop)
        // ═══════════════════════════════════════════════════════════════
        if (bodyLower === '!stop' || bodyLower === '!start') {
            await handleKillSwitch(reply, waNumber, bodyLower);
            return;
        }

        // ═══════════════════════════════════════════════════════════════
        // INTERCEPTOR [4] — GUARD BOT NONAKTIF
        // ═══════════════════════════════════════════════════════════════
        if (!isBotActive) {
            console.info(`[KILL SWITCH] Bot nonaktif — pesan dari ${waNumber} diabaikan.`);
            return;
        }

        // ═══════════════════════════════════════════════════════════════
        // INTERCEPTOR [5] — CEK SESI PENDING HAPUS
        // ═══════════════════════════════════════════════════════════════
        if (isPendingHapus(waNumber)) {
            await handleKonfirmasiHapus(reply, waNumber, body);
            return;
        }

        // ── Cek registrasi user ──────────────────────────────────────
        const { exists, error: errCek } = await cekUserTerdaftar(waNumber);

        if (errCek) {
            await reply(MSG_ERROR_DB);
            return;
        }

        if (!exists) {
            return await handleUserBaru(reply, waNumber, body);
        }

        return await handleUserTerdaftar(sock, rawMsg, chatJid, reply, waNumber, body);

    } catch (err) {
        console.error('[handleMessage] Critical error:', err.message);
        await reply(MSG_ERROR_DB);
    }
}

// ─────────────────────────────────────────────────────────────────────────────
// HANDLER: KILL SWITCH (!start / !stop) — Khusus Owner
// ─────────────────────────────────────────────────────────────────────────────
async function handleKillSwitch(reply, waNumber, bodyLower) {
    const { isOwner, error } = await cekIsOwner(waNumber);

    if (error) {
        await reply(MSG_ERROR_DB);
        return;
    }

    if (!isOwner) {
        await reply('❌ Perintah tidak dikenali.');
        console.warn(`[KILL SWITCH] Akses ditolak untuk ${waNumber}`);
        return;
    }

    if (bodyLower === '!stop') {
        if (!isBotActive) {
            await reply('ℹ️ Bot sudah dalam kondisi nonaktif.');
            return;
        }
        isBotActive = false;
        await reply('🛑 *Bot telah dihentikan sementara.*\n\nSemua respons otomatis dimatikan.\nKetik `!start` untuk mengaktifkan kembali.');
        console.warn(`[KILL SWITCH] Bot DIMATIKAN oleh Owner (${waNumber})`);
        return;
    }

    if (bodyLower === '!start') {
        if (isBotActive) {
            await reply('ℹ️ Bot sudah dalam kondisi aktif.');
            return;
        }
        isBotActive = true;
        await reply('✅ *Bot kembali diaktifkan.*\n\nSemua respons otomatis berjalan kembali.');
        console.info(`[KILL SWITCH] Bot DIAKTIFKAN oleh Owner (${waNumber})`);
        return;
    }
}

// ─────────────────────────────────────────────────────────────────────────────
// HANDLER: KONFIRMASI HAPUS (STATE MACHINE)
// ─────────────────────────────────────────────────────────────────────────────
async function handleKonfirmasiHapus(reply, waNumber, body) {
    const entry   = pendingDeletions.get(waNumber);
    const matches = entry.matches;
    const lower   = body.toLowerCase().trim();

    if (lower === 'batal') {
        pendingDeletions.delete(waNumber);
        await reply(MSG_HAPUS_BATAL);
        return;
    }

    const pilihan = parseInt(body, 10);
    const valid   = !isNaN(pilihan) && pilihan >= 1 && pilihan <= matches.length;

    if (!valid) {
        await reply(
            `⚠️ Pilihan tidak valid. Ketik angka *1–${matches.length}* atau ketik *batal* untuk membatalkan.`
        );
        return;
    }

    const itemDipilih = matches[pilihan - 1];
    const { deleted, error } = await hapusByUuidPenuh(waNumber, itemDipilih.id);

    pendingDeletions.delete(waNumber);

    if (error) {
        await reply(MSG_ERROR_DB);
        return;
    }

    if (!deleted) {
        await reply(MSG_HAPUS_GAGAL);
        return;
    }

    await reply(MSG_HAPUS_BERHASIL);
    console.info(`[handleKonfirmasiHapus] Dihapus via collision | wa=${waNumber} | id=${itemDipilih.id}`);
}

// ─────────────────────────────────────────────────────────────────────────────
// HANDLER: USER BELUM TERDAFTAR
// ─────────────────────────────────────────────────────────────────────────────
async function handleUserBaru(reply, waNumber, body) {
    switch (body) {
        case '1': {
            const { success, error } = await daftarUser(waNumber);
            if (!success || error) {
                await reply(MSG_ERROR_DB);
                return;
            }
            await reply(MSG_AKUN_BERHASIL + MSG_PANDUAN);
            console.info(`[handleUserBaru] Akun baru dibuat: ${waNumber}`);
            break;
        }
        case '2':
        case '!panduan': {
            await reply(MSG_PANDUAN);
            break;
        }
        case '!info': {
            await reply(msgInfo(process.uptime()));
            break;
        }
        default: {
            await reply(MSG_WELCOME);
        }
    }
}

// ─────────────────────────────────────────────────────────────────────────────
// HANDLER: USER SUDAH TERDAFTAR — routing perintah
// ─────────────────────────────────────────────────────────────────────────────
async function handleUserTerdaftar(sock, rawMsg, chatJid, reply, waNumber, body) {
    const bodyLower = body.toLowerCase();

    if (bodyLower === '!minggu') {
        const { rows, dateFrom, dateTo, error } = await rekapMinggu(waNumber);
        if (error) { await reply(MSG_ERROR_DB); return; }
        await reply(msgRekap('minggu', rows, dateFrom, dateTo));
        return;
    }

    if (bodyLower === '!bulan') {
        const { rows, dateFrom, dateTo, error } = await rekapBulan(waNumber);
        if (error) { await reply(MSG_ERROR_DB); return; }
        await reply(msgRekap('bulan', rows, dateFrom, dateTo));
        return;
    }

    if (bodyLower === '!export' || /^!export\s/i.test(body)) {
        return await handleExportPengeluaran(sock, rawMsg, chatJid, reply, waNumber, body);
    }

    if (bodyLower.startsWith('!hapus')) {
        return await handleHapusPengeluaran(reply, waNumber, body);
    }

    if (bodyLower === '!info') {
        await reply(msgInfo(process.uptime()));
        return;
    }

    if (bodyLower === '!panduan' || body === '2') {
        await reply(MSG_PANDUAN);
        return;
    }

    if (body === '1') {
        await reply('✅ Akun Anda sudah aktif!\n\nKetik `!panduan` untuk melihat cara mencatat pengeluaran.');
        return;
    }

    const match = body.match(POLA_PENGELUARAN);
    if (match) {
        return await handleCatatPengeluaran(reply, waNumber, match);
    }

    await reply(MSG_FORMAT_SALAH);
}

// ─────────────────────────────────────────────────────────────────────────────
// HANDLER: EXPORT PENGELUARAN KE EXCEL (.xlsx) — 2 SHEET + COOLDOWN 60 DETIK
// ─────────────────────────────────────────────────────────────────────────────

function _getWallClockParts(date, timeZone) {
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
    for (const p of formatter.formatToParts(date)) {
        if (p.type !== 'literal') parts[p.type] = p.value;
    }

    return {
        year:   Number(parts.year),
        month:  Number(parts.month),
        day:    Number(parts.day),
        hour:   Number(parts.hour),
        minute: Number(parts.minute),
        second: Number(parts.second),
    };
}

/**
- Konversi ISO date ke objek Date "wall-clock" WIB agar Excel menampilkan
- tanggal & jam lokal yang identik di semua perangkat sekaligus tetap sortable.
 */
function _toExcelWallClockDate(isoDate) {
    const p = _getWallClockParts(new Date(isoDate), EXPORT_TIMEZONE);
    return new Date(Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second));
}

function _parseExportArgs(body) {
    const match = body.trim().match(POLA_EXPORT);
    if (!match) return { error: 'invalid' };

    const argRaw   = (match[1] || '').trim();
    const argLower = argRaw.toLowerCase();

    if (!argRaw) return { filter: { type: 'all' } };
    if (argLower === 'minggu') return { filter: { type: 'minggu' } };
    if (argLower === 'bulan')  return { filter: { type: 'bulan' } };

    const matchPeriode = argRaw.match(POLA_EXPORT_BULAN_TAHUN);
    if (matchPeriode) {
        const month = parseInt(matchPeriode[1], 10);
        const year  = parseInt(matchPeriode[2], 10);
        if (month >= 1 && month <= 12 && year >= 2000 && year <= 2100) {
            return { filter: { type: 'periode', month, year } };
        }
    }

    return { error: 'invalid' };
}

function _getPeriodeSingkat(filter, dateFrom) {
    if (filter.type === 'all')    return 'seluruh riwayat';
    if (filter.type === 'minggu') return '7 hari terakhir';
    if (filter.type === 'bulan') {
        const p = _getWallClockParts(dateFrom, EXPORT_TIMEZONE);
        return `bulan ${NAMA_BULAN[p.month - 1]} ${p.year}`;
    }
    return `bulan ${NAMA_BULAN[filter.month - 1]} ${filter.year}`;
}

function _buildExportMeta(filter, rows, dateFrom, dateTo) {
    const pad      = (n) => String(n).padStart(2, '0');
    const today    = _getWallClockParts(new Date(), EXPORT_TIMEZONE);
    const todayTag = `${pad(today.day)}-${pad(today.month)}-${today.year}`;

    if (filter.type === 'all') {
        const tglAwal  = formatTanggalRingkas(rows[0].tanggal);
        const tglAkhir = formatTanggalRingkas(rows[rows.length - 1].tanggal);
        return {
            periodeLabel: `Seluruh Riwayat (${tglAwal} s/d ${tglAkhir})`,
            fileName:     `CashFlow-Semua-${todayTag}.xlsx`,
        };
    }

    if (filter.type === 'minggu') {
        return {
            periodeLabel: `7 Hari Terakhir (${formatTanggalRingkas(dateFrom)} s/d ${formatTanggalRingkas(dateTo)})`,
            fileName:     `CashFlow-7-Hari-Terakhir-${todayTag}.xlsx`,
        };
    }

    if (filter.type === 'bulan') {
        const p = _getWallClockParts(dateFrom, EXPORT_TIMEZONE);
        return {
            periodeLabel: `${NAMA_BULAN[p.month - 1]} ${p.year} (Bulan Berjalan)`,
            fileName:     `CashFlow-Bulan-${pad(p.month)}-${p.year}.xlsx`,
        };
    }

    return {
        periodeLabel: `${NAMA_BULAN[filter.month - 1]} ${filter.year}`,
        fileName:     `CashFlow-Bulan-${pad(filter.month)}-${filter.year}.xlsx`,
    };
}

/**
- Bangun workbook Excel (.xlsx) 2 sheet di RAM sebagai Buffer.
- Sheet 1: Rincian Transaksi
- Sheet 2: Ringkasan Kategori (dengan formula + cached result agar akurat di HP)
 */
async function _buildExportExcelBuffer(rows, periodeLabel) {
    const workbook = new ExcelJS.Workbook();
    workbook.creator = 'CashFlow Bot';
    workbook.created = new Date();

    const FILL_HEADER = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1B2A4A' } };
    const FILL_ZEBRA  = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF7F3EB' } };
    const FILL_WHITE  = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFFFFFF' } };
    const FILL_TOTAL  = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE8EEF5' } };

    const BORDER_CELL = {
        top:    { style: 'thin', color: { argb: 'FFD9D9D9' } },
        left:   { style: 'thin', color: { argb: 'FFD9D9D9' } },
        bottom: { style: 'thin', color: { argb: 'FFD9D9D9' } },
        right:  { style: 'thin', color: { argb: 'FFD9D9D9' } },
    };
    const BORDER_TOTAL = {
        top:    { style: 'thin',   color: { argb: 'FF1B2A4A' } },
        left:   { style: 'thin',   color: { argb: 'FF1B2A4A' } },
        bottom: { style: 'double', color: { argb: 'FF1B2A4A' } },
        right:  { style: 'thin',   color: { argb: 'FF1B2A4A' } },
    };

    const CURRENCY_FMT = '"Rp "#,##0';
    const tzSuffix     = EXPORT_TIMEZONE === 'Asia/Jakarta' ? ' WIB' : '';
    const grandTotal   = rows.reduce((sum, r) => sum + (Number(r.nominal) || 0), 0);

    // ── SHEET 1: Rincian Transaksi ───────────────────────────────────
    const wsDetail = workbook.addWorksheet('Rincian Transaksi', {
        views: [{ state: 'frozen', ySplit: 5 }],
    });

    wsDetail.columns = [
        { key: 'no',       width: 7 },
        { key: 'tanggal',  width: 20 },
        { key: 'shortId',  width: 13 },
        { key: 'kategori', width: 25 },
        { key: 'tujuan',   width: 40 },
        { key: 'nominal',  width: 19 },
    ];

    wsDetail.mergeCells('A1:F1');
    const titleCell = wsDetail.getCell('A1');
    titleCell.value = 'LAPORAN PENGELUARAN — CASHFLOW BOT';
    titleCell.font  = { size: 14, bold: true, color: { argb: 'FF1B2A4A' } };
    titleCell.alignment = { vertical: 'middle', horizontal: 'left' };
    wsDetail.getRow(1).height = 26;

    wsDetail.mergeCells('A2:F2');
    const subCell = wsDetail.getCell('A2');
    subCell.value = `Periode: ${periodeLabel}  |  Total Transaksi: ${rows.length}`;
    subCell.font  = { size: 10, italic: true, color: { argb: 'FF444444' } };

    wsDetail.mergeCells('A3:F3');
    const exportCell = wsDetail.getCell('A3');
    exportCell.value = `Diekspor pada: ${formatTanggal(new Date())}${tzSuffix}`;
    exportCell.font  = { size: 9, italic: true, color: { argb: 'FF777777' } };

    wsDetail.getRow(4).height = 8;

    const detailHeaders = ['No', 'Tanggal', 'ID Ringkas', 'Kategori', 'Keterangan', 'Nominal'];
    const headerRow = wsDetail.getRow(5);
    headerRow.height = 24;
    detailHeaders.forEach((label, idx) => {
        const cell = headerRow.getCell(idx + 1);
        cell.value     = label;
        cell.font      = { bold: true, color: { argb: 'FFFFFFFF' } };
        cell.fill      = FILL_HEADER;
        cell.alignment = { vertical: 'middle', horizontal: 'center' };
        cell.border    = BORDER_CELL;
    });

    const firstDataRow = 6;
    rows.forEach((r, idx) => {
        const rowNum  = firstDataRow + idx;
        const row     = wsDetail.getRow(rowNum);
        const rowFill = idx % 2 === 1 ? FILL_ZEBRA : FILL_WHITE;

        row.getCell(1).value = idx + 1;
        row.getCell(1).alignment = { vertical: 'middle', horizontal: 'center' };

        const dateCell = row.getCell(2);
        dateCell.value     = _toExcelWallClockDate(r.tanggal);
        dateCell.numFmt    = 'dd/mm/yyyy hh:mm';
        dateCell.alignment = { vertical: 'middle', horizontal: 'center' };

        row.getCell(3).value = String(r.id).substring(0, 8);
        row.getCell(3).alignment = { vertical: 'middle', horizontal: 'center' };

        row.getCell(4).value = r.kategori || 'Lainnya';
        row.getCell(4).alignment = { vertical: 'middle', horizontal: 'left' };

        row.getCell(5).value = r.tujuan || '-';
        row.getCell(5).alignment = { vertical: 'middle', horizontal: 'left', wrapText: true };

        const nomCell = row.getCell(6);
        nomCell.value     = Number(r.nominal) || 0;
        nomCell.numFmt    = CURRENCY_FMT;
        nomCell.alignment = { vertical: 'middle', horizontal: 'right' };

        for (let c = 1; c <= 6; c++) {
            const cell = row.getCell(c);
            cell.fill   = rowFill;
            cell.border = BORDER_CELL;
        }
    });

    const lastDataRow = firstDataRow + rows.length - 1;
    const totalRowNum = lastDataRow + 1;

    wsDetail.mergeCells(`A${totalRowNum}:E${totalRowNum}`);
    const totalRow = wsDetail.getRow(totalRowNum);
    totalRow.height = 24;

    const totalLabel = totalRow.getCell(1);
    totalLabel.value     = 'TOTAL PENGELUARAN';
    totalLabel.font      = { bold: true, color: { argb: 'FF1B2A4A' } };
    totalLabel.alignment = { vertical: 'middle', horizontal: 'right' };

    const totalVal = totalRow.getCell(6);
    totalVal.value     = { formula: `SUM(F${firstDataRow}:F${lastDataRow})`, result: grandTotal };
    totalVal.numFmt    = CURRENCY_FMT;
    totalVal.font      = { bold: true, color: { argb: 'FF1B2A4A' } };
    totalVal.alignment = { vertical: 'middle', horizontal: 'right' };

    for (let c = 1; c <= 6; c++) {
        const cell = totalRow.getCell(c);
        cell.fill   = FILL_TOTAL;
        cell.border = BORDER_TOTAL;
    }

    wsDetail.autoFilter = {
        from: { row: 5, column: 1 },
        to:   { row: lastDataRow, column: 6 },
    };

    // ── SHEET 2: Ringkasan Kategori ──────────────────────────────────
    const wsSummary = workbook.addWorksheet('Ringkasan Kategori', {
        views: [{ state: 'frozen', ySplit: 4 }],
    });

    wsSummary.columns = [
        { key: 'no',       width: 7 },
        { key: 'kategori', width: 28 },
        { key: 'jumlah',   width: 18 },
        { key: 'total',    width: 21 },
        { key: 'persen',   width: 14 },
    ];

    wsSummary.mergeCells('A1:E1');
    const sumTitle = wsSummary.getCell('A1');
    sumTitle.value = 'RINGKASAN PER KATEGORI — CASHFLOW BOT';
    sumTitle.font  = { size: 14, bold: true, color: { argb: 'FF1B2A4A' } };
    sumTitle.alignment = { vertical: 'middle', horizontal: 'left' };
    wsSummary.getRow(1).height = 26;

    wsSummary.mergeCells('A2:E2');
    const sumSub = wsSummary.getCell('A2');
    sumSub.value = `Periode: ${periodeLabel}`;
    sumSub.font  = { size: 10, italic: true, color: { argb: 'FF444444' } };

    wsSummary.getRow(3).height = 8;

    const sumHeaders = ['No', 'Kategori', 'Jumlah Transaksi', 'Total Pengeluaran', 'Persentase'];
    const sumHeaderRow = wsSummary.getRow(4);
    sumHeaderRow.height = 24;
    sumHeaders.forEach((label, idx) => {
        const cell = sumHeaderRow.getCell(idx + 1);
        cell.value     = label;
        cell.font      = { bold: true, color: { argb: 'FFFFFFFF' } };
        cell.fill      = FILL_HEADER;
        cell.alignment = { vertical: 'middle', horizontal: 'center' };
        cell.border    = BORDER_CELL;
    });

    const kategoriMap = new Map();
    for (const r of rows) {
        const kat  = r.kategori || 'Lainnya';
        const prev = kategoriMap.get(kat) || { kategori: kat, count: 0, total: 0 };
        prev.count += 1;
        prev.total += Number(r.nominal) || 0;
        kategoriMap.set(kat, prev);
    }

    const kategoriList = Array.from(kategoriMap.values())
        .sort((a, b) => b.total - a.total || a.kategori.localeCompare(b.kategori));

    const sumFirstRow = 5;
    const sumLastRow  = sumFirstRow + kategoriList.length - 1;
    const sumTotalRow = sumLastRow + 1;

    kategoriList.forEach((item, idx) => {
        const rowNum  = sumFirstRow + idx;
        const row     = wsSummary.getRow(rowNum);
        const rowFill = idx % 2 === 1 ? FILL_ZEBRA : FILL_WHITE;

        row.getCell(1).value = idx + 1;
        row.getCell(1).alignment = { vertical: 'middle', horizontal: 'center' };

        row.getCell(2).value = item.kategori;
        row.getCell(2).alignment = { vertical: 'middle', horizontal: 'left' };

        const countCell = row.getCell(3);
        countCell.value = {
            formula: `COUNTIF('Rincian Transaksi'!$D$${firstDataRow}:$D$${lastDataRow},B${rowNum})`,
            result:  item.count,
        };
        countCell.numFmt    = '#,##0';
        countCell.alignment = { vertical: 'middle', horizontal: 'center' };

        const amtCell = row.getCell(4);
        amtCell.value = {
            formula: `SUMIF('Rincian Transaksi'!$D$${firstDataRow}:$D$${lastDataRow},B${rowNum},'Rincian Transaksi'!$F$${firstDataRow}:$F$${lastDataRow})`,
            result:  item.total,
        };
        amtCell.numFmt    = CURRENCY_FMT;
        amtCell.alignment = { vertical: 'middle', horizontal: 'right' };

        const pctCell = row.getCell(5);
        pctCell.value = {
            formula: `IF($D$${sumTotalRow}=0,0,D${rowNum}/$D$${sumTotalRow})`,
            result:  grandTotal > 0 ? item.total / grandTotal : 0,
        };
        pctCell.numFmt    = '0.0%';
        pctCell.alignment = { vertical: 'middle', horizontal: 'right' };

        for (let c = 1; c <= 5; c++) {
            const cell = row.getCell(c);
            cell.fill   = rowFill;
            cell.border = BORDER_CELL;
        }
    });

    wsSummary.mergeCells(`A${sumTotalRow}:B${sumTotalRow}`);
    const grandRow = wsSummary.getRow(sumTotalRow);
    grandRow.height = 24;

    const grandLabel = grandRow.getCell(1);
    grandLabel.value     = 'GRAND TOTAL';
    grandLabel.font      = { bold: true, color: { argb: 'FF1B2A4A' } };
    grandLabel.alignment = { vertical: 'middle', horizontal: 'right' };

    const grandCount = grandRow.getCell(3);
    grandCount.value     = { formula: `SUM(C${sumFirstRow}:C${sumLastRow})`, result: rows.length };
    grandCount.numFmt    = '#,##0';
    grandCount.font      = { bold: true, color: { argb: 'FF1B2A4A' } };
    grandCount.alignment = { vertical: 'middle', horizontal: 'center' };

    const grandAmt = grandRow.getCell(4);
    grandAmt.value     = { formula: `SUM(D${sumFirstRow}:D${sumLastRow})`, result: grandTotal };
    grandAmt.numFmt    = CURRENCY_FMT;
    grandAmt.font      = { bold: true, color: { argb: 'FF1B2A4A' } };
    grandAmt.alignment = { vertical: 'middle', horizontal: 'right' };

    const grandPct = grandRow.getCell(5);
    grandPct.value = {
        formula: `IF(D${sumTotalRow}=0,0,SUM(E${sumFirstRow}:E${sumLastRow}))`,
        result:  grandTotal > 0 ? 1 : 0,
    };
    grandPct.numFmt    = '0.0%';
    grandPct.font      = { bold: true, color: { argb: 'FF1B2A4A' } };
    grandPct.alignment = { vertical: 'middle', horizontal: 'right' };

    for (let c = 1; c <= 5; c++) {
        const cell = grandRow.getCell(c);
        cell.fill   = FILL_TOTAL;
        cell.border = BORDER_TOTAL;
    }

    const rawBuffer = await workbook.xlsx.writeBuffer();
    return Buffer.isBuffer(rawBuffer) ? rawBuffer : Buffer.from(rawBuffer);
}

async function handleExportPengeluaran(sock, rawMsg, chatJid, reply, waNumber, body) {
    const parsed = _parseExportArgs(body);
    if (parsed.error) {
        await reply(MSG_EXPORT_FORMAT_SALAH);
        return;
    }

    if (exportInProgress.has(waNumber)) {
        await reply(MSG_EXPORT_SEDANG_DIPROSES);
        return;
    }

    // Bersihkan entri kadaluarsa bila Map mulai besar
    const now = Date.now();
    if (exportCooldowns.size > 100) {
        for (const [key, exp] of exportCooldowns) {
            if (exp <= now) exportCooldowns.delete(key);
        }
    }

    const expiresAt   = exportCooldowns.get(waNumber) || 0;
    const remainingMs = expiresAt - now;
    if (remainingMs > 0) {
        await reply(msgExportCooldown(Math.ceil(remainingMs / 1000)));
        return;
    }
    exportCooldowns.delete(waNumber);

    exportInProgress.add(waNumber);
    try {
        const { filter } = parsed;
        const { rows, dateFrom, dateTo, error } = await ambilPengeluaranExport(waNumber, filter);

        if (error) {
            await reply(MSG_ERROR_DB);
            return;
        }

        if (rows.length === 0) {
            await reply(msgExportKosong(_getPeriodeSingkat(filter, dateFrom)));
            return;
        }

        await reply(MSG_EXPORT_PROSES);

        const { periodeLabel, fileName } = _buildExportMeta(filter, rows, dateFrom, dateTo);
        const totalNominal = rows.reduce((sum, r) => sum + (Number(r.nominal) || 0), 0);
        const buffer       = await _buildExportExcelBuffer(rows, periodeLabel);

        await sock.sendMessage(
            chatJid,
            {
                document: buffer,
                mimetype: XLSX_MIMETYPE,
                fileName,
                caption:  msgExportBerhasil({
                    periodeLabel,
                    totalTransaksi: rows.length,
                    totalNominal,
                }),
            },
            { quoted: rawMsg }
        );

        exportCooldowns.set(waNumber, Date.now() + EXPORT_COOLDOWN_MS);
        console.info(
            `[handleExportPengeluaran] Export terkirim | wa=${waNumber} | filter=${filter.type} | rows=${rows.length} | file=${fileName}`
        );
    } catch (err) {
        console.error('[handleExportPengeluaran] Gagal export Excel:', err.message);
        await reply(MSG_EXPORT_GAGAL);
    } finally {
        exportInProgress.delete(waNumber);
    }
}

// ─────────────────────────────────────────────────────────────────────────────
// HANDLER: CATAT PENGELUARAN
// ─────────────────────────────────────────────────────────────────────────────
async function handleCatatPengeluaran(reply, waNumber, regexMatch) {
    const nominalRaw = regexMatch[1].replace(/[.,]/g, '');
    const nominal    = parseInt(nominalRaw, 10);
    const tujuan     = regexMatch[2].trim();

    if (isNaN(nominal) || nominal <= 0) {
        await reply('❌ Nominal tidak valid. Pastikan nominal berupa angka positif.\n\nContoh: `50000 makan siang`');
        return;
    }

    const kategori = tentukanKategori(tujuan);

    const { data, error } = await simpanPengeluaran({
        whatsapp_number: waNumber,
        nominal,
        tujuan,
        kategori,
    });

    if (error) { await reply(MSG_ERROR_DB); return; }

    await reply(msgCatatBerhasil({ nominal, tujuan, kategori, tanggal: data.tanggal }));
    console.info(`[handleCatatPengeluaran] Saved | ${waNumber} | Rp ${nominal} | ${tujuan} | ${kategori}`);
}

// ─────────────────────────────────────────────────────────────────────────────
// HANDLER: HAPUS PENGELUARAN — logika 3 skenario
// ─────────────────────────────────────────────────────────────────────────────
async function handleHapusPengeluaran(reply, waNumber, body) {
    const match = body.match(POLA_HAPUS);
    if (!match) {
        await reply(MSG_HAPUS_FORMAT_SALAH);
        return;
    }

    const shortId = match[1].toLowerCase();
    const { matches, error } = await cariPengeluaranByShortId(waNumber, shortId);

    if (error) {
        await reply(MSG_ERROR_DB);
        return;
    }

    if (matches.length === 0) {
        await reply(MSG_HAPUS_GAGAL);
        return;
    }

    if (matches.length === 1) {
        const { deleted, error: errDel } = await hapusByUuidPenuh(waNumber, matches[0].id);

        if (errDel) { await reply(MSG_ERROR_DB); return; }
        if (!deleted) { await reply(MSG_HAPUS_GAGAL); return; }

        await reply(MSG_HAPUS_BERHASIL);
        console.info(`[handleHapusPengeluaran] Langsung hapus | wa=${waNumber} | id=${matches[0].id}`);
        return;
    }

    pendingDeletions.set(waNumber, {
        matches,
        expiresAt: Date.now() + PENDING_TTL_MS,
    });

    await reply(msgHapusCollision(matches));
    console.info(`[handleHapusPengeluaran] Collision | wa=${waNumber} | shortId=${shortId} | ${matches.length} kandidat`);
}

module.exports = { handleMessage, loadBannedUsers };