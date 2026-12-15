'use strict';

/**
 * src/utils/formParser.js
 * ─────────────────────────────────────────────────────────────
 * Helper untuk memecah (parse) pesan form bergaya "Key: Value"
 * yang dikirim Owner saat menambah/mengedit project.
 *
 * Contoh input dari WhatsApp (apa adanya, multi-baris):
 *   Title: Aplikasi Kasir
 *   Description: Aplikasi kasir berbasis web
 *   Img: https://example.com/img.png
 *   Link:
 *   Github: https://github.com/user/repo
 *   Features: Login, Cetak Struk, Laporan Harian
 *   TechStack: React, Node.js, Supabase
 * ─────────────────────────────────────────────────────────────
 */

/**
 * Daftar field yang WAJIB ada di template form project,
 * dalam urutan tampil. Dipakai untuk generate template
 * maupun memvalidasi hasil parsing.
 */
const PROJECT_FIELDS = ['Title', 'Description', 'Img', 'Link', 'Github', 'Features', 'TechStack'];

/** Field yang nilainya berupa JSONB array (dipisah koma oleh Owner). */
const PROJECT_JSONB_FIELDS = ['Features', 'TechStack'];

/**
 * Parse satu blok teks form "Key: Value" multi-baris menjadi objek.
 *
 * Aturan:
 *  - Setiap baris diharapkan berformat "NamaField: isi".
 *  - Field yang isinya kosong (setelah trim) → null.
 *  - Field yang termasuk PROJECT_JSONB_FIELDS:
 *      • Dipecah berdasarkan koma (,) → array string, masing-masing di-trim.
 *      • Jika kosong → default ["Maintenance"].
 *  - Field lain (text biasa): string apa adanya, atau null jika kosong.
 *  - Baris yang tidak dikenali (bukan field di PROJECT_FIELDS) diabaikan.
 *
 * @param {string} rawText - Body pesan WhatsApp dari Owner
 * @returns {Record<string, string|string[]|null>} Objek hasil parsing
 */
function parseProjectForm(rawText) {
    const lines  = rawText.split('\n');
    const result = {};

    for (const line of lines) {
        // Pisahkan "Key: Value" pada tanda ':' PERTAMA saja
        // (agar URL yang mengandung ':' seperti https:// tidak ikut terpotong)
        const idx = line.indexOf(':');
        if (idx === -1) continue; // baris tanpa ':' diabaikan (mis. baris kosong)

        const key   = line.slice(0, idx).trim();
        const value = line.slice(idx + 1).trim();

        // Hanya proses field yang dikenali (case-sensitive sesuai skema kolom)
        if (!PROJECT_FIELDS.includes(key)) continue;

        if (PROJECT_JSONB_FIELDS.includes(key)) {
            result[key] = parseCommaListToArray(value);
        } else {
            result[key] = value === '' ? null : value;
        }
    }

    return result;
}

/**
 * Ubah string "React, Node.js, Supabase" menjadi array JS.
 * Jika string kosong, kembalikan default ["Maintenance"].
 *
 * @param {string} value
 * @returns {string[]}
 */
function parseCommaListToArray(value) {
    if (!value || value.trim() === '') {
        return ['Maintenance'];
    }

    return value
        .split(',')
        .map((item) => item.trim())
        .filter((item) => item.length > 0);
}

/**
 * Buat template form kosong untuk perintah !aproject.
 * @returns {string}
 */
function buildEmptyProjectTemplate() {
    return PROJECT_FIELDS.map((field) => `${field}: `).join('\n');
}

/**
 * Buat template form yang SUDAH TERISI data lama, untuk perintah !eproject.
 * Array (Features/TechStack) digabung kembali jadi string dipisah koma
 * agar Owner bisa langsung edit dengan format yang sama seperti !aproject.
 *
 * @param {object} row - Row hasil SELECT dari tabel projects
 * @returns {string}
 */
function buildFilledProjectTemplate(row) {
    return PROJECT_FIELDS.map((field) => {
        let val = row[field];

        if (PROJECT_JSONB_FIELDS.includes(field)) {
            // val seharusnya array (jsonb) → gabung jadi "a, b, c"
            val = Array.isArray(val) ? val.join(', ') : (val ?? '');
        } else {
            val = val ?? '';
        }

        return `${field}: ${val}`;
    }).join('\n');
}

// ═══════════════════════════════════════════════════════════════════════════
// EXPERIENCE (!aexp / !eexp)
// ═══════════════════════════════════════════════════════════════════════════
//
// Contoh input dari WhatsApp (Description WAJIB di baris paling bawah):
//   Position: Backend Developer
//   Company: PT Contoh Teknologi
//   Period: Jan 2023 - Des 2024
//   TechStack: Node.js, Supabase, Docker
//   Description:
//   - Membangun REST API untuk aplikasi kasir
//   - Optimasi query hingga 40% lebih cepat

/**
 * Daftar field template form experience, dalam urutan tampil.
 *
 * PENTING: "Description" HARUS tetap di urutan PALING BAWAH. Parser
 * membaca SEMUA baris setelah "Description:" sebagai poin deskripsi
 * (multi-baris), jadi field apa pun yang diletakkan di bawahnya akan
 * ikut terbaca sebagai poin deskripsi.
 */
const EXPERIENCE_FIELDS = ['Position', 'Company', 'Period', 'TechStack', 'Description'];

/** Awalan bullet yang dibuang dari tiap poin Description: "- " atau "•". */
const BULLET_PREFIX = /^(?:-\s+|•)/;

/**
 * Pecah "Node.js, Supabase" menjadi array. Item di-trim dan item kosong
 * dibuang. Beda dengan parseCommaListToArray (project): input kosong
 * menghasilkan [] — BUKAN ["Maintenance"].
 *
 * @param {string} value
 * @returns {string[]}
 */
function splitCommaList(value) {
    if (!value) return [];

    return value
        .split(',')
        .map((item) => item.trim())
        .filter((item) => item.length > 0);
}

/**
 * Ubah kumpulan baris Description menjadi array poin: tiap baris di-trim,
 * awalan bullet dibuang, baris kosong diabaikan.
 *
 * @param {string[]} lines
 * @returns {string[]}
 */
function parseDescriptionLines(lines) {
    return lines
        .map((line) => line.trim().replace(BULLET_PREFIX, '').trim())
        .filter((line) => line.length > 0 && line !== '-'); // "-" sendirian = bullet kosong
}

/**
 * Parse pesan form experience menjadi objek.
 *
 * Aturan:
 *  - Position, Company, Period : string (trim), atau null jika kosong.
 *  - TechStack  : dipisah koma → string[] (item kosong dibuang; kosong → []).
 *  - Description: dibaca multi-baris. Teks di baris yang sama dengan
 *    "Description:" dihitung poin pertama, dan SEMUA baris sesudahnya
 *    (termasuk yang mengandung ':') adalah poin berikutnya.
 *  - Baris sebelum "Description:" yang bukan field dikenali diabaikan.
 *  - Field yang tidak muncul sama sekali TIDAK menjadi key di hasil
 *    (dipakai isExperienceFormValid di ownerHandler untuk validasi).
 *
 * @param {string} rawText - Body pesan WhatsApp dari Owner
 * @returns {Record<string, string|string[]|null>}
 */
function parseExperienceForm(rawText) {
    const lines  = rawText.split(/\r?\n/);
    const result = {};
    let descriptionLines = null; // null = belum bertemu "Description:"

    for (const line of lines) {
        // Sudah di dalam blok Description → semua baris berikutnya = poin
        if (descriptionLines !== null) {
            descriptionLines.push(line);
            continue;
        }

        // Pisahkan "Key: Value" pada tanda ':' PERTAMA saja
        const idx = line.indexOf(':');
        if (idx === -1) continue;

        const key   = line.slice(0, idx).trim();
        const value = line.slice(idx + 1).trim();

        if (!EXPERIENCE_FIELDS.includes(key)) continue;

        if (key === 'Description') {
            descriptionLines = [value]; // sisa teks di baris yang sama = poin pertama
        } else if (key === 'TechStack') {
            result[key] = splitCommaList(value);
        } else {
            result[key] = value === '' ? null : value;
        }
    }

    if (descriptionLines !== null) {
        result.Description = parseDescriptionLines(descriptionLines);
    }

    return result;
}

/**
 * Template form kosong untuk perintah !aexp.
 * "Description:" sengaja tanpa isi dan menjadi baris terakhir.
 * @returns {string}
 */
function buildEmptyExperienceTemplate() {
    return EXPERIENCE_FIELDS
        .map((field) => (field === 'Description' ? `${field}:` : `${field}: `))
        .join('\n');
}

/**
 * Template form TERISI data lama untuk perintah !eexp.
 * Nama kolom tabel (snake_case) dipetakan ke nama field template
 * (urutan sama dengan EXPERIENCE_FIELDS). Poin Description ditulis
 * satu baris per poin dengan awalan "- ".
 *
 * @param {object} row - Row hasil SELECT dari tabel experiences
 * @returns {string}
 */
function buildFilledExperienceTemplate(row) {
    const techStack = Array.isArray(row.tech_stack) ? row.tech_stack.join(', ') : '';
    const poin = Array.isArray(row.description) && row.description.length > 0
        ? '\n' + row.description.map((item) => `- ${item}`).join('\n')
        : '';

    return [
        `Position: ${row.position ?? ''}`,
        `Company: ${row.company ?? ''}`,
        `Period: ${row.period ?? ''}`,
        `TechStack: ${techStack}`,
        `Description:${poin}`,
    ].join('\n');
}

module.exports = {
    PROJECT_FIELDS,
    PROJECT_JSONB_FIELDS,
    parseProjectForm,
    parseCommaListToArray,
    buildEmptyProjectTemplate,
    buildFilledProjectTemplate,
    // experience
    EXPERIENCE_FIELDS,
    parseExperienceForm,
    buildEmptyExperienceTemplate,
    buildFilledExperienceTemplate,
};