'use strict';

/**
 * src/services/portfolioService.js
 * ─────────────────────────────────────────────────────────────
 * Semua operasi database untuk fitur Owner: kelola konten
 * website portofolio (tabel `certificates` dan `projects`).
 *
 * PENTING: modul ini memakai `portfolioSupabase`
 * (project Supabase KEDUA, berbeda dari database utama bot).
 * ─────────────────────────────────────────────────────────────
 */

const portfolioSupabase = require('../config/portfolioSupabase');

// ═══════════════════════════════════════════════════════════════════════════
// HELPER INTERNAL: SORT ORDER (urutan tampil di website portofolio)
// ═══════════════════════════════════════════════════════════════════════════
//
// Kolom `sort_order` (int4) ada di tabel `certificates`, `projects`, dan
// `experiences`. Website menampilkan data berdasarkan kolom ini.
//
// Catatan NULL: di Postgres, ORDER BY ... ASC menaruh NULL di PALING AKHIR,
// sedangkan DESC menaruh NULL di PALING AWAL. Karena itu pencarian nilai
// terbesar di bawah memakai filter "sort_order IS NOT NULL" — tanpa filter
// itu, satu baris lama yang masih NULL akan terbaca sebagai "terbesar" dan
// semua data baru salah mendapat urutan 1.

/**
 * Hitung sort_order untuk item BARU: nilai sort_order terbesar saat ini + 1,
 * atau 1 jika tabel masih kosong (belum ada baris ber-sort_order).
 *
 * @param {'certificates'|'projects'|'experiences'} tabel
 * @returns {Promise<{ next: number|null, error: any }>}
 */
async function hitungSortOrderBerikutnya(tabel) {
    try {
        const { data, error } = await portfolioSupabase
            .from(tabel)
            .select('sort_order')
            .not('sort_order', 'is', null)
            .order('sort_order', { ascending: false })
            .limit(1)
            .maybeSingle();

        if (error) {
            console.error(`[portfolioService.hitungSortOrderBerikutnya] Supabase error (${tabel}):`, error.message);
            return { next: null, error };
        }

        return { next: (data ? Number(data.sort_order) : 0) + 1, error: null };
    } catch (err) {
        console.error(`[portfolioService.hitungSortOrderBerikutnya] Unexpected error (${tabel}):`, err.message);
        return { next: null, error: err };
    }
}

// ═══════════════════════════════════════════════════════════════════════════
// CERTIFICATES
// ═══════════════════════════════════════════════════════════════════════════

/**
 * Ambil semua sertifikat (id + created_at + Img).
 * @returns {Promise<{ rows: Array, error: any }>}
 */
async function listSertifikat() {
    try {
        const { data, error } = await portfolioSupabase
            .from('certificates')
            .select('id, created_at, "Img"')
            .order('sort_order', { ascending: true }) // urutan tampil (NULL paling akhir)
            .order('id', { ascending: true });        // penentu bila sort_order sama

        if (error) {
            console.error('[portfolioService.listSertifikat] Supabase error:', error.message);
            return { rows: [], error };
        }

        return { rows: data || [], error: null };
    } catch (err) {
        console.error('[portfolioService.listSertifikat] Unexpected error:', err.message);
        return { rows: [], error: err };
    }
}

/**
 * Tambah sertifikat baru (INSERT) dengan link gambar.
 * @param {string} imgUrl
 * @returns {Promise<{ data: object|null, error: any }>}
 */
async function tambahSertifikat(imgUrl) {
    try {
        // sort_order otomatis: terbesar saat ini + 1 (atau 1 jika tabel kosong)
        const { next, error: errOrder } = await hitungSortOrderBerikutnya('certificates');
        if (errOrder) return { data: null, error: errOrder };

        const { data, error } = await portfolioSupabase
            .from('certificates')
            .insert({ Img: imgUrl, sort_order: next })
            .select()
            .single();

        if (error) {
            console.error('[portfolioService.tambahSertifikat] Supabase error:', error.message);
            return { data: null, error };
        }

        return { data, error: null };
    } catch (err) {
        console.error('[portfolioService.tambahSertifikat] Unexpected error:', err.message);
        return { data: null, error: err };
    }
}

/**
 * Cari satu sertifikat berdasarkan id (exact match, int8).
 * @param {number} id
 * @returns {Promise<{ row: object|null, error: any }>}
 */
async function cariSertifikatById(id) {
    try {
        const { data, error } = await portfolioSupabase
            .from('certificates')
            .select('id, created_at, "Img"')
            .eq('id', id)
            .maybeSingle();

        if (error) {
            console.error('[portfolioService.cariSertifikatById] Supabase error:', error.message);
            return { row: null, error };
        }

        return { row: data, error: null }; // data = null jika id tidak ketemu
    } catch (err) {
        console.error('[portfolioService.cariSertifikatById] Unexpected error:', err.message);
        return { row: null, error: err };
    }
}

/**
 * Update link gambar sertifikat berdasarkan id (exact match).
 * @param {number} id
 * @param {string} imgUrl
 * @returns {Promise<{ updated: boolean, error: any }>}
 */
async function updateSertifikat(id, imgUrl) {
    try {
        const { data, error } = await portfolioSupabase
            .from('certificates')
            .update({ Img: imgUrl })
            .eq('id', id)
            .select('id')
            .maybeSingle();

        if (error) {
            console.error('[portfolioService.updateSertifikat] Supabase error:', error.message);
            return { updated: false, error };
        }

        return { updated: data !== null, error: null };
    } catch (err) {
        console.error('[portfolioService.updateSertifikat] Unexpected error:', err.message);
        return { updated: false, error: err };
    }
}

/**
 * Hapus sertifikat berdasarkan id (exact match, int8).
 * @param {number} id
 * @returns {Promise<{ deleted: boolean, error: any }>}
 */
async function hapusSertifikat(id) {
    try {
        const { data, error } = await portfolioSupabase
            .from('certificates')
            .delete()
            .eq('id', id)
            .select('id')
            .maybeSingle();

        if (error) {
            console.error('[portfolioService.hapusSertifikat] Supabase error:', error.message);
            return { deleted: false, error };
        }

        return { deleted: data !== null, error: null };
    } catch (err) {
        console.error('[portfolioService.hapusSertifikat] Unexpected error:', err.message);
        return { deleted: false, error: err };
    }
}

// ═══════════════════════════════════════════════════════════════════════════
// PROJECTS
// ═══════════════════════════════════════════════════════════════════════════

/**
 * Ambil semua project (id + Title saja, untuk daftar ringkas).
 * @returns {Promise<{ rows: Array, error: any }>}
 */
async function listProject() {
    try {
        const { data, error } = await portfolioSupabase
            .from('projects')
            .select('id, "Title"')
            .order('sort_order', { ascending: true }) // urutan tampil (NULL paling akhir)
            .order('id', { ascending: true });        // penentu bila sort_order sama

        if (error) {
            console.error('[portfolioService.listProject] Supabase error:', error.message);
            return { rows: [], error };
        }

        return { rows: data || [], error: null };
    } catch (err) {
        console.error('[portfolioService.listProject] Unexpected error:', err.message);
        return { rows: [], error: err };
    }
}

/**
 * Cari satu project berdasarkan id (exact match, int8) — full row.
 * Dipakai untuk !eproject agar bisa menampilkan template terisi data lama.
 * @param {number} id
 * @returns {Promise<{ row: object|null, error: any }>}
 */
async function cariProjectById(id) {
    try {
        const { data, error } = await portfolioSupabase
            .from('projects')
            .select('*')
            .eq('id', id)
            .maybeSingle();

        if (error) {
            console.error('[portfolioService.cariProjectById] Supabase error:', error.message);
            return { row: null, error };
        }

        return { row: data, error: null };
    } catch (err) {
        console.error('[portfolioService.cariProjectById] Unexpected error:', err.message);
        return { row: null, error: err };
    }
}

/**
 * Tambah project baru (INSERT) dari hasil parsing form.
 * @param {{Title, Description, Img, Link, Github, Features, TechStack}} payload
 * @returns {Promise<{ data: object|null, error: any }>}
 */
async function tambahProject(payload) {
    try {
        // sort_order otomatis: terbesar saat ini + 1 (atau 1 jika tabel kosong)
        const { next, error: errOrder } = await hitungSortOrderBerikutnya('projects');
        if (errOrder) return { data: null, error: errOrder };

        const { data, error } = await portfolioSupabase
            .from('projects')
            .insert({
                Title:       payload.Title,
                Description: payload.Description,
                Img:         payload.Img,
                Link:        payload.Link,
                Github:      payload.Github,
                Features:    payload.Features,
                TechStack:   payload.TechStack,
                sort_order:  next,
            })
            .select()
            .single();

        if (error) {
            console.error('[portfolioService.tambahProject] Supabase error:', error.message);
            return { data: null, error };
        }

        return { data, error: null };
    } catch (err) {
        console.error('[portfolioService.tambahProject] Unexpected error:', err.message);
        return { data: null, error: err };
    }
}

/**
 * Update project berdasarkan id (exact match) dari hasil parsing form.
 * @param {number} id
 * @param {{Title, Description, Img, Link, Github, Features, TechStack}} payload
 * @returns {Promise<{ updated: boolean, error: any }>}
 */
async function updateProject(id, payload) {
    try {
        const { data, error } = await portfolioSupabase
            .from('projects')
            .update({
                Title:       payload.Title,
                Description: payload.Description,
                Img:         payload.Img,
                Link:        payload.Link,
                Github:      payload.Github,
                Features:    payload.Features,
                TechStack:   payload.TechStack,
            })
            .eq('id', id)
            .select('id')
            .maybeSingle();

        if (error) {
            console.error('[portfolioService.updateProject] Supabase error:', error.message);
            return { updated: false, error };
        }

        return { updated: data !== null, error: null };
    } catch (err) {
        console.error('[portfolioService.updateProject] Unexpected error:', err.message);
        return { updated: false, error: err };
    }
}

/**
 * Hapus project berdasarkan id (exact match, int8).
 * @param {number} id
 * @returns {Promise<{ deleted: boolean, error: any }>}
 */
async function hapusProject(id) {
    try {
        const { data, error } = await portfolioSupabase
            .from('projects')
            .delete()
            .eq('id', id)
            .select('id')
            .maybeSingle();

        if (error) {
            console.error('[portfolioService.hapusProject] Supabase error:', error.message);
            return { deleted: false, error };
        }

        return { deleted: data !== null, error: null };
    } catch (err) {
        console.error('[portfolioService.hapusProject] Unexpected error:', err.message);
        return { deleted: false, error: err };
    }
}

// ═══════════════════════════════════════════════════════════════════════════
// EXPERIENCES
// ═══════════════════════════════════════════════════════════════════════════

/**
 * Ambil semua experience (full row), urut berdasarkan id.
 * @returns {Promise<{ rows: Array, error: any }>}
 */
async function listExperience() {
    try {
        const { data, error } = await portfolioSupabase
            .from('experiences')
            .select('id, position, company, period, description, tech_stack, created_at')
            .order('sort_order', { ascending: true }) // urutan tampil (NULL paling akhir)
            .order('id', { ascending: true });        // penentu bila sort_order sama

        if (error) {
            console.error('[portfolioService.listExperience] Supabase error:', error.message);
            return { rows: [], error };
        }

        return { rows: data || [], error: null };
    } catch (err) {
        console.error('[portfolioService.listExperience] Unexpected error:', err.message);
        return { rows: [], error: err };
    }
}

/**
 * Cari satu experience berdasarkan id (exact match, int8) — full row.
 * Dipakai untuk !eexp agar bisa menampilkan template terisi data lama.
 * @param {number} id
 * @returns {Promise<{ row: object|null, error: any }>}
 */
async function cariExperienceById(id) {
    try {
        const { data, error } = await portfolioSupabase
            .from('experiences')
            .select('*')
            .eq('id', id)
            .maybeSingle();

        if (error) {
            console.error('[portfolioService.cariExperienceById] Supabase error:', error.message);
            return { row: null, error };
        }

        return { row: data, error: null }; // data = null jika id tidak ketemu
    } catch (err) {
        console.error('[portfolioService.cariExperienceById] Unexpected error:', err.message);
        return { row: null, error: err };
    }
}

/**
 * Tambah experience baru (INSERT) dari hasil parsing form.
 * Key payload mengikuti nama field template (Position, TechStack, dst);
 * pemetaan ke nama kolom tabel (snake_case) dilakukan di sini.
 * @param {{Position, Company, Period, TechStack, Description}} payload
 * @returns {Promise<{ data: object|null, error: any }>}
 */
async function tambahExperience(payload) {
    try {
        // sort_order otomatis: terbesar saat ini + 1 (atau 1 jika tabel kosong)
        const { next, error: errOrder } = await hitungSortOrderBerikutnya('experiences');
        if (errOrder) return { data: null, error: errOrder };

        const { data, error } = await portfolioSupabase
            .from('experiences')
            .insert({
                position:    payload.Position,
                company:     payload.Company,
                period:      payload.Period,
                tech_stack:  payload.TechStack,
                description: payload.Description,
                sort_order:  next,
            })
            .select()
            .single();

        if (error) {
            console.error('[portfolioService.tambahExperience] Supabase error:', error.message);
            return { data: null, error };
        }

        return { data, error: null };
    } catch (err) {
        console.error('[portfolioService.tambahExperience] Unexpected error:', err.message);
        return { data: null, error: err };
    }
}

/**
 * Update experience berdasarkan id (exact match) dari hasil parsing form.
 * @param {number} id
 * @param {{Position, Company, Period, TechStack, Description}} payload
 * @returns {Promise<{ updated: boolean, error: any }>}
 */
async function updateExperience(id, payload) {
    try {
        const { data, error } = await portfolioSupabase
            .from('experiences')
            .update({
                position:    payload.Position,
                company:     payload.Company,
                period:      payload.Period,
                tech_stack:  payload.TechStack,
                description: payload.Description,
            })
            .eq('id', id)
            .select('id')
            .maybeSingle();

        if (error) {
            console.error('[portfolioService.updateExperience] Supabase error:', error.message);
            return { updated: false, error };
        }

        return { updated: data !== null, error: null };
    } catch (err) {
        console.error('[portfolioService.updateExperience] Unexpected error:', err.message);
        return { updated: false, error: err };
    }
}

/**
 * Hapus experience berdasarkan id (exact match, int8).
 * @param {number} id
 * @returns {Promise<{ deleted: boolean, error: any }>}
 */
async function hapusExperience(id) {
    try {
        const { data, error } = await portfolioSupabase
            .from('experiences')
            .delete()
            .eq('id', id)
            .select('id')
            .maybeSingle();

        if (error) {
            console.error('[portfolioService.hapusExperience] Supabase error:', error.message);
            return { deleted: false, error };
        }

        return { deleted: data !== null, error: null };
    } catch (err) {
        console.error('[portfolioService.hapusExperience] Unexpected error:', err.message);
        return { deleted: false, error: err };
    }
}

// ═══════════════════════════════════════════════════════════════════════════
// REORDER (ubah urutan tampil)
// ═══════════════════════════════════════════════════════════════════════════

/**
 * Konfigurasi per tabel untuk reorder: label (untuk pesan error) dan kolom
 * yang diambil — cukup untuk menampilkan ringkasan item di pesan WhatsApp.
 */
const REORDER_CONFIG = {
    projects: {
        label: 'Project',
        kolom: 'id, sort_order, "Title"',
    },
    certificates: {
        label: 'Sertifikat',
        kolom: 'id, sort_order, created_at, "Img"',
    },
    experiences: {
        label: 'Experience',
        kolom: 'id, sort_order, position, company',
    },
};

/**
 * Helper reusable (dipakai ketiga tabel) untuk memindahkan satu item ke
 * posisi tertentu.
 *
 * Langkah:
 *  1. Ambil SEMUA baris, urut sort_order ASC lalu id ASC (NULL paling akhir).
 *  2. Validasi id dan targetPosition (1 s/d jumlah item). Tidak ada yang
 *     dilempar: hasil validasi dikembalikan lewat field `invalid`.
 *  3. Pindahkan lewat splice: cabut item dari posisi lama, sisipkan di posisi
 *     tujuan. Item di antaranya bergeser otomatis, dan posisi akhir item
 *     yang dipindah SELALU = targetPosition.
 *  4. Tulis ulang sort_order = 1, 2, 3, ... sesuai urutan array baru. Hanya
 *     baris yang nilainya berubah yang di-UPDATE; sekaligus merapikan celah,
 *     NULL, atau nilai kembar dari data lama.
 *
 * Catatan: supabase-js tidak punya transaksi, jadi UPDATE dikirim paralel
 * (tidak atomik). Jika sebagian gagal, urutan tetap deterministik
 * (sort_order lalu id) dan menjalankan perintah yang sama lagi akan
 * merapikannya.
 *
 * @param {'projects'|'certificates'|'experiences'} tabel
 * @param {number|string} id              - ID item yang dipindah
 * @param {number|string} targetPosition  - Posisi tujuan (mulai dari 1)
 * @returns {Promise<{
 *   rows: Array,           // daftar TERBARU, terurut (kosong jika gagal/tidak valid)
 *   item: object|null,     // item yang dipindah (sort_order sudah baru)
 *   dari: number|null,     // posisi awal (1-based)
 *   ke: number|null,       // posisi akhir (1-based)
 *   invalid: string|null,  // pesan validasi yang jelas (id/posisi tidak valid)
 *   error: any             // error teknis (DB/exception); null jika tidak ada
 * }>}
 */
async function reorderItem(tabel, id, targetPosition) {
    const cfg    = REORDER_CONFIG[tabel];
    const keluar = (patch) => ({ rows: [], item: null, dari: null, ke: null, invalid: null, error: null, ...patch });

    try {
        const idNum  = Number(id);
        const posNum = Number(targetPosition);

        // Validasi ringan dulu (tanpa query) agar input ngawur tidak membebani DB
        if (!Number.isInteger(idNum) || idNum < 1) {
            return keluar({ invalid: 'ID harus berupa angka bulat positif (contoh: 12).' });
        }
        if (!Number.isInteger(posNum)) {
            return keluar({ invalid: 'Posisi tujuan harus berupa angka bulat (contoh: 1).' });
        }

        const { data, error } = await portfolioSupabase
            .from(tabel)
            .select(cfg.kolom)
            .order('sort_order', { ascending: true })
            .order('id', { ascending: true });

        if (error) {
            console.error(`[portfolioService.reorder:${tabel}] Supabase error (ambil data):`, error.message);
            return keluar({ error });
        }

        const daftar = data || [];
        const total  = daftar.length;
        const nama   = cfg.label.toLowerCase();

        if (total === 0) {
            return keluar({ invalid: `Belum ada ${nama} yang bisa diurutkan.` });
        }

        const idxLama = daftar.findIndex((r) => Number(r.id) === idNum);
        if (idxLama === -1) {
            return keluar({ invalid: `${cfg.label} dengan ID ${idNum} tidak ditemukan.` });
        }

        if (posNum < 1 || posNum > total) {
            const rentang = total === 1 ? '1' : `1 sampai ${total}`;
            return keluar({ invalid: `Posisi tujuan tidak valid. Pilih angka ${rentang} (saat ini ada ${total} ${nama}).` });
        }

        // Pindahkan: cabut dari posisi lama, sisipkan di posisi tujuan
        const urutan = [...daftar];
        const [dipindah] = urutan.splice(idxLama, 1);
        urutan.splice(posNum - 1, 0, dipindah);

        // Simpan ulang sort_order = 1..N (hanya baris yang nilainya berubah)
        const perubahan = urutan
            .map((row, i) => ({ id: row.id, lama: row.sort_order, baru: i + 1 }))
            .filter((p) => p.lama !== p.baru);

        const hasil = await Promise.all(
            perubahan.map((p) =>
                portfolioSupabase.from(tabel).update({ sort_order: p.baru }).eq('id', p.id)
            )
        );

        const gagalUpdate = hasil.find((h) => h.error);
        if (gagalUpdate) {
            console.error(`[portfolioService.reorder:${tabel}] Supabase error (simpan urutan):`, gagalUpdate.error.message);
            return keluar({ error: gagalUpdate.error });
        }

        // Daftar terbaru = array hasil splice dengan sort_order yang baru saja disimpan
        const rows = urutan.map((row, i) => ({ ...row, sort_order: i + 1 }));

        console.info(`[portfolioService.reorder:${tabel}] id=${idNum} dipindah ${idxLama + 1} → ${posNum} (${perubahan.length} baris diperbarui)`);

        return {
            rows,
            item:    rows[posNum - 1],
            dari:    idxLama + 1,
            ke:      posNum,
            invalid: null,
            error:   null,
        };
    } catch (err) {
        console.error(`[portfolioService.reorder:${tabel}] Unexpected error:`, err.message);
        return keluar({ error: err });
    }
}

/**
 * Pindahkan project ke posisi tertentu. Lihat reorderItem() untuk detail.
 * @param {number|string} id
 * @param {number|string} targetPosition
 */
async function reorderProject(id, targetPosition) {
    return reorderItem('projects', id, targetPosition);
}

/**
 * Pindahkan sertifikat ke posisi tertentu. Lihat reorderItem() untuk detail.
 * @param {number|string} id
 * @param {number|string} targetPosition
 */
async function reorderCertificate(id, targetPosition) {
    return reorderItem('certificates', id, targetPosition);
}

/**
 * Pindahkan experience ke posisi tertentu. Lihat reorderItem() untuk detail.
 * @param {number|string} id
 * @param {number|string} targetPosition
 */
async function reorderExperience(id, targetPosition) {
    return reorderItem('experiences', id, targetPosition);
}

module.exports = {
    // certificates
    listSertifikat,
    tambahSertifikat,
    cariSertifikatById,
    updateSertifikat,
    hapusSertifikat,
    // projects
    listProject,
    cariProjectById,
    tambahProject,
    updateProject,
    hapusProject,
    // experiences
    listExperience,
    cariExperienceById,
    tambahExperience,
    updateExperience,
    hapusExperience,
    // reorder (urutan tampil)
    reorderProject,
    reorderCertificate,
    reorderExperience,
};