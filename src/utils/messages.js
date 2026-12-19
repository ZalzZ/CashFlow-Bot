'use strict';

/**
- src/utils/messages.js
- ─────────────────────────────────────────────────────────────
- Kumpulan template pesan yang dikirim bot ke pengguna.
- Dipisahkan agar mudah diubah tanpa menyentuh logika bisnis.
- ─────────────────────────────────────────────────────────────
 */

const { formatRupiah, formatTanggal, formatTanggalRingkas } = require('./formatter');

// ─────────────────────────────────────────────
// PESAN SELAMAT DATANG (user baru)
// ─────────────────────────────────────────────
const MSG_WELCOME = `👋 *Halo! Selamat Datang!*

Saya adalah *CashFlow Bot* 🤖 — asisten pencatatan keuangan harian pribadi Anda via WhatsApp.

Saya bisa membantu Anda:
✅ Mencatat pengeluaran harian dengan mudah
✅ Mengkategorikan pengeluaran secara otomatis
✅ Merekap pengeluaran mingguan & bulanan

Sepertinya Anda *belum memiliki akun*. Silakan pilih menu berikut:

*1️⃣  Ketik 1* — Buat Akun & Mulai Mencatat
*2️⃣  Ketik 2* — Lihat Panduan Penggunaan`;

// ─────────────────────────────────────────────
// PESAN AKUN BERHASIL DIBUAT
// ─────────────────────────────────────────────
const MSG_AKUN_BERHASIL = `✅ *Akun Berhasil Dibuat!*

Selamat bergabung! Akun Anda telah aktif dan siap digunakan. 🎉

Berikut panduan untuk memulai:\n`;

// ─────────────────────────────────────────────
// PANDUAN PENGGUNAAN
// ─────────────────────────────────────────────
const MSG_PANDUAN = `📖 *PANDUAN PENGGUNAAN CASHFLOW BOT*
━━━━━━━━━━━━━━━━━━━━━━━━

*📝 Cara Mencatat Pengeluaran*
Kirim pesan dengan format:
\`[nominal] [keterangan]\`

_Contoh penggunaan:_
- \`50000 makan siang\`
- \`200000 belanja baju\`
- \`15000 beli bensin\`
- \`100000 bayar listrik\`

━━━━━━━━━━━━━━━━━━━━━━━━
*📊 Cara Melihat Rekap*

- \`!minggu\`  — Rekap 7 hari terakhir
- \`!bulan\`   — Rekap bulan berjalan
- \`!panduan\` — Tampilkan panduan ini
- \`!info\`    — Info bot, kontak & uptime

━━━━━━━━━━━━━━━━━━━━━━━━
*🏷️ Kategori Otomatis*
Bot akan otomatis mendeteksi kategori:
🍽️ Makanan & Minuman
🚗 Transportasi
🛍️ Belanja
💡 Tagihan & Utilitas
🏥 Kesehatan
📚 Pendidikan
🎮 Hiburan
💰 Investasi & Tabungan
🤝 Sosial & Donasi
📌 Lainnya

━━━━━━━━━━━━━━━━━━━━━━━━
*💡 Tips:*
Semakin detail keterangan Anda, semakin akurat kategori yang terdeteksi!

━━━━━━━━━━━━━━━━━━━━━━━━
*🗑️ Cara Menghapus Catatan*
Ketik \`!minggu\` atau \`!bulan\`, lalu salin *8 karakter ID* dari rekap:
\`!hapus [8 karakter ID]\`

_Contoh:_ \`!hapus a1b2c3d4\`
_(ID ringkas [a1b2c3d4] ditampilkan di setiap baris rekap)_

━━━━━━━━━━━━━━━━━━━━━━━━
*ℹ️ Tentang CashFlow Bot*

🤖 *Developer:* Zalz Development
🌐 *Website:* https://about.zalz.my.id
📸 *Instagram:* @syhrl04_
💬 *Email:* syahril@mail.zalz.my.id`;

// ─────────────────────────────────────────────
// PESAN SUKSES CATAT PENGELUARAN
// ─────────────────────────────────────────────
/**
- @param {{ nominal: number, tujuan: string, kategori: string, tanggal: string }} data
 */
function msgCatatBerhasil(data) {
    return `✅ *Pengeluaran Berhasil Dicatat!*

💸 *Nominal  :* Rp ${formatRupiah(data.nominal)}
📝 *Tujuan   :* ${data.tujuan}
🏷️ *Kategori :* ${data.kategori}
📅 *Waktu    :* ${formatTanggal(data.tanggal)}

Ketik \`!minggu\` atau \`!bulan\` untuk melihat laporan.`;
}

// ─────────────────────────────────────────────
// PESAN REKAP PENGELUARAN
// ─────────────────────────────────────────────
/**
- @param {'minggu'|'bulan'} periode
- @param {Array}            rows     - Array data dari Supabase
- @param {Date}             dateFrom - Tanggal awal filter
- @param {Date}             dateTo   - Tanggal akhir filter
 */
function msgRekap(periode, rows, dateFrom, dateTo) {
    const labelPeriode = periode === 'minggu' ? '7 Hari Terakhir' : 'Bulan Ini';
    const total = rows.reduce((sum, r) => sum + Number(r.nominal), 0);

    // Kelompokkan per kategori
    const perKategori = {};
    rows.forEach((r) => {
        if (!perKategori[r.kategori]) perKategori[r.kategori] = 0;
        perKategori[r.kategori] += Number(r.nominal);
    });

    // Susun ringkasan kategori
    const ringkasanKategori = Object.entries(perKategori)
        .sort((a, b) => b[1] - a[1]) // urutkan terbesar dulu
        .map(([kat, total]) => `  • ${kat}: Rp ${formatRupiah(total)}`)
        .join('\n');

    // Susun rincian transaksi (maksimal 20 terakhir)
    // Format per baris:
    //   1. [ID: a1b2c3d4] 13/06/2026 - Rp 50.000 (Makan Siang)
    //      🏷️ Makanan & Minuman | Hapus: `!hapus a1b2c3d4`
    //
    // Catatan: user cukup ketik 8 karakter pertama UUID.
    // Bot akan resolve ke UUID penuh via startsWith() di JS.
    const rincian = rows
        .slice(-20)
        .map((r, i) => {
            const idRingkas = String(r.id).substring(0, 8); // 8 karakter pertama UUID
            const tgl       = formatTanggalRingkas(r.tanggal);
            return (
                `${i + 1}. [ID: ${idRingkas}] ${tgl} - Rp ${formatRupiah(r.nominal)} (${r.tujuan})\n` +
                `   🏷️ ${r.kategori} | _Hapus: \`!hapus ${idRingkas}\`_`
            );
        })
        .join('\n\n'); // beri jarak antar transaksi agar mudah dibaca

    const totalTransaksi = rows.length;
    const catatan = totalTransaksi > 20
        ? `\n_*Catatan:* Hanya 20 transaksi terakhir ditampilkan dari total ${totalTransaksi} transaksi._`
        : '';

    return `📊 *REKAP PENGELUARAN — ${labelPeriode.toUpperCase()}*
Periode: ${formatTanggalRingkas(dateFrom)} s/d ${formatTanggalRingkas(dateTo)}
━━━━━━━━━━━━━━━━━━━━━━━━

${
    rows.length === 0
        ? '📭 Belum ada catatan pengeluaran pada periode ini.'
        : `💰 *TOTAL PENGELUARAN*
Rp ${formatRupiah(total)}

📂 *PER KATEGORI*
${ringkasanKategori}

📋 *RINCIAN TRANSAKSI*
${rincian}${catatan}`
}

━━━━━━━━━━━━━━━━━━━━━━━━
\`!minggu\` · \`!bulan\` · \`!panduan\``;
}

// ─────────────────────────────────────────────
// PESAN ERROR
// ─────────────────────────────────────────────
const MSG_ERROR_DB = `⚠️ *Terjadi Gangguan*

Maaf, saat ini sistem sedang mengalami gangguan teknis. Silakan coba lagi beberapa saat.

Jika masalah berlanjut, hubungi developer:
💬 https://wa.me/6281263759994`;

// ─────────────────────────────────────────────
// INFO / PROFIL BOT (!info)
// ─────────────────────────────────────────────

/**
- Format durasi uptime (detik) ke teks ringkas Bahasa Indonesia.
- @param {number} totalSeconds
- @returns {string}
 */
function formatUptime(totalSeconds) {
    const detikTotal = Math.max(0, Math.floor(Number(totalSeconds) || 0));
    const hari  = Math.floor(detikTotal / 86400);
    const jam   = Math.floor((detikTotal % 86400) / 3600);
    const menit = Math.floor((detikTotal % 3600) / 60);
    const detik = detikTotal % 60;

    if (hari > 0) {
        const bagian = [`${hari} hari`];
        if (jam > 0) bagian.push(`${jam} jam`);
        if (menit > 0) bagian.push(`${menit} menit`);
        return bagian.join(' ');
    }

    if (jam > 0) {
        const bagian = [`${jam} jam`];
        if (menit > 0) bagian.push(`${menit} menit`);
        return bagian.join(' ');
    }

    if (menit > 0) {
        const bagian = [`${menit} menit`];
        if (detik > 0) bagian.push(`${detik} detik`);
        return bagian.join(' ');
    }

    return `${detik} detik`;
}

/**
- @param {number} uptimeSeconds - Nilai dari process.uptime()
- @returns {string}
 */
function msgInfo(uptimeSeconds) {
    return `🤖 *CASHFLOW BOT*
_Asisten pencatatan keuangan harian via WhatsApp_
━━━━━━━━━━━━━━━━━━━━━━━━

👨‍💻 *Developer* : Zalz Development
🌐 *Website*   : https://about.zalz.my.id
📸 *Instagram* : @syhrl04_
💬 *Email*     : syahril@mail.zalz.my.id

━━━━━━━━━━━━━━━━━━━━━━━━
Ketik \`!panduan\` untuk melihat cara penggunaan lengkap.

━━━━━━━━━━━━━━━━━━━━━━━━
_🟢 Bot aktif · Uptime: ${formatUptime(uptimeSeconds)}_`;
}

const MSG_FORMAT_SALAH = `❌ *Format Tidak Dikenali*

Untuk mencatat pengeluaran, gunakan format:
\`[nominal] [keterangan]\`

_Contoh:_ \`50000 makan siang\`

Ketik \`!panduan\` untuk melihat panduan lengkap.`;

const MSG_USER_BELUM_DAFTAR = `❌ *Akun Belum Terdaftar*

Anda belum memiliki akun. Silakan ketik *1* untuk membuat akun terlebih dahulu.`;

// ─────────────────────────────────────────────
// PESAN HAPUS PENGELUARAN
// ─────────────────────────────────────────────
const MSG_HAPUS_BERHASIL = `✅ *Catatan pengeluaran berhasil dihapus.*

Ketik \`!minggu\` atau \`!bulan\` untuk melihat sisa catatan Anda.`;

const MSG_HAPUS_GAGAL = `❌ *Gagal menghapus.*

ID transaksi tidak ditemukan atau bukan milik Anda.
Ketik \`!minggu\` atau \`!bulan\` untuk melihat daftar ID Anda.

_Contoh hapus:_ \`!hapus a1b2c3d4\``;

const MSG_HAPUS_FORMAT_SALAH = `❌ *Format perintah hapus tidak valid.*

Gunakan format:
\`!hapus [8 karakter ID]\`

_Contoh:_ \`!hapus a1b2c3d4\`

ID tersedia di setiap baris rekap \`!minggu\` atau \`!bulan\`.`;

const MSG_HAPUS_BATAL = `🚫 *Proses hapus dibatalkan.*

Tidak ada catatan yang dihapus.`;

/**
- Pesan saat terjadi collision (>1 UUID berawalan sama).
- Menampilkan daftar pilihan bernomor untuk disambiguasi.
 *
- @param {Array<{id:string, nominal:number, tujuan:string, tanggal:string}>} matches
- @returns {string}
 */
function msgHapusCollision(matches) {
    const daftar = matches
        .map((r, i) => {
            const tgl = formatTanggalRingkas(r.tanggal);
            return `*${i + 1}.* Rp ${formatRupiah(r.nominal)} (${r.tujuan}) - ${tgl}`;
        })
        .join('\n');

    return `⚠️ *Ditemukan ${matches.length} catatan dengan ID yang mirip.*

Balas dengan *angka* untuk menghapus salah satu:

${daftar}

Ketik *batal* untuk membatalkan.`;
}

module.exports = {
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
    msgCatatBerhasil,
    msgRekap,
    msgInfo,
    msgHapusCollision,
};