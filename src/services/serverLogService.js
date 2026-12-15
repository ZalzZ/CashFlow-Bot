'use strict';

/**
 * src/services/serverLogService.js (Versi Baileys / Pterodactyl)
 * ─────────────────────────────────────────────────────────────
 * Helper untuk mengambil 15 baris terakhir log bot (!logs).
 *
 * - Jika `PM2_LOG_PATH` diisi di .env (mode VPS/PM2), membaca file
 *   log tersebut via `tail -n 15`.
 * - Jika `PM2_LOG_PATH` kosong (mode container Pterodactyl/Octavia
 *   yang berjalan langsung via `node`), otomatis mengambil 15 baris
 *   terakhir dari buffer output console proses Node.js.
 * ─────────────────────────────────────────────────────────────
 */

const { exec } = require('child_process');
const util = require('util');

const DEFAULT_LOG_PATH = process.env.PM2_LOG_PATH || '';
const JUMLAH_BARIS = 15;
const MAX_BUFFER_LINES = 100;
const EXEC_TIMEOUT_MS = 10_000;

/** Ring buffer in-memory untuk log console saat berjalan tanpa PM2 */
const consoleBuffer = [];
let isHooked = false;

function initConsoleCapture() {
    if (isHooked) return;
    isHooked = true;

    const methods = [
        { name: 'log',   tag: 'LOG' },
        { name: 'info',  tag: 'INFO' },
        { name: 'warn',  tag: 'WARN' },
        { name: 'error', tag: 'ERR' },
    ];

    for (const { name, tag } of methods) {
        const original = console[name].bind(console);
        console[name] = (...args) => {
            original(...args);

            const formatted = util.format(...args).trim();
            if (!formatted) return;

            const time = new Date().toISOString().slice(11, 19);
            const lines = formatted.split('\n');
            for (const line of lines) {
                consoleBuffer.push(`[${time}] [${tag}] ${line}`);
                if (consoleBuffer.length > MAX_BUFFER_LINES) {
                    consoleBuffer.shift();
                }
            }
        };
    }
}

// Aktifkan perekaman log console segera saat modul dimuat
initConsoleCapture();

/**
 * Ambil N baris terakhir log server.
 *
 * @param {string} [logPath]
 * @returns {Promise<{ output: string|null, error: string|null }>}
 */
function ambilLogTerakhir(logPath = DEFAULT_LOG_PATH) {
    // Mode 1: Jika PM2_LOG_PATH dikonfigurasi di .env (VPS / PM2)
    if (logPath) {
        return new Promise((resolve) => {
            const command = `tail -n ${JUMLAH_BARIS} "${logPath}"`;

            exec(command, { timeout: EXEC_TIMEOUT_MS }, (err, stdout, stderr) => {
                if (err) {
                    console.error('[serverLogService.ambilLogTerakhir] exec error:', err.message);
                    resolve({ output: null, error: err.message });
                    return;
                }

                if (stderr && stderr.trim() !== '') {
                    console.error('[serverLogService.ambilLogTerakhir] stderr:', stderr.trim());
                    resolve({ output: null, error: stderr.trim() });
                    return;
                }

                resolve({ output: stdout.trim() || '(log kosong)', error: null });
            });
        });
    }

    // Mode 2: Container Pterodactyl (baca dari buffer console in-memory)
    const recent = consoleBuffer.slice(-JUMLAH_BARIS);
    return Promise.resolve({
        output: recent.length > 0 ? recent.join('\n') : '(belum ada log tercatat)',
        error: null,
    });
}

module.exports = { ambilLogTerakhir, DEFAULT_LOG_PATH, JUMLAH_BARIS };