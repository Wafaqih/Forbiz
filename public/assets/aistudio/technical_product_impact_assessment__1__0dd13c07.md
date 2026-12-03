# Technical & Product Impact Assessment: Forbuz MVP Repositioning (v1.1 — Revised)

**Dokumen yang Ditinjau:** `Forbuz — MVP Repositioning & Implementation Plan (Versi: 1.1 — Revised)` (`Repositioning_forbuz_1.1_9167b36c.md`)  
**Tanggal Penilaian:** 2 Desember 2026  
**Metode Audit:** Verifikasi langsung terhadap skema database PostgreSQL/Drizzle (`src/db/schema.ts`), endpoint backend (`src/routes/appRoutes.ts`), logika bisnis (`src/db/*`), konfigurasi paket (`src/config/plans.ts`), dan layanan/halaman frontend (`src/services/*`, `src/features/*`).

---

## A. Kesimpulan Umum

**Keputusan: Setuju — Siap Masuk Implementasi (dengan 3 Catatan Teknis Minor)**

### Ringkasan Eksekutif
Dokumen **v1.1 — Revised** telah mengakomodasi seluruh temuan krusial dari penilaian teknis sebelumnya secara tepat dan realistis:
- Arah positioning sebagai **Work & Campaign Operations Platform** dengan fokus utama tetap pada buzzer/agensi namun terbuka untuk segmen kolaboratif lain selaras dengan arsitektur generik aplikasi saat ini.
- Prinsip *zero database migration* dan proteksi terhadap kompatibilitas data lama (`forbiz_session_token`, path Cloudinary `forbiz/forms/...`, nama tabel/kolom, perhitungan `earnings_ledger`, `recaps`, dan `live_sheet_shares`) sudah tepat.
- Pemisahan konteks peran **Owner vs. Pelaksana** di Dashboard, filter `approvementEnabled = true` untuk status review, pemindahan akses `Detail Pendapatan` (`subscribeUserEarningsSummary` & modal `earningsDetailOpen`) ke `RecapPage.tsx` sebelum mengganti banner Dashboard, perbaikan `formBrief.ts`, penyesuaian opsionalitas `Payment`/`Social` pada onboarding, dan pembatasan klaim *Take Item* (`takenUntil = null`) serta *Field Survey* sudah akurat terhadap kondisi kode aktual.

Sebelum tim engineering mengeksekusi **Phase 1–3**, terdapat **3 penyesuaian teknis minor** pada spesifikasi implementasi `v1.1` agar tidak menimbulkan bug di runtime atau kebocoran kuota:
1. **Mekanisme pembuatan form dari System Preset (MVP-05.A):** Di codebase aktual, `POST /api/forms` hanya membuat draf kosong dan `POST /api/forms/:formId/questions` hanya membuat kerangka pertanyaan kosong (isi pertanyaan disimpan via `PUT /api/forms/:formId/questions/:questionId`, sedangkan metadata dan setting approval via `PATCH /metadata` & `PATCH /approvement`). Mengorkestrasi pembuatan preset lewat banyak request terpisah dari frontend berisiko menghasilkan form setengah jadi sementara kuota `forms_created_total` sudah terpakai.
2. **Batas `maxQuestionsPerForm: 8` pada paket `Starter`:** Desain 5 template awal wajib dibatasi maksimal `<= 8` item total (termasuk *display block* seperti `read_only_text`/`content_block`) agar pengguna gratis tetap dapat menggunakan sekaligus mengedit template.
3. **Detail agregasi & SSE pada Dashboard (`GET /api/dashboard/performance-summary`):** Query agregasi perlu mengecualikan form arsip (`isArchived = false`) secara default, memisahkan target sisi Owner vs. Pelaksana bila progres `submission_targets` ditampilkan, dan mengirim invalidasi SSE ke **kedua aktor** (`formOwnerId` dan `submission.userId`) pada setiap mutasi submission.

---

## B. Verifikasi Kesesuaian v1.1 terhadap Codebase Aktual

### 1. Poin v1.1 yang Sudah Sepenuhnya Akurat & Terverifikasi
| Area di Dokumen v1.1 | Verifikasi pada Source Code | Status |
|---|---|---|
| **Navigasi 6 Menu Tetap** (Bagian 3) | `src/layouts/AppLayout.tsx` sudah memiliki 6 rute utama (`Dashboard`, `Formulir Saya`, `Item`, `Formulir Diisi`, `Rekap & Payment`, `Akun`). | **Valid** |
| **Pemisahan Owner vs. Pelaksana & Filter `approvementEnabled`** (MVP-01) | `src/db/schema.ts` memiliki `submissions.formOwnerId`, `submissions.userId`, dan `submissions.approvalStatus` (default `'pending'`). Filter `approvementEnabled = true` mencegah form non-approval terbaca pending. | **Valid** |
| **Kebutuhan Endpoint Agregasi Dashboard** (MVP-01.D) | `DashboardPage.tsx` saat ini hanya menarik `forms/mine` (tanpa breakdown approval) dan `submissions/mine?limit=5` (5 terbaru sebagai responden). Payload eksisting memang tidak memadai. | **Valid** |
| **Migrasi UI `Detail Pendapatan` ke `RecapPage.tsx`** (Bagian 5) | `subscribeUserEarningsSummary` (`/api/earnings/summary`) dan modal `earningsDetailOpen` saat ini **hanya** ada di `DashboardPage.tsx`. `RecapPage.tsx` belum menampilkannya. | **Valid** |
| **Perbaikan `src/utils/formBrief.ts`** (MVP-03) | Baris 40–43 dan 64 di `src/utils/formBrief.ts` saat ini selalu mencetak `*Fee:* -` bila `fee <= 0`. Kondisional `fee > 0` sangat tepat. | **Valid** |
| **Batasan Input & Demote `Field Survey`** (MVP-03 & MVP-05.C) | `src/types/form.ts` dan `ComponentPickerModal.tsx` hanya mendukung `short_text`, `long_text`, `choice`, `upload_file`, `choice_team`, `social_media`, dan blok tampilan; belum ada `date`, `number`, `rating`, atau `GPS`. | **Valid** |
| **Batasan `Take Item` tanpa Timer Otomatis** (MVP-04) | `takeItemService.ts` dan `takeItemsAndRecaps.ts` me-hardcode `reservationDurationMinutes = 0` (`takenUntil = null`). | **Valid** |
| **Onboarding `Account Completeness`** (Bagian 6) | `DashboardPage.tsx` saat ini mewajibkan langkah `payment` dan `social` (`socialAccounts.length > 0`) untuk skor 100%. | **Valid** |
| **Batasan Paket `Starter`** (Bagian 7) | `src/config/plans.ts` mengonfirmasi `maxFormsTotal: 2`, `maxQuestionsPerForm: 8`, `maxResponsesPerForm: 25`, `allowLiveSheetShare: false`, `maxPartners: 0`. | **Valid** |

### 2. Tiga Catatan Teknis Tambahan untuk Penyempurnaan Implementasi

#### Catatan 1 — Arsitektur Instansiasi System Preset Templates (MVP-05.A)
- **Temuan pada Codebase (`src/routes/appRoutes.ts` & `src/services/formBuilderService.ts`):**
  - `POST /api/forms` hanya memanggil `createDraftFormDb` yang mengisi judul default `'Formulir Tanpa Judul'` dan `approvementEnabled: false`.
  - `POST /api/forms/:formId/questions` (`addFormQuestion`) hanya membuat baris pertanyaan kosong (`type`, `order`, `uploadMaxSizeMB`). Detail isi (`title`, `description`, `required`, `choiceSettings`, `uploadSettings`, `socialMediaSettings`) baru tersimpan saat memanggil `PUT /api/forms/:formId/questions/:questionId`, sedangkan deskripsi form dan status approvement membutuhkan `PATCH /api/forms/:formId/metadata` dan `PATCH /api/forms/:formId/approvement`.
  - Selain itu, kuota `forms_created_total` pada `src/db/billing.ts` saat ini dipanggil terpisah dari frontend (`checkAndIncrementFormQuotaOnServer`) sebelum membuat form, bukan di dalam transaksi pembuatan form di backend.
- **Risiko jika hanya merangkai API lama di frontend:**
  1. Membuat 1 form template ber-5 pertanyaan membutuhkan **13+ request HTTP berurutan**. Jika koneksi terputus di tengah proses, form terbentuk tidak lengkap namun kuota `forms_created_total` sudah terpotong.
  2. Apabila backend harus memvalidasi pengaturan template tanpa mempercayai input client (sesuai MVP-05.A), definisi preset tidak cukup hanya berada di komponen UI—backend tidak akan mengetahui konfigurasi preset yang sah jika client mengirim payload mentah melalui banyak `PATCH`/`PUT`.
- **Rekomendasi Teknis:**
  - Definisikan katalog preset pada satu modul bersama (mis. `src/config/formPresets.ts`) yang dapat diimpor oleh **frontend** (untuk tampilan katalog & preview tanpa menyentuh DB) dan **backend**.
  - Sediakan **1 endpoint transaksi atomik**: `POST /api/form-templates/presets/:presetKey/use` (meniru pola `createFormFromTemplateDb` di `src/db/formsAndSubmissions.ts:3593` yang memasukkan `forms` + seluruh `formQuestions` sekaligus dalam `db.transaction`, sekaligus menegakkan `responseLimit` dan batas paket di sisi server). Pendekatan ini tetap **tanpa migrasi database** dan jauh lebih aman serta andal daripada 13 request terpisah.

#### Catatan 2 — Kesesuaian Jumlah Pertanyaan Template dengan Kuota `Starter`
- **Temuan:** Paket `Starter` memiliki batas `maxQuestionsPerForm: 8` (`src/config/plans.ts`), ditambah batas `maxResponsesPerForm: 25` dan `maxItemsPerTakeList: 30`.
- **Rekomendasi Teknis:**
  - Pastikan masing-masing dari 5 preset awal memiliki total **5–7 item maksimal** (termasuk `read_only_text` atau `separator` jika digunakan), sehingga pengguna paket `Starter` masih punya ruang untuk menambahkan 1–3 pertanyaan kustom setelah memilih template.
  - Pada preview template, tampilkan informasi konfigurasi yang ikut aktif (misal: *"Review & Approval aktif secara default"* atau *"Tidak memakai Fee"*) agar pengguna langsung memahami perilaku formulirnya.

#### Catatan 3 — Ketegasan Query & Invalidasi SSE untuk Dashboard (`GET /api/dashboard/performance-summary`)
- **Temuan:**
  1. **Filter Form Arsip (`isArchived`):** `forms.isArchived` digunakan untuk memindahkan form lama/selesai ke arsip. Ringkasan kinerja dashboard sebaiknya memfilter `forms.isArchived = false` secara default (dengan opsi/catatan di UI) agar angka menunggu pemeriksaan atau tingkat penyelesaian tidak terdistorsi oleh arsip proyek lama.
  2. **Konteks Target Kuantitas (`submission_targets`):** Saat ini `DashboardPage.tsx` hanya memanggil `subscribeMySubmissionTargets` (target milik user sebagai responden). Jika ringkasan target kuantitas juga ingin ditampilkan di konteks Owner (*Pekerjaan yang Dikelola*), endpoint baru harus mengagregasi `submission_targets` berdasarkan `formOwnerId = uid` secara terpisah dari `userId = uid`.
  3. **Invalidasi SSE Dua Arah:** Handler `POST /api/submissions`, `PUT /api/submissions/:id`, `PATCH /api/submissions/:id/review`, dan `DELETE /api/submissions/:id` di `src/routes/appRoutes.ts` wajib mem-broadcast invalidasi topik SSE ke **Owner form (`formOwnerId`)** sekaligus **Pengisi form (`submission.userId`)**, agar kedua pihak melihat pembaruan angka Ringkasan Kinerja secara real-time.

---

## C. Tabel Dampak Implementasi (Final untuk Eksekusi v1.1)

| Area | Kondisi Saat Ini | Perubahan yang Dibutuhkan | Dampak Teknis | Kompleksitas |
|---|---|---|---|---|
| **Recap & Akses `Detail Pendapatan`** (`RecapPage.tsx`, `DashboardPage.tsx`) | `subscribeUserEarningsSummary` (`/api/earnings/summary`) dan modal `earningsDetailOpen` hanya berada di `DashboardPage.tsx`. | Memindahkan komponen & modal `Pendapatan Saya (earnings_ledger)` ke `RecapPage.tsx` lebih dulu sebelum menghapus `.revenue-banner`. | Nol perubahan logika kalkulasi `earnings_ledger`, `recaps`, dan `recap_shares`. | **Kecil** |
| **Form Brief & Account Onboarding** (`formBrief.ts`, `DashboardPage.tsx`, `AccountPage.tsx`) | `formBrief.ts` selalu mencetak `*Fee:* -`; kelengkapan akun di Dashboard mewajibkan `Payment` dan `Social Accounts`. | Menyembunyikan baris `*Fee:*` jika `fee <= 0`; memisahkan `Payment` & `Media Sosial` sebagai langkah opsional/rekomendasi. | Perubahan logika kondisional frontend; fitur payment & medsos tetap utuh. | **Kecil** |
| **Terminologi & Copywriting Lintas Modul** (`Auth`, `FormBuilder`, `MyForms`, `TakeItems`, `LiveSheet`, `SubmittedForms`) | Beberapa copy masih berorientasi buzzer/agensi; komponen `social_media` tampil sejajar tanpa pengelompokan konteks kampanye. | Memperbarui label (`Review & Approval`, `Ambil Pekerjaan / Item`), deskripsi, empty state, dan memberi label khusus pada `social_media`. | UI/UX only; API, DB, `forbiz_session_token`, dan path Cloudinary tidak diubah. | **Kecil** |
| **Dashboard `Ringkasan Kinerja`** (`DashboardPage.tsx`, `dashboardService.ts`, `appRoutes.ts`, `formsAndSubmissions.ts`) | Banner utama masih fokus pendapatan; payload `forms/mine` dan `submissions/mine?limit=5` tidak memuat status approval menyeluruh. | Membuat `GET /api/dashboard/performance-summary` (Owner vs. Pelaksana, filter `approvementEnabled`, `isArchived = false`), SSE dua arah, dan UI Ringkasan Kinerja. | Penambahan 1 endpoint read-only SQL agregasi + hook SSE baru; tanpa migrasi DB. | **Sedang** |
| **System Preset Templates** (`src/config/formPresets.ts`, `MyFormsPage.tsx`, `appRoutes.ts`) | `form_templates` privat per `ownerId`; pembuatan form via API builder terpecah menjadi banyak request. | Membuat katalog preset statis bersama + UI preview (tanpa potong kuota) + 1 endpoint transaksi atomik `POST /api/form-templates/presets/:key/use` (≤ 7 pertanyaan/preset). | Tanpa perubahan tabel DB; menjamin atomisitas form + pertanyaan + validasi kuota server. | **Sedang** |
| **Konfigurasi Paket `Starter`** (`src/config/plans.ts`) | `maxFormsTotal: 2`, `maxQuestionsPerForm: 8`, `maxResponsesPerForm: 25`, `allowLiveSheetShare: false`, `maxPartners: 0`. | Keputusan produk sebelum Phase 4 (validasi pengguna baru) terkait apakah kuota percobaan/kolaborasi dasar perlu disesuaikan. | Perubahan konstanta konfigurasi/aturan bisnis; tanpa migrasi skema. | **Kecil (Teknis) / Strategis (Produk)** |

---

## D. Daftar Perubahan Berdasarkan Kategori

### 1. UI/UX Only
- Pembaruan teks positioning produk dan contoh penggunaan lintas industri di `AuthPage.tsx`, `DashboardPage.tsx`, `MyFormsPage.tsx`, `FormBuilderPage.tsx`, `TakeItemsPage.tsx`, `TakeItemEditorPage.tsx`, `LiveSheetPage.tsx`, `SubmittedFormsPage.tsx`, dan `AccountPage.tsx`.
- Transisi istilah bertahap: menampilkan `Review & Approval` (dengan konteks sekunder `Approvement` bila diperlukan agar pengguna lama tidak bingung) dan menempatkan `social_media` di `ComponentPickerModal.tsx` sebagai komponen opsional khusus kampanye.
- Penataan kartu **Ringkasan Kinerja** di Dashboard dengan pemisahan tab/bagian **Pekerjaan yang Dikelola** vs. **Pekerjaan yang Dikerjakan**, plus tautan sekunder ke **Pendapatan Saya**.

### 2. Frontend Logic
- Memindahkan `subscribeUserEarningsSummary` dan modal `earningsDetailOpen` dari `DashboardPage.tsx` ke `RecapPage.tsx` (bagian *Pendapatan Saya*).
- Mengubah kalkulasi *Account Completeness* di `DashboardPage.tsx` agar hanya mewajibkan data akun dasar, sementara `Info Payment` dan `Media Sosial` berstatus opsional/rekomendasi.
- Memperbarui `extractFormBriefData` di `src/utils/formBrief.ts` agar tidak mencetak baris `*Fee:*` ketika `fee <= 0`.
- Mengintegrasikan langganan real-time baru di `src/services/dashboardService.ts` untuk `GET /api/dashboard/performance-summary`.
- Menambahkan antarmuka katalog & modal preview untuk 5 **System Preset Templates** di `MyFormsPage.tsx` (preview tidak memicu kuota).

### 3. Backend / API
- Menambahkan `GET /api/dashboard/performance-summary` di `src/routes/appRoutes.ts` (beserta query agregasi di `src/db/formsAndSubmissions.ts`):
  - Mengembalikan ringkasan terpisah untuk `managed` (Owner: `submissions.formOwnerId = uid`) dan `assigned` (Pelaksana: `submissions.userId = uid`), dengan `COUNT(DISTINCT s.id)` dan filter default `forms.isArchived = false`.
  - Menghitung `pending` dan `revision` hanya ketika `forms.approvementEnabled = true`, menghitung `completed` dari `approved` (jika approval aktif) + submission final (jika approval nonaktif), dan memisahkan `rejected`.
  - Jika menampilkan target kuantitas, mengembalikan agregasi `submission_targets` terpisah antara Owner vs. Pelaksana.
- Memperbarui `broadcastTopics` pada endpoint mutasi submission & target agar mengirim invalidasi SSE ke `formOwnerId` dan `userId` terkait.
- *(Direkomendasikan)* Menambahkan `POST /api/form-templates/presets/:presetKey/use` yang memvalidasi `presetKey` dari konfigurasi server-side (`src/config/formPresets.ts`), menegakkan batas paket secara atomik, dan menyisipkan `forms` + `form_questions` dalam satu transaksi DB.

### 4. Database / Schema
- **Nol perubahan skema / nol migrasi database.** Seluruh indeks yang dibutuhkan (`submissions_owner_idx`, `submissions_user_idx`, `submissions_form_approval_idx`, `submission_targets_user_idx`) sudah tersedia di `src/db/schema.ts`.

### 5. Infrastruktur / Arsitektur
- **Nol perubahan infrastruktur.** Tetap menggunakan Express (`server.ts`), React SPA, PostgreSQL/Drizzle ORM, Firebase Auth (Google Sign-In), dan SSE `realtimeHub`.
- Residu teknis internal (`forbiz_session_token`, path Cloudinary `forbiz/forms/...`, nama tabel/kolom, route `/take-items`) dipertahankan demi kompatibilitas penuh.

---

## E. Daftar Risiko, Potensi Regresi, dan Mitigasi

| Risiko / Potensi Regresi | Dampak | Mitigasi |
|---|---|---|
| **Pembuatan form preset non-atomik memakan kuota saat gagal** | Jika frontend memanggil `consume-form-quota` lalu gagal di tengah 13 request `POST/PUT`, kuota `Starter` habis untuk form rusak. | Gunakan 1 endpoint transaksi atomik `POST /api/form-templates/presets/:key/use` sehingga kuota & form tersimpan secara *all-or-nothing*. |
| **Form berarsip atau non-approval mendistorsi metrik Dashboard** | Angka "Menunggu Pemeriksaan" membengkak atau proyek arsip tahun lalu ikut muncul di kinerja aktif. | Wajib terapkan `forms.approvementEnabled = true` untuk status review dan `forms.isArchived = false` untuk metrik pekerjaan aktif. |
| **Pengguna lama kehilangan histori `earnings_ledger`** | Saldo dari rekap aktif maupun rekap yang sudah dihapus tidak lagi dapat dilihat user buzzer/agensi. | Eksekusi migrasi komponen `Detail Pendapatan` ke `RecapPage.tsx` pada **Phase 1**, sebelum `.revenue-banner` dihapus pada **Phase 2**. |
| **Template melebihi batas `Starter` (`maxQuestionsPerForm: 8`)** | Pengguna gratis gagal menambah/menyesuaikan pertanyaan setelah memakai preset. | Batasi setiap preset MVP maksimal 5–7 pertanyaan/display block dan verifikasi total item terhadap `plans.ts`. |
| **Kuota `Starter` menghambat validasi Phase 4** | Pengguna baru dari segmen EO/Creative hanya bisa membuat 2 form kumulatif dan tidak bisa menguji Share Live Sheet / Partner. | Putuskan penyesuaian kuota uji coba atau mekanisme *trial allowance* sebelum memulai Phase 4. |
| **Regresi pengalaman pengguna buzzer/agensi lama** | Pengguna utama merasa fitur inti berubah perilaku atau sulit ditemukan. | Pertahankan seluruh rute, fitur `social_media`, `Recap & Payment`, struktur `Approvement`, dan lakukan regression test khusus alur buzzer di Phase 4. |

---

## F. Rekomendasi Tahapan Implementasi

Eksekusi mengikuti urutan di dokumen `v1.1` yang sudah terstruktur dari paling aman hingga paling kompleks:
1. **Phase 1 — Proteksi Fitur Lama & Repositioning UI (P0):**
   - Pindahkan `subscribeUserEarningsSummary` + modal `Detail Pendapatan` ke `RecapPage.tsx` dan verifikasi data `earnings_ledger` tampil identik.
   - Perbaiki `src/utils/formBrief.ts` (sembunyikan `*Fee:*` bila `<= 0`).
   - Jadikan `Payment` dan `Media Sosial` opsional pada kalkulasi kelengkapan akun di `DashboardPage.tsx`.
   - Perbarui copywriting, empty state, dan terminologi lintas halaman tanpa mengubah behavior bisnis inti.
2. **Phase 2 — Dashboard Ringkasan Kinerja (P0):**
   - Implementasikan `GET /api/dashboard/performance-summary` beserta filter `isArchived = false`, `approvementEnabled`, pemisahan Owner vs. Pelaksana, dan SSE invalidation dua arah.
   - Ganti `.revenue-banner` di `DashboardPage.tsx` dengan kartu **Ringkasan Kinerja** dan tautan sekunder menuju `Recap & Pendapatan Saya`.
3. **Phase 3 — System Preset Templates (P1):**
   - Buat `src/config/formPresets.ts` berisi 5 template awal (*Campaign Management*, *General Work Report*, *Content Production*, *Data Collection*, *Event Operations*) dengan total item `<= 7` per template.
   - Tambahkan UI katalog + preview (tanpa konsumsi kuota) di `MyFormsPage.tsx` dan hubungkan ke endpoint transaksi atomik `POST /api/form-templates/presets/:presetKey/use`.
   - Uji *end-to-end* pembuatan form, pengisian, Live Sheet, review, hingga rekapitulasi.
4. **Phase 4 — Validasi Produk & Evaluasi Paket `Starter`:**
   - Lakukan uji regresi pada pengguna buzzer/agensi lama sekaligus uji adopsi pada segmen Event Organizer, Creative/Content Production, dan Data Collection.

---

## G. Estimasi Kompleksitas Relatif

**Kompleksitas Keseluruhan MVP Repositioning (v1.1): SEDANG**

| Stream Pekerjaan | Kompleksitas | Alasan Teknis |
|---|---|---|
| **Phase 1 (Migrasi UI Pendapatan, Form Brief, Onboarding, Copywriting)** | **Kecil** | Terlokalisasi pada komponen presentasi React (`DashboardPage.tsx`, `RecapPage.tsx`, halaman fitur) dan utilitas string `formBrief.ts` tanpa perubahan endpoint atau skema DB. |
| **Phase 2 (Backend Agregasi + SSE + Dashboard Ringkasan Kinerja)** | **Sedang** | Membutuhkan pembuatan query agregasi SQL baru pada `submissions`, `forms`, dan `submission_targets` dengan penanganan edge-case peran ganda, `approvementEnabled`, arsip, dan broadcast SSE dua arah. |
| **Phase 3 (System Preset Catalog + Preview + Instansiasi Atomik)** | **Sedang** | Membutuhkan penyusunan konfigurasi 5 template yang kompatibel dengan keterbatasan tipe field & batas `maxQuestionsPerForm: 8`, UI preview di `MyFormsPage.tsx`, serta 1 endpoint transaksi atomik agar bebas risiko kuota bocor. |
| **Database & Infrastruktur** | **Nol / Tidak Ada** | Tidak memerlukan migrasi tabel PostgreSQL, perubahan auth, ataupun modifikasi deployment. |
