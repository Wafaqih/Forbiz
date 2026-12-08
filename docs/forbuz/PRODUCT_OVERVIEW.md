# FORBUZ — PRODUCT OVERVIEW

**Dokumen:** `docs/forbuz/PRODUCT_OVERVIEW.md`  
**Aplikasi:** Forbuz (`https://forbuz.com`)  
**Sumber Kebenaran:** Source code aktual workspace Forbuz (hasil pengembangan dan rebranding dari *Forbiz*)

---

## 1. Visi dan Tujuan Forbuz

**Forbuz** (*"Work Smarter, Manage Better"*) adalah platform web manajemen kolaborasi kampanye/proyek, pengumpulan data terstruktur (*form builder*), pelacakan item (*take item*), lembar pantau langsung (*live sheet*), dan rekapitulasi keuangan (*recap & earnings*).

Tujuan utama sistem ini sebagaimana tercermin pada modul dan halaman aplikasi (`index.html`, `src/App.tsx`, `src/layouts/AppLayout.tsx`):
1. Menyederhanakan pembuatan formulir pengumpulan data yang terintegrasi dengan klaim slot/item (*Take Item*) serta target kuota pengiriman (*Submission Target*).
2. Memfasilitasi kolaborasi lintas peran (**Owner/Creator**, **PIC**, **Partner**, **Anggota/Responden**, dan **Client**) secara *real-time* melalui SSE (*Server-Sent Events*) dan tautan *Live Sheet* bersama.
3. Menyediakan mekanisme peninjauan hasil kerja (*Approvement* & revisi responden), pengamanan lampiran sensitif melalui *Sensitive Vault* terenkripsi, serta penghitungan *fee* dan status pembayaran hingga ekspor PDF/Excel.

---

## 2. Target Pengguna

| Segmen Pengguna | Deskripsi & Kebutuhan Utama | Modul yang Digunakan |
| :--- | :--- | :--- |
| **Agency / Koordinator Proyek** | Mengelola banyak kampanye (*batch*), membagikan akses pemantauan ke partner/client, membuat rekap lintas formulir, dan mengatur distribusi *fee*. | Form Builder, Batch Group, Live Sheet & Share, Take Item, Team Partner, Recap & Export |
| **PIC Acara / Tim Operasional** | Mengoordinasikan tim lapangan, memantau progres klaim slot & target submit responden, serta melakukan persetujuan (*approvement*). | Form Builder, Take Item, Live Sheet, Approvement |
| **Creator / Kolaborator (Partner)** | Menerima undangan partner dari owner formulir, meninjau *Shared Live Sheet*, serta menerima pembagian rekap pendapatan (*Recap Share*). | Shared Live Sheet, Partner Recap, Earnings Dashboard |
| **Anggota / Responden / Talent** | Mengisi formulir publik/tim, memilih akun media sosial yang tertaut, mengklaim item (*Take Item*), memantau target kiriman, dan mengirim revisi jika diminta. | Form Fill (`/f/:formId`), Take Item Public (`/take/:listId`), Submitted Forms (`/submitted`), Public Profile (`/u/:username`) |
| **Client (Eksternal)** | Memantau progres dan hasil kiriman melalui tautan *Shared Live Sheet* khusus role `client` tanpa perlu mengelola formulir. | Shared Live Sheet (`/share/:shareToken`), Approvement (bila peran `client` diaktifkan) |
| **System Administrator** | Mengontrol *Maintenance Mode* dan memantau utilisasi kapasitas PostgreSQL & Cloudinary. | Admin Maintenance (`POST /api/admin/maintenance`), Admin Storage Monitor (`GET/POST /api/admin/storage-status*`) |

---

## 3. Seluruh Modul dan Fitur

| Modul | File Referensi Utama (Frontend & Backend) | Kemampuan Fungsional Aktual |
| :--- | :--- | :--- |
| **Autentikasi & Akun** | `src/features/auth/AuthContext.tsx`, `src/features/auth/AuthPage.tsx`, `src/features/account/AccountPage.tsx`, `src/routes/appRoutes.ts` | Daftar instan (*Instant Register* dengan pembuatan `username` & password otomatis), login *username/email + password*, login & penautan Google (*Firebase Auth*), pembaruan profil/kontak (WhatsApp, Telegram), pengaturan tema (*light/dark*), serta *visibility scope* (`private`, `team`, `public`). |
| **Manajemen Tim & Profil Publik** | `src/features/account/AccountPage.tsx`, `src/features/account/InviteAcceptPage.tsx`, `src/features/account/PublicProfilePage.tsx`, `src/db/usersAndTeams.ts` | Undangan berbasis email maupun tautan undangan (*invite link* dengan `activate`, `disable`, `regenerate`) untuk relasi **Member** atau **Partner**; promosi *Member* menjadi *Partner* atau downgrade; daftar metode pembayaran (*payment_methods* & *payment_infos* dengan *masking* nama pemilik rekening); daftar akun media sosial (*Instagram, TikTok, YouTube, X, Threads, Facebook*); serta halaman profil publik `/u/:username`. |
| **Form Builder & Template** | `src/features/form-builder/FormBuilderPage.tsx`, `src/features/form-builder/QuestionEditorCard.tsx`, `src/features/forms/TemplateBuilderPage.tsx`, `src/features/forms/MyFormsPage.tsx` | Pembuatan draft, publikasi, penutupan, pengarsipan, duplikasi batch (*Batch Group*), serta penyimpanan dan penggunaan ulang template formulir (`form_templates`). Mendukung 9 tipe komponen pertanyaan (`src/types/form.ts`): `short_text`, `long_text`, `choice`, `upload_file`, `choice_team`, `social_media`, `read_only_text`, `content_block`, dan `separator`. *(Catatan: Di `ComponentPickerModal.tsx` terdapat placeholder nonaktif untuk komponen Gambar, Section, dan Page Break).* |
| **Pengaturan Lanjutan Formulir** | `src/features/form-builder/FormBuilderPage.tsx`, `src/db/formsAndSubmissions.ts`, `src/db/submissionTargets.ts` | Jadwal buka/tutup formulir (`submissionOpenAt`, `submissionCloseAt`), batas jumlah respons (`responseLimit`), *fee* privat per formulir (`forms.fee`), *Approvement Workflow* (`owner`, `partner`, `client`), integrasi *Take Item List*, dan *Submission Target* beserta tenggat waktu. |
| **Pengisian Formulir & Revisi** | `src/features/form-submission/FormFillPage.tsx`, `src/features/forms/SubmittedFormsPage.tsx`, `src/features/forms/SubmissionDetailPage.tsx` | Pengisian formulir di `/f/:formId` dengan kompresi gambar opsional, unggahan lampiran ke Cloudinary (reguler) atau Sensitive Vault (sensitif), klaim *Take Item* atomik saat submit, pemilihan *Submission Target*, serta mekanisme revisi responden (`PATCH /api/submissions/:submissionId/revise`) saat berstatus `revision`. |
| **Take Item (Slot / Inventori)** | `src/features/take-item/TakeItemsPage.tsx`, `src/features/take-item/TakeItemEditorPage.tsx`, `src/features/take-item/TakeItemPublicPage.tsx`, `src/db/takeItemsAndRecaps.ts` | Daftar item terkelola (*available*, *reserved*, *claimed*) dengan durasi reservasi sementara (`reservationDurationMinutes`), halaman publik `/take/:listId`, impor item dari spreadsheet (sesuai kuota paket), serta *owner release* dan *respondent release*. |
| **Live Sheet & Shared Live Sheet** | `src/features/live-sheet/LiveSheetPage.tsx`, `src/features/live-sheet/SharedLiveSheetPage.tsx`, `src/features/live-sheet/ShareLiveSheetModal.tsx` | Tampilan tabel respons *real-time* (didukung *batch group* multi-tab), peninjauan *approvement*, penugasan target pengiriman, impor penyelamatan data dari file Excel (`ImportLiveSheetResponsesModal`), serta pembagian tautan *Live Sheet* berdasarkan peran (`activeShareToken`, `clientShareToken`, `partnerShareToken`) dengan mode akses `public` atau `team_only`. |
| **Sensitive Vault** | `src/components/SensitiveVaultModals.tsx`, `src/lib/sensitiveVault.ts`, `server.ts` | Unggahan file sensitif (`uploadSettings.isSensitive = true`) yang dienkripsi *AES-256-GCM* di server dan disimpan di Cloudflare R2 (atau fallback lokal/memori). Akses lihat/unduh khusus **Owner** menggunakan password brankas per formulir, token buka brankas berdurasi 15 menit (`X-Vault-Unlock-Token`), serta pencatatan audit (`sensitive_file_access_logs`). |
| **Recap, Fee & Earnings** | `src/features/recap/RecapPage.tsx`, `src/features/recap/ShareRecapModal.tsx`, `src/features/dashboard/DashboardPage.tsx`, `src/utils/recapPdfExport.ts`, `src/utils/recapSpreadsheetExport.ts` | Rekapitulasi lintas formulir untuk menghitung komisi/fee per tim/responden dan status pembayaran, pembagian rekap ke **Partner** (`recap_shares` dengan alur terima/tolak), sinkronisasi ke buku besar pendapatan (`earnings_ledger`), serta ekspor PDF (`jspdf`) dan Excel/CSV (`xlsx`). |
| **Notifikasi & Operasional Sistem** | `src/components/NotificationBell.tsx`, `src/components/MaintenanceGuard.tsx`, `src/lib/storageMonitor.ts`, `src/db/maintenance.ts` | Notifikasi dalam aplikasi atas perubahan *approvement*, target, undangan tim, *recap share*, billing, dan peringatan penyimpanan. Dilengkapi *Maintenance Mode* (`normal`, `countdown`, `locked`) dan pemantauan kuota database PostgreSQL & Cloudinary. |

---

## 4. User Roles dan Hak Akses

Forbuz membedakan **peran identitas/profil**, **peran relasi kolaborasi**, dan **peran administratif/paket**:

1. **Tipe Akun Profil (`users.account_type` — `src/types/user.ts`)**
   - `standard`: Akun bawaan/responden/anggota (atau saat Pass berbayar sudah kedaluwarsa).
   - `pic`: Disinkronkan otomatis oleh frontend `AuthContext.tsx` saat user memiliki Pass aktif tier `pic`.
   - `creator`: Disinkronkan oleh `AuthContext.tsx` saat user memiliki Pass aktif tier `creator` atau `agency`. *(Catatan: Di `src/types/user.ts` juga didefinisikan tipe `'team'`, namun logika sinkronisasi otomatis di `AuthContext.tsx:274-280` memetakan ke `'pic'` atau `'creator'`/`'standard'`).*

2. **Peran Kontekstual per Resource (Authorization Berbasis Kepemilikan & Koneksi)**
   - **Form / Take Item / Recap Owner (`ownerId === uid`):** Kontrol penuh atas CRUD formulir, pertanyaan, template, brankas sensitif (*Sensitive Vault* **hanya** bisa dibuka/diatur/diakses oleh Owner), konfigurasi *fee* privat, manajemen *Live Sheet Share*, *owner release* Take Item, dan penghapusan submission.
   - **Partner (`team_connections` dengan `relation_type = 'partner'` & `status = 'active'`):** Dapat melihat daftar partner, menerima *Recap Share* dan memperbarui konfigurasi fee/pembayaran pada *recap share* yang diterima, serta melakukan *approvement* pada *Shared Live Sheet* token partner jika `partner` termasuk dalam `forms.approvementRoles`.
   - **Member / Responden (`relation_type = 'member'` atau user terautentikasi):** Mengisi formulir yang dipublikasikan, mengelola kiriman dan target pengiriman miliknya sendiri, mengajukan revisi saat berstatus `revision`, serta mengklaim/melepas Take Item.
   - **Client / Guest Viewer (`live_sheet_shares`):** Mengakses *Shared Live Sheet* melalui `clientShareToken` (atau `activeShareToken` mode `public` / `team_only` setelah bergabung ke `live_sheet_viewers`). Bila `client` diaktifkan pada `approvementRoles`, pemegang token `client` dapat mengubah status *approvement* pada rute shared sheet (`PATCH /api/shared-sheets/:shareToken/submissions/:submissionId/approval`).

3. **Hak Akses Khusus Admin Sistem (`src/db/billing.ts`, `src/db/maintenance.ts`, `src/lib/storageMonitor.ts`)**
   - **Maintenance Admin:** Ditentukan secara ketat oleh `MAINTENANCE_ADMIN_EMAIL` (hardcoded `forbuzzers@gmail.com` di `src/db/maintenance.ts:6`). Hanya email ini yang dapat memanggil `POST /api/admin/maintenance` dan melewati blokir HTTP 503 saat fase `locked`.
   - **Storage Alert Admin:** Email yang terdaftar pada `STORAGE_ALERT_EMAILS` (default `forbuzzers@gmail.com`) berhak mengakses `GET /api/admin/storage-status` dan `POST /api/admin/storage-status/check`.
   - **Permanent Agency:** Email `forbuzzers@gmail.com` ditambah daftar pada environment variable `PERMANENT_AGENCY_EMAILS` otomatis mendapatkan hak `agency` permanen tanpa masa kedaluwarsa.

---

## 5. Alur Kerja Pengguna Utama

1. **Onboarding & Pengamanan Akun:** Pengguna dapat langsung menggunakan *Instant Register* (menghasilkan username acak + password sementara untuk sekali lihat) atau masuk dengan Google. Sebelum membeli paket berbayar (*Pass*), sistem memaksa akun diamankan (`assertAccountSecuredDb`: memiliki email valid dan memiliki password atau Google tertaut).
2. **Pembuatan Formulir & Integrasi Slot:** Owner membuat draft formulir (kosong atau dari template), menyusun pertanyaan (termasuk `upload_file` reguler maupun sensitif, `choice_team`, dan `social_media`), mengatur jadwal, batas respons, *approvement*, *submission target*, serta mengaitkan *Take Item List* dan *fee*. Setelah siap, formulir dipublikasikan (`Published`).
3. **Klaim Slot & Pengisian Formulir:** Responden membuka `/f/:formId` (atau `/take/:listId`), memilih/mereservasi item pada Take Item (opsional tergantung konfigurasi formulir), mengunggah dokumen, lalu mengirim formulir. Backend secara transaksional mengklaim Take Item, menaikkan `responseCount`, memperbarui progres `submission_targets`, dan memicu pembaruan *real-time* via SSE.
4. **Pemantauan Live Sheet & Approvement:** Owner, Partner, atau Client memantau hasil di `LiveSheetPage` atau `SharedLiveSheetPage`. Reviewer mengubah status kiriman (`pending`, `approved`, `revision`, `rejected`) disertai catatan. Jika berstatus `revision`, responden menerima notifikasi dan dapat mengirim ulang jawaban di `/submitted/:submissionId`.
5. **Rekapitulasi & Pembagian Pendapatan:** Owner memilih beberapa formulir ke dalam **Recap**, mengonfigurasi pembagian *fee* dan status pembayaran, membagikan rekap ke Partner (`recap_shares`), lalu memperbarui `earnings_ledger` serta mengekspor laporan PDF/Excel.

---

## 6. Business Logic Penting

- **Kuota Formulir (Bulanan pada Starter, Kumulatif pada Paket Berbayar):** Paket **Starter** memperoleh **3 kuota formulir gratis setiap bulan** (`forms_created_monthly` & `forms_quota_month_key` zona waktu `Asia/Jakarta`) yang otomatis ter-reset setiap pergantian bulan. Untuk paket berbayar (**Plus**, **Pro**, **Business**), batas jumlah formulir (`maxFormsTotal`) dihitung dari `forms_created_total`. Menghapus formulir tidak mengembalikan kuota, dan pemeriksaan dilakukan secara atomik menggunakan row lock (`SELECT ... FOR UPDATE`) di `checkAndIncrementFormQuota` (`src/db/billing.ts`).
- **Pembulatan/Sinkronisasi Paket Tidak Auto-Debit:** Semua paket berbayar tersedia dalam durasi 30, 90, atau 180 hari per transaksi (default `durationDays = 30`). Jika user membeli paket saat paket sebelumnya masih aktif, masa aktif ditambah dari `max(now, planExpiresAt)`, dan tier efektif mempertahankan peringkat tertinggi (`PLAN_TIER_RANK`: `starter < pic < creator < agency`) selama belum kedaluwarsa (`applyPaidTransactionIdempotent` di `src/db/billing.ts`).
- **Atomisitas Take Item & Kedaluwarsa Reservasi:** Reservasi sementara (`reserved` hingga `taken_until`) otomatis dibebaskan jika waktu sudah lewat ketika item dibaca/diakses atau diklaim ulang. Klaim permanen (`claimed`) diikat ke `submissionId`.
- **Snapshot Pertanyaan pada Submission:** Setiap pengiriman menyimpan `questionSnapshots` sehingga apabila pemilik mengubah judul pertanyaan formulir di versi berikutnya (`currentVersion`), riwayat jawaban lama tetap dapat terbaca sesuai konteks saat diisi.
- **Masking & Visibilitas Profil:** Pemilik akun mengatur visibilitas kontak, pembayaran, dan informasi lainnya secara independen (`private`, `team`, `public`). Relasi `team` mengecek koneksi aktif pada `team_connections`.
- **Pembaruan Status Submission Target:** Target pengiriman memiliki status `in_progress`, `completed`, `overdue`, `completed_late`, dan `cancelled`, serta mencatat jejak perubahan pada kolom JSONB `history`.

---

## 7. Sistem Monetisasi, Paket, Harga, dan Kuota

Seluruh definisi paket dan kuota bersumber langsung dari `src/config/plans.ts`:

| Parameter Paket / Kuota | **Starter** (`starter`) | **Plus** (`pic`) | **Pro** (`creator`) | **Business** (`agency`) |
| :--- | :--- | :--- | :--- | :--- |
| **Durasi Paket** | Gratis selamanya | 30 / 90 / 180 hari (tanpa auto-debit) | 30 / 90 / 180 hari (tanpa auto-debit) | 30 / 90 / 180 hari (tanpa auto-debit) |
| **Harga Promo Pengguna Baru (30 Hari)** | **Rp0** | **Rp7.500** | **Rp19.500** | **Rp39.000** |
| **Harga Normal (30 Hari)** | — | Rp17.500 | Rp37.500 | Rp87.500 |
| **Maks. Formulir (`maxFormsTotal`)** | **3 / bulan** (reset bulanan) | 10 | 65 | Unlimited (`null`) |
| **Maks. Respons per Formulir (`maxResponsesPerForm`)** | 50 | 350 | 1.000 | 100.000 |
| **Maks. Daftar Take Item (`maxTakeItemLists`)** | 1 | 5 | 20 | Unlimited (`null`) |
| **Maks. Item per Daftar (`maxItemsPerTakeList`)** | 50 | 150 | 500 | 5.000 |
| **Impor Spreadsheet Take Item (`allowTakeItemImport`)** | Tidak | Ya | Ya | Ya |
| **Maks. Batch per Grup (`maxBatchesPerGroup`)** | 0 | 3 | 10 | 50 |
| **Maks. Ukuran Upload File (`maxUploadSizeMB`)** | 2 MB | 5 MB | 10 MB | 25 MB |
| **Share Live Sheet (`allowLiveSheetShare`)** | Tidak | Ya | Ya | Ya |
| **Maks. Anggota Tim (`maxMembers`)** | 10 | 150 | 500 | Unlimited (`null`) |
| **Maks. Partner Tim (`maxPartners`)** | 0 | 5 | 50 | Unlimited (`null`) |
| **Maks. Rekap Tersimpan (`maxRecaps`)** | 0 | 5 | 10 | Unlimited (`null`) |
| **Maks. Formulir per Rekap (`maxFormsPerRecap`)** | 0 | 5 | 15 | 50 |
| **Watermark Ekspor PDF (`pdfWatermark` / `allowCustomPdfWatermark`)** | Watermark Forbuz | Watermark Forbuz | Custom Watermark & Logo PDF | **Tanpa watermark Forbuz** + Custom Watermark & Logo PDF |

> **Add-on Pay As You Go (Ketengan):** Tersedia tambahan kuota instan dan add-on 30 hari termasuk **Add-on PDF Custom Watermark** (`clean_pdf_30d`) untuk membuka fitur custom logo & teks watermark sendiri serta ekspor PDF tanpa footer Forbuz pada tier Starter dan Plus.

### Mekanisme Pembayaran QRIS (`server.ts` & `src/db/billing.ts`)
1. Endpoint `POST /api/billing/checkout` memvalidasi pilihan tier (`pic`, `creator`, `agency`), memastikan akun telah diamankan (`assertAccountSecuredDb`), dan memastikan bukan akun *Permanent Agency*.
2. Harga transaksi diambil di sisi server dari `getPlanDurationPrice(planTier, durationDays, isFirstTimeBuyer)` di `src/config/plans.ts`.
3. Server membuat transaksi QRIS ke gateway **Paymenku** (`POST {PAYMENKU_API_BASE}/transaction/create`, mencoba kanal `PAYMENKU_QRIS_CHANNEL` atau default `['qris3', 'qris']`, dengan auto-discovery ke `GET /payment-channels` jika gagal selain HTTP 401).
4. Data transaksi awal (`FBZ-{TIER}-{TS}-{HEX}`) disimpan di tabel `billing_transactions`.
5. Aktivasi paket dapat terjadi melalui dua jalur idempoten (`applyPaidTransactionIdempotent`):
   - **Webhook Paymenku** (`POST /api/billing/webhook` atau `POST /webhook/paymenku`) yang memverifikasi ulang status ke API Paymenku (`check-status` / `transaction`) sebelum mengaktifkan paket.
   - **Polling Status Klien** (`GET /api/billing/status/:id`) yang juga melakukan *active check* ke Paymenku bila status lokal masih `pending`.
