# FORBUZ — INFRASTRUCTURE & DEPLOYMENT

**Dokumen:** `docs/forbuz/INFRASTRUCTURE_DEPLOYMENT.md`  
**Domain Production:** `https://forbuz.com`  
**Prinsip Dokumen:** Memisahkan secara tegas **konfigurasi yang terverifikasi langsung di source code**, **catatan historis migrasi yang disediakan user (`public/assets/aistudio/forbuz_vps_migration_documentation_7e2331c5.md`)**, dan **kondisi live VPS production yang berstatus "Belum terverifikasi"**.

---

## 1. Status Verifikasi Infrastruktur (Source Code vs Production VPS)

| Komponen Infrastruktur | Status di Source Code / Repository | Catatan Dokumentasi Migrasi Historis (User-Provided) | Status Aktual Production VPS |
| :--- | :--- | :--- | :--- |
| **Aplikasi Server & Port** | Terverifikasi (`server.ts`: Express listen `0.0.0.0:3000` / `process.env.PORT`, `app.set('trust proxy', 1)`). | Dijelaskan berjalan di `/var/www/forbuz` pada port `3000`. | **Belum terverifikasi** (proses PM2 & env runtime aktif di VPS tidak dapat diakses). |
| **Docker & Docker Compose** | **Tidak tersedia** di repository (tidak ada `Dockerfile`, `.dockerignore`, atau `docker-compose*.yml`). | Aplikasi di-deploy langsung di host Linux via PM2 + Node.js, bukan container Docker. | **Belum terverifikasi** |
| **Nginx / Reverse Proxy** | **Tidak tersedia** di repository (tidak ada `nginx.conf` atau konfigurasi proxy). | Disebutkan memakai **Cloudflare Tunnel (`cloudflared`)** langsung dari domain ke `http://localhost:3000` tanpa Nginx di depan (atau belum disebutkan Nginx). | **Belum terverifikasi** |
| **Domain & SSL/TLS** | Terverifikasi dukungan proxy HTTPS: `isHttpsRequest()` di `src/lib/authSession.ts` membaca `x-forwarded-proto`, `x-forwarded-ssl`, `forwarded`, serta `NODE_ENV=production` untuk mengaktifkan cookie `Secure; SameSite=None; Partitioned`. | Disebutkan DNS Cloudflare Proxied CNAME ke tunnel `f305c5f3-...cfargotunnel.com` + `forbuz.com` di Authorized Domains Firebase. | **Belum terverifikasi** (sertifikat edge Cloudflare, mode SSL Full/Strict, & HSTS tidak terlihat dari kode). |
| **PostgreSQL Server** | Terverifikasi dukungan koneksi via `DATABASE_URL` atau `SQL_HOST`, `SQL_PORT`, `SQL_USER`, `SQL_PASSWORD`, `SQL_DB_NAME`, `SQL_SSL` (`src/db/index.ts` & `src/db/drizzle.config.ts`). | Disebutkan PostgreSQL `14.24` lokal di VPS Ubuntu 22.04. | **Belum terverifikasi** (versi live, ekstensi, pool/max_connections `postgresql.conf`, dan isi `.env` produksi). |
| **Paymenku Webhook URL** | Endpoint terverifikasi di kode: `POST /api/billing/webhook` dan `POST /webhook/paymenku` (`server.ts:1106-1107`). | User melaporkan webhook di dashboard Paymenku sempat masih mengarah ke URL legacy `asia-southeast1.run.app/api/billing/webhook`. | **Belum terverifikasi** (konfigurasi URL webhook di dashboard Paymenku saat ini apakah sudah diubah ke `https://forbuz.com/api/billing/webhook`). |
| **Object & Media Storage** | Terverifikasi integrasi Cloudinary & Cloudflare R2 (`@aws-sdk/client-s3`) di `server.ts`, `src/lib/sensitiveVault.ts`, `src/lib/storageMonitor.ts`. | Tetap menggunakan Cloudinary & Cloudflare R2. | **Belum terverifikasi** (ketersediaan kredensial aktif di `.env` produksi; jika R2 kosong, file sensitif jatuh ke disk lokal `.sensitive-vault-data/`). |
| **Backup Otomatis Database** | **Tidak tersedia** skrip cron/pg_dump otomatis di repository; tersedia 4 skrip CLI pemulihan manual di `scripts/`. | Disebutkan Cloud SQL lama berhenti & pemulihan parsial dilakukan dari file `.xlsx` Live Sheet Export. | **Belum terverifikasi** (ada tidaknya cron `pg_dump`/snapshot VPS di luar repo). |

---

## 2. Arsitektur Deployment Aktual & Historis VPS

```mermaid
flowchart LR
    USER["Pengguna (https://forbuz.com)"] -->|"HTTPS / TLS Edge"| CF["Cloudflare DNS & Tunnel<br/>(Status live: Belum terverifikasi)"]
    CF -->|"HTTP localhost:3000 (X-Forwarded-Proto: https)"| APP["Node.js / PM2 Process<br/>(server.ts, trust proxy = 1)"]
    APP -->|"TCP 127.0.0.1:5432"| PG[("PostgreSQL Self-Hosted<br/>(Status live: Belum terverifikasi)")]
    APP -->|"HTTPS S3 API"| R2[("Cloudflare R2<br/>(Fallback: .sensitive-vault-data/)")]
    APP -->|"HTTPS API"| EXT["Paymenku, Cloudinary,<br/>Firebase Auth"]
```

### Detail Konfigurasi yang Ditemukan di Source Code
- **Host & Port (`server.ts:465-466, 1257`):** Mengikat ke `0.0.0.0` pada port `process.env.PORT || 3000` dengan `app.set('trust proxy', 1)`.
- **Vite Dev Server (`vite.config.ts:36-45`):** Mengatur `server.host = '0.0.0.0'`, `port = 3000`, `allowedHosts: true` (seluruh host diizinkan pada mode dev), serta `DISABLE_HMR === 'true'` untuk menonaktifkan HMR/file watching.
- **Mode Production vs Development (`server.ts:1237-1255` & `src/db/index.ts:103-125`):**
  - Saat `NODE_ENV === 'production'`: Express menonaktifkan dummy `PGlite` sepenuhnya (`shouldUseDummyDb()` mengembalikan `false`), menyajikan aset statis dari `dist/`, dan melayani `dist/index.html` sebagai SPA fallback untuk semua rute non-`/api/`.
  - Saat `NODE_ENV !== 'production'`: Express menyisipkan `vite.middlewares` sebagai middleware SSR/bundling langsung.

### Catatan Historis Spesifikasi VPS (Dari Dokumen Migrasi User — Perlu Verifikasi Ulang di Server)
Menurut `public/assets/aistudio/forbuz_vps_migration_documentation_7e2331c5.md`:
- OS: Ubuntu 22.04 NAT VPS (1 core Intel Xeon Gold, 2 GB RAM, 80+ GB NVMe, swap 2 GB di `/swapfile`), direktori deploy `/var/www/forbuz`.
- Runtime yang dicatat: Node.js `v22.23.5`, PM2, PostgreSQL `14.24`, dan `cloudflared` (`2026.11.2`).
- Karena konflik *peer dependency* antara `vite@^8.x` (`package.json` mencatat `^8.3.0`) dan `drizzle-kit@^0.31.11` / `typescript@^7.0.2`, instalasi dependensi dicatat memerlukan `npm install --legacy-peer-deps`.
- **Single-Process Requirement:** Karena `src/realtime/sseHub.ts` dan `unlockAttemptTracker` (`src/lib/sensitiveVault.ts`) serta cache `maintenanceSettings` (`src/db/maintenance.ts`) disimpan di **memori lokal proses Node.js**, aplikasi harus dijalankan dalam **1 instance/fork mode** (bukan PM2 cluster mode multi-worker tanpa broker Redis). Status konfigurasi PM2 aktual di VPS berstatus **Belum terverifikasi**.

---

## 3. Environment Variables (Nama dan Fungsi)

Daftar lengkap diambil dari `.env.example` serta hasil penelusuran `process.env.*` di seluruh codebase (tanpa menyertakan nilai rahasia apa pun):

| Nama Environment Variable | Sumber / File Pemakai | Fungsi |
| :--- | :--- | :--- |
| `NODE_ENV` | `server.ts`, `src/db/index.ts`, `src/lib/authSession.ts` | Menentukan mode `'production'` (dist statis, cookie `Secure`, nonaktifkan PGlite fallback) vs development. |
| `PORT` | `server.ts` | Port HTTP server Express (default `3000`). |
| `APP_URL` | `.env.example`, `server.ts`, `src/lib/ogMetadata.ts` | URL dasar publik aplikasi (mis. `https://forbuz.com`) untuk `return_url` Paymenku & canonical Open Graph URL. |
| `DATABASE_URL` | `.env.example`, `src/db/index.ts`, `src/db/drizzle.config.ts` | Connection string PostgreSQL lengkap (`postgres://...`). Diabaikan otomatis jika format URL tidak valid / placeholder `REDACTED`. |
| `SQL_HOST` | `.env.example`, `src/db/index.ts`, `src/db/drizzle.config.ts` | Host server PostgreSQL atau path Unix socket (default `127.0.0.1`). |
| `SQL_PORT` | `.env.example`, `src/db/index.ts`, `src/db/drizzle.config.ts` | Port TCP PostgreSQL (default `5432`). |
| `SQL_DB_NAME` | `.env.example`, `src/db/index.ts`, `src/db/drizzle.config.ts` | Nama database PostgreSQL. |
| `SQL_USER` / `SQL_PASSWORD` | `.env.example`, `src/db/index.ts`, `src/db/drizzle.config.ts` | Kredensial user database aplikasi. |
| `SQL_ADMIN_USER` / `SQL_ADMIN_PASSWORD` | `.env.example`, `src/db/drizzle.config.ts` | Kredensial admin khusus untuk perintah `drizzle-kit push` (fallback ke `SQL_USER`/`SQL_PASSWORD`). |
| `SQL_SSL` / `SQL_SSL_REJECT_UNAUTHORIZED` | `.env.example`, `src/db/index.ts`, `src/db/drizzle.config.ts` | Mengaktifkan TLS pada koneksi `pg` (`false`, `true`, `no-verify`) & verifikasi sertifikat server DB. |
| `USE_DUMMY_DB` | `src/db/index.ts` | Override manual (`true`/`false`) untuk mengaktifkan `PGlite` *in-memory* pada mode non-produksi. |
| `AUTH_SESSION_SECRET` | `.env.example`, `src/lib/authSession.ts` | Kunci HMAC-SHA256 (min. 16 karakter) untuk menandatangani token & cookie sesi `forbiz_session`. |
| `FIREBASE_API_KEY` | `.env.example`, `src/lib/firebase-admin.ts` | Kunci API/identitas pendukung konfigurasi Firebase Admin (bersama `firebase-applet-config.json`). |
| `PERMANENT_AGENCY_EMAILS` | `.env.example`, `src/db/billing.ts` | Daftar email dipisahkan koma yang otomatis mendapat status Agensi permanen. |
| `PAYMENKU_API_BASE` | `.env.example`, `server.ts` | Base URL API gateway Paymenku (default `https://paymenku.com/api/v1`). |
| `PAYMENKU_API_KEY` | `.env.example`, `server.ts` | Bearer API Key server-side untuk membuat & memverifikasi transaksi Paymenku. |
| `PAYMENKU_QRIS_CHANNEL` | `.env.example`, `server.ts` | Override kode channel QRIS Paymenku (default mencoba `['qris3', 'qris']` + discovery). |
| `PAYMENKU_WEBHOOK_SECRET` | `.env.example`, `server.ts` | Rahasia untuk validasi header token / signature HMAC-SHA256 pada callback webhook Paymenku. |
| `CLOUDINARY_URL` | `.env.example`, `src/lib/storageMonitor.ts` | URI gabungan Cloudinary (`cloudinary://key:secret@cloud_name`). |
| `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET` | `.env.example`, `src/lib/storageMonitor.ts` | Kredensial server-side untuk *signed upload*, cek penggunaan kuota `/usage`, dan penghapusan aset. |
| `CLOUDINARY_UPLOAD_PRESET` | `.env.example`, `src/lib/storageMonitor.ts` | Upload preset jika memakai mode *unsigned upload*. |
| `VITE_CLOUDINARY_CLOUD_NAME`, `VITE_CLOUDINARY_UPLOAD_PRESET` | `.env.example`, `src/services/submissionService.ts`, `src/lib/storageMonitor.ts` | Variabel client-side Vite untuk fallback *unsigned upload* langsung ke Cloudinary dari browser. |
| `CLOUDINARY_STORAGE_LIMIT_GB` | `.env.example`, `src/lib/storageMonitor.ts` | Override batas kapasitas penyimpanan Cloudinary (GB) untuk kalkulasi persentase peringatan. |
| `SQL_STORAGE_LIMIT_GB` | `.env.example`, `src/lib/storageMonitor.ts` | Batas kapasitas database SQL dalam GB untuk monitor (default `10`). |
| `STORAGE_ALERT_EMAILS` | `.env.example`, `src/lib/storageMonitor.ts` | Daftar email admin (CSV) penerima peringatan penyimpanan & pengakses `/api/admin/storage-status*`. |
| `STORAGE_ALERT_WEBHOOK_URL` | `.env.example`, `src/lib/storageMonitor.ts` | URL webhook HTTPS eksternal untuk alert kapasitas SQL/Cloudinary (dengan validasi anti-SSRF). |
| `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET_NAME` | `.env.example`, `src/lib/sensitiveVault.ts` | Kredensial bucket Cloudflare R2 (endpoint S3) untuk menyimpan ciphertext *Sensitive Vault*. |
| `SENSITIVE_VAULT_MASTER_KEY` | `.env.example`, `src/lib/sensitiveVault.ts` | Kunci utama (di-hash SHA-256 menjadi 32-byte KEK) untuk membungkus DEK file sensitif AES-256-GCM. |
| `SENSITIVE_VAULT_TOKEN_SECRET` | `.env.example`, `src/lib/sensitiveVault.ts`, `src/lib/authSession.ts` | Kunci HMAC untuk `X-Vault-Unlock-Token` (berdurasi 15 menit) dan fallback kedua jika `AUTH_SESSION_SECRET` kosong. |
| `DISABLE_HMR` | `vite.config.ts` | Jika `'true'`, menonaktifkan HMR dan file-watching Vite pada mode development. |

---

## 4. Build & Deployment Process

Berdasarkan `package.json`, `vite.config.ts`, dan `server.ts`:
1. **Instalasi Dependensi:** `npm install` (atau `npm install --legacy-peer-deps` sesuai catatan migrasi VPS).
2. **Validasi Tipe & Skema Database:**
   - Cek TypeScript: `npm run lint` (`tsc --noEmit`).
   - Sinkronisasi skema PostgreSQL: `npm run db:push` (`drizzle-kit push --config=src/db/drizzle.config.ts`).
3. **Build Frontend:** `npm run build` (`vite build`) mengompilasi aplikasi React + Tailwind CSS ke direktori `dist/` dan menyalin `src/assets/` ke `dist/src/assets/`. *(Aset publik di `public/` otomatis disalin ke `dist/` oleh Vite).*
4. **Menjalankan Server Produksi:**
   - `NODE_ENV=production npm start` menjalankan `node server.ts`.
   - Alternatif (jika Node.js versi di server tidak mendukung type-stripping penuh atau untuk dev): `npm run dev` menjalankan `tsx server.ts`.
5. **Startup & Background Tasks (`server.ts:454-462, 1257-1266`):**
   - Saat boot dan 15 detik setelah listening, server memanggil `backfillLegacyUsersOnBootDb()` untuk mengisi kolom default user lama & memastikan kolom `other_info_visibility`.
   - Server menjalankan `checkStorageAndNotifyIfNeeded()` 15 detik setelah boot serta berkala setiap **30 menit** (`setInterval`).

---

## 5. Backup & Recovery yang Tersedia di Repository

Repository tidak memiliki sistem backup database otomatis, namun menyediakan **alat pemulihan data dan migrasi** berikut:

| Mekanisme / Lokasi | Fungsi & Sifat Operasional | Status |
| :--- | :--- | :--- |
| **`scripts/export-legacy-firebase.ts`** | Mengekspor data pengguna Firebase Auth & koleksi Firestore lama ke file JSON (`/tmp/...`). | Tool migrasi legacy |
| **`scripts/restore-legacy-to-pg.ts`** | Memulihkan/mengimpor dump JSON Firebase Auth & Firestore ke tabel PostgreSQL (`users`, `forms`, `submissions`, `take_item_lists`, `recaps`, dll.) dengan mode `--dry-run` (default) atau `--apply`. | Tool pemulihan CLI |
| **`scripts/restore-xlsx-to-pg.ts`** | Memulihkan data `batch_groups`, `forms`, `form_questions`, `submissions`, dan `team_connections` dari file ekspor `.xlsx` Live Sheet ke PostgreSQL (`--file=... --owner=... --title=... --apply`). | Tool penyelamatan darurat |
| **`scripts/fix-team-choice-options.ts`** | Skrip perbaikan utilitas untuk menyelaraskan opsi pertanyaan `choice_team` di database. | Tool perbaikan CLI |
| **`POST /api/forms/:formId/import-submissions`** (`ImportLiveSheetResponsesModal`) | Fitur dalam aplikasi untuk mengimpor ulang respons dari spreadsheet ekspor Live Sheet (maks 5.000 baris per request) ke suatu formulir milik user. | Fitur penyelamatan aktif di UI |
| **`POST /api/migration/import-legacy`** (`legacyMigrationService.ts`) | Mengimpor data lokal/Firestore user saat login ke PostgreSQL (berstatus best-effort idempoten). | Fitur migrasi aktif |
| **Backup Otomatis PostgreSQL (`pg_dump`), Snapshot VPS, & Restore R2** | Tidak terdapat definisi cron job, skrip backup terjadwal, atau dokumen RPO/RTO dalam repository. | **Belum terverifikasi** |
