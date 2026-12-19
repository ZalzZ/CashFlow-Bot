'use strict';

/**
- src/handlers/ownerHandler.js (Versi Baileys)
- ─────────────────────────────────────────────────────────────
- Semua logika untuk fitur khusus Owner: kelola konten website
- portofolio (tabel `certificates` dan `projects` di database
- Supabase KEDUA — lihat src/config/portfolioSupabase.js),
- serta upload foto (`!foto`) ke bucket `uploads` di Supabase
- UTAMA (src/config/supabase.js).
- ─────────────────────────────────────────────────────────────
 */

const { exec } = require('child_process');
const { downloadMediaMessage } = require('baileys');
const { Jimp } = require('jimp');

// Sesuaikan jika src/config/supabase.js memakai module.exports = { supabase }
const supabase = require('../config/supabase');

const {
    listSertifikat, tambahSertifikat, cariSertifikatById, updateSertifikat, hapusSertifikat,
    listProject, cariProjectById, tambahProject, updateProject, hapusProject,
    listExperience, cariExperienceById, tambahExperience, updateExperience, hapusExperience,
    reorderProject, reorderCertificate, reorderExperience,
} = require('../services/portfolioService');

const { tambahBanned, hapusBanned } = require('../services/banlistService');
const { ambilLogTerakhir } = require('../services/serverLogService');

const { parseProjectForm, PROJECT_FIELDS } = require('../utils/formParser');
const { parseExperienceForm, EXPERIENCE_FIELDS } = require('../utils/formParser');

const {
    MSG_OWNER_MENU,
    MSG_OWNER_DITOLAK,
    MSG_BATAL_SESI,
    MSG_TIDAK_ADA_SESI,
    msgListSertifikat,
    MSG_MINTA_LINK_SERTIFIKAT_BARU,
    MSG_SERTIFIKAT_DITAMBAH,
    msgMintaLinkSertifikatEdit,
    MSG_SERTIFIKAT_DIUPDATE,
    msgSertifikatTidakDitemukan,
    MSG_FORMAT_ESERTIF_SALAH,
    msgSertifikatDihapus,
    MSG_FORMAT_HSERTIF_SALAH,
    msgListProject,
    msgTemplateProjectBaru,
    msgTemplateProjectEdit,
    MSG_PROJECT_DITAMBAH,
    MSG_PROJECT_DIUPDATE,
    msgProjectTidakDitemukan,
    MSG_FORMAT_EPROJECT_SALAH,
    msgProjectDihapus,
    MSG_FORMAT_HPROJECT_SALAH,
    MSG_FORM_TIDAK_VALID,
    msgSystemLogs,
    msgLogsGagal,
    MSG_RESTART_MULAI,
    msgRestartBerhasil,
    msgRestartGagal,
    msgMintaFoto,
    MSG_FOTO_PROSES,
    MSG_BUKAN_FOTO,
    msgFotoBerhasil,
    msgFotoGagal,
    MSG_FORMAT_BAN_SALAH,
    MSG_FORMAT_UNBAN_SALAH,
    msgBanBerhasil,
    msgUnbanBerhasil,
    msgListExperience,
    msgTemplateExperienceBaru,
    msgTemplateExperienceEdit,
    MSG_EXPERIENCE_DITAMBAH,
    MSG_EXPERIENCE_DIUPDATE,
    msgExperienceTidakDitemukan,
    MSG_FORMAT_EEXP_SALAH,
    msgExperienceDihapus,
    MSG_FORMAT_HEXP_SALAH,
    MSG_FORM_EXPERIENCE_TIDAK_VALID,
    msgPilihUrutan,
    msgUrutanBerhasil,
    msgUrutanGagal,
    msgFormatUrutanSalah,
    MSG_BALASAN_URUTAN_SALAH,
} = require('../utils/ownerMessages');

const { MSG_ERROR_DB } = require('../utils/messages');

// ─────────────────────────────────────────────────────────────────────────────
// KONFIGURASI STORAGE (!foto)
// ─────────────────────────────────────────────────────────────────────────────

const STORAGE_BUCKET = 'uploads';
const PUBLIC_UPLOAD_BASE_URL = (
    process.env.PUBLIC_UPLOAD_BASE_URL || 'https://zalz.my.id/uploads'
).replace(/\/+$/, '');
const MAX_FOTO_WIDTH = 1200;
const FOTO_JPEG_QUALITY = 80;

// ─────────────────────────────────────────────────────────────────────────────
// STATE: OWNER SESSION & RESTART LOCK (module scope)
// ─────────────────────────────────────────────────────────────────────────────

/** @type {Map<string, {mode: string, id?: number, caption?: string}>} */
const ownerSession = new Map();

/** @type {boolean} */
let isRestarting = false;

/**
- Cek apakah waNumber sedang berada di tengah sesi input owner.
 *
- @param {string} waNumber
- @returns {boolean}
 */
function isOwnerSessionActive(waNumber) {
    return ownerSession.has(waNumber);
}

// ─────────────────────────────────────────────────────────────────────────────
// HELPER MEDIA BAILEYS (UNWRAP & DETEKSI GAMBAR)
// ─────────────────────────────────────────────────────────────────────────────

/**
- Buka pembungkus pesan sementara (disappearing) / viewOnce jika ada.
- @param {object} rawMsg
- @returns {object|null}
 */
function unwrapMessage(rawMsg) {
    let content = rawMsg?.message;
    while (content) {
        if (content.ephemeralMessage?.message) {
            content = content.ephemeralMessage.message;
        } else if (content.viewOnceMessage?.message) {
            content = content.viewOnceMessage.message;
        } else if (content.viewOnceMessageV2?.message) {
            content = content.viewOnceMessageV2.message;
        } else if (content.viewOnceMessageV2Extension?.message) {
            content = content.viewOnceMessageV2Extension.message;
        } else {
            break;
        }
    }
    return content || null;
}

/**
- Cek apakah pesan mengandung gambar (termasuk di dalam disappearing/viewOnce).
- @param {object} rawMsg
- @returns {boolean}
 */
function hasImageMessage(rawMsg) {
    return Boolean(unwrapMessage(rawMsg)?.imageMessage);
}

// ─────────────────────────────────────────────────────────────────────────────
// REGEX
// ─────────────────────────────────────────────────────────────────────────────

const POLA_ESERTIF = /^!esertif\s+(\d+)$/i;
const POLA_EPROJECT = /^!eproject\s+(\d+)$/i;
const POLA_HSERTIF = /^!hsertif\s+(\d+)$/i;
const POLA_HPROJECT = /^!hproject\s+(\d+)$/i;
const POLA_BAN = /^!ban\s+(\d+)$/i;
const POLA_UNBAN = /^!unban\s+(\d+)$/i;
const POLA_EEXP = /^!eexp\s+(\d+)$/i;
const POLA_HEXP = /^!hexp\s+(\d+)$/i;
const POLA_FOTO = /^!foto(?:\s+([\s\S]+))?$/i;
// Balasan mode interaktif !uproject / !usertif / !uexp: "ID UrutanBaru" (mis. "12 1")
const POLA_BALASAN_URUTAN = /^(\d+)\s+(\d+)$/;

// ─────────────────────────────────────────────────────────────────────────────
// ENTRY POINT 1 — ROUTING PERINTAH OWNER
// ─────────────────────────────────────────────────────────────────────────────

/**
- @param {import('baileys').WASocket} sock
- @param {import('baileys').WAMessage} rawMsg
- @param {string} waNumber
- @param {string} body
- @param {string} bodyLower
- @param {{add: Function, delete: Function}} banlistCache
 */
async function routeOwnerCommand(sock, rawMsg, waNumber, body, bodyLower, banlistCache) {
    const chatJid = rawMsg.key.remoteJid;
    const reply = (text) => sock.sendMessage(chatJid, { text }, { quoted: rawMsg });

    // ── !owner — tampilkan menu ──────────────────────────────────────
    if (bodyLower === '!owner') {
        await reply(MSG_OWNER_MENU);
        return;
    }

    // ── !foto — upload gambar ke Supabase Storage (mode hybrid) ──────
    const matchFoto = body.match(POLA_FOTO);
    if (matchFoto) {
        const captionNama = (matchFoto[1] || '').trim();
        await handlePerintahFoto(sock, rawMsg, reply, waNumber, captionNama);
        return;
    }

    // ── !sertif — list sertifikat ────────────────────────────────────
    if (bodyLower === '!sertif') {
        const { rows, error } = await listSertifikat();
        if (error) { await reply(MSG_ERROR_DB); return; }
        await reply(msgListSertifikat(rows));
        return;
    }

    // ── !asertif — mulai sesi tambah sertifikat ──────────────────────
    if (bodyLower === '!asertif') {
        ownerSession.set(waNumber, { mode: 'add_sertif' });
        await reply(MSG_MINTA_LINK_SERTIFIKAT_BARU);
        return;
    }

    // ── !esertif [id] — mulai sesi edit sertifikat ───────────────────
    const matchEsertif = body.match(POLA_ESERTIF);
    if (matchEsertif) {
        const id = parseInt(matchEsertif[1], 10);

        const { row, error } = await cariSertifikatById(id);
        if (error) { await reply(MSG_ERROR_DB); return; }

        if (!row) {
            await reply(msgSertifikatTidakDitemukan(id));
            return;
        }

        ownerSession.set(waNumber, { mode: 'edit_sertif', id });
        await reply(msgMintaLinkSertifikatEdit(id));
        return;
    }
    if (bodyLower.startsWith('!esertif')) {
        await reply(MSG_FORMAT_ESERTIF_SALAH);
        return;
    }

    // ── !project — list project ───────────────────────────────────────
    if (bodyLower === '!project') {
        const { rows, error } = await listProject();
        if (error) { await reply(MSG_ERROR_DB); return; }
        await reply(msgListProject(rows));
        return;
    }

    // ── !aproject — mulai sesi tambah project ─────────────────────────
    if (bodyLower === '!aproject') {
        ownerSession.set(waNumber, { mode: 'add_project' });
        await reply(msgTemplateProjectBaru());
        return;
    }

    // ── !eproject [id] — mulai sesi edit project ───────────────────────
    const matchEproject = body.match(POLA_EPROJECT);
    if (matchEproject) {
        const id = parseInt(matchEproject[1], 10);

        const { row, error } = await cariProjectById(id);
        if (error) { await reply(MSG_ERROR_DB); return; }

        if (!row) {
            await reply(msgProjectTidakDitemukan(id));
            return;
        }

        ownerSession.set(waNumber, { mode: 'edit_project', id });
        await reply(msgTemplateProjectEdit(row));
        return;
    }
    if (bodyLower.startsWith('!eproject')) {
        await reply(MSG_FORMAT_EPROJECT_SALAH);
        return;
    }

    // ── !hsertif [id] — hapus sertifikat langsung ──────────────────────
    const matchHsertif = body.match(POLA_HSERTIF);
    if (matchHsertif) {
        const id = parseInt(matchHsertif[1], 10);

        const { deleted, error } = await hapusSertifikat(id);
        if (error) { await reply(MSG_ERROR_DB); return; }

        if (!deleted) {
            await reply(msgSertifikatTidakDitemukan(id));
            return;
        }

        await reply(msgSertifikatDihapus(id));
        console.warn(`[ownerHandler] Sertifikat DIHAPUS | id=${id} | wa=${waNumber}`);
        return;
    }
    if (bodyLower.startsWith('!hsertif')) {
        await reply(MSG_FORMAT_HSERTIF_SALAH);
        return;
    }

    // ── !hproject [id] — hapus project langsung ────────────────────────
    const matchHproject = body.match(POLA_HPROJECT);
    if (matchHproject) {
        const id = parseInt(matchHproject[1], 10);

        const { deleted, error } = await hapusProject(id);
        if (error) { await reply(MSG_ERROR_DB); return; }

        if (!deleted) {
            await reply(msgProjectTidakDitemukan(id));
            return;
        }

        await reply(msgProjectDihapus(id));
        console.warn(`[ownerHandler] Project DIHAPUS | id=${id} | wa=${waNumber}`);
        return;
    }
    if (bodyLower.startsWith('!hproject')) {
        await reply(MSG_FORMAT_HPROJECT_SALAH);
        return;
    }

    // ── !ban [nomor] — blokir nomor ──────────────────────────────────────
    const matchBan = body.match(POLA_BAN);
    if (matchBan) {
        const nomorMentah = matchBan[1];
        const nomorLengkap = `${nomorMentah}@c.us`;

        const { success, error } = await tambahBanned(nomorLengkap);
        if (error) { await reply(MSG_ERROR_DB); return; }

        if (success) {
            banlistCache.add(nomorLengkap);
        }

        await reply(msgBanBerhasil(nomorMentah));
        console.warn(`[ownerHandler] Nomor DIBLOKIR | ${nomorLengkap} | oleh wa=${waNumber}`);
        return;
    }
    if (bodyLower.startsWith('!ban')) {
        await reply(MSG_FORMAT_BAN_SALAH);
        return;
    }

    // ── !unban [nomor] — buka blokir nomor ────────────────────────────────
    const matchUnban = body.match(POLA_UNBAN);
    if (matchUnban) {
        const nomorMentah = matchUnban[1];
        const nomorLengkap = `${nomorMentah}@c.us`;

        const { success, error } = await hapusBanned(nomorLengkap);
        if (error) { await reply(MSG_ERROR_DB); return; }

        if (success) {
            banlistCache.delete(nomorLengkap);
        }

        await reply(msgUnbanBerhasil(nomorMentah));
        console.info(`[ownerHandler] Nomor di-UNBAN | ${nomorLengkap} | oleh wa=${waNumber}`);
        return;
    }
    if (bodyLower.startsWith('!unban')) {
        await reply(MSG_FORMAT_UNBAN_SALAH);
        return;
    }

    // ── !logs — ambil 15 baris terakhir log server ─────────────────────
    if (bodyLower === '!logs') {
        const { output, error } = await ambilLogTerakhir();

        if (error) {
            await reply(msgLogsGagal(error));
            console.error(`[ownerHandler] Gagal ambil logs | wa=${waNumber} | error=${error}`);
            return;
        }

        await reply(msgSystemLogs(output));
        return;
    }

    // ── !restart — tarik update dari GitHub & restart container ─────────
    if (bodyLower === '!restart') {
        await handleRestart(reply, waNumber);
        return;
    }

    // ── !exp — list experience ───────────────────────────────────────────
    if (bodyLower === '!exp') {
        const { rows, error } = await listExperience();
        if (error) { await reply(MSG_ERROR_DB); return; }
        await reply(msgListExperience(rows));
        return;
    }

    // ── !aexp — mulai sesi tambah experience ─────────────────────────────
    if (bodyLower === '!aexp') {
        ownerSession.set(waNumber, { mode: 'add_exp' });
        await reply(msgTemplateExperienceBaru());
        return;
    }

    // ── !eexp [id] — mulai sesi edit experience ──────────────────────────
    const matchEexp = body.match(POLA_EEXP);
    if (matchEexp) {
        const id = parseInt(matchEexp[1], 10);

        const { row, error } = await cariExperienceById(id);
        if (error) { await reply(MSG_ERROR_DB); return; }

        if (!row) {
            await reply(msgExperienceTidakDitemukan(id));
            return;
        }

        ownerSession.set(waNumber, { mode: 'edit_exp', id });
        await reply(msgTemplateExperienceEdit(row));
        return;
    }
    if (bodyLower.startsWith('!eexp')) {
        await reply(MSG_FORMAT_EEXP_SALAH);
        return;
    }

    // ── !hexp [id] — hapus experience langsung ───────────────────────────
    const matchHexp = body.match(POLA_HEXP);
    if (matchHexp) {
        const id = parseInt(matchHexp[1], 10);

        const { deleted, error } = await hapusExperience(id);
        if (error) { await reply(MSG_ERROR_DB); return; }

        if (!deleted) {
            await reply(msgExperienceTidakDitemukan(id));
            return;
        }

        await reply(msgExperienceDihapus(id));
        console.warn(`[ownerHandler] Experience DIHAPUS | id=${id} | wa=${waNumber}`);
        return;
    }
    if (bodyLower.startsWith('!hexp')) {
        await reply(MSG_FORMAT_HEXP_SALAH);
        return;
    }

    // ── !uproject / !usertif / !uexp — atur urutan tampil (mode hybrid) ──
    const jenisUrutan = deteksiJenisUrutan(bodyLower);
    if (jenisUrutan) {
        await handlePerintahUrutan(reply, waNumber, body, jenisUrutan);
        return;
    }

    // ── Tidak dikenali sebagai perintah owner ──────────────────────────
    await reply(MSG_OWNER_DITOLAK);
}

// ─────────────────────────────────────────────────────────────────────────────
// ENTRY POINT 2 — LANJUTAN SESI OWNER
// ─────────────────────────────────────────────────────────────────────────────

/**
- @param {import('baileys').WASocket} sock
- @param {import('baileys').WAMessage} rawMsg
- @param {string} waNumber
- @param {string} body
 */
async function continueOwnerSession(sock, rawMsg, waNumber, body) {
    const chatJid = rawMsg.key.remoteJid;
    const reply = (text) => sock.sendMessage(chatJid, { text }, { quoted: rawMsg });
    const bodyLower = body.toLowerCase().trim();

    if (bodyLower === '!batal') {
        ownerSession.delete(waNumber);
        await reply(MSG_BATAL_SESI);
        return;
    }

    const session = ownerSession.get(waNumber);
    if (!session) {
        await reply(MSG_TIDAK_ADA_SESI);
        return;
    }

    // Abaikan foto tanpa caption jika sesi aktif bukan upload_foto
    if (!body && session.mode !== 'upload_foto') {
        return;
    }

    switch (session.mode) {
        case 'upload_foto':
            return await prosesUploadFoto(sock, rawMsg, reply, waNumber, body, session.caption);

        case 'add_sertif':
            return await prosesTambahSertifikat(reply, waNumber, body);

        case 'edit_sertif':
            return await prosesEditSertifikat(reply, waNumber, body, session.id);

        case 'add_project':
            return await prosesTambahProject(reply, waNumber, body);

        case 'edit_project':
            return await prosesEditProject(reply, waNumber, body, session.id);

        case 'add_exp':
            return await prosesTambahExperience(reply, waNumber, body);

        case 'edit_exp':
            return await prosesEditExperience(reply, waNumber, body, session.id);

        case 'reorder_project':
            return await prosesReorder(reply, waNumber, body, 'project');

        case 'reorder_sertif':
            return await prosesReorder(reply, waNumber, body, 'sertifikat');

        case 'reorder_exp':
            return await prosesReorder(reply, waNumber, body, 'experience');

        default:
            ownerSession.delete(waNumber);
            await reply(MSG_TIDAK_ADA_SESI);
    }
}

// ─────────────────────────────────────────────────────────────────────────────
// SUB-HANDLER: HOSTING FOTO CEPAT (!foto)
// ─────────────────────────────────────────────────────────────────────────────

/**
- Ubah caption menjadi slug nama file aman, atau timestamp WIB jika kosong.
- @param {string} caption
- @returns {string}
 */
function buatNamaFile(caption) {
    const slug = (caption || '')
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/[^a-z0-9\s_-]/g, '')
        .trim()
        .replace(/[\s_-]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, 60)
        .replace(/-+$/, '');

    if (slug) return `${slug}.jpg`;

    // Format fallback waktu lokal WIB (UTC+7): img-YYYYMMDD-HHmmss.jpg
    const now = new Date(Date.now() + 7 * 60 * 60 * 1000);
    const pad = (n) => String(n).padStart(2, '0');
    const stamp =
        `${now.getUTCFullYear()}${pad(now.getUTCMonth() + 1)}${pad(now.getUTCDate())}` +
        `-${pad(now.getUTCHours())}${pad(now.getUTCMinutes())}${pad(now.getUTCSeconds())}`;

    return `img-${stamp}.jpg`;
}

/**
- Unduh foto dari Baileys ke RAM, kompresi dengan Jimp, lalu unggah ke bucket
- publik `uploads` di Supabase utama.
 *
- @param {import('baileys').WASocket} sock
- @param {import('baileys').WAMessage} rawMsg
- @param {string} caption
- @returns {Promise<{url?:string, fileName?:string, originalSizeKB?:string, compressedSizeKB?:string, error?:string}>}
 */
async function uploadFotoFromMessage(sock, rawMsg, caption) {
    try {
        const content = unwrapMessage(rawMsg);
        if (!content?.imageMessage) {
            return { error: 'Pesan tidak mengandung gambar.' };
        }

        // 1. Unduh gambar ke Buffer di RAM (gunakan message yang sudah di-unwrap)
        const unwrappedMsg = { ...rawMsg, message: content };
        const ctx = { reuploadRequest: sock.updateMediaMessage };
        if (sock?.logger) ctx.logger = sock.logger;

        const rawBuffer = await downloadMediaMessage(unwrappedMsg, 'buffer', {}, ctx);
        const originalSizeKB = (rawBuffer.length / 1024).toFixed(1);

        // 2. Resize & kompresi JPEG di RAM menggunakan Jimp v1
        const image = await Jimp.read(rawBuffer);
        const wasResized = image.bitmap.width > MAX_FOTO_WIDTH;
        if (wasResized) {
            image.resize({ w: MAX_FOTO_WIDTH });
        }

        const compressedBuffer = await image.getBuffer('image/jpeg', {
            quality: FOTO_JPEG_QUALITY,
        });

        // Pertahankan buffer asli jika sudah JPEG, tidak di-resize, dan lebih kecil dari hasil re-encode
        const isJpeg = (content.imageMessage.mimetype || '').toLowerCase().includes('jpeg');
        const finalBuffer =
            isJpeg && !wasResized && compressedBuffer.length > rawBuffer.length
                ? rawBuffer
                : compressedBuffer;
        const compressedSizeKB = (finalBuffer.length / 1024).toFixed(1);

        // 3. Unggah ke Supabase Storage (project Bot whatsapp)
        const fileName = buatNamaFile(caption);
        const { error: uploadError } = await supabase.storage
            .from(STORAGE_BUCKET)
            .upload(fileName, finalBuffer, {
                contentType: 'image/jpeg',
                cacheControl: '31536000',
                upsert: true,
            });

        if (uploadError) {
            return { error: uploadError.message };
        }

        return {
            url: `${PUBLIC_UPLOAD_BASE_URL}/${fileName}`,
            fileName,
            originalSizeKB,
            compressedSizeKB,
        };
    } catch (err) {
        return { error: err.message || 'Gagal memproses atau mengunggah foto.' };
    }
}

async function handlePerintahFoto(sock, rawMsg, reply, waNumber, captionNama) {
    // Mode langsung: kirim foto sekaligus dengan caption "!foto" atau "!foto Nama Foto"
    if (hasImageMessage(rawMsg)) {
        await eksekusiUploadFoto(sock, rawMsg, reply, waNumber, captionNama);
        return;
    }

    // Mode interaktif: simpan sesi dan tunggu foto pada pesan berikutnya
    ownerSession.set(waNumber, { mode: 'upload_foto', caption: captionNama });
    await reply(msgMintaFoto(captionNama));
}

async function prosesUploadFoto(sock, rawMsg, reply, waNumber, body, sessionCaption) {
    if (body.trim().toLowerCase() === 'batal') {
        ownerSession.delete(waNumber);
        await reply(MSG_BATAL_SESI);
        return;
    }

    if (!hasImageMessage(rawMsg)) {
        await reply(MSG_BUKAN_FOTO);
        return; // Tetap di dalam sesi agar Owner bisa langsung kirim foto
    }

    const namaFinal = body.trim() || sessionCaption || '';
    ownerSession.delete(waNumber);
    await eksekusiUploadFoto(sock, rawMsg, reply, waNumber, namaFinal);
}

async function eksekusiUploadFoto(sock, rawMsg, reply, waNumber, caption) {
    await reply(MSG_FOTO_PROSES);

    const { url, fileName, originalSizeKB, compressedSizeKB, error } =
        await uploadFotoFromMessage(sock, rawMsg, caption);

    if (error) {
        console.error(`[ownerHandler] Gagal upload foto | wa=${waNumber} | error=${error}`);
        await reply(msgFotoGagal(error));
        return;
    }

    console.info(
        `[ownerHandler] Foto diunggah | file=${fileName} | ${originalSizeKB}KB -> ${compressedSizeKB}KB | wa=${waNumber}`
    );
    await reply(msgFotoBerhasil({ url, fileName, originalSizeKB, compressedSizeKB }));
}

// ─────────────────────────────────────────────────────────────────────────────
// SUB-HANDLER: REMOTE UPDATE & RESTART (!restart)
// ─────────────────────────────────────────────────────────────────────────────

/**
- Tarik pembaruan terbaru dari branch main GitHub lalu keluar dengan kode 1
- agar container Pterodactyl / process manager otomatis merestart bot.
 *
- @param {Function} reply
- @param {string} waNumber
 */
async function handleRestart(reply, waNumber) {
    if (isRestarting) return;
    isRestarting = true;

    await reply(MSG_RESTART_MULAI);
    console.warn(`[ownerHandler] Memulai remote update & restart | wa=${waNumber}`);

    exec('git fetch origin main && git reset --hard origin/main', { timeout: 30000 }, async (error, stdout, stderr) => {
        if (error) {
            isRestarting = false;
            const detailError = (stderr || error.message || 'Unknown git error').trim();
            console.error(`[ownerHandler] Gagal git pull saat !restart | wa=${waNumber} | error=${detailError}`);
            await reply(msgRestartGagal(detailError));
            return;
        }

        const output = (stdout || '').trim() || 'Already up to date.';
        console.info(`[ownerHandler] Git pull berhasil | output="${output}" | Merestart proses...`);

        try {
            await reply(msgRestartBerhasil(output));
        } catch (sendErr) {
            console.error('[ownerHandler] Gagal kirim konfirmasi restart:', sendErr.message);
        }

        setTimeout(() => {
            process.exit(1);
        }, 1500);
    });
}

// ─────────────────────────────────────────────────────────────────────────────
// SUB-HANDLER: SERTIFIKAT & PROJECT
// ─────────────────────────────────────────────────────────────────────────────

async function prosesTambahSertifikat(reply, waNumber, body) {
    const imgUrl = body.trim();

    const { data, error } = await tambahSertifikat(imgUrl);
    ownerSession.delete(waNumber);

    if (error) { await reply(MSG_ERROR_DB); return; }

    await reply(MSG_SERTIFIKAT_DITAMBAH);
    console.info(`[ownerHandler] Sertifikat ditambah | id=${data.id} | wa=${waNumber}`);
}

async function prosesEditSertifikat(reply, waNumber, body, id) {
    const imgUrl = body.trim();

    const { updated, error } = await updateSertifikat(id, imgUrl);
    ownerSession.delete(waNumber);

    if (error) { await reply(MSG_ERROR_DB); return; }

    if (!updated) {
        await reply(msgSertifikatTidakDitemukan(id));
        return;
    }

    await reply(MSG_SERTIFIKAT_DIUPDATE);
    console.info(`[ownerHandler] Sertifikat diupdate | id=${id} | wa=${waNumber}`);
}

async function prosesTambahProject(reply, waNumber, body) {
    const parsed = parseProjectForm(body);

    if (!isFormValid(parsed)) {
        await reply(MSG_FORM_TIDAK_VALID);
        return;
    }

    const { data, error } = await tambahProject(parsed);
    ownerSession.delete(waNumber);

    if (error) { await reply(MSG_ERROR_DB); return; }

    await reply(MSG_PROJECT_DITAMBAH);
    console.info(`[ownerHandler] Project ditambah | id=${data.id} | wa=${waNumber}`);
}

async function prosesEditProject(reply, waNumber, body, id) {
    const parsed = parseProjectForm(body);

    if (!isFormValid(parsed)) {
        await reply(MSG_FORM_TIDAK_VALID);
        return;
    }

    const { updated, error } = await updateProject(id, parsed);
    ownerSession.delete(waNumber);

    if (error) { await reply(MSG_ERROR_DB); return; }

    if (!updated) {
        await reply(msgProjectTidakDitemukan(id));
        return;
    }

    await reply(MSG_PROJECT_DIUPDATE);
    console.info(`[ownerHandler] Project diupdate | id=${id} | wa=${waNumber}`);
}

function isFormValid(parsed) {
    return PROJECT_FIELDS.every((field) => Object.prototype.hasOwnProperty.call(parsed, field));
}

// ─────────────────────────────────────────────────────────────────────────────
// SUB-HANDLER: EXPERIENCE
// ─────────────────────────────────────────────────────────────────────────────

async function prosesTambahExperience(reply, waNumber, body) {
    const parsed = parseExperienceForm(body);

    if (!isExperienceFormValid(parsed)) {
        await reply(MSG_FORM_EXPERIENCE_TIDAK_VALID);
        return; // TETAP di dalam sesi — biarkan Owner kirim ulang form
    }

    const { data, error } = await tambahExperience(parsed);
    ownerSession.delete(waNumber);

    if (error) { await reply(MSG_ERROR_DB); return; }

    await reply(MSG_EXPERIENCE_DITAMBAH);
    console.info(`[ownerHandler] Experience ditambah | id=${data.id} | wa=${waNumber}`);
}

async function prosesEditExperience(reply, waNumber, body, id) {
    const parsed = parseExperienceForm(body);

    if (!isExperienceFormValid(parsed)) {
        await reply(MSG_FORM_EXPERIENCE_TIDAK_VALID);
        return; // TETAP di dalam sesi
    }

    const { updated, error } = await updateExperience(id, parsed);
    ownerSession.delete(waNumber);

    if (error) { await reply(MSG_ERROR_DB); return; }

    if (!updated) {
        await reply(msgExperienceTidakDitemukan(id));
        return;
    }

    await reply(MSG_EXPERIENCE_DIUPDATE);
    console.info(`[ownerHandler] Experience diupdate | id=${id} | wa=${waNumber}`);
}

/**
- Validasi minimal hasil parsing form experience: semua field template
- harus muncul sebagai key (bukan sekadar kosong). Jika Owner menghapus
- sebuah baris field, atau menaruh field di bawah "Description:", key itu
- tidak akan ada → form ditolak.
 */
function isExperienceFormValid(parsed) {
    return EXPERIENCE_FIELDS.every((field) => Object.prototype.hasOwnProperty.call(parsed, field));
}

// ─────────────────────────────────────────────────────────────────────────────
// SUB-HANDLER: URUTAN TAMPIL (!uproject, !usertif, !uexp) — MODE HYBRID
//
//  • Direct     : "!uproject 12 1" → langsung pindahkan ID 12 ke urutan 1.
//  • Interaktif : "!uproject" tanpa argumen → tampilkan daftar urutan saat ini,
//    simpan sesi (mode reorder_*), lalu tunggu balasan "ID UrutanBaru"
//    (mis. "12 1") atau "batal".
//
// Logika pindah/validasi/simpan ada di portfolioService (reorderProject,
// reorderCertificate, reorderExperience); teks pesan ada di ownerMessages.
// ─────────────────────────────────────────────────────────────────────────────

/**
- Peta per jenis data. Kunci = parameter `jenis` pada formatter pesan di
- ownerMessages ('project' | 'sertifikat' | 'experience').
-  - perintah : nama perintah owner
-  - mode     : nama mode sesi di ownerSession (dibaca continueOwnerSession)
-  - daftar   : fungsi ambil daftar terurut (untuk mode interaktif)
-  - reorder  : fungsi pindah urutan di portfolioService
 */
const REORDER_KONFIG = {
    project:    { perintah: '!uproject', mode: 'reorder_project', daftar: listProject,    reorder: reorderProject },
    sertifikat: { perintah: '!usertif',  mode: 'reorder_sertif',  daftar: listSertifikat, reorder: reorderCertificate },
    experience: { perintah: '!uexp',     mode: 'reorder_exp',     daftar: listExperience, reorder: reorderExperience },
};

/**
- Petunjuk tambahan bila balasan di mode interaktif ditolak validasi
- (ID/urutan tidak valid). Sesi TETAP aktif, jadi Owner boleh langsung membalas lagi.
 */
const PETUNJUK_ULANGI_URUTAN = '\n\nBalas lagi dengan format *ID UrutanBaru*, atau ketik *batal* untuk membatalkan.';

/**
- Kenali perintah urutan dari kata PERTAMA pesan (cocok persis).
- Contoh: "!uproject 12 1" → 'project'; "!uprojectx 1 2" → null.
 *
- @param {string} bodyLower
- @returns {'project'|'sertifikat'|'experience'|null}
 */
function deteksiJenisUrutan(bodyLower) {
    const perintah = bodyLower.trim().split(/\s+/)[0];
    return Object.keys(REORDER_KONFIG).find((jenis) => REORDER_KONFIG[jenis].perintah === perintah) ?? null;
}

/**
- Titik masuk perintah urutan (dipanggil dari routeOwnerCommand).
 *
-  - Tanpa argumen   → MODE INTERAKTIF: kirim daftar + instruksi, buka sesi.
-  - "[id] [urutan]" → MODE DIRECT: dua angka bulat, langsung dieksekusi.
-  - lainnya         → pesan format salah.
 *
- @param {Function} reply
- @param {string} waNumber
- @param {string} body
- @param {'project'|'sertifikat'|'experience'} jenis
 */
async function handlePerintahUrutan(reply, waNumber, body, jenis) {
    const cfg  = REORDER_KONFIG[jenis];
    const args = body.trim().split(/\s+/).slice(1); // argumen setelah nama perintah

    // ── MODE INTERAKTIF ──────────────────────────────────────────────
    if (args.length === 0) {
        const { rows, error } = await cfg.daftar();
        if (error) { await reply(MSG_ERROR_DB); return; }

        // Kurang dari 2 item → tidak ada yang bisa diurutkan, jangan buka sesi
        if (rows.length >= 2) {
            ownerSession.set(waNumber, { mode: cfg.mode });
        }

        await reply(msgPilihUrutan(jenis, rows));
        return;
    }

    // ── MODE DIRECT: tepat dua argumen, keduanya angka ───────────────
    if (args.length !== 2 || !/^\d+$/.test(args[0]) || !/^\d+$/.test(args[1])) {
        await reply(msgFormatUrutanSalah(jenis));
        return;
    }

    const { pesan } = await eksekusiReorder(waNumber, jenis, args[0], args[1], false);
    await reply(pesan);
}

/**
- Jalankan reorder lalu susun pesan balasannya. Dipakai mode direct dan
- mode interaktif. Tidak mengirim pesan sendiri supaya pemanggil bisa
- menghapus sesi SEBELUM membalas (pola yang sama dengan sub-handler lain).
 *
- @param {string} waNumber
- @param {'project'|'sertifikat'|'experience'} jenis
- @param {string} idMentah      - Digit hasil regex (mis. "12")
- @param {string} urutanMentah  - Digit hasil regex (mis. "1")
- @param {boolean} dalamSesi    - true jika dari balasan sesi interaktif
- @returns {Promise<{ status: 'ok'|'invalid'|'error', pesan: string }>}
 */
async function eksekusiReorder(waNumber, jenis, idMentah, urutanMentah, dalamSesi) {
    const cfg    = REORDER_KONFIG[jenis];
    const id     = parseInt(idMentah, 10);
    const urutan = parseInt(urutanMentah, 10);

    const hasil = await cfg.reorder(id, urutan);

    if (hasil.error) {
        return { status: 'error', pesan: MSG_ERROR_DB };
    }

    if (hasil.invalid) {
        return {
            status: 'invalid',
            pesan:  msgUrutanGagal(hasil.invalid) + (dalamSesi ? PETUNJUK_ULANGI_URUTAN : ''),
        };
    }

    console.info(`[ownerHandler] Urutan ${jenis} diubah | id=${id} | ${hasil.dari} → ${hasil.ke} | wa=${waNumber}`);
    return { status: 'ok', pesan: msgUrutanBerhasil(jenis, hasil.item, hasil.dari, hasil.ke, hasil.rows) };
}

/**
- Lanjutan sesi mode interaktif: Owner membalas "ID UrutanBaru" atau "batal".
- ("!batal" sudah ditangani di continueOwnerSession untuk semua jenis sesi.)
 *
-  • "batal"                → sesi dihapus, kirim konfirmasi pembatalan.
-  • format bukan 2 angka   → kirim petunjuk format; sesi TETAP aktif.
-  • ID/urutan tidak valid  → kirim pesan validasi; sesi TETAP aktif (boleh coba lagi).
-  • sukses / error DB      → sesi dihapus.
 *
- @param {Function} reply
- @param {string} waNumber
- @param {string} body
- @param {'project'|'sertifikat'|'experience'} jenis
 */
async function prosesReorder(reply, waNumber, body, jenis) {
    const teks = body.trim();

    if (teks.toLowerCase() === 'batal') {
        ownerSession.delete(waNumber);
        await reply(MSG_BATAL_SESI);
        return;
    }

    const match = teks.match(POLA_BALASAN_URUTAN);
    if (!match) {
        await reply(MSG_BALASAN_URUTAN_SALAH);
        return;
    }

    const { status, pesan } = await eksekusiReorder(waNumber, jenis, match[1], match[2], true);

    if (status !== 'invalid') ownerSession.delete(waNumber);

    await reply(pesan);
}

module.exports = {
    isOwnerSessionActive,
    routeOwnerCommand,
    continueOwnerSession,
    unwrapMessage,
    hasImageMessage,
};