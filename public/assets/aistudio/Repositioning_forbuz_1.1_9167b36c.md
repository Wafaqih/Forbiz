# Forbuz — MVP Repositioning & Implementation Plan
**Versi:** 1.1 — Revised  
**Tanggal:** 2 Desember 2026  
**Status:** Dokumen revisi sebelum implementasi  
**Acuan:** Repositioning Forbuz v1.0 dan Technical & Product Impact Assessment tanggal 2 Desember 2026.

---

## 1. Ringkasan Eksekutif

### 1.1 Arah Produk

Forbuz akan diposisikan sebagai:

**Work & Campaign Operations Platform**

Platform untuk membantu individu, tim, dan agensi mengelola pekerjaan kolaboratif melalui proses:

1. Mengumpulkan data dan hasil pekerjaan.
2. Membagikan atau mengalokasikan pekerjaan.
3. Memantau progres dan hasil pekerjaan.
4. Melakukan pemeriksaan dan persetujuan.
5. Menyusun rekapitulasi pekerjaan dan keuangan.

**Tagline:** Work Smarter, Manage Better.

Forbuz tetap mempertahankan buzzer, influencer, dan digital campaign agency sebagai target pasar utama. Namun, identitas dan pengalaman produknya tidak boleh membatasi penggunaan pada industri tersebut.

### 1.2 Prinsip Repositioning

- Memperluas konteks penggunaan tanpa membangun ulang sistem.
- Mempertahankan fitur dan alur bisnis yang sudah berjalan.
- Menggunakan terminologi yang lebih universal.
- Menjadikan informasi keuangan sebagai bagian khusus, bukan identitas utama dashboard.
- Mengutamakan perubahan UI/UX dan integrasi yang diperlukan.
- Tidak melakukan migrasi database apabila tidak benar-benar dibutuhkan.
- Tidak memasarkan kemampuan yang belum tersedia di aplikasi.

### 1.3 Keputusan Teknis Utama

Berdasarkan audit codebase:

| Area | Keputusan |
|---|---|
| Database | Tidak memerlukan perubahan skema untuk MVP |
| Infrastruktur | Tidak memerlukan perubahan |
| Dashboard | Memerlukan endpoint agregasi backend baru |
| Pendapatan | Akses detail harus dipindahkan sebelum banner lama dihapus |
| Template | Menggunakan System Preset Catalog statis di frontend |
| Form Builder | Menggunakan tipe input yang sudah tersedia |
| Take Item | Tidak mengklaim timed reservation otomatis |
| Paket Starter | Perlu keputusan produk sebelum validasi pengguna baru |

---

## 2. Target Pasar dan Batas Positioning

### 2.1 Target Utama

**Buzzer, Influencer, dan Digital Campaign Agency**

Contoh penggunaan:
- Mengelola kampanye dan daftar pekerjaan.
- Membagikan tugas kepada anggota atau partner.
- Mengumpulkan bukti pekerjaan.
- Memeriksa hasil pekerjaan.
- Memantau target dan progres.
- Menghitung rekap pekerjaan dan pendapatan.

### 2.2 Target Sekunder

**Event Organizer**
- Pendataan kru dan relawan.
- Pembagian pekerjaan.
- Pengumpulan laporan dan bukti.
- Pemeriksaan hasil kegiatan.
- Rekap pekerjaan.

**Creative Agency dan Content Production**
- Pengumpulan brief.
- Pengumpulan draft dan hasil produksi.
- Review dan revisi.
- Persetujuan hasil pekerjaan.
- Rekap proyek.

**Data Collection dan General Work Operations**
- Pengumpulan data lapangan.
- Laporan aktivitas.
- Dokumentasi foto atau file.
- Pemantauan hasil pengumpulan.

Catatan: penggunaan untuk Field Survey masih terbatas karena tipe input tanggal, angka, dan lokasi GPS belum tersedia.

### 2.3 Batas Positioning

Forbuz tidak diposisikan sebagai:
- ERP.
- HRIS atau sistem payroll.
- LMS.
- Accounting software.
- CRM lengkap.
- Full Project Management Software dengan Kanban, Gantt, task dependency, dan time tracking.

Fokus Forbuz adalah pengelolaan pekerjaan kolaboratif dari pengumpulan hingga rekapitulasi.

---

## 3. Struktur Fitur Produk

Fitur inti yang sudah tersedia tetap menjadi fondasi produk.

| Modul | Fungsi Universal |
|---|---|
| Dashboard | Melihat ringkasan kinerja dan aktivitas |
| Form Builder | Membuat formulir untuk mengumpulkan data atau hasil pekerjaan |
| Take Item | Mengalokasikan atau mengambil item pekerjaan |
| Live Sheet | Memantau hasil yang masuk secara real-time |
| Review & Approval | Memeriksa, menyetujui, atau meminta revisi |
| Recap | Menyusun rekapitulasi pekerjaan |
| Earnings & Payment | Melihat informasi pendapatan dan pembayaran |
| Team / Partner | Mendukung kolaborasi antar pengguna |

Tidak perlu membangun ulang navigasi utama. Audit menunjukkan aplikasi saat ini sudah memiliki enam menu utama: Dashboard, Formulir Saya, Item, Formulir Diisi, Rekap & Payment, dan Akun.

Penyesuaian label dapat dilakukan bertahap tanpa mengubah struktur navigasi secara besar-besaran.

---

## 4. Spesifikasi MVP Repositioning

### MVP-01 — Universal Performance Dashboard
**Prioritas: P0**

Mengganti dominasi banner pendapatan dengan ringkasan kinerja yang relevan untuk berbagai jenis pekerjaan.

#### A. Struktur Dashboard

Dashboard harus menjawab pertanyaan:

**"Bagaimana perkembangan pekerjaan saya?"**

Bukan hanya:

"Berapa pendapatan saya?"

Dashboard terdiri dari:

1. Ringkasan kinerja.
2. Aktivitas terbaru.
3. Akses cepat ke fitur utama.
4. Informasi target dan progres apabila tersedia.
5. Akses sekunder menuju rekap pendapatan.

#### B. Pemisahan Konteks Peran

Dashboard harus membedakan dua konteks pekerjaan:

**1. Pekerjaan yang Dikelola**

Untuk pengguna sebagai Owner atau Koordinator.

Menampilkan:
- Total submission yang diterima.
- Pekerjaan selesai atau disetujui.
- Menunggu pemeriksaan.
- Membutuhkan revisi.
- Tingkat penyelesaian.

**2. Pekerjaan yang Dikerjakan**

Untuk pengguna sebagai Pelaksana atau Responden.

Menampilkan:
- Total pekerjaan atau submission yang dikirim.
- Pekerjaan yang selesai.
- Pekerjaan yang menunggu pemeriksaan.
- Pekerjaan yang membutuhkan revisi.
- Tingkat penyelesaian.

Kedua konteks tidak boleh digabung menjadi satu angka karena satu pengguna dapat berperan sebagai pengelola sekaligus pelaksana.

#### C. Definisi Metrik

Definisi harus konsisten dengan kondisi database:

- **Selesai:** submission yang disetujui apabila approval aktif, atau seluruh submission yang berhasil terkumpul apabila approval tidak aktif.
- **Menunggu Pemeriksaan:** hanya submission dengan status pending pada formulir yang mengaktifkan approval.
- **Membutuhkan Revisi:** hanya submission dengan status revision pada formulir yang mengaktifkan approval.
- **Ditolak:** tetap ditampilkan sebagai status terpisah, bukan digabung ke revisi atau selesai.
- **Tingkat Penyelesaian:** rasio pekerjaan selesai terhadap total pekerjaan pada konteks yang sedang dilihat.

Apabila menampilkan progres target kuantitas, tampilkan sebagai metrik terpisah:

`Total Kuantitas Selesai / Total Target Kuantitas`

Jangan menyamakan persentase penyelesaian submission dengan persentase pemenuhan target.

#### D. Persyaratan Teknis

Payload frontend saat ini belum cukup untuk menghitung seluruh metrik secara akurat.

Implementasi membutuhkan:

- Endpoint baru `GET /api/dashboard/performance-summary`.
- Agregasi SQL langsung di PostgreSQL.
- Pemisahan data Owner dan Pelaksana.
- Penggunaan `COUNT(DISTINCT s.id)` untuk menghindari penghitungan ganda.
- Filter `approvementEnabled = true` ketika menghitung pending, revision, dan approved.
- Integrasi invalidasi SSE ketika submission atau target berubah.

Jangan menghitung metrik hanya dari lima submission terbaru yang saat ini digunakan Dashboard.

---

### MVP-02 — Universal Terminology & Product Copy
**Prioritas: P0**

Mengubah bahasa produk agar tidak terlalu eksklusif untuk buzzer.

Contoh penyesuaian:

| Istilah / Konteks Lama | Arah Istilah Baru |
|---|---|
| Kampanye buzzer | Kampanye atau pekerjaan |
| Talent | Anggota / Pelaksana |
| Fee | Fee / Imbalan (sesuai konteks) |
| Approvement | Review & Approval |
| Take Item | Ambil Pekerjaan / Item |
| Formulir Buzzer | Formulir Pekerjaan |
| Bukti posting | Bukti pekerjaan / hasil |
| Media Sosial | Media Sosial (opsional) |

Ketentuan:

- Jangan mengubah semua istilah teknis secara agresif.
- Istilah lama yang masih dikenal pengguna dapat dipertahankan sebagai keterangan sekunder selama masa transisi.
- Jangan mengubah API key, nama tabel, nama kolom, localStorage key, atau path aset hanya karena perubahan terminologi.
- Pertahankan istilah teknis internal apabila perubahan tidak memberi manfaat fungsional.

Perubahan copywriting dilakukan pada halaman yang relevan, termasuk Auth, Dashboard, Form Builder, My Forms, Take Items, Live Sheet, Submitted Forms, dan Account.

---

### MVP-03 — Universal Form Builder
**Prioritas: P0**

Form Builder harus dipahami sebagai alat untuk mengumpulkan informasi, laporan, bukti, dan hasil pekerjaan.

Contoh penggunaan:
- Formulir pendaftaran.
- Laporan pekerjaan.
- Pengumpulan bukti kampanye.
- Brief produksi konten.
- Laporan kegiatan.
- Pendataan peserta atau anggota.

#### Ketentuan Implementasi

- Pertahankan mekanisme Form Builder yang sudah ada.
- Pertahankan validasi, penyimpanan, submission, dan approval.
- Kelompokkan komponen khusus media sosial sebagai komponen opsional untuk kampanye.
- Jangan menghapus `social_media` karena masih dibutuhkan pengguna buzzer.
- Informasi Fee tidak harus ditampilkan pada setiap jenis pekerjaan.

#### Perbaikan Form Brief

Pada `src/utils/formBrief.ts`:
- Baris Fee hanya ditampilkan apabila nilai fee lebih besar dari nol.
- Jangan menghasilkan teks `Fee: -` untuk pekerjaan tanpa pembayaran.

#### Batasan Tipe Input MVP

Gunakan tipe input yang sudah tersedia:
- `short_text`
- `long_text`
- `choice`
- `upload_file`
- `choice_team`
- `social_media`
- Display blocks yang sudah tersedia.

Tipe input berikut belum masuk cakupan MVP:
- Date / Time.
- Number.
- Rating / Scale.
- Location / GPS.
- Section / Group sebagai tipe input baru.

Jangan membuat template yang seolah-olah membutuhkan kemampuan tersebut apabila belum tersedia.

---

### MVP-04 — Take Item & Work Allocation
**Prioritas: P1**

Mempertahankan Take Item sebagai mekanisme alokasi pekerjaan.

Contoh penggunaan:
- Anggota mengambil pekerjaan yang tersedia.
- Koordinator membagikan item pekerjaan.
- Tim mengelola daftar pekerjaan yang harus diselesaikan.
- Pelaksana mengirimkan hasil melalui formulir terkait.

#### Ketentuan

- Pertahankan mekanisme klaim yang sudah berjalan.
- Pertahankan validasi dan mekanisme atomic claim.
- Gunakan terminologi yang lebih universal.
- Jangan mengubah perilaku bisnis inti tanpa pengujian regresi.

#### Batasan Penting

Implementasi saat ini menggunakan `reservationDurationMinutes = 0` dan `takenUntil = null`.

Artinya, status reserved belum memiliki mekanisme kedaluwarsa otomatis.

Karena itu:
- Jangan memasarkan Take Item sebagai sistem reservasi dengan timer otomatis.
- Jangan menjanjikan item akan dilepas otomatis setelah waktu tertentu.
- Pengembangan timer reservasi masuk Post-MVP.

---

### MVP-05 — System Preset Templates
**Prioritas: P1**

Menambahkan katalog template bawaan agar pengguna dapat memahami cara menggunakan Forbuz untuk berbagai kebutuhan.

#### A. Pendekatan Teknis

Gunakan **System Preset Catalog statis di frontend**, bukan sistem template global baru di database.

Alasannya:
- `form_templates` saat ini bersifat privat berdasarkan `ownerId`.
- Belum ada mekanisme system template lintas akun.
- Kebutuhan MVP dapat dipenuhi menggunakan katalog preset di kode aplikasi.
- Tidak perlu menambah tabel atau melakukan migrasi database.

Alur:

`Pilih Template → Preview → Gunakan Template → Buat Form Baru`

Pembuatan form tetap menggunakan mekanisme API yang sudah ada, termasuk:
- `POST /api/forms`
- `POST /api/forms/:formId/questions`

Backend tetap harus memvalidasi payload, otorisasi, dan batas paket. Jangan mempercayai pengaturan yang dikirim client tanpa validasi.

#### B. Template Awal

Prioritaskan lima template berikut:

**1. Campaign Management**
- Nama kampanye.
- Informasi pekerjaan.
- Instruksi pelaksanaan.
- Link atau referensi.
- Bukti hasil pekerjaan.

**2. General Work Report**
- Nama pekerjaan.
- Deskripsi aktivitas.
- Hasil pekerjaan.
- Catatan.
- Lampiran bukti.

**3. Content Production**
- Brief konten.
- Referensi.
- Jenis konten.
- Link hasil produksi.
- Upload hasil pekerjaan.

**4. Data Collection**
- Informasi responden atau objek pendataan.
- Pertanyaan pilihan.
- Jawaban teks.
- Dokumentasi pendukung.

**5. Event Operations**
- Nama kegiatan.
- Informasi tugas.
- Data pelaksana.
- Status atau hasil pekerjaan.
- Dokumentasi kegiatan.

Event Operations menggunakan pilihan statis yang tersedia. Jangan mengklaim sistem shift dinamis atau penjadwalan kru apabila belum tersedia.

#### C. Field Survey

Field Survey dapat dipertimbangkan sebagai template terbatas, tetapi tidak menjadi prioritas awal.

Batasannya:
- Lokasi masih dapat diisi menggunakan teks.
- Dokumentasi dapat menggunakan upload foto.
- Belum ada GPS otomatis.
- Belum ada validasi tanggal dan angka khusus.

Jangan memasarkan template ini sebagai sistem survei lapangan berbasis GPS.

#### D. Preview Template

Pengguna harus dapat melihat:
- Nama dan deskripsi template.
- Tujuan penggunaan.
- Daftar pertanyaan.
- Gambaran struktur formulir.

Preview tidak boleh mengurangi kuota pembuatan form.

---

## 5. Rekap Pekerjaan & Pendapatan

**Keputusan penting: Pendapatan tetap menjadi fitur utama, tetapi bukan pusat Dashboard universal.**

Audit menemukan bahwa `RecapPage.tsx` saat ini hanya menampilkan ringkasan per-rekap. Detail `earnings_ledger` lintas rekap masih diakses melalui Dashboard.

Menghapus banner pendapatan tanpa memindahkan aksesnya akan menyebabkan pengguna lama kehilangan akses ke histori pendapatan.

#### Struktur yang Direkomendasikan

Di area Rekap & Payment, pisahkan konteks:

**A. Rekap Pekerjaan**
- Rekap berdasarkan pekerjaan atau aktivitas.
- Ringkasan hasil.
- Status pekerjaan.
- Informasi rekap terkait.

**B. Pendapatan Saya**
- Ringkasan pendapatan lintas rekap.
- Detail histori pendapatan.
- Informasi yang saat ini berasal dari `GET /api/earnings/summary`.
- Akses terhadap rincian `earnings_ledger`.

**C. Payment**
- Informasi pembayaran yang sudah tersedia.
- Pertahankan mekanisme pembayaran yang sedang berjalan.

#### Persyaratan Migrasi UI

Sebelum banner pendapatan Dashboard dihapus:

1. Pindahkan pemanggilan `subscribeUserEarningsSummary`.
2. Pindahkan modal `earningsDetailOpen`.
3. Pastikan detail pendapatan dapat diakses dari RecapPage.
4. Uji akses histori pendapatan pengguna lama.
5. Baru setelah itu ganti banner pendapatan Dashboard dengan Ringkasan Kinerja.

Jangan menghapus atau mengubah perhitungan `earnings_ledger`, `recaps`, dan `recap_shares` sebagai bagian dari repositioning.

---

## 6. Account & Onboarding

Akun pengguna tidak boleh terasa dirancang hanya untuk buzzer atau talent media sosial.

Saat ini kelengkapan akun memasukkan informasi Payment dan Social Accounts sebagai komponen yang memengaruhi persentase kelengkapan.

Untuk pengguna non-buzzer, kedua komponen tersebut dapat membuat progres onboarding tertahan pada 60–80%.

#### Revisi

- Informasi dasar akun tetap menjadi bagian onboarding utama.
- Informasi Payment menjadi opsional sesuai kebutuhan pekerjaan.
- Media Sosial menjadi opsional sesuai kebutuhan pekerjaan.
- Tampilkan sebagai rekomendasi apabila relevan.
- Jangan menghapus fitur Social Accounts maupun Payment.

Tujuan: pengguna dapat mulai menggunakan Forbuz tanpa dipaksa mengisi informasi yang tidak relevan dengan pekerjaannya.

---

## 7. Keputusan Paket Starter

Audit menemukan batas paket Starter yang perlu diperhatikan:

- `maxFormsTotal: 2` secara kumulatif.
- `maxQuestionsPerForm: 8`.
- `allowLiveSheetShare: false`.
- `maxPartners: 0`.

Batas tersebut berpotensi menghambat pengguna baru ketika mencoba beberapa template dan mengeksplorasi kolaborasi.

Namun, repositioning bukan alasan otomatis untuk menggratiskan seluruh fitur.

#### Rekomendasi

Sebelum validasi pengguna baru, evaluasi opsi berikut:

1. Preview template penuh tanpa mengurangi kuota.
2. Memberikan kuota percobaan yang cukup untuk memahami produk.
3. Menyediakan kolaborasi dasar dengan batas tertentu.
4. Mempertahankan fitur lanjutan sebagai pembeda paket berbayar.

Keputusan final mengenai kuota harus mempertimbangkan biaya operasional, potensi penyalahgunaan, dan strategi monetisasi.

---

## 8. Hal yang Tidak Masuk Cakupan MVP

Untuk menjaga stabilitas dan menghindari pelebaran scope, fitur berikut ditunda:

| Fitur | Status |
|---|---|
| Kanban Board | Post-MVP |
| Gantt Chart | Post-MVP |
| Task Dependency | Post-MVP |
| Time Tracking | Post-MVP |
| Shift Scheduling | Post-MVP |
| HRIS dan Payroll | Di luar positioning MVP |
| Accounting | Di luar positioning MVP |
| CRM lengkap | Di luar positioning MVP |
| LMS | Di luar positioning MVP |
| GPS otomatis | Post-MVP |
| Date / Time input baru | Post-MVP |
| Number input baru | Post-MVP |
| Rating / Scale input | Post-MVP |
| Timer otomatis Take Item | Post-MVP |
| AI Project Management | Post-MVP |

Jangan menambahkan modul besar hanya untuk mengejar kesan sebagai platform yang dapat menangani semua jenis pekerjaan.

---

## 9. Dampak Teknis dan Batas Perubahan

### UI/UX

Perubahan:
- Dashboard.
- Terminologi dan copywriting.
- Template catalog.
- Account onboarding.
- Recap dan pendapatan.
- Form Brief.

Kompleksitas: Kecil hingga sedang.

### Frontend Logic

Perubahan:
- Pemindahan akses earnings.
- Integrasi dashboard performance summary.
- Pemisahan tampilan Owner dan Pelaksana.
- Katalog preset template.
- Penyesuaian account completeness.

Kompleksitas: Sedang.

### Backend / API

Perubahan:
- Endpoint `GET /api/dashboard/performance-summary`.
- Query agregasi SQL.
- Invalidasi SSE untuk perubahan submission dan target.

Kompleksitas: Sedang.

### Database

Tidak ada perubahan skema database yang dibutuhkan untuk MVP.

Pertahankan tabel, relasi, dan mekanisme yang sudah berjalan.

### Infrastruktur

Tidak ada perubahan infrastruktur atau deployment yang dibutuhkan.

Pertahankan arsitektur aplikasi yang sudah berjalan.

### Identitas Teknis Internal

Jangan melakukan refactor nama teknis berikut sebagai bagian dari MVP:
- `forbiz_session_token`.
- Nama tabel dan kolom yang sudah digunakan.
- Path aset Cloudinary `forbiz/forms/...`.
- API path yang sudah digunakan.
- Identifier internal lain yang berpotensi memengaruhi kompatibilitas.

Pembersihan residu branding teknis dapat dilakukan sebagai pekerjaan terpisah setelah stabilitas produk terjamin.

---

## 10. Tahapan Implementasi

### Phase 1 — Proteksi Fitur Lama dan Repositioning UI
**Prioritas: P0**

Pekerjaan:
1. Pindahkan Detail Pendapatan ke RecapPage.
2. Pastikan histori pendapatan tetap dapat diakses.
3. Perbaiki format Form Brief agar Fee tidak muncul ketika nol.
4. Jadikan Payment dan Social Accounts opsional dalam onboarding.
5. Perbarui copywriting dan terminologi.
6. Pertahankan navigasi utama.

Kriteria selesai:
- Tidak ada akses pendapatan lama yang hilang.
- Pengguna non-buzzer dapat menyelesaikan onboarding.
- Form Brief tidak menampilkan Fee kosong.
- Fitur lama tetap berjalan.

### Phase 2 — Dashboard Ringkasan Kinerja
**Prioritas: P0**

Pekerjaan:
1. Buat endpoint performance summary.
2. Buat query agregasi di PostgreSQL.
3. Pisahkan metrik Owner dan Pelaksana.
4. Terapkan filter approval yang benar.
5. Integrasikan SSE.
6. Ganti banner pendapatan dengan Ringkasan Kinerja.
7. Sediakan akses sekunder menuju Pendapatan Saya.

Kriteria selesai:
- Angka dashboard sesuai data database.
- Tidak terjadi double counting.
- Form tanpa approval tidak dihitung sebagai pending review.
- Perubahan submission memperbarui ringkasan.
- Pendapatan tetap dapat diakses.

### Phase 3 — System Preset Templates
**Prioritas: P1**

Pekerjaan:
1. Buat katalog preset statis.
2. Buat halaman atau bagian katalog template.
3. Tambahkan preview.
4. Integrasikan pembuatan form menggunakan API yang sudah ada.
5. Validasi batas paket dan tipe pertanyaan.
6. Uji seluruh alur penggunaan template.

Kriteria selesai:
- Template dapat digunakan tanpa migrasi database.
- Form yang dihasilkan valid.
- Tidak ada pertanyaan dengan tipe yang belum didukung.
- Preview tidak mengurangi kuota form.
- Batas paket tetap divalidasi oleh backend.

### Phase 4 — Validasi Produk

Lakukan pengujian dengan:
- Pengguna buzzer atau campaign agency.
- Pengguna event operations.
- Pengguna creative/content production.
- Pengguna general work report atau data collection.

Evaluasi:
- Apakah pengguna memahami fungsi Forbuz tanpa penjelasan khusus buzzer?
- Apakah pengguna dapat membuat pekerjaan menggunakan template?
- Apakah alur pengumpulan dan pemeriksaan hasil mudah dipahami?
- Apakah dashboard memberikan informasi yang relevan?
- Apakah batas paket Starter menghambat percobaan produk?

Jangan memperluas fitur sebelum hasil validasi menunjukkan kebutuhan yang jelas.

---

## 11. Risiko dan Mitigasi

| Risiko | Mitigasi |
|---|---|
| Dashboard menampilkan angka yang salah | Pisahkan Owner/Pelaksana dan gunakan query agregasi yang tervalidasi |
| Form non-approval terbaca pending | Filter status berdasarkan `approvementEnabled` |
| Histori pendapatan hilang | Pindahkan akses earnings sebelum menghapus banner |
| Pengguna lama bingung dengan istilah baru | Terapkan transisi terminologi secara bertahap |
| Starter menghambat eksplorasi | Evaluasi preview, trial allowance, dan batas kolaborasi |
| Template menjanjikan fitur yang belum ada | Batasi template pada tipe input yang tersedia |
| Take Item dianggap memiliki timer otomatis | Gunakan deskripsi sesuai perilaku aktual |
| Perubahan UI merusak fitur lama | Lakukan regression testing pada alur buzzer yang sudah berjalan |

---

## 12. Kriteria Keberhasilan MVP

Repositioning dianggap berhasil apabila:

1. Forbuz dapat dipahami sebagai platform pengelolaan pekerjaan dan kampanye, bukan hanya platform buzzer.
2. Pengguna non-buzzer dapat menyelesaikan onboarding tanpa mengisi data yang tidak relevan.
3. Dashboard menampilkan ringkasan kinerja yang akurat berdasarkan peran.
4. Pengguna lama tetap dapat mengakses histori pendapatan.
5. Pengguna dapat membuat pekerjaan melalui template bawaan.
6. Alur Form Builder, Take Item, Submission, Review, Live Sheet, dan Recap tetap berjalan.
7. Tidak ada migrasi database atau perubahan infrastruktur yang tidak diperlukan.
8. Tidak ada klaim pemasaran yang melampaui kemampuan aplikasi aktual.

---

## 13. Prinsip Keputusan Produk

Forbuz tidak perlu menjadi aplikasi yang mengatur semua aspek pekerjaan.

Forbuz harus menjadi platform yang membantu pengguna mengelola pekerjaan yang mereka miliki dengan alur yang jelas:

**Buat Pekerjaan → Distribusikan → Kumpulkan Hasil → Periksa → Rekapitulasi.**

Jenis pekerjaan dapat berbeda-beda. Sistem pengelolaannya tetap dapat menggunakan fondasi yang sama.

**Keputusan akhir:** pertahankan buzzer dan campaign operations sebagai pasar utama, tetapi bangun identitas produk yang cukup universal agar dapat digunakan oleh tim, agensi, dan organisasi lain tanpa mengubah fondasi sistem yang sudah berjalan.