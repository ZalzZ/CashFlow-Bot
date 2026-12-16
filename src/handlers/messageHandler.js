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

const { cekUserTerdaftar, daftarUser, cekIsOwner }                      = require('../services/userService');
const { simpanPengeluaran, rekapMinggu, rekapBulan,
        cariPengeluaranByShortId, hapusByUuidPenuh }                    = require('../services/pengeluaranService');
const { getAllBannedNumbers }                                           = require('../services/banlistService');
const { tentukanKategori }                                              = require('../utils/kategorizer');
const { isOwnerSessionActive, routeOwnerCommand, continueOwnerSession } = require('./ownerHandler');
const {
    MSG_WELCOME,
    MSG_AKUN_BERHASIL,
    MSG_PANDUAN,
    MSG_INFO,
    MSG_ERROR_DB,
    MSG_FORMAT_SALAH,
    MSG_USER_BELUM_DAFTAR,
    MSG_HAPUS_BERHASIL,
    MSG_HAPUS_GAGAL,
    MSG_HAPUS_FORMAT_SALAH,
    MSG_HAPUS_BATAL,
    msgCatatBerhasil,
    msgRekap,
    msgHapusCollision,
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
// STATE: PENDING DELETIONS & KILL SWITCH
// ─────────────────────────────────────────────────────────────────────────────

const PENDING_TTL_MS = 5 * 60 * 1000;

/** @type {Map<string, { matches: Array, expiresAt: number }>} */
const pendingDeletions = new Map();

/** @type {boolean} */
let isBotActive = true;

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
    let content = rawMsg?.message;
    if (!content) return '';

    // Buka pembungkus pesan sementara / viewOnce jika ada
    if (content.ephemeralMessage?.message) {
        content = content.ephemeralMessage.message;
    } else if (content.viewOnceMessage?.message) {
        content = content.viewOnceMessage.message;
    } else if (content.viewOnceMessageV2?.message) {
        content = content.viewOnceMessageV2.message;
    }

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
];

/**
- @param {string} bodyLower
- @returns {boolean}
 */
function isOwnerCommand(bodyLower) {
    return OWNER_COMMAND_PREFIXES.some((prefix) => bodyLower.startsWith(prefix));
}

const POLA_HAPUS = /^!hapus\s+([0-9a-f]{8})$/i;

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

    if (!body) return;

    // Helper kirim balasan (quote) ke chat pengirim
    const reply = (text) => sock.sendMessage(chatJid, { text }, { quoted: rawMsg });

    // ═══════════════════════════════════════════════════════════════════
    // INTERCEPTOR [0] — BLACKLIST (bannedNumbers)
    // ═══════════════════════════════════════════════════════════════════
    if (bannedNumbers.has(waNumber)) {
        console.warn(`[BLACKLIST] Pesan dari nomor diblokir diabaikan: ${waNumber}`);
        return;
    }

    console.info(`[MSG] Dari: ${waNumber} | Pesan: "${body}" | botAktif: ${isBotActive}`);

    try {
        // ═══════════════════════════════════════════════════════════════
        // INTERCEPTOR [1] — SESI OWNER SEDANG AKTIF?
        // ═══════════════════════════════════════════════════════════════
        if (isOwnerSessionActive(waNumber)) {
            await continueOwnerSession(sock, rawMsg, waNumber, body);
            return;
        }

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

        return await handleUserTerdaftar(reply, waNumber, body);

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
            await reply(MSG_INFO);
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
async function handleUserTerdaftar(reply, waNumber, body) {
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

    if (bodyLower.startsWith('!hapus')) {
        return await handleHapusPengeluaran(reply, waNumber, body);
    }

    if (bodyLower === '!info') {
        await reply(MSG_INFO);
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