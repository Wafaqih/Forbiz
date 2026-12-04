# Dokumentasi Perombakan Aplikasi Forbuz & Migrasi VPS

Dokumen ini merangkum seluruh perubahan kode, penyiapan infrastruktur VPS & Cloudflare, status data lama, serta **kendala terakhir yang belum terselesaikan** agar proses perbaikan dapat dilanjutkan langsung pada sesi berikutnya.

---

## 1. Ringkasan Tujuan Perombakan

1. **Migrasi Database:** Memindahkan database PostgreSQL dari Google Cloud SQL (`strange-ranger-v5xj8:ai-studio-deacad8c`, yang berhenti beroperasi karena billing GCP ditutup) ke **PostgreSQL self-hosted** di VPS Ubuntu milik pengelola.
2. **Hosting Mandiri & Domain:** Menjalankan aplikasi di VPS dengan domain **`forbuz.com`** (Hostinger) melalui **Cloudflare Tunnel (HTTPS)**.
3. **Rebranding Lengkap:** Mengubah identitas aplikasi dari **Forbiz** menjadi **Forbuz** di seluruh antarmuka, metadata HTML, tag Open Graph, dokumen ekspor (PDF/Excel/CSV), dan pesan sistem—dengan tetap mempertahankan Firebase Authentication serta penyimpanan file Cloudinary & Cloudflare R2.

---

## 2. Perubahan Kode di Workspace AI Studio

### A. Kesiapan PostgreSQL VPS, Drizzle, Vite & Domain
- **`/src/db/index.ts`**
  - Menambahkan dukungan variabel lingkungan fleksibel: `DATABASE_URL`, `SQL_HOST` (default `127.0.0.1`), `SQL_PORT` (default `5432`), `SQL_SSL`, dan `SQL_SSL_REJECT_UNAUTHORIZED`.
  - Menambahkan guard `hasValidDbUrl` agar nilai `DATABASE_URL` yang kosong, bertanda `**`, mengandung `REDACTED`, atau tidak memiliki skema `://` diabaikan dan otomatis jatuh kembali ke konfigurasi terpisah (`SQL_HOST`, `SQL_PORT`, `SQL_USER`, `SQL_PASSWORD`, `SQL_DB_NAME`).
- **`/src/db/drizzle.config.ts`**
  - Menambahkan dukungan `DATABASE_URL`, `SQL_PORT`, fallback `SQL_USER`/`SQL_PASSWORD` (jika `SQL_ADMIN_USER`/`SQL_ADMIN_PASSWORD` tidak diisi), dan opsi `SQL_SSL`.
- **`/.env.example`**
  - Mendokumentasikan variabel koneksi mandiri: `DATABASE_URL`, `SQL_HOST=127.0.0.1`, `SQL_PORT=5432`, `SQL_SSL=false`, `SQL_SSL_REJECT_UNAUTHORIZED=true`.
- **`/vite.config.ts`**
  - Menambahkan `server.allowedHosts: ['forbuz.com', '.forbuz.com', 'localhost', '127.0.0.1']` untuk mencegah pemblokiran host saat mode server pengembangan Vite aktif.
- **`/package.json`**
  - Script produksi `"start": "node server.ts"` dipertahankan sesuai arsitektur full-stack Express + Vite.

### B. Rebranding Forbiz → Forbuz
- **Asset Logo Baru:**
  - Dibuat dari generasi gambar dan diproses menggunakan ImageMagick (`-alpha set -fuzz 10% -transparent white -trim +repage`) menjadi PNG transparan RGBA berukuran `1168x328` di:
    - `/public/assets/logo/Forbuz-logo-new.png`
    - `/assets/logo/Forbuz-logo-new.png`
- **Gaya & Metadata:**
  - `/index.html`: `<title>`, `og:title`, dan `twitter:title` diperbarui ke `Forbuz – Work Smarter, Manage Better`.
  - `/src/index.css`: Selector dark-mode logo diperbarui agar mencakup `img[src*="Forbuz-logo-new"]`.
  - `/server.ts`: Judul & deskripsi OG share link (Take Item, Form, Live Sheet, Team Invite), fallback email `@forbuz.local`, serta fallback nama `Pengguna Forbuz`.
- **Komponen, Halaman, Ekspor & Fallback DB:**
  - `/src/App.tsx`, `/src/layouts/AppLayout.tsx`, `/src/components/AuthPromptModal.tsx`, `/src/components/MaintenanceGuard.tsx`, `/src/components/SensitiveVaultModals.tsx`
  - `/src/features/auth/AuthPage.tsx`, `/src/features/account/AccountPage.tsx`, `/src/features/account/InviteAcceptPage.tsx`
  - `/src/features/form-builder/FormBuilderPage.tsx`, `/src/features/form-builder/FormPreviewPage.tsx`, `/src/features/form-submission/FormFillPage.tsx`, `/src/features/forms/SubmissionDetailPage.tsx`
  - `/src/features/take-item/TakeItemPublicPage.tsx`, `/src/features/take-item/TakeItemEditorPage.tsx`
  - `/src/features/live-sheet/LiveSheetPage.tsx`, `/src/features/live-sheet/SharedLiveSheetPage.tsx`, `/src/features/recap/RecapPage.tsx`
  - `/src/utils/recapPdfExport.ts`, `/src/utils/recapSpreadsheetExport.ts`, `/src/services/liveSheetService.ts`
  - `/src/db/usersAndTeams.ts`, `/src/db/billing.ts`, `/src/db/legacyImport.ts`
- **Yang Sengaja Dipertahankan untuk Kompatibilitas:**
  - `metadata.json` `"name"` tidak diubah (mengikuti aturan platform).
  - Path folder penyimpanan Cloudinary (`forbiz/forms/...`), key localStorage/cookie (`forbiz:theme`, `forbiz_session*`), dan email admin (`forbuzzers@gmail.com`) dipertahankan agar tidak memutus kompatibilitas aset/sesi lama.

---

## 3. Penyiapan Infrastruktur VPS & Cloudflare (Sudah Dilakukan Pengelola)

- **Lingkungan VPS:** Ubuntu 22.04 NAT VPS (1 core Intel Xeon Gold, 2 GB RAM, 80+ GB NVMe, SSH/NAT port `34116`, direktori aplikasi `/var/www/forbuz`).
- **Sistem & Runtime:**
  - Swap file `2 GB` (`/swapfile`) telah dibuat untuk membantu kestabilan `vite build` di RAM 2 GB.
  - PostgreSQL `14.24` terpasang dengan user `forbuz_user` dan database `forbuz_db`.
  - Node.js `v22.23.5`, PM2, dan `cloudflared` (`2026.11.2`) terpasang.
  - Dependensi diinstal menggunakan `npm install --legacy-peer-deps` (karena konflik peerOptional `esbuild` antara `vite@8.4.0` dan `drizzle-kit@0.31.11`).
- **Cloudflare Tunnel & DNS:**
  - DNS `forbuz.com` diarahkan ke Cloudflare; record `A` lama (`2.57.91.91`) dihapus dan diganti dengan Proxied `CNAME` → `f305c5f3-63fc-49c6-89de-b68d1e884d2b.cfargotunnel.com`.
  - Tunnel `forbuz` (ID `f305c5f3-63fc-49c6-89de-b68d1e884d2b`) diarahkan ke `http://localhost:3000`.
  - Penggunaan HTTPS melalui Cloudflare Tunnel wajib karena `src/lib/authSession.ts` menandai cookie sesi sebagai `Secure; SameSite=None; Partitioned` saat `NODE_ENV=production`.
- **Firebase Authentication:**
  - Domain `forbuz.com` telah ditambahkan ke **Authorized Domains** di Firebase Authentication (`projectId: strange-ranger-v5xj8`, `authDomain: strange-ranger-v5xj8.firebaseapp.com`).
- **Status Akses Aplikasi:**
  - `https://forbuz.com` sudah berhasil diakses dan tidak lagi terblokir `allowedHosts` setelah menjalankan mode produksi (`NODE_ENV=production` dengan `node server.ts` di PM2).

---

## 4. Status Data Lama (Google Cloud SQL)

- Instance Cloud SQL lama (`strange-ranger-v5xj8:ai-studio-deacad8c`) dalam status berhenti (`not running`) karena akun billing `Wafaqih` ditutup dan organisasi memblokir penambahan billing baru.
- **Backup Parsial Tersedia:** Pengelola memiliki file ekspor **`.xlsx` Group Live Sheet** (`exportBatchGroupToExcel`) yang berisi tab batch, username, timestamp, teks/pilihan/sosial media, URL file Cloudinary non-sensitif, dan status persetujuan.
- Data yang **tidak** tercakup dalam `.xlsx` tersebut (file terenkripsi Sensitive Vault, form lain yang belum diekspor, rekap tersimpan, relasi tim, dan profil lengkap akun) tetap tidak dapat ditarik selama Cloud SQL lama mati.

---

## 5. Kendala Terakhir (Unresolved Blockers)

Hingga catatan ini dibuat, terdapat **3 kendala utama yang masih aktif** saat aplikasi dijalankan di `https://forbuz.com`:

### Kendala 1 — Gagal Daftar Akun Baru (`TypeError: Invalid URL` / `ERR_INVALID_URL`)
- **Gejala:** Saat mencoba daftar cepat (`POST /api/auth/instant-register`), backend gagal dengan log PM2:
  ```text
  query: 'select "uid" from "users" where "users"."username" = $1 limit $2',
  params: [ 'enda_kurnia', 1 ],
  cause: TypeError: Invalid URL
      at parse (/var/www/forbuz/node_modules/pg-connection-string/index.js:30:16)
      ...
      code: 'ERR_INVALID_URL',
      input: '*****REDACTED*****',
      base: 'postgres://base'
  ```
- **Analisis Penyebab:**
  1. **Sinkronisasi Kode AI Studio ↔ VPS:** Perbaikan guard `hasValidDbUrl` sudah ditambahkan di `/src/db/index.ts` pada workspace AI Studio, **tetapi** kemungkinan besar belum di-push ke GitHub dan di-`git pull` ke `/var/www/forbuz` sebelum pengelola menjalankan `npm run build && pm2 restart forbuz`.
  2. **Isi `DATABASE_URL` di `.env` atau Cache Environment PM2:** `pg-connection-string` hanya dipanggil jika `connectionString` (yakni `DATABASE_URL`) terisi. Jika `DATABASE_URL` di VPS berisi nilai non-URL, tanda kutip, spasi, atau password dengan karakter spesial tanpa URL-encoding (`@`, `#`, `?`, `/`, `%`, `:`), maka `new URL(...)` di `pg-connection-string` melempar `ERR_INVALID_URL` (string `*****REDACTED*****` adalah masking internal milik driver `pg` saat melempar error, atau benar-benar placeholder). Selain itu, `pm2 restart forbuz` tanpa `--update-env` tetap menyimpan environment lama di proses PM2.
  3. **Skema Tabel Belum Terverifikasi:** Sebelumnya `npx drizzle-kit push` gagal karena mencari `drizzle.config.json`. Perintah yang benar adalah `npx drizzle-kit push --config=src/db/drizzle.config.ts`, dan output keberhasilannya di VPS **belum terkonfirmasi**. Catatan tambahan: `/src/db/drizzle.config.ts` juga belum memiliki guard `hasValidDbUrl` seperti `/src/db/index.ts`, sehingga jika `DATABASE_URL` rusak masih terpasang di `.env`, `drizzle-kit` pun akan ikut memakainya.

### Kendala 2 — Gagal Login dengan Google di `https://forbuz.com`
- **Gejala:** Login dengan Google gagal meskipun `forbuz.com` sudah ditambahkan ke Authorized Domains Firebase.
- **Kemungkinan Lapisan Kegagalan (perlu cek DevTools Network & PM2 logs):**
  1. **Lapisan Backend (`POST /api/auth/google`):** Alur login Google (`src/services/authService.ts` → `src/routes/appRoutes.ts`) tetap memanggil `loginOrRegisterWithGoogleDb` ke PostgreSQL setelah verifikasi token Firebase. Karena koneksi PostgreSQL di VPS masih terkena `ERR_INVALID_URL` (atau tabel `users` belum terbuat), `POST /api/auth/google` pasti ikut gagal HTTP `500`.
  2. **Lapisan Server Firebase Admin (`src/lib/firebase-admin.ts`):** `adminAuth.verifyIdToken(idToken)` dijalankan di backend untuk memverifikasi token Google. Perlu dipastikan di log PM2 apakah muncul error verifikasi token / jaringan keluar dari VPS ke endpoint public key Google, atau apakah error baru muncul setelah masuk ke query PostgreSQL.
  3. **Lapisan Client-Side (`signInWithPopup`):** Perlu dicek apakah API Key Firebase (`AIzaSy...` di `firebase-applet-config.json`) memiliki batasan **HTTP Referrer** di Google Cloud Console yang belum menyertakan `https://forbuz.com/*`, atau apakah ada pemblokiran pop-up / storage di browser pengguna.

### Kendala 3 — Alur Sinkronisasi Deploy
- Perubahan di AI Studio tidak otomatis masuk ke `/var/www/forbuz`. Setiap perubahan kode di AI Studio harus di-commit/push ke GitHub lalu di-pull, di-build ulang, dan di-restart di VPS dengan `--update-env`.

---

## 6. Checklist & Perintah Diagnostik untuk Sesi Berikutnya

Jalankan langkah berikut secara berurutan di sesi lanjutan:

1. **Sinkronkan kode terbaru AI Studio → GitHub → VPS:**
   ```bash
   cd /var/www/forbuz
   git status
   git pull origin main
   ```
2. **Periksa `.env` dan pastikan tidak ada `DATABASE_URL` rusak:**
   - Cara paling aman di VPS lokal: **hapus atau kosongkan baris `DATABASE_URL=`** di `/var/www/forbuz/.env`, lalu gunakan variabel terpisah:
     ```env
     SQL_HOST=127.0.0.1
     SQL_PORT=5432
     SQL_DB_NAME=forbuz_db
     SQL_USER=forbuz_user
     SQL_PASSWORD=PASSWORD_POSTGRES_ANDA
     SQL_SSL=false
     ```
   - Cek cepat isi variabel DB (tanpa membocorkan ke publik) dan pastikan `.env` tidak memakai kutip ganda yang salah atau spasi tersembunyi.
3. **Push skema Drizzle ke PostgreSQL VPS dan verifikasi tabel terbentuk:**
   ```bash
   npx drizzle-kit push --config=src/db/drizzle.config.ts
   ```
4. **Build ulang dan restart PM2 dengan menyegarkan environment:**
   ```bash
   npm run build
   pm2 delete forbuz
   NODE_ENV=production pm2 start server.ts --name forbuz --interpreter ./node_modules/.bin/tsx --update-env
   pm2 logs forbuz --lines 50
   ```
   *(Atau jalankan script `npm start` jika menjalankan `node server.ts` secara langsung di Node v22 dengan type-stripping; pastikan `NODE_ENV=production` aktif di PM2).*
5. **Isolasi penyebab gagal Login Google:**
   - Buka `https://forbuz.com`, tekan `F12` → tab **Console** dan **Network**, lalu klik tombol Login Google.
   - Catat apakah request gagal terjadi di sisi Firebase popup (lihat kode `auth/...` di Console) atau di request `POST /api/auth/google` (lihat status HTTP dan isi respons JSON di tab Network + log di `pm2 logs forbuz`).
