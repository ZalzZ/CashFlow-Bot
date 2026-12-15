# 🤖 CashFlow Bot — WhatsApp Expense & Portfolio Manager
> Multi-User · Node.js · Baileys (WhatsApp WebSocket) · Dual Supabase (PostgreSQL)

**CashFlow Bot** adalah bot WhatsApp multi-user berbasis **Baileys** untuk mencatat pengeluaran harian secara otomatis dengan deteksi kategori pintar, melihat rekap mingguan/bulanan, serta mengelola konten website portofolio (**Projects**, **Certificates**, dan **Experiences**) beserta urutan tampilnya langsung melalui chat WhatsApp.

---

## 📁 Struktur Proyek

```text
CashFlow-Bot/
├── src/
│   ├── config/
│   │   ├── portfolioSupabase.js   # Koneksi Supabase khusus data portofolio
│   │   └── supabase.js            # Koneksi Supabase utama (users, pengeluaran, banlist)
│   ├── handlers/
│   │   ├── messageHandler.js      # Routing pesan masuk, banlist, kill switch & deteksi owner
│   │   └── ownerHandler.js        # Handler perintah Owner (CRUD & Reorder Portofolio, Logs, Ban)
│   ├── services/
│   │   ├── banlistService.js      # Manajemen cache Set & database blacklist user
│   │   ├── pengeluaranService.js  # CRUD tabel pengeluaran + rekap mingguan/bulanan
│   │   ├── portfolioService.js    # CRUD & Reordering (sort_order) projects, certificates, experiences
│   │   ├── serverLogService.js    # Pembacaan log PM2 server secara real-time
│   │   └── userService.js         # CRUD tabel users & verifikasi status is_owner
│   ├── utils/
│   │   ├── formatter.js           # Format mata uang Rupiah & tanggal
│   │   ├── formParser.js          # Parser input teks multi-baris (Key: Value) untuk form Owner
│   │   ├── kategorizer.js         # Deteksi otomatis kategori pengeluaran dari kata kunci
│   │   ├── messages.js            # Template pesan & panduan untuk pengguna umum
│   │   └── ownerMessages.js       # Template menu, daftar, & form interaktif khusus Owner
│   └── index.js                   # Entry point — inisialisasi koneksi Baileys & sesi login
├── .env.example                   # Template environment variables
├── .gitignore
├── package.json
├── README.md
├── supabase_schema.sql            # Skema SQL database utama (users, pengeluaran, banned_users)
└── supabase_schema_portfolio.sql  # Skema SQL database portofolio (projects, certificates, experiences)
```

---

## ⚙️ Prasyarat

| Kebutuhan | Spesifikasi Minimum |
|-----------|---------------------|
| Node.js | 18.x atau lebih baru (disarankan v20+) |
| npm | 9.x atau lebih baru |
| Database | 2 Project Supabase (Utama & Portofolio) |
| Server / VPS | Linux/Windows dengan RAM minimal 512MB–1GB (tanpa browser/Chromium) |
| WhatsApp | Nomor aktif untuk ditautkan sebagai bot |

> **Catatan Arsitektur:** Bot ini menggunakan **`@whiskeysockets/baileys`** yang terhubung langsung melalui protokol WebSocket WhatsApp tanpa Puppeteer/Chromium, sehingga jauh lebih ringan, cepat, dan hemat RAM.

---

## 🚀 Langkah Instalasi

### Langkah 1 — Clone Repository

```bash
git clone [https://github.com/ZalZ/CashFlow-Bot.git](https://github.com/ZalZ/CashFlow-Bot.git)
cd CashFlow-Bot
```

### Langkah 2 — Install Dependensi

```bash
npm install
```

Dependensi utama yang digunakan:
- `@whiskeysockets/baileys` — koneksi WhatsApp multi-device berbasis WebSocket
- `@supabase/supabase-js` — klien database PostgreSQL Supabase
- `pino` — logger ringan untuk Baileys
- `qrcode-terminal` — menampilkan QR Code pairing di terminal
- `dotenv` — memuat konfigurasi variabel dari `.env`

### Langkah 3 — Setup Database di Supabase

Bot menggunakan dua database terpisah agar data transaksi keuangan dan data portofolio tetap terisolasi:

1. **Supabase Utama (Keuangan & Keamanan):**
   - Buka **SQL Editor** di project Supabase utama → jalankan seluruh isi `supabase_schema.sql` untuk membuat tabel `users`, `pengeluaran`, dan `banned_users`.
2. **Supabase Portofolio (CMS Website):**
   - Buka **SQL Editor** di project Supabase portofolio → jalankan `supabase_schema_portfolio.sql` untuk membuat tabel `projects`, `certificates`, dan `experiences` lengkap dengan kolom `sort_order` (`int4`).

### Langkah 4 — Konfigurasi Environment Variables

```bash
cp .env.example .env
nano .env
```

Lengkapi variabel berikut di dalam `.env`:

```env
# Supabase Utama (Users, Pengeluaran, Blacklist)
SUPABASE_URL=[https://xxxxxxxxxxxxxxxxxxxx.supabase.co](https://xxxxxxxxxxxxxxxxxxxx.supabase.co)
SUPABASE_KEY=eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.xxxxx

# Supabase Portofolio (Projects, Certificates, Experiences)
PORTFOLIO_SUPABASE_URL=[https://yyyyyyyyyyyyyyyyyyyy.supabase.co](https://yyyyyyyyyyyyyyyyyyyy.supabase.co)
PORTFOLIO_SUPABASE_KEY=eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.yyyyy

TIMEZONE=Asia/Jakarta
```

> ⚠️ Gunakan **`service_role` secret key** pada server agar bot dapat menjalankan operasi baca/tulis penuh dengan aman melewati Row Level Security (RLS).

### Langkah 5 — Jalankan Bot & Tautkan WhatsApp

```bash
# Menjalankan langsung
npm start

# Atau menjalankan di background menggunakan PM2 (direkomendasikan untuk VPS)
pm2 start src/index.js --name cashflow
pm2 logs cashflow
```

1. Scan **QR Code** yang muncul di terminal menggunakan aplikasi WhatsApp (**Perangkat Tertaut / Linked Devices**).
2. Tunggu hingga log menampilkan status koneksi berhasil terhubung.

---

## 💬 Perintah Pengguna Umum

| Perintah | Keterangan |
|----------|------------|
| `1` | Mendaftarkan akun baru (bagi nomor yang belum terdaftar) |
| `2` / `!panduan` | Menampilkan panduan penggunaan & informasi bot |
| `50000 makan siang` | Mencatat pengeluaran Rp 50.000 dengan kategori otomatis |
| `200000 beli baju online` | Mencatat pengeluaran Rp 200.000 pada kategori Belanja |
| `!rekap minggu` | Menampilkan ringkasan pengeluaran 7 hari terakhir |
| `!rekap bulan` | Menampilkan ringkasan pengeluaran bulan berjalan |

---

## 🛡️ Perintah Khusus Owner (`is_owner === true`)

Owner memiliki akses penuh untuk mengelola konten website portofolio, memantau log server, serta memblokir nomor pelaku spam.

### 1. Manajemen Portofolio (CRUD & Hybrid Reorder)

Setiap tab portofolio mendukung **5 perintah**: lihat daftar, tambah data baru (sesi form interaktif), edit berdasarkan ID, hapus berdasarkan ID, dan atur ulang urutan tampil (`sort_order`) secara langsung (`!<perintah> <id> <urutan>`) maupun interaktif (`!<perintah>`).

| Kategori | Lihat Daftar | Tambah | Edit | Hapus | Ubah Urutan (Hybrid) |
|----------|--------------|--------|------|-------|----------------------|
| **Projects** | `!project` | `!aproject` | `!eproject <id>` | `!hproject <id>` | `!uproject` / `!uproject <id> <urutan>` |
| **Certificates** | `!sertif` | `!asertif` | `!esertif <id>` | `!hsertif <id>` | `!usertif` / `!usertif <id> <urutan>` |
| **Experiences** | `!exp` | `!aexp` | `!eexp <id>` | `!hexp <id>` | `!uexp` / `!uexp <id> <urutan>` |

### 2. Keamanan & Administrasi Server

| Perintah | Keterangan |
|----------|------------|
| `!owner` | Menampilkan daftar lengkap seluruh perintah khusus Owner |
| `!ban <nomor>` | Memasukkan nomor WhatsApp ke blacklist (tersimpan di database & di-cache di RAM) |
| `!unban <nomor>` | Menghapus nomor dari daftar blacklist |
| `!logs` | Menampilkan baris log server PM2 terbaru langsung di chat |
| *Kill Switch* | Menghentikan atau mengaktifkan kembali respons bot secara instan |

---

## 🏷️ Kategori Pengeluaran Otomatis

| Kategori | Contoh Kata Kunci |
|----------|-------------------|
| 🍽️ Makanan & Minuman | makan, kopi, warung, restoran, snack |
| 🚗 Transportasi | bensin, ojek, gojek, grab, parkir, tol |
| 🛍️ Belanja | beli, baju, sepatu, shopee, mall |
| 💡 Tagihan & Utilitas | listrik, air, wifi, pulsa, netflix |
| 🏥 Kesehatan | dokter, obat, apotek, vitamin |
| 📚 Pendidikan | buku, kursus, les, sekolah |
| 🎮 Hiburan | bioskop, game, karaoke, gym |
| 💰 Investasi & Tabungan | saham, emas, reksa dana |
| 🤝 Sosial & Donasi | donasi, sedekah, hadiah |
| 📌 Lainnya | *(tidak cocok dengan kata kunci di atas)* |

---

## 🔧 Troubleshooting

**QR Code tidak muncul / sesi Baileys bermasalah:**
```bash
pm2 stop cashflow
rm -rf auth_info_baileys   # sesuaikan dengan nama folder sesi auth di proyek Anda
pm2 start cashflow
pm2 logs cashflow
```

**Error koneksi Supabase (`SUPABASE_URL` / `PORTFOLIO_SUPABASE_URL` tidak terbaca):**
- Pastikan file `.env` berada di root folder `CashFlow-Bot/` dan tidak mengandung spasi di sekitar tanda `=`.
- Jalankan ulang proses dengan `pm2 restart cashflow --update-env`.

---

## 🔒 Keamanan

- Jangan pernah meng-commit file `.env` maupun folder sesi autentikasi Baileys ke repository Git.
- Simpan `service_role` key hanya di environment server.
- Nomor yang masuk ke tabel `banned_users` di-cache dalam `Set` di memori saat startup sehingga pemblokiran berjalan instan tanpa membebani kuota query database.

---

## 👨‍💻 Developer

**Muhamad Syahril** — *Zalz Development*
- 🌐 Website: [about.zalz.my.id](https://about.zalz.my.id)
- 📧 Email: [syahril@mail.zalz.my.id](mailto:syahril@mail.zalz.my.id)
- 📸 Instagram: [@syhrl04_](https://instagram.com/syhrl04_)
- 💬 Direct Bot Link: [zalzdev.my.id](https://zalzdev.my.id)

---

## 📄 Lisensi

MIT License — bebas digunakan dan dimodifikasi dengan menyertakan kredit pengembang.