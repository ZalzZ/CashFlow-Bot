'use strict';

/**
 * src/utils/kategorizer.js
 * ─────────────────────────────────────────────────────────────
 * Menentukan kategori pengeluaran secara otomatis berdasarkan
 * kata kunci yang ditemukan di dalam teks tujuan pengeluaran.
 *
 * Cara kerja:
 *  1. Tujuan diubah ke huruf kecil.
 *  2. Dicek satu-per-satu kata kunci di setiap kategori.
 *  3. Jika ada yang cocok, kembalikan nama kategorinya.
 *  4. Jika tidak ada yang cocok, kembalikan 'Lainnya'.
 * ─────────────────────────────────────────────────────────────
 */

/** @type {Record<string, string[]>} */
const KATEGORI_MAP = {
    'Makanan & Minuman': [
        'makan', 'minum', 'sarapan', 'siang', 'malam', 'snack', 'camilan',
        'jajan', 'kopi', 'teh', 'juice', 'jus', 'bakso', 'mie', 'nasi',
        'ayam', 'sate', 'pizza', 'burger', 'soda', 'es', 'warung', 'restoran',
        'cafe', 'kafe', 'boba', 'bubble', 'minuman', 'makanan', 'cemilan',
        'martabak', 'gorengan', 'mi', 'soto', 'gado', 'pecel', 'seafood',
    ],
    'Transportasi': [
        'bensin', 'bbm', 'solar', 'pertamax', 'pertalite', 'premium',
        'ojek', 'gojek', 'grab', 'taksi', 'taxi', 'angkot', 'bus', 'bis',
        'kereta', 'mrt', 'lrt', 'transjakarta', 'busway', 'tol', 'parkir',
        'transport', 'ongkir', 'ongkos', 'bensin motor', 'bensin mobil',
        'servis motor', 'servis mobil', 'tambal ban', 'bensin',
    ],
    'Belanja': [
        'belanja', 'beli', 'baju', 'celana', 'sepatu', 'sandal', 'tas',
        'pakaian', 'outfit', 'fashion', 'toko', 'mall', 'supermarket',
        'indomaret', 'alfamart', 'minimarket', 'online shop', 'shopee',
        'tokopedia', 'lazada', 'olshop', 'aksesoris', 'jam', 'dompet',
    ],
    'Tagihan & Utilitas': [
        'listrik', 'pln', 'air', 'pdam', 'internet', 'wifi', 'indihome',
        'telkom', 'tagihan', 'iuran', 'langganan', 'pulsa', 'token',
        'netflix', 'spotify', 'youtube', 'tv kabel', 'bpjs', 'asuransi',
        'cicilan', 'angsuran', 'kredit', 'pinjaman',
    ],
    'Kesehatan': [
        'dokter', 'obat', 'apotek', 'apotik', 'klinik', 'rumah sakit',
        'rs', 'puskesmas', 'vitamin', 'suplemen', 'masker', 'skincare',
        'perawatan', 'kesehatan', 'medical', 'bpjs', 'cek darah',
        'laboratorium', 'lab', 'konsultasi',
    ],
    'Pendidikan': [
        'buku', 'alat tulis', 'sekolah', 'kuliah', 'les', 'kursus',
        'seminar', 'workshop', 'pelatihan', 'training', 'spp', 'ukt',
        'pendidikan', 'belajar', 'stationery', 'alat tulis', 'pensil',
        'pulpen', 'kertas', 'print', 'fotokopi',
    ],
    'Hiburan': [
        'bioskop', 'cinema', 'nonton', 'film', 'game', 'gaming', 'ps',
        'playstation', 'xbox', 'hiburan', 'karaoke', 'konser', 'tiket',
        'wisata', 'liburan', 'jalan-jalan', 'rekreasi', 'spa', 'gym',
        'fitness', 'olahraga', 'badminton', 'futsal', 'bola',
    ],
    'Investasi & Tabungan': [
        'investasi', 'saham', 'reksa dana', 'reksadana', 'deposito',
        'tabungan', 'nabung', 'crypto', 'bitcoin', 'emas', 'logam mulia',
        'aset', 'properti', 'tanah',
    ],
    'Sosial & Donasi': [
        'donasi', 'sedekah', 'infak', 'zakat', 'amal', 'sumbangan',
        'hadiah', 'kado', 'parcel', 'transfer', 'kirim uang', 'bayar utang',
        'patungan', 'iuran', 'arisan',
    ],
};

/**
 * Tentukan kategori berdasarkan kata kunci di tujuan pengeluaran.
 * @param {string} tujuan - Teks tujuan pengeluaran dari pengguna
 * @returns {string} Nama kategori
 */
function tentukanKategori(tujuan) {
    if (!tujuan || typeof tujuan !== 'string') return 'Lainnya';

    const tujuanLower = tujuan.toLowerCase().trim();

    for (const [kategori, keywords] of Object.entries(KATEGORI_MAP)) {
        for (const keyword of keywords) {
            if (tujuanLower.includes(keyword)) {
                return kategori;
            }
        }
    }

    return 'Lainnya';
}

module.exports = { tentukanKategori };
