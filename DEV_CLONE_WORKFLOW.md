# Panduan Cloning & Update Fitur Multi-Akun AI Studio (Forbiz)

Dokumen ini digunakan saat men-clone / meng-import repository **Forbiz** ke **Akun AI Studio ke-2** untuk pengembangan fitur, UI/tampilan, dan perbaikan kode **tanpa mengganggu database maupun proses yang sedang berjalan di Akun ke-1 (Produksi)**.

> *Untuk panduan teknis langkah demi langkah perintah Git push/pull harian, lihat juga dokumen: [`PANDUAN_PUSH_PULL.md`](./PANDUAN_PUSH_PULL.md).*

---

## 1. Pemisahan Branch di GitHub
- **`main`**: Branch produksi yang terhubung ke **Akun AI Studio ke-1**. Jangan push eksperimen langsung ke sini.
- **`dev-ui` / `feature/*`**: Branch pengembangan untuk **Akun AI Studio ke-2**.

Di GitHub:
1. Buat branch baru (misalnya `dev-ui`) dari `main`.
2. Hubungkan **Akun AI Studio ke-2** ke branch `dev-ui` (atau repo fork terpisah).

---

## 2. Checklist Setup Awal di Akun AI Studio ke-2
Setiap applet di AI Studio berjalan di Cloud Run & database yang terpisah, **kecuali** konfigurasi yang tertulis di dalam kode. Lakukan langkah ini segera setelah import:

- [ ] **Setup Firebase Baru (`firebase-applet-config.json`)**
  - File `firebase-applet-config.json` di-import oleh `src/config/firebase.ts`, `src/lib/firebase-admin.ts`, `src/middleware/auth.ts`, dan `server.ts`.
  - Jalankan setup **Firebase** baru di Akun AI Studio ke-2 (atau perbarui `firebase-applet-config.json` ke project Firebase dev/testing) agar login & Firestore **tidak mengarah ke produksi**.
- [ ] **Setup Cloud SQL (PostgreSQL) Baru**
  - Koneksi PostgreSQL (`src/db/index.ts` & `src/db/drizzle.config.ts`) membaca environment variables (`SQL_HOST`, `SQL_DB_NAME`, `SQL_USER`, `SQL_PASSWORD`, `SQL_ADMIN_USER`, `SQL_ADMIN_PASSWORD`).
  - Jalankan setup **Cloud SQL** baru di Akun ke-2, lalu push skema `src/db/schema.ts` (`npx drizzle-kit push`) ke database dev tersebut.
- [ ] **Atur Secrets di Panel AI Studio Akun ke-2** (lihat `.env.example`)
  - Wajib: `GEMINI_API_KEY` milik Akun ke-2.
  - Opsional (gunakan akun/sandbox dev, **jangan** pakai kredensial produksi): `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET`, `PAYMENKU_API_KEY`, `PAYMENKU_WEBHOOK_SECRET`.

---

## 3. Aturan Kerja di Akun ke-2
- **Aman untuk diubah (Fitur & Tampilan)**:
  - `src/features/**`, `src/components/**`, `src/layouts/**`, `src/index.css`, `src/routes/appRoutes.ts`, `src/utils/**`, `src/types/**`, `src/services/**`, `public/assets/**`
- **Jangan di-merge ke `main` tanpa review khusus**:
  - `firebase-applet-config.json` (harus tetap milik masing-masing environment)
  - `firestore.rules` (hanya ubah jika memang ada perubahan aturan keamanan Firestore)
  - `src/db/schema.ts` & `src/db/drizzle.config.ts` (perubahan tabel memerlukan migrasi Cloud SQL saat deploy ke produksi)
  - `.env*` (jangan pernah commit file `.env` selain `.env.example`)

---

## 4. Checklist Sebelum Merge (`dev-ui` -> `main`)
1. Pastikan `npm run lint` dan `npm run build` berhasil tanpa error di Akun ke-2.
2. Cek `Files changed` di Pull Request GitHub:
   - [ ] `firebase-applet-config.json` **tidak ikut berubah** di PR ke `main`.
   - [ ] Tidak ada API key / secret yang masuk ke kode.
   - [ ] Jika ada perubahan di `src/db/schema.ts`, catat di deskripsi PR agar dilakukan push skema di environment produksi setelah merge.
3. Merge PR ke `main`, lalu sync/deploy di Akun AI Studio ke-1.
