'use strict';

/**
 * src/handlers/ownerHandler.js (Versi Baileys)
 * ─────────────────────────────────────────────────────────────
 * Semua logika untuk fitur khusus Owner: kelola konten website
 * portofolio (tabel `certificates` dan `projects` di database
 * Supabase KEDUA — lihat src/config/portfolioSupabase.js).
 * ─────────────────────────────────────────────────────────────
 */

const {
    listSertifikat, tambahSertifikat, cariSertifikatById, updateSertifikat, hapusSertifikat,
    listProject, cariProjectById, tambahProject, updateProject, hapusProject,
    listExperience, cariExperienceById, tambahExperience, updateExperience, hapusExperience,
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
} = require('../utils/ownerMessages');

const { MSG_ERROR_DB } = require('../utils/messages');

// ─────────────────────────────────────────────────────────────────────────────
// STATE: OWNER SESSION (module scope)
// ─────────────────────────────────────────────────────────────────────────────

/** @type {Map<string, {mode: string, id?: number}>} */
const ownerSession = new Map();

/**
 * Cek apakah waNumber sedang berada di tengah sesi input owner.
 *
 * @param {string} waNumber
 * @returns {boolean}
 */
function isOwnerSessionActive(waNumber) {
    return ownerSession.has(waNumber);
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

// ─────────────────────────────────────────────────────────────────────────────
// ENTRY POINT 1 — ROUTING PERINTAH OWNER
// ─────────────────────────────────────────────────────────────────────────────

/**
 * @param {import('baileys').WASocket} sock
 * @param {import('baileys').WAMessage} rawMsg
 * @param {string} waNumber
 * @param {string} body
 * @param {string} bodyLower
 * @param {{add: Function, delete: Function}} banlistCache
 */
async function routeOwnerCommand(sock, rawMsg, waNumber, body, bodyLower, banlistCache) {
    const chatJid = rawMsg.key.remoteJid;
    const reply = (text) => sock.sendMessage(chatJid, { text }, { quoted: rawMsg });

    // ── !owner — tampilkan menu ──────────────────────────────────────
    if (bodyLower === '!owner') {
        await reply(MSG_OWNER_MENU);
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

    // ── Tidak dikenali sebagai perintah owner ──────────────────────────
    await reply(MSG_OWNER_DITOLAK);
}

// ─────────────────────────────────────────────────────────────────────────────
// ENTRY POINT 2 — LANJUTAN SESI OWNER
// ─────────────────────────────────────────────────────────────────────────────

/**
 * @param {import('baileys').WASocket} sock
 * @param {import('baileys').WAMessage} rawMsg
 * @param {string} waNumber
 * @param {string} body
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

    switch (session.mode) {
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

        default:
            ownerSession.delete(waNumber);
            await reply(MSG_TIDAK_ADA_SESI);
    }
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
 * Validasi minimal hasil parsing form experience: semua field template
 * harus muncul sebagai key (bukan sekadar kosong). Jika Owner menghapus
 * sebuah baris field, atau menaruh field di bawah "Description:", key itu
 * tidak akan ada → form ditolak.
 */
function isExperienceFormValid(parsed) {
    return EXPERIENCE_FIELDS.every((field) => Object.prototype.hasOwnProperty.call(parsed, field));
}

module.exports = {
    isOwnerSessionActive,
    routeOwnerCommand,
    continueOwnerSession,
};