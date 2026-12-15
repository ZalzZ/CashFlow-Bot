'use strict';

/**
 * src/index.js (Versi Baileys)
 * ─────────────────────────────────────────────────────────────
 * Entry point aplikasi Bot WhatsApp Manajemen Pengeluaran.
 *
 * Alur startup:
 *  1. Load env & validasi konfigurasi Supabase (via import)
 *  2. Inisialisasi WhatsApp socket (baileys v7 via dynamic ESM import)
 *  3. Tampilkan QR Code di terminal saat sesi baru
 *  4. Setelah koneksi terbuka (`connection === 'open'`), muat cache
 *     blacklist (`loadBannedUsers`) lalu dengarkan `messages.upsert`
 * ─────────────────────────────────────────────────────────────
 */

require('dotenv').config();

const qrcode                             = require('qrcode-terminal');
const pino                               = require('pino');
const { Boom }                           = require('@hapi/boom');
const { handleMessage, loadBannedUsers } = require('./handlers/messageHandler');

// ─────────────────────────────────────────────────────────────
// FUNGSI UTAMA INISIALISASI SOCKET BAILEYS
// ─────────────────────────────────────────────────────────────
async function startBot() {
    // Baileys v7 berformat ESM-only, sehingga dimuat via dynamic import()
    // agar seluruh file lain di proyek ini tetap bisa memakai CommonJS (require).
    const {
        default: makeWASocket,
        useMultiFileAuthState,
        DisconnectReason,
        fetchLatestBaileysVersion,
        Browsers,
    } = await import('baileys');

    // Sesi disimpan di folder baileys_auth agar tidak perlu scan QR ulang
    // setiap kali server di-restart.
    const { state, saveCreds } = await useMultiFileAuthState('baileys_auth');

    let version;
    try {
        ({ version } = await fetchLatestBaileysVersion());
    } catch {
        // Jika gagal mengambil versi WA Web terbaru, gunakan versi bawaan Baileys
    }

    const sock = makeWASocket({
        ...(version ? { version } : {}),
        auth: state,
        logger: pino({ level: 'silent' }),
        browser: Browsers.ubuntu('Chrome'),
    });

    // ─────────────────────────────────────────────────────────
    // EVENT: CREDS.UPDATE
    // Simpan otomatis setiap ada pembaruan token/kunci sesi
    // ─────────────────────────────────────────────────────────
    sock.ev.on('creds.update', saveCreds);

    // ─────────────────────────────────────────────────────────
    // EVENT: CONNECTION.UPDATE
    // Menangani tampilan QR Code, status terhubung, dan auto-reconnect
    // ─────────────────────────────────────────────────────────
    sock.ev.on('connection.update', async (update) => {
        const { connection, lastDisconnect, qr } = update;

        // 1. Tampilkan QR Code di terminal saat pertama kali atau sesi expired
        if (qr) {
            console.log('\n========================================');
            console.log('  Scan QR Code berikut dengan WhatsApp  ');
            console.log('  Buka WA → Linked Devices → Link Device ');
            console.log('========================================\n');
            qrcode.generate(qr, { small: true });
        }

        // 2. Koneksi terbuka — bot siap menerima pesan
        //
        // PENTING: loadBannedUsers() dipanggil DI SINI sebelum mendaftarkan
        // listener `messages.upsert`, sehingga cache blacklist dari Supabase
        // SELALU selesai dimuat lebih dulu sebelum pesan pertama diproses.
        if (connection === 'open') {
            console.log('\n✅ Bot WhatsApp berhasil terhubung!');

            await loadBannedUsers();

            // Daftarkan listener pesan masuk setelah cache blacklist siap
            sock.ev.on('messages.upsert', async ({ messages, type }) => {
                if (type !== 'notify') return;

                for (const rawMsg of messages) {
                    if (
                        !rawMsg.message ||
                        rawMsg.key.fromMe ||
                        rawMsg.key.remoteJid === 'status@broadcast'
                    ) {
                        continue;
                    }

                    try {
                        await handleMessage(sock, rawMsg);
                    } catch (err) {
                        console.error(
                            '[GLOBAL ERROR] Pesan dari',
                            rawMsg.key.remoteJid,
                            ':',
                            err.message
                        );
                        try {
                            await sock.sendMessage(
                                rawMsg.key.remoteJid,
                                { text: '⚠️ Terjadi kesalahan. Silakan coba lagi.' },
                                { quoted: rawMsg }
                            );
                        } catch {
                            // Jika balasan error juga gagal dikirim, abaikan
                        }
                    }
                }
            });

            console.log('📡 Mendengarkan pesan masuk...');
            console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n');
        }

        // 3. Koneksi terputus — cek apakah perlu reconnect atau logout permanen
        if (connection === 'close') {
            const statusCode = new Boom(lastDisconnect?.error)?.output?.statusCode;
            const shouldReconnect = statusCode !== DisconnectReason.loggedOut;

            console.warn(
                `⚠️  Bot terputus dari WhatsApp (Kode: ${statusCode ?? 'unknown'}).`
            );

            if (shouldReconnect) {
                console.warn('Mencoba menghubungkan ulang dalam 3 detik...');
                setTimeout(() => {
                    startBot().catch(console.error);
                }, 3000);
            } else {
                console.error('❌ Autentikasi GAGAL / Sesi Logged Out.');
                console.error('Hapus folder baileys_auth lalu restart bot untuk scan QR ulang.');
                process.exit(1);
            }
        }
    });
}

// ─────────────────────────────────────────────────────────────
// HANDLE UNCAUGHT EXCEPTIONS & UNHANDLED REJECTIONS
// Mencegah bot mati karena error yang tidak tertangkap
// ─────────────────────────────────────────────────────────────
process.on('uncaughtException', (err) => {
    console.error('[uncaughtException]', err.message);
});

process.on('unhandledRejection', (reason) => {
    console.error('[unhandledRejection]', reason);
});

// ─────────────────────────────────────────────────────────────
// INISIALISASI BOT
// ─────────────────────────────────────────────────────────────
console.log('🚀 Memulai Bot WhatsApp Manajemen Pengeluaran...');
console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n');

startBot().catch((err) => {
    console.error('[FATAL] Gagal memulai Baileys socket:', err);
    process.exit(1);
}); 