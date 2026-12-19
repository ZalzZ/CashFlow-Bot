'use strict';

/**
- src/utils/ownerMessages.js
- ─────────────────────────────────────────────────────────────
- Template pesan khusus untuk fitur Owner (!owner, !sertif,
- !aproject, dst). Dipisah dari utils/messages.js agar domain
- "user biasa" dan "owner" tidak campur dalam satu file besar.
- ─────────────────────────────────────────────────────────────
 */

const { formatTanggalRingkas } = require('./formatter');
const { PROJECT_FIELDS, buildEmptyProjectTemplate, buildFilledProjectTemplate } = require('./formParser');
const { buildEmptyExperienceTemplate, buildFilledExperienceTemplate } = require('./formParser');

// ─────────────────────────────────────────────
// MENU OWNER
// ─────────────────────────────────────────────
const MSG_OWNER_MENU = `🔐 *MENU OWNER*
━━━━━━━━━━━━━━━━━━━━━━━━

*🖼️ Hosting Foto*
- \`!foto\`           — Upload foto ke Supabase Storage
_Atau kirim foto langsung dengan caption \`!foto [nama]\`_

*📜 Sertifikat*
- \`!sertif\`        — Lihat daftar sertifikat
- \`!asertif\`        — Tambah sertifikat baru
- \`!esertif [id]\`   — Edit sertifikat (mis. \`!esertif 15\`)
- \`!hsertif [id]\`   — Hapus sertifikat (mis. \`!hsertif 15\`)

*💼 Project*
- \`!project\`        — Lihat daftar project
- \`!aproject\`        — Tambah project baru
- \`!eproject [id]\`   — Edit project (mis. \`!eproject 3\`)
- \`!hproject [id]\`   — Hapus project (mis. \`!hproject 3\`)

*🧳 Experience*
- \`!exp\`            — Lihat daftar experience
- \`!aexp\`            — Tambah experience baru
- \`!eexp [id]\`       — Edit experience (mis. \`!eexp 2\`)
- \`!hexp [id]\`       — Hapus experience (mis. \`!hexp 2\`)

*🔢 Urutan Tampil*
- \`!uproject [id] [urutan]\` — Atur urutan project (mis. \`!uproject 3 1\`)
- \`!usertif [id] [urutan]\`  — Atur urutan sertifikat (mis. \`!usertif 15 1\`)
- \`!uexp [id] [urutan]\`     — Atur urutan experience (mis. \`!uexp 2 1\`)
[id] = ID item, [urutan] = nomor posisi tujuan (1 = paling atas).
Tanpa argumen (mis. \`!uproject\`) = mode interaktif: bot menampilkan daftar, lalu balas \`ID UrutanBaru\` (mis. \`12 1\`) atau \`batal\`.

*🔒 Keamanan*
- \`!ban [nomor]\`    — Blokir nomor (mis. \`!ban 628123456789\`)
- \`!unban [nomor]\`  — Buka blokir nomor

*🖥️ Server*
- \`!logs\`           — Lihat 15 baris log terakhir
- \`!restart\`        — Tarik update dari GitHub & restart bot

*⚙️ Kontrol Bot*
- \`!start\` — Aktifkan bot
- \`!stop\`  — Nonaktifkan bot

━━━━━━━━━━━━━━━━━━━━━━━━
Ketik *!batal* kapan saja untuk membatalkan sesi input yang sedang berjalan.`;

const MSG_OWNER_DITOLAK = `❌ Perintah tidak dikenali.`;

const MSG_BATAL_SESI = `🚫 *Sesi dibatalkan.*

Tidak ada perubahan yang disimpan.`;

const MSG_TIDAK_ADA_SESI = `ℹ️ Tidak ada sesi input yang sedang berjalan.`;

// ─────────────────────────────────────────────
// HOSTING FOTO (!foto)
// ─────────────────────────────────────────────

/**
- @param {string} [captionNama] - Nama file awal dari perintah "!foto [nama]"
 */
function msgMintaFoto(captionNama) {
    const infoNama = captionNama
        ? `\n📌 *Nama disiapkan:* \`${captionNama}\` _(kirim foto dengan caption baru jika ingin mengganti)_\n`
        : '';

    return `🖼️ *Upload Foto ke Supabase Storage*
${infoNama}
Kirim gambar yang ingin diunggah sekarang.
• *Dengan caption* → dipakai sebagai nama file (mis. \`Dashboard Bot\` → \`dashboard-bot.jpg\`)
• *Tanpa caption* → diberi nama otomatis berdasarkan waktu upload

Ketik *!batal* untuk membatalkan.`;
}

const MSG_FOTO_PROSES = `⏳ *Mengompresi & mengunggah foto...*`;

const MSG_BUKAN_FOTO = `⚠️ *Pesan yang dikirim bukan foto.*

Silakan kirim sebagai *Foto* (bukan teks/dokumen), atau ketik *!batal* untuk membatalkan.`;

/**
- @param {{url:string, fileName:string, originalSizeKB:string, compressedSizeKB:string}} info
 */
function msgFotoBerhasil({ url, fileName, originalSizeKB, compressedSizeKB }) {
    return `✅ *Foto berhasil diunggah!*

📄 File: \`${fileName}\`
📦 Ukuran: ${originalSizeKB} KB → ${compressedSizeKB} KB

🔗 *Link publik:*
${url}`;
}

/**
- @param {string} errorMessage
 */
function msgFotoGagal(errorMessage) {
    return `❌ *Gagal mengunggah foto.*

_Error:_ ${errorMessage}`;
}

// ─────────────────────────────────────────────
// SERTIFIKAT
// ─────────────────────────────────────────────

/**
- @param {Array<{id:number, created_at:string, Img:string}>} rows
 */
function msgListSertifikat(rows) {
    if (rows.length === 0) {
        return `📭 *Belum ada sertifikat.*\n\nKetik \`!asertif\` untuk menambah yang pertama.`;
    }

    const daftar = rows
        .map((r, i) => `${i + 1}. *[ID: ${r.id}]* ${formatTanggalRingkas(r.created_at)}\n   ${r.Img}`)
        .join('\n\n');

    return `📜 *DAFTAR SERTIFIKAT*
━━━━━━━━━━━━━━━━━━━━━━━━

${daftar}

━━━━━━━━━━━━━━━━━━━━━━━━
\`!asertif\` · \`!esertif [id]\``;
}

const MSG_MINTA_LINK_SERTIFIKAT_BARU = `📎 *Tambah Sertifikat Baru*

Kirim link gambar sertifikatnya sekarang.

Ketik *!batal* untuk membatalkan.`;

const MSG_SERTIFIKAT_DITAMBAH = `✅ *Sertifikat berhasil ditambahkan.*`;

/**
- @param {number} id
 */
function msgMintaLinkSertifikatEdit(id) {
    return `✏️ *Edit Sertifikat [ID: ${id}]*

Kirim link gambar baru untuk menggantikan yang lama.

Ketik *!batal* untuk membatalkan.`;
}

const MSG_SERTIFIKAT_DIUPDATE = `✅ *Sertifikat berhasil diperbarui.*`;

/**
- @param {number} id
 */
function msgSertifikatTidakDitemukan(id) {
    return `❌ *Sertifikat dengan ID ${id} tidak ditemukan.*\n\nKetik \`!sertif\` untuk melihat daftar ID yang tersedia.`;
}

const MSG_FORMAT_ESERTIF_SALAH = `❌ *Format tidak valid.*

Gunakan: \`!esertif [id]\`
_Contoh:_ \`!esertif 15\``;

// ─────────────────────────────────────────────
// PROJECT
// ─────────────────────────────────────────────

/**
- @param {Array<{id:number, Title:string}>} rows
 */
function msgListProject(rows) {
    if (rows.length === 0) {
        return `📭 *Belum ada project.*\n\nKetik \`!aproject\` untuk menambah yang pertama.`;
    }

    const daftar = rows.map((r, i) => `${i + 1}. *[ID: ${r.id}]* ${r.Title ?? '(tanpa judul)'}`).join('\n');

    return `💼 *DAFTAR PROJECT*
━━━━━━━━━━━━━━━━━━━━━━━━

${daftar}

━━━━━━━━━━━━━━━━━━━━━━━━
\`!aproject\` · \`!eproject [id]\``;
}

/**
- Template kosong untuk !aproject.
 */
function msgTemplateProjectBaru() {
    return `📝 *Tambah Project Baru*

Salin template di bawah, isi datanya, lalu kirim kembali sebagai satu pesan.

_Untuk Features & TechStack: pisahkan tiap item dengan koma. Kosongkan jika ingin otomatis diisi "Maintenance"._

━━━━━━━━━━━━━━━━━━━━━━━━
${buildEmptyProjectTemplate()}
━━━━━━━━━━━━━━━━━━━━━━━━

Ketik *!batal* untuk membatalkan.`;
}

/**
- Template terisi data lama untuk !eproject.
- @param {object} row
 */
function msgTemplateProjectEdit(row) {
    return `📝 *Edit Project [ID: ${row.id}]*

Data lama sudah terisi di bawah. Ubah bagian yang perlu, lalu kirim kembali sebagai satu pesan (jangan hapus baris yang tidak diubah).

━━━━━━━━━━━━━━━━━━━━━━━━
${buildFilledProjectTemplate(row)}
━━━━━━━━━━━━━━━━━━━━━━━━

Ketik *!batal* untuk membatalkan.`;
}

const MSG_PROJECT_DITAMBAH = `✅ *Project berhasil ditambahkan.*`;
const MSG_PROJECT_DIUPDATE = `✅ *Project berhasil diperbarui.*`;

/**
- @param {number} id
 */
function msgProjectTidakDitemukan(id) {
    return `❌ *Project dengan ID ${id} tidak ditemukan.*\n\nKetik \`!project\` untuk melihat daftar ID yang tersedia.`;
}

const MSG_FORMAT_EPROJECT_SALAH = `❌ *Format tidak valid.*

Gunakan: \`!eproject [id]\`
_Contoh:_ \`!eproject 3\``;

const MSG_FORM_TIDAK_VALID = `❌ *Form tidak terbaca dengan benar.*

Pastikan Anda mengirim ulang SELURUH template (semua baris "Key: Value"), jangan hanya sebagian.

Ketik *!batal* untuk membatalkan, atau kirim ulang form lengkapnya.`;

// ─────────────────────────────────────────────
// HAPUS SERTIFIKAT / PROJECT (!hsertif, !hproject)
// ─────────────────────────────────────────────

/**
- @param {number} id
 */
function msgSertifikatDihapus(id) {
    return `✅ *Sertifikat dengan ID ${id} berhasil dihapus.*`;
}

const MSG_FORMAT_HSERTIF_SALAH = `❌ *Format tidak valid.*

Gunakan: \`!hsertif [id]\`
_Contoh:_ \`!hsertif 15\``;

/**
- @param {number} id
 */
function msgProjectDihapus(id) {
    return `✅ *Project dengan ID ${id} berhasil dihapus.*`;
}

const MSG_FORMAT_HPROJECT_SALAH = `❌ *Format tidak valid.*

Gunakan: \`!hproject [id]\`
_Contoh:_ \`!hproject 3\``;

// ─────────────────────────────────────────────
// SERVER LOGS (!logs) & REMOTE RESTART (!restart)
// ─────────────────────────────────────────────

/**
- @param {string} logOutput - Isi log mentah (sudah di-trim)
 */
function msgSystemLogs(logOutput) {
    return `🖥️ *SYSTEM LOGS (Last 15 Lines)* 🖥️
━━━━━━━━━━━━━━━━━━━━━━━━
\`\`\`
${logOutput}
\`\`\``;
}

/**
- @param {string} errorMessage
 */
function msgLogsGagal(errorMessage) {
    return `❌ *Gagal mengambil log dari server.*

_Error:_ ${errorMessage}`;
}

const MSG_RESTART_MULAI = `⏳ *Menarik update terbaru dari GitHub...*`;

/**
- @param {string} gitOutput
 */
function msgRestartBerhasil(gitOutput) {
    return `✅ *Update berhasil ditarik dari GitHub:*
\`\`\`
${gitOutput}
\`\`\`

🔄 *Merestart bot dalam 1.5 detik...*`;
}

/**
- @param {string} errorMessage
 */
function msgRestartGagal(errorMessage) {
    return `❌ *Gagal menarik update dari GitHub!*
Restart dibatalkan agar bot tetap berjalan.

\`\`\`
${errorMessage}
\`\`\``;
}

// ─────────────────────────────────────────────
// BLACKLIST (!ban, !unban)
// ─────────────────────────────────────────────

/** Format perintah salah / nomor tidak diisi. */
const MSG_FORMAT_BAN_SALAH = `❌ *Format tidak valid.*

Gunakan: \`!ban [nomor]\`
_Contoh:_ \`!ban 628123456789\`

_Catatan: cukup angka saja, tanpa "+", tanpa spasi._`;

const MSG_FORMAT_UNBAN_SALAH = `❌ *Format tidak valid.*

Gunakan: \`!unban [nomor]\`
_Contoh:_ \`!unban 628123456789\``;

/**
- @param {string} nomor - Nomor mentah yang diketik Owner (tanpa @c.us)
 */
function msgBanBerhasil(nomor) {
    return `✅ *Nomor ${nomor} berhasil diblacklist.*

Bot tidak akan merespons nomor ini lagi.`;
}

/**
- @param {string} nomor
 */
function msgUnbanBerhasil(nomor) {
    return `✅ *Nomor ${nomor} berhasil dihapus dari daftar blacklist.*`;
}

// ─────────────────────────────────────────────
// EXPERIENCE (!exp, !aexp, !eexp, !hexp)
// ─────────────────────────────────────────────

/**
- @param {Array<{id:number, position:string, company:string, period:string,
-                description:string[], tech_stack:string[]}>} rows
 */
function msgListExperience(rows) {
    if (rows.length === 0) {
        return `📭 *Belum ada experience.*\n\nKetik \`!aexp\` untuk menambah yang pertama.`;
    }

    const daftar = rows
        .map((r, i) => {
            const poin = Array.isArray(r.description) && r.description.length > 0
                ? r.description.map((item) => `   • ${item}`).join('\n')
                : '   -';
            const teknologi = Array.isArray(r.tech_stack) && r.tech_stack.length > 0
                ? r.tech_stack.join(', ')
                : '-';

            return (
                `${i + 1}. *[ID: ${r.id}]* ${r.position ?? '(tanpa posisi)'}\n` +
                `🏢 ${r.company ?? '-'}\n` +
                `📅 ${r.period ?? '-'}\n` +
                `📝 Deskripsi:\n${poin}\n` +
                `🛠️ Tech Stack: ${teknologi}`
            );
        })
        .join('\n\n');

    return `🧳 *DAFTAR EXPERIENCE*
━━━━━━━━━━━━━━━━━━━━━━━━

${daftar}

━━━━━━━━━━━━━━━━━━━━━━━━
\`!aexp\` · \`!eexp [id]\` · \`!hexp [id]\``;
}

/**
- Template kosong untuk !aexp.
 *
- Template SENGAJA menjadi bagian paling akhir pesan: parser membaca semua
- baris setelah "Description:" sebagai poin deskripsi, jadi tidak boleh ada
- teks apa pun (garis pemisah, petunjuk, dll) sesudahnya.
 */
function msgTemplateExperienceBaru() {
    return `📝 *Tambah Experience Baru*

Ketik *!batal* untuk membatalkan.

Salin template di bawah, isi datanya, lalu kirim kembali sebagai satu pesan.

_• TechStack: pisahkan tiap item dengan koma._
_• Description: tulis satu poin per baris di bawahnya (boleh diawali "- " atau "•")._
_• Baris Description harus tetap PALING BAWAH._

━━━━━━━━━━━━━━━━━━━━━━━━
${buildEmptyExperienceTemplate()}`;
}

/**
- Template terisi data lama untuk !eexp.
- (Sama seperti di atas: template harus menjadi bagian paling akhir pesan.)
- @param {object} row
 */
function msgTemplateExperienceEdit(row) {
    return `📝 *Edit Experience [ID: ${row.id}]*

Ketik *!batal* untuk membatalkan.

Data lama sudah terisi di bawah. Ubah bagian yang perlu, lalu kirim kembali sebagai satu pesan (jangan hapus baris yang tidak diubah).

_• Satu poin Description per baris, dan baris Description harus tetap PALING BAWAH._

━━━━━━━━━━━━━━━━━━━━━━━━
${buildFilledExperienceTemplate(row)}`;
}

const MSG_EXPERIENCE_DITAMBAH = `✅ *Experience berhasil ditambahkan.*`;
const MSG_EXPERIENCE_DIUPDATE = `✅ *Experience berhasil diperbarui.*`;

/**
- @param {number} id
 */
function msgExperienceTidakDitemukan(id) {
    return `❌ *Experience dengan ID ${id} tidak ditemukan.*\n\nKetik \`!exp\` untuk melihat daftar ID yang tersedia.`;
}

const MSG_FORMAT_EEXP_SALAH = `❌ *Format tidak valid.*

Gunakan: \`!eexp [id]\`
_Contoh:_ \`!eexp 2\``;

/**
- @param {number} id
 */
function msgExperienceDihapus(id) {
    return `✅ *Experience dengan ID ${id} berhasil dihapus.*`;
}

const MSG_FORMAT_HEXP_SALAH = `❌ *Format tidak valid.*

Gunakan: \`!hexp [id]\`
_Contoh:_ \`!hexp 2\``;

const MSG_FORM_EXPERIENCE_TIDAK_VALID = `❌ *Form tidak terbaca dengan benar.*

Pastikan Anda mengirim ulang SELURUH template (baris Position, Company, Period, TechStack, dan Description), dan baris *Description* tetap berada PALING BAWAH.

Ketik *!batal* untuk membatalkan, atau kirim ulang form lengkapnya.`;

// ─────────────────────────────────────────────
// URUTAN TAMPIL (!uproject, !usertif, !uexp)
// ─────────────────────────────────────────────

/**
- Persingkat link panjang (mis. URL gambar) agar daftar tetap rapi.
- Yang ditampilkan adalah NAMA FILE (bagian setelah "/" terakhir, tanpa
- query/hash) karena itulah yang membedakan satu gambar dari yang lain.
- Jika nama file pun panjang, yang ditampilkan adalah bagian akhirnya.
- Link pendek (<= 45 karakter) ditampilkan utuh.
- @param {string|null} url
- @returns {string}
 */
function ringkasLink(url) {
    if (!url) return '-';
    if (url.length <= 45) return url;

    const namaFile = url.split(/[?#]/)[0].split('/').pop() || url;
    return namaFile.length <= 44 ? `…/${namaFile}` : `…${namaFile.slice(-42)}`;
}

/**
- Konfigurasi tampilan per jenis data yang bisa diurutkan.
-  - judul    : nama jenis untuk teks pesan
-  - perintah : perintah owner terkait
-  - label(r) : satu baris ringkas pengenal item di daftar urutan
-               (hanya memakai kolom yang tersedia di hasil list* / reorder*)
 */
const REORDER_JENIS = {
    project: {
        judul:    'Project',
        perintah: '!uproject',
        label:    (r) => r.Title ?? '(tanpa judul)',
    },
    sertifikat: {
        judul:    'Sertifikat',
        perintah: '!usertif',
        label:    (r) => `${r.created_at ? formatTanggalRingkas(r.created_at) : '-'} · ${ringkasLink(r.Img)}`,
    },
    experience: {
        judul:    'Experience',
        perintah: '!uexp',
        label:    (r) => `${r.position ?? '(tanpa posisi)'} — ${r.company ?? '-'}`,
    },
};

/**
- Satu baris daftar urutan: "1. *[ID: 12]* label".
- @param {object} cfg           - Entri dari REORDER_JENIS
- @param {object} r             - Satu item
- @param {number} i             - Index (0-based) → ditampilkan sebagai nomor urut
- @param {number|null} idTanda  - ID yang diberi tanda "dipindah" (opsional)
 */
function barisUrutan(cfg, r, i, idTanda = null) {
    const tanda = idTanda !== null && Number(r.id) === Number(idTanda) ? '  ⬅️ dipindah' : '';
    return `${i + 1}. *[ID: ${r.id}]* ${cfg.label(r)}${tanda}`;
}

/**
- Daftar urutan saat ini + instruksi balasan. Dikirim saat Owner mengetik
- !uproject / !usertif / !uexp TANPA argumen (mode interaktif).
- Balasan yang diharapkan berikutnya: "ID UrutanBaru" (mis. "12 1") atau "batal".
 *
- @param {'project'|'sertifikat'|'experience'} jenis
- @param {Array} rows - Daftar terurut (sort_order ASC, id ASC), mis. hasil listProject()
 */
function msgPilihUrutan(jenis, rows) {
    const cfg  = REORDER_JENIS[jenis];
    const nama = cfg.judul.toLowerCase();

    if (rows.length === 0) {
        return `📭 *Belum ada ${nama}.*\n\nTidak ada yang bisa diurutkan.`;
    }

    if (rows.length === 1) {
        return `ℹ️ *Hanya ada 1 ${nama}.*\n\n${barisUrutan(cfg, rows[0], 0)}\n\nUrutan tidak perlu diubah.`;
    }

    const daftar   = rows.map((r, i) => barisUrutan(cfg, r, i)).join('\n');
    const idContoh = rows[rows.length - 1].id; // contoh: pindahkan item TERAKHIR ke urutan 1

    return `🔢 *ATUR URUTAN ${cfg.judul.toUpperCase()}*
━━━━━━━━━━━━━━━━━━━━━━━━

${daftar}

━━━━━━━━━━━━━━━━━━━━━━━━
Balas dengan format: *ID UrutanBaru*
_Contoh:_ \`${idContoh} 1\` → pindahkan ${nama} ber-ID ${idContoh} ke urutan 1.

Ketik *batal* untuk membatalkan.`;
}

/**
- Konfirmasi setelah urutan berhasil diperbarui + ringkasan urutan TERBARU.
- Parameter berasal langsung dari hasil reorderProject / reorderCertificate /
- reorderExperience (field item, dari, ke, rows).
 *
- @param {'project'|'sertifikat'|'experience'} jenis
- @param {object} item  - Item yang dipindah
- @param {number} dari  - Posisi awal (1-based)
- @param {number} ke    - Posisi akhir (1-based)
- @param {Array}  rows  - Daftar terbaru, terurut
 */
function msgUrutanBerhasil(jenis, item, dari, ke, rows) {
    const cfg  = REORDER_JENIS[jenis];
    const nama = cfg.judul.toLowerCase();

    const ringkas = dari === ke
        ? `ℹ️ *Urutan tidak berubah.*\n\n*[ID: ${item.id}]* ${cfg.label(item)}\nsudah berada di urutan ${ke}.`
        : `✅ *Urutan ${nama} berhasil diperbarui.*\n\n*[ID: ${item.id}]* ${cfg.label(item)}\ndipindah dari urutan ${dari} → ${ke}.`;

    const daftar = rows.map((r, i) => barisUrutan(cfg, r, i, item.id)).join('\n');

    return `${ringkas}

📋 *URUTAN TERBARU*
━━━━━━━━━━━━━━━━━━━━━━━━
${daftar}`;
}

/**
- Pesan saat validasi reorder gagal. `pesan` = field `invalid` dari hasil
- reorderProject / reorderCertificate / reorderExperience.
- @param {string} pesan
 */
function msgUrutanGagal(pesan) {
    return `❌ *Gagal mengubah urutan.*\n\n${pesan}`;
}

/**
- Format perintah langsung salah (mis. "!uproject abc" atau "!uproject 3").
- @param {'project'|'sertifikat'|'experience'} jenis
 */
function msgFormatUrutanSalah(jenis) {
    const cfg = REORDER_JENIS[jenis];
    return `❌ *Format tidak valid.*

Gunakan: \`${cfg.perintah} [id] [urutan]\`
_Contoh:_ \`${cfg.perintah} 12 1\`

Atau ketik \`${cfg.perintah}\` saja untuk mode interaktif.`;
}

/** Balasan di mode interaktif tidak berformat "ID UrutanBaru". */
const MSG_BALASAN_URUTAN_SALAH = `❌ *Balasan tidak dikenali.*

Balas dengan format *ID UrutanBaru* (dua angka dipisah spasi), contoh: \`12 1\`
Atau ketik *batal* untuk membatalkan.`;

module.exports = {
    MSG_OWNER_MENU,
    MSG_OWNER_DITOLAK,
    MSG_BATAL_SESI,
    MSG_TIDAK_ADA_SESI,
    msgMintaFoto,
    MSG_FOTO_PROSES,
    MSG_BUKAN_FOTO,
    msgFotoBerhasil,
    msgFotoGagal,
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
};