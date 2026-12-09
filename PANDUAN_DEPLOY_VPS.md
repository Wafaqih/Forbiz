# Panduan Aman Push, Pull & Deploy ke VPS Produksi (Forbuz)

Dokumen ini adalah Standar Operasional Prosedur (SOP) untuk mengirim pembaruan kode dari workspace pengembangan (**AI Studio / Lokal → GitHub**) lalu menarik dan menjalankannya di **VPS Produksi (`/var/www/forbuz`)** tanpa risiko kehilangan data database, kehilangan file terenkripsi, tertimpanya secret produksi, atau *downtime* berkepanjangan.

> **Lihat juga:** [`PANDUAN_PUSH_PULL.md`](./PANDUAN_PUSH_PULL.md) untuk alur dasar Git antar developer/AI Studio, dan [`docs/forbuz/INFRASTRUCTURE_DEPLOYMENT.md`](./docs/forbuz/INFRASTRUCTURE_DEPLOYMENT.md) untuk detail arsitektur infrastruktur Forbuz.

---

## 1. Peta Aset Kritis Produksi (Yang Tidak Boleh Hilang / Tertimpa)

Sebelum menyentuh kode atau server VPS, pahami 4 komponen di VPS yang **tidak tersimpan di GitHub** (atau berbeda per environment) dan wajib dilindungi:

| Aset di VPS | Lokasi / Nama | Sifat & Risiko Jika Hilang/Tertimpa |
| :--- | :--- | :--- |
| **Database PostgreSQL** | `forbuz_db` (lokal `127.0.0.1:5432`) | Berisi seluruh data user, formulir, submission, take item, rekap, dan transaksi billing. |
| **File Environment & Secret** | `/var/www/forbuz/.env` | Berisi koneksi DB, `AUTH_SESSION_SECRET`, `SENSITIVE_VAULT_MASTER_KEY`, API key Paymenku, R2, Cloudinary, dll. |
| **Fallback Storage Vault Lokal** | `/var/www/forbuz/.sensitive-vault-data/` | Jika Cloudflare R2 tidak aktif/gagal, file sensitif terenkripsi tersimpan di folder ini. **Jangan pernah dihapus!** |
| **Konfigurasi Firebase Produksi** | `/var/www/forbuz/firebase-applet-config.json` | Harus tetap mengarah ke project Firebase produksi. Jangan sampai tertimpa config dev/testing. |

---

## 2. Alur Lengkap Push → Pull → Deploy Produksi

```text
[AI Studio / Lokal]
   │  1. Uji: npm run lint && npm run build
   │  2. Pastikan tidak ada .env / secret ikut ter-commit
   │  3. Catat jika ada perubahan schema.ts atau .env.example
   ▼
[GitHub (branch: main)]
   │
   ▼  (Di VPS: /var/www/forbuz)
[1. Backup DB (pg_dump) & .env]
   │
   ▼
[2. git fetch && git pull --ff-only origin main]
   │
   ├──▶ Ada perubahan package.json?       ──▶ npm install --legacy-peer-deps
   ├──▶ Ada pembaruan .env.example?       ──▶ Tambahkan secret baru ke .env (SEBELUM build!)
   ├──▶ Ada pembaruan src/db/schema.ts?   ──▶ Cek dampak skema & jalankan npm run db:push
   │
   ▼
[3. npm run build]
   │
   ▼
[4. Restart PM2 (--update-env, 1 instance fork mode, NODE_ENV=production)]
   │
   ▼
[5. Verifikasi pm2 logs & akses https://forbuz.com]
```

---

## 3. Langkah 1 — Persiapan & Push Aman (Dari Lokal / AI Studio ke GitHub)

Lakukan langkah ini sebelum mendorong perubahan yang akan naik ke produksi:

1. **Verifikasi Build & TypeScript**
   ```bash
   npm run lint
   npm run build
   ```
   Jangan pernah push ke `main` jika salah satu perintah di atas gagal.

2. **Audit File yang Akan Di-commit**
   ```bash
   git status
   git diff --staged
   ```
   Pastikan:
   - File `.env` dan folder `.sensitive-vault-data/` **tidak** masuk dalam daftar commit.
   - File `firebase-applet-config.json` **tidak** berubah menjadi konfigurasi akun dev/testing.
   - Jika ada penambahan secret baru, daftarkan **nama variabelnya saja (tanpa nilai)** di `.env.example`.

3. **Beri Penanda Khusus di Pesan Commit / PR** jika rilis kali ini mengandung:
   - `[DB SCHEMA]` — perubahan pada `src/db/schema.ts`
   - `[NEW ENV]` — penambahan variabel baru pada `.env.example`
   - `[DEPS]` — perubahan pada `package.json`

4. **Push ke GitHub**
   ```bash
   git push origin <nama-branch>
   ```
   *(Gunakan Pull Request ke `main` agar perubahan di `Files Changed` bisa diperiksa sebelum di-pull ke VPS).*

---

## 4. Langkah 2 — Pull & Deploy Aman di VPS Produksi

Login ke VPS via SSH, lalu masuk ke direktori aplikasi:

```bash
cd /var/www/forbuz
```

### Tahap A: Pemeriksaan Status & Backup Wajib (Sebelum Pull)

1. **Cek status Git dan PM2 saat ini**
   ```bash
   git status
   pm2 status
   ```
   - Pastikan tidak ada perubahan kode liar di VPS (`working tree clean`).
   - Catat hash commit saat ini untuk berjaga-jaga jika perlu *rollback*:
     ```bash
     git rev-parse --short HEAD
     ```

2. **Backup File `.env` (jika belum ada salinan terbaru)**
   ```bash
   mkdir -p /var/backups/forbuz
   cp /var/www/forbuz/.env "/var/backups/forbuz/.env.$(date +%Y%m%d_%H%M%S).bak"
   chmod 600 /var/backups/forbuz/.env.*.bak
   ```

3. **Backup Database PostgreSQL (`pg_dump`) — WAJIB sebelum update besar / perubahan skema**
   ```bash
   set -a && source /var/www/forbuz/.env && set +a
   PGPASSWORD="${SQL_PASSWORD}" pg_dump \
     -h "${SQL_HOST:-127.0.0.1}" \
     -p "${SQL_PORT:-5432}" \
     -U "${SQL_USER}" \
     -F c -b -v \
     -f "/var/backups/forbuz/forbuz_db_$(date +%Y%m%d_%H%M%S).dump" \
     "${SQL_DB_NAME}"
   ```
   > **Verifikasi hasil backup:** Pastikan ukuran file `.dump` tidak `0` byte (`ls -lh /var/backups/forbuz/`).

---

### Tahap B: Tarik Pembaruan Kode (`git pull`)

1. **Ambil metadata terbaru & periksa file apa saja yang akan berubah**
   ```bash
   git fetch origin
   git diff --stat HEAD..origin/main
   ```
   Perhatikan baik-baik daftar file yang muncul:
   - Apakah ada `package.json`?
   - Apakah ada `src/db/schema.ts`?
   - Apakah ada `.env.example`?
   - Apakah `firebase-applet-config.json` ikut berubah? *(Jika berubah dan tidak disengaja, jangan langsung pull—periksa dulu isinya dengan `git diff HEAD..origin/main -- firebase-applet-config.json`)*.

2. **Pull menggunakan `--ff-only`**
   ```bash
   git pull --ff-only origin main
   ```
   **Mengapa `--ff-only`?**  
   Di server produksi, `--ff-only` mencegah Git membuat *merge commit* otomatis atau merusak file lokal jika terjadi divergensi. Jika muncul error *"Not possible to fast-forward"*, Git berhenti dengan aman agar Anda bisa mengecek penyebabnya (`git status` / `git diff`) tanpa merusak file produksi.

   *(Jika Anda terpaksa memiliki modifikasi lokal pada `firebase-applet-config.json` di VPS, amankan dulu dengan `cp firebase-applet-config.json /var/backups/forbuz/firebase-applet-config.prod.json` sebelum pull, lalu pastikan isinya tetap milik produksi).*

---

### Tahap C: Update Dependensi (Jika `package.json` Berubah)

Cek apakah `package.json` berubah pada pull barusan:
```bash
git diff HEAD@{1} HEAD -- package.json
```
Jika ada perubahan, instal ulang dependensi dengan flag `--legacy-peer-deps` (diperlukan karena konflik *peer dependency* antara `vite` dan `drizzle-kit`/`typescript`):
```bash
npm install --legacy-peer-deps
```

---

## 5. Kondisi Khusus 1: Jika Ada Secret / Environment Variable Baru

Cek apakah `.env.example` bertambah variabel baru:
```bash
git diff HEAD@{1} HEAD -- .env.example
```

Ikuti aturan berikut agar aplikasi tidak gagal berjalan atau salah baca variabel:

### Langkah Penambahan Secret di VPS

1. **Buka file `.env` produksi**
   ```bash
   nano /var/www/forbuz/.env
   ```
2. **Tambahkan variabel baru sesuai `.env.example`**
   - Tulis format `NAMA_VAR=nilai` **tanpa spasi** di sekitar `=`.
   - Jangan gunakan placeholder `REDACTED` atau `***`.
   - **Khusus Koneksi Database:** Jika Anda menggunakan `SQL_HOST=127.0.0.1`, `SQL_PORT=5432`, `SQL_DB_NAME`, `SQL_USER`, `SQL_PASSWORD`, pastikan `DATABASE_URL=` dibiarkan kosong (atau gunakan format URL valid yang sudah di-*URL-encode* jika password mengandung karakter khusus seperti `@`, `#`, `?`, `/`, `:`).
3. **Kunci izin file `.env` agar tidak bisa dibaca user lain di VPS**
   ```bash
   chmod 600 /var/www/forbuz/.env
   ```

### Perhatian Penting Berdasarkan Jenis Variabel

1. **Variabel Frontend (`VITE_*`, mis. `VITE_CLOUDINARY_CLOUD_NAME`)**
   - Variabel yang diawali `VITE_` ditanamkan oleh Vite **pada saat `npm run build`**.
   - **Wajib** isi `.env` **sebelum** menjalankan `npm run build`. Jika Anda mengubah nilai `VITE_*` setelah build, perubahan tidak akan muncul di browser sampai Anda menjalankan `npm run build` ulang.

2. **Variabel Backend (tanpa prefix `VITE_`, mis. `PAYMENKU_API_KEY`, `R2_*`, `RESEND_API_KEY`)**
   - Dibaca saat Node.js berjalan, **tetapi PM2 menyimpan cache environment lama** jika hanya memakai `pm2 restart forbuz`.
   - Saat restart, **WAJIB** gunakan flag `--update-env` (lihat Tahap E di bawah).

3. **Secret Kritis yang TIDAK BOLEH Diganti Sembarangan di Produksi**
   - **`SENSITIVE_VAULT_MASTER_KEY`**: Kunci ini membungkus DEK untuk enkripsi AES-256-GCM file Sensitive Vault. Jika diganti begitu saja tanpa proses migrasi/dekripsi-ulang, **seluruh file sensitif lama tidak dapat dibuka lagi.**
   - **`AUTH_SESSION_SECRET`**: Jika diganti, seluruh token sesi cookie `forbiz_session` akan langsung tidak valid (semua pengguna ter-logout paksa).
   - **`SENSITIVE_VAULT_TOKEN_SECRET`**: Jika diganti, token unlock vault sementara (15 menit) akan langsung kadaluarsa.

---

## 6. Kondisi Khusus 2: Jika Ada Pembaruan Skema Database (`src/db/schema.ts`)

Cek apakah ada perubahan definisi tabel/kolom pada rilis terbaru:
```bash
git diff HEAD@{1} HEAD -- src/db/schema.ts src/db/drizzle.config.ts
```

Forbuz menggunakan Drizzle ORM dengan PostgreSQL (`drizzle-kit push --config=src/db/drizzle.config.ts`). Karena `drizzle-kit push` menyinkronkan skema secara langsung tanpa folder migrasi SQL terpisah, **kehati-hatian ekstra wajib dilakukan agar data produksi tidak terhapus.**

### Langkah Aman Migrasi Skema di Produksi

1. **Pastikan Backup DB Sudah Dibuat (Tahap A Langkah 3)**
   Jangan pernah menjalankan `db:push` di produksi sebelum file `.dump` terbaru ada di `/var/backups/forbuz/`.

2. **(Disarankan) Aktifkan Mode Pemeliharaan Sementara**
   Jika perubahan skema menyentuh tabel transaksi aktif (`submissions`, `take_items`, `billing_transactions`, `users`), aktifkan **Maintenance Mode** terlebih dahulu dari akun admin (`forbuzzers@gmail.com`) agar tidak ada pengguna yang menulis data di tengah proses perubahan kolom.

3. **Klasifikasikan Jenis Perubahan Skema**
   Periksa hasil `git diff HEAD@{1} HEAD -- src/db/schema.ts`:
   - **Kategori Aman (Additive):**
     - Menambah tabel baru (`pgTable(...)`).
     - Menambah kolom baru yang **nullable** atau memiliki `.default(...)`.
     - Menambah `index(...)`.
     → Boleh langsung lanjut ke Langkah 4 (`npm run db:push`).
   - **Kategori Berisiko (Destructive / Rename / Ubah Tipe):**
     - **Mengganti nama kolom atau nama tabel** → `drizzle-kit push` sering mendeteksi rename sebagai **`DROP` kolom/tabel lama + `CREATE` kolom/tabel baru**, yang **AKAN MENGHAPUS DATA LAMA!**
     - **Menghapus kolom/tabel** yang masih berisi data penting.
     - **Menambah kolom `NOT NULL` tanpa `.default(...)`** pada tabel yang sudah berisi baris data → PostgreSQL akan menolak `ALTER TABLE` dengan error.
     - **Mengubah tipe data** yang tidak kompatibel secara implisit.

   > **Cara Aman Jika Ada Rename Kolom/Tabel:**
   > Jalankan perintah SQL manual via `psql` **sebelum** `npm run db:push`:
   > ```bash
   > set -a && source /var/www/forbuz/.env && set +a
   > PGPASSWORD="${SQL_PASSWORD}" psql -h "${SQL_HOST:-127.0.0.1}" -p "${SQL_PORT:-5432}" -U "${SQL_USER}" -d "${SQL_DB_NAME}"
   > ```
   > Di dalam prompt `psql`, lakukan rename secara eksplisit agar data tetap utuh:
   > ```sql
   > ALTER TABLE nama_tabel RENAME COLUMN nama_lama TO nama_baru;
   > ```
   > Setelah itu baru jalankan `npm run db:push` agar Drizzle menyinkronkan sisa skema tanpa men-drop kolom.

4. **Jalankan Push Skema Drizzle**
   ```bash
   npm run db:push
   ```
   *(Setara dengan `npx drizzle-kit push --config=src/db/drizzle.config.ts`)*.
   - **Batas Kewaspadaan:** Jika `drizzle-kit` menampilkan konfirmasi interaktif yang menyatakan akan **menghapus (`DROP`) tabel, menghapus kolom, atau mengosongkan (`TRUNCATE`) data**, **BATALKAN SEGERA (`Ctrl+C` / pilih No)**, lalu periksa kembali selisih skema sebelum melanjutkan!

5. **Verifikasi Jumlah Data Setelah Migrasi**
   Pastikan tabel penting tetap utuh dan jumlah baris tidak hilang:
   ```bash
   set -a && source /var/www/forbuz/.env && set +a
   PGPASSWORD="${SQL_PASSWORD}" psql -h "${SQL_HOST:-127.0.0.1}" -p "${SQL_PORT:-5432}" -U "${SQL_USER}" -d "${SQL_DB_NAME}" -c "
   SELECT
     (SELECT count(*) FROM users) AS total_users,
     (SELECT count(*) FROM forms) AS total_forms,
     (SELECT count(*) FROM submissions) AS total_submissions,
     (SELECT count(*) FROM billing_transactions) AS total_billing;
   "
   ```

---

## 7. Langkah 3 — Build & Restart Server (Tahap Akhir di VPS)

Setelah `.env` dan skema DB siap:

1. **Build Aplikasi Frontend (`dist/`)**
   ```bash
   npm run build
   ```
   *(Catatan: Pada VPS RAM 2 GB dengan swap 2 GB, jika proses build terasa berat atau terkena Out-Of-Memory, jalankan:)*
   ```bash
   NODE_OPTIONS="--max-old-space-size=1536" npm run build
   ```

2. **Restart PM2 dalam Single-Process Fork Mode dengan `--update-env`**
   Forbuz menyimpan state SSE real-time (`src/realtime/sseHub.ts`), pelacak percobaan unlock vault, dan cache maintenance di memori lokal Node.js, sehingga **WAJIB berjalan 1 instance (`fork` mode), BUKAN PM2 `cluster` mode**.

   - **Jika proses `forbuz` sudah berjalan di PM2 dengan `NODE_ENV=production`:**
     ```bash
     NODE_ENV=production pm2 restart forbuz --update-env
     ```
   - **Jika ingin start ulang bersih (paling aman untuk memastikan `NODE_ENV=production` dan `.env` baru terbaca 100%):**
     ```bash
     pm2 delete forbuz
     NODE_ENV=production pm2 start server.ts --name forbuz --interpreter ./node_modules/.bin/tsx --update-env
     pm2 save
     ```
     *(Alternatif jika menggunakan Node v22 type-stripping langsung tanpa `tsx`: `NODE_ENV=production pm2 start server.ts --name forbuz --update-env` sesuai `"start": "node server.ts"` di `package.json`).*

3. **Verifikasi Log & Health Check**
   ```bash
   pm2 logs forbuz --lines 50 --nostream
   ```
   Pastikan:
   - Muncul pesan: `Server listening on http://0.0.0.0:3000`
   - **TIDAK** muncul pesan `Initialized in-memory dummy PostgreSQL database` (dummy DB hanya untuk dev, di produksi `NODE_ENV=production` wajib tersambung ke PostgreSQL VPS).
   - **TIDAK** muncul error koneksi PostgreSQL (`ERR_INVALID_URL`, `ECONNREFUSED`, atau `relation "..." does not exist`).

   Uji respon lokal dan domain publik:
   ```bash
   curl -I http://127.0.0.1:3000
   ```
   Lalu buka `https://forbuz.com` di browser, cek fitur login, buat/buka form, dan pastikan aset tampil normal. Jika tadi mengaktifkan **Maintenance Mode**, matikan kembali sekarang.

---

## 8. Prosedur Darurat (Rollback Jika Deploy Gagal)

Jika setelah deploy terjadi bug kritis atau error server:

1. **Rollback Kode ke Commit Sebelumnya**
   ```bash
   cd /var/www/forbuz
   git log -n 5 --oneline
   git reset --hard <HASH_COMMIT_SEBELUMNYA>
   npm install --legacy-peer-deps   # jalankan jika package.json sempat berubah
   npm run build
   NODE_ENV=production pm2 restart forbuz --update-env
   ```

2. **Rollback Database (Hanya Jika Skema Baru Merusak Aplikasi / Data)**
   ```bash
   set -a && source /var/www/forbuz/.env && set +a
   pm2 stop forbuz
   PGPASSWORD="${SQL_PASSWORD}" pg_restore \
     -h "${SQL_HOST:-127.0.0.1}" \
     -p "${SQL_PORT:-5432}" \
     -U "${SQL_USER}" \
     -d "${SQL_DB_NAME}" \
     --clean --if-exists \
     /var/backups/forbuz/forbuz_db_TANGGAL_JAM.dump
   NODE_ENV=production pm2 start forbuz --update-env
   ```

---

## 9. DO & DON'T (Daftar Lakukan dan Hindari)

### DO (Wajib Dilakukan)

| Area | Praktik Aman |
| :--- | :--- |
| **Database** | **Selalu backup PostgreSQL (`pg_dump`)** ke `/var/backups/forbuz/` sebelum menjalankan `npm run db:push` atau perubahan besar. |
| **Database** | Periksa diff `src/db/schema.ts` sebelum migrasi; gunakan `ALTER TABLE ... RENAME` manual via `psql` jika mengganti nama kolom/tabel agar tidak dianggap `DROP + CREATE`. |
| **Database** | Aktifkan **Maintenance Mode** sementara saat melakukan migrasi tabel transaksi/billing yang sensitif terhadap tulisan konkuren. |
| **Git & Kode** | Uji `npm run lint` dan `npm run build` di lokal/AI Studio sebelum push ke `main`. |
| **Git di VPS** | Gunakan `git pull --ff-only origin main` di VPS agar tidak pernah ada *merge conflict* diam-diam di server produksi. |
| **Secrets & `.env`** | Backup `.env` sebelum mengedit, set `chmod 600 .env`, dan isi variabel `VITE_*` **sebelum** menjalankan `npm run build`. |
| **PM2** | Selalu gunakan `--update-env` dan pastikan `NODE_ENV=production` aktif setiap kali mengubah `.env` atau merestart proses. |
| **PM2** | Jalankan Forbuz dalam **1 instance (fork mode)** karena SSE real-time & cache in-memory aplikasi belum memakai Redis eksternal. |
| **Post-Deploy** | Selalu cek `pm2 logs forbuz --lines 50` dan uji akses `https://forbuz.com` (termasuk login & baca data) setelah deploy selesai. |

### DON'T (Larangan Keras)

| Area | Hal yang Dilarang & Alasannya |
| :--- | :--- |
| **Git di VPS** | **JANGAN jalankan `git clean -fdx` atau `rm -rf` di `/var/www/forbuz`** — perintah ini dapat menghapus `.env` dan folder `.sensitive-vault-data/` berisi file terenkripsi pengguna! |
| **Git** | **JANGAN pernah `git push --force`** ke branch `main` atau meng-commit file `.env` / kunci privat ke GitHub. |
| **Git di VPS** | **JANGAN edit kode langsung di server VPS** lalu di-commit dari VPS — hal ini memicu konflik saat `git pull` berikutnya. Semua perbaikan kode harus berasal dari AI Studio / Lokal → GitHub → VPS. |
| **Database** | **JANGAN tekan `Yes/Confirm`** pada `drizzle-kit push` jika muncul peringatan `DROP TABLE`, `DROP COLUMN`, atau `TRUNCATE` yang tidak Anda maksudkan untuk menghapus data. |
| **Database** | **JANGAN pernah jalankan `DROP DATABASE` atau mereset DB** tanpa verifikasi backup `.dump` yang valid dan bisa di-restore. |
| **Secrets** | **JANGAN mengganti `SENSITIVE_VAULT_MASTER_KEY`** secara sembarangan di produksi — file terenkripsi Sensitive Vault yang sudah ada sebelumnya tidak akan bisa dibuka lagi. |
| **Secrets** | **JANGAN menimpa `firebase-applet-config.json` produksi** dengan file konfigurasi dari akun/project Firebase dev/testing. |
| **PM2 / Build** | **JANGAN jalankan `pm2 restart forbuz` tanpa `--update-env`** setelah mengubah `.env`, karena proses PM2 akan tetap memakai nilai secret lama dari memori. |
| **PM2 / Scaling** | **JANGAN ubah PM2 ke `cluster` mode (`-i max`)** selama SSE Hub dan lock vault masih disimpan di memori proses Node.js. |
| **Environment** | **JANGAN jalankan produksi tanpa `NODE_ENV=production`** — jika tidak diset `production` dan DB bermasalah, kode dev dapat jatuh ke mode dummy/Vite dev server yang membahayakan keamanan dan data. |

---

## 10. Ringkasan Cepat (Cheat Sheet Deploy Harian di VPS)

```bash
# 1. Masuk direktori & cek kondisi
cd /var/www/forbuz && git status && pm2 status

# 2. Backup DB & .env (wajib jika ada update skema atau update besar)
set -a && source .env && set +a
mkdir -p /var/backups/forbuz
cp .env "/var/backups/forbuz/.env.$(date +%Y%m%d_%H%M%S).bak"
PGPASSWORD="${SQL_PASSWORD}" pg_dump -h "${SQL_HOST:-127.0.0.1}" -p "${SQL_PORT:-5432}" -U "${SQL_USER}" -F c -f "/var/backups/forbuz/forbuz_db_$(date +%Y%m%d_%H%M%S).dump" "${SQL_DB_NAME}"

# 3. Tarik kode terbaru secara aman
git fetch origin
git diff --stat HEAD..origin/main
git pull --ff-only origin main

# 4. (Jika package.json berubah)
npm install --legacy-peer-deps

# 5. (Jika .env.example berubah) -> Edit .env dulu SEBELUM build & restart
# nano .env

# 6. (Jika src/db/schema.ts berubah) -> Cek diff, lalu push skema
npm run db:push

# 7. Build & restart PM2 dengan env terbaru
npm run build
NODE_ENV=production pm2 restart forbuz --update-env
pm2 logs forbuz --lines 50 --nostream
```
