# FORBUZ — MVP REPOSITIONING DOCUMENT

**Versi:** 1.0  
**Status:** Draft Perencanaan Produk  
**Jenis:** Product Repositioning & UX Improvement  
**Fokus:** Memperluas positioning Forbuz tanpa membangun ulang sistem yang sudah ada.

---

## 1. Latar Belakang

Forbuz berasal dari identitas nama yang mengarah pada kebutuhan *buzzer*. Namun, kemampuan aplikasi saat ini tidak hanya relevan untuk pekerjaan buzzer.

Forbuz telah memiliki berbagai kemampuan untuk:
- Membuat formulir dan mengumpulkan data.
- Membagikan pekerjaan atau item kepada anggota.
- Mengatur target dan tenggat pekerjaan.
- Memantau hasil pekerjaan secara langsung.
- Melakukan pemeriksaan dan persetujuan hasil.
- Mengelola tim, partner, dan client.
- Membuat rekapitulasi pekerjaan dan keuangan.

Kemampuan tersebut dapat digunakan oleh berbagai jenis organisasi dan pekerjaan, seperti agensi digital, event organizer, tim survei lapangan, agensi kreatif, dan pengelola freelancer.

### Permasalahan utama

1. Nama Forbuz memiliki asosiasi yang kuat dengan buzzer.
2. Sebagian istilah dan tampilan aplikasi masih berorientasi pada kebutuhan buzzer dan agensi.
3. Banner pendapatan di dashboard terlalu menonjolkan aspek finansial.
4. Pengguna dari industri lain belum tentu memahami relevansi fitur Forbuz dengan pekerjaan mereka.
5. Belum ada pengenalan yang cukup jelas mengenai jenis pekerjaan yang dapat dikelola menggunakan Forbuz.

### Tujuan repositioning

Memperluas persepsi Forbuz dari aplikasi yang identik dengan kebutuhan buzzer menjadi platform pengelolaan pekerjaan kolaboratif.

Repositioning dilakukan tanpa menghilangkan kemampuan yang sudah menjadi keunggulan Forbuz.

---

## 2. Identitas Produk Baru

### 2.1 Product Positioning

**Kategori produk:**

Work & Campaign Operations Platform

**Deskripsi produk:**

Forbuz adalah platform untuk membantu individu, tim, dan organisasi mengelola pekerjaan secara terstruktur, mulai dari pengumpulan data, pembagian pekerjaan, pemantauan progres, pemeriksaan hasil, hingga rekapitulasi pekerjaan.

Forbuz membantu pekerjaan yang melibatkan banyak orang, memiliki target tertentu, dan membutuhkan proses pengumpulan serta validasi hasil.

### 2.2 Tagline

Tagline yang dipertahankan:

**Work Smarter, Manage Better.**

### 2.3 Prinsip Identitas

Forbuz harus memiliki tiga karakter utama:

1. **Flexible:** Dapat digunakan untuk berbagai jenis pekerjaan.
2. **Collaborative:** Mendukung koordinasi antara pemilik pekerjaan, PIC, anggota, partner, dan client.
3. **Measurable:** Pekerjaan dapat dipantau melalui target, progres, status, dan hasil yang terkumpul.

### 2.4 Target Pengguna

| Segmen | Contoh kebutuhan |
|---|---|
| Buzzer & Digital Agency | Mengelola kampanye, talent, submission, dan fee |
| Event Organizer | Mengelola panitia, volunteer, dan pekerjaan acara |
| Field Operations | Mengelola survei, kunjungan, dan pendataan lapangan |
| Creative Agency | Mengelola brief, produksi konten, dan approval |
| Freelancer Manager | Mengelola distribusi pekerjaan dan hasil freelancer |
| Business Operations | Mengelola formulir, laporan, dan pekerjaan operasional |

**Prioritas pasar:**

- Primary market: Buzzer, influencer, dan digital agency.
- Secondary market: Event organizer, field operations, dan creative agency.
- Expansion market: Freelancer management dan business operations.

---

## 3. Prinsip Repositioning

Repositioning tidak boleh menyebabkan produk kehilangan fokus.

Forbuz tidak akan diposisikan sebagai ERP, HRIS, LMS, atau aplikasi project management lengkap.

Fokus Forbuz adalah:

**Mengelola pekerjaan yang membutuhkan pengumpulan hasil, pemantauan progres, pemeriksaan, dan rekapitulasi.**

Prinsip implementasinya:

- Mempertahankan sistem inti yang sudah tersedia.
- Menggunakan istilah yang lebih universal.
- Mengurangi penekanan pada buzzer dan pendapatan di tampilan umum.
- Mempertahankan fitur khusus buzzer sebagai kemampuan opsional.
- Mengutamakan perbaikan UX dibanding penambahan modul besar.
- Tidak melakukan migrasi database yang tidak diperlukan.

---

## 4. Ruang Lingkup MVP

MVP repositioning terdiri dari lima area perubahan.

### MVP-01 — Dashboard Repositioning

**Prioritas: P0 — Wajib**

#### Kondisi saat ini

Dashboard memiliki fokus pada ringkasan dashboard dan pendapatan pengguna.

#### Perubahan yang direncanakan

Mengubah konsep dashboard menjadi **Ringkasan Kinerja**.

Informasi utama yang ditampilkan:

1. Total pekerjaan atau submission.
2. Pekerjaan selesai atau approved.
3. Pekerjaan menunggu pemeriksaan.
4. Pekerjaan membutuhkan revisi.
5. Tingkat penyelesaian pekerjaan.

Informasi finansial tidak lagi menjadi informasi utama dashboard universal.

#### Penempatan informasi keuangan

Pendapatan, fee, dan pembayaran tetap tersedia melalui modul Recap & Earnings.

Jika diperlukan, dashboard dapat menyediakan ringkasan keuangan sekunder yang tidak mendominasi tampilan.

#### Prinsip perhitungan

- Gunakan data submission dan status approvement yang sudah tersedia.
- Jangan menghitung submission yang sama lebih dari satu kali.
- Definisikan dengan jelas perbedaan status selesai, disetujui, dan ditolak.
- Jangan menganggap seluruh submission sebagai pekerjaan yang selesai.
- Jangan membuat angka progres dari data yang belum tersedia.

#### Kriteria penerimaan

- Dashboard tidak lagi menjadikan pendapatan sebagai informasi utama.
- Pengguna dapat memahami kondisi pekerjaannya melalui ringkasan aktivitas.
- Ringkasan menggunakan data aktual.
- Pengguna buzzer tetap dapat mengakses informasi pendapatan melalui Recap & Earnings.
- Tidak ada perubahan pada perhitungan fee dan earnings yang sudah berjalan.

---

### MVP-02 — Revisi Terminologi Produk

**Prioritas: P0 — Wajib**

Istilah yang terlalu spesifik untuk satu industri perlu dievaluasi.

| Istilah saat ini | Arah istilah | Catatan |
|---|---|---|
| Earnings Dashboard | Performance Overview / Ringkasan Kinerja | Pendapatan bukan identitas dashboard |
| Take Item | Task Allocation / Item Allocation | Nama teknis boleh tetap dipertahankan |
| Submission | Work Submission / Hasil Pekerjaan | Disesuaikan berdasarkan konteks tampilan |
| Approvement | Review & Approval | Istilah yang lebih mudah dipahami |
| Fee | Fee / Compensation | Tidak perlu diganti jika konteksnya keuangan |
| Recap | Work & Financial Recap | Memperjelas cakupan |
| Member | Member / Team Member | Tetap relevan |
| Partner | Partner | Dipertahankan |
| Client | Client | Dipertahankan |

**Aturan terminologi:**

- Jangan mengganti nama seluruh API, database table, dan internal variable hanya untuk perubahan istilah UI.
- Perubahan dilakukan terutama pada label, deskripsi, tooltip, navigasi, dan panduan pengguna.
- Istilah yang sudah dipahami pengguna lama dapat dipertahankan sebagai istilah sekunder.

**Kriteria penerimaan:**

- Pengguna baru dapat memahami fungsi fitur tanpa harus mengetahui istilah industri buzzer.
- Tidak ada perubahan perilaku sistem akibat perubahan label.
- Istilah konsisten di dashboard, navigasi, halaman fitur, dan onboarding.

---

### MVP-03 — Form Builder sebagai Work Collection

**Prioritas: P0 — Wajib**

Form Builder merupakan salah satu fondasi utama Forbuz.

Fitur ini tidak hanya digunakan untuk mengumpulkan data buzzer, tetapi juga dapat digunakan untuk mengumpulkan hasil pekerjaan.

#### Perubahan yang direncanakan

Memperluas deskripsi Form Builder menjadi:

**Create forms to collect information, work results, documents, and reports.**

Contoh penggunaan yang perlu ditampilkan:

- Formulir laporan pekerjaan.
- Formulir survei lapangan.
- Formulir pengumpulan konten.
- Formulir pendaftaran volunteer.
- Formulir pendataan peserta.
- Formulir bukti penyelesaian pekerjaan.

#### Fitur yang dipertahankan

- Question Builder.
- Upload File.
- Choice.
- Short Text dan Long Text.
- Submission Schedule.
- Response Limit.
- Submission Target.
- Approvement Workflow.
- Form Template.

#### Revisi yang disarankan

- Perbaiki deskripsi awal Form Builder.
- Sediakan contoh template lintas industri.
- Evaluasi placeholder dan label yang masih terlalu berorientasi pada media sosial.
- Jadikan pertanyaan Social Media sebagai komponen khusus, bukan kebutuhan wajib semua pekerjaan.

Tidak perlu mengubah struktur pertanyaan atau database pada tahap MVP.

---

### MVP-04 — Repositioning Take Item dan Live Sheet

**Prioritas: P1 — Penting**

#### A. Take Item

Take Item memiliki kemampuan untuk mengelola daftar item dengan status available, reserved, dan claimed.

Kemampuan ini dapat digunakan untuk distribusi pekerjaan maupun alokasi sumber daya.

Contoh penggunaan:

- Pembagian lokasi survei.
- Pembagian tugas volunteer.
- Pembagian daftar outlet.
- Pembagian pekerjaan konten.
- Distribusi slot kampanye.

Perubahan:

- Jelaskan Take Item sebagai mekanisme pembagian atau pengambilan item pekerjaan.
- Berikan contoh penggunaan selain akun media sosial.
- Pertahankan nama internal dan mekanisme klaim yang sudah ada.

Catatan: Take Item belum otomatis menjadi sistem task management lengkap. Jangan mengklaim bahwa fitur ini sudah mendukung seluruh kebutuhan penjadwalan dan dependensi tugas.

#### B. Live Sheet

Live Sheet menjadi pusat pemantauan hasil pekerjaan.

Perubahan:

- Ubah deskripsi menjadi lembar pemantauan pekerjaan secara langsung.
- Tonjolkan jumlah submission, status pekerjaan, target, dan approval.
- Tampilkan Live Sheet sebagai alat koordinasi antara pemilik pekerjaan, PIC, partner, dan client.
- Pertahankan kemampuan ekspor dan berbagi akses.

**Kriteria penerimaan:**

Pengguna dari industri non-buzzer dapat memahami bahwa Live Sheet digunakan untuk memantau hasil pekerjaan, bukan hanya hasil posting media sosial.

---

### MVP-05 — Template Berdasarkan Jenis Pekerjaan

**Prioritas: P1 — Penting**

Forbuz tidak perlu membuat modul khusus untuk setiap industri.

Sebagai gantinya, gunakan kemampuan Form Template yang sudah tersedia untuk memberikan pengalaman penggunaan berdasarkan kebutuhan.

Template awal yang direkomendasikan:

| Template | Isi penggunaan |
|---|---|
| Campaign Management | Pengumpulan bukti kampanye dan aktivitas media sosial |
| Field Survey | Pendataan lokasi, hasil survei, dan dokumentasi |
| Event Operations | Pendaftaran volunteer dan laporan pekerjaan acara |
| Content Production | Pengumpulan brief, draft, dan hasil konten |
| General Work Report | Laporan penyelesaian pekerjaan |
| Data Collection | Pengumpulan data dan dokumen |

Setiap template minimal memiliki:

- Nama dan deskripsi.
- Contoh pertanyaan.
- Pengaturan pengumpulan data.
- Pengaturan approval jika diperlukan.
- Instruksi penggunaan.

**Catatan implementasi:**

Template tidak boleh hanya mengganti nama. Pastikan struktur pertanyaannya memang relevan dengan jenis pekerjaan yang ditawarkan.

MVP cukup menyediakan beberapa template berkualitas. Tidak perlu langsung membuat puluhan template.

---

## 5. Revisi Fitur Berdasarkan Prioritas

| Modul | Keputusan | Prioritas |
|---|---|---|
| Dashboard | Ubah fokus ke Ringkasan Kinerja | P0 |
| Earnings | Pertahankan, pindahkan fokus ke area keuangan | P0 |
| Form Builder | Perluas deskripsi dan contoh penggunaan | P0 |
| Navigasi dan Terminologi | Gunakan bahasa lebih universal | P0 |
| Take Item | Perluas konteks penggunaan | P1 |
| Live Sheet | Tonjolkan pemantauan pekerjaan | P1 |
| Submission Target | Pertahankan, jelaskan sebagai target pekerjaan | P1 |
| Approvement | Gunakan istilah Review & Approval | P1 |
| Team & Partner | Perluas deskripsi menjadi kolaborasi pekerjaan | P1 |
| Recap & Earnings | Pertahankan fungsi finansial | P1 |
| Sensitive Vault | Pertahankan sebagai fitur keamanan dokumen | P2 |
| Social Media Integration | Pertahankan sebagai fitur khusus kampanye | P2 |
| Batch Group | Pertahankan sebagai pengelompokan pekerjaan/kampanye | P2 |

Keterangan:

- P0: Harus diselesaikan untuk MVP repositioning.
- P1: Penting untuk memperkuat positioning.
- P2: Dapat dilakukan setelah MVP.

---

## 6. Perubahan Navigasi dan Struktur Dashboard

### Struktur dashboard yang disarankan

1. Welcome / Workspace Greeting.
2. Ringkasan Kinerja.
3. Aktivitas Terbaru.
4. Pekerjaan yang Membutuhkan Tindakan.
5. Target dan Progres.
6. Ringkasan Keuangan (sekunder, jika relevan).

### Struktur navigasi yang disarankan

Navigasi harus tetap sederhana dan memanfaatkan modul yang sudah tersedia.

- Dashboard
- Forms
- Take Items
- Submissions
- Recap
- Account

Tidak perlu membuat menu baru hanya untuk menampung fitur yang sudah ada.

### Catatan dashboard

Pada tahap MVP, gunakan dashboard universal terlebih dahulu.

Dashboard adaptif berdasarkan jenis industri atau workspace belum menjadi kebutuhan wajib.

---

## 7. Fitur yang Tidak Termasuk MVP

Untuk menjaga fokus dan menghindari pembengkakan pengembangan, fitur berikut tidak perlu dibangun pada tahap pertama:

1. Kanban Board.
2. Gantt Chart.
3. Task Dependency.
4. Time Tracking.
5. Shift Scheduling.
6. HR Management.
7. Payroll Management.
8. Inventory Management.
9. CRM.
10. Accounting System.
11. LMS.
12. AI Project Management.

Fitur tersebut mungkin berguna bagi sebagian industri, tetapi bukan fondasi utama repositioning.

Forbuz harus terlebih dahulu memperkuat kemampuan yang sudah dimiliki sebelum memperluas cakupan produk.

---

## 8. Dampak terhadap Database dan Arsitektur

### Prinsip teknis

Repositioning tahap MVP harus mengutamakan perubahan frontend dan konfigurasi penggunaan.

Tidak boleh melakukan migrasi database hanya untuk mengganti istilah.

### Komponen yang dipertahankan

- PostgreSQL.
- Drizzle ORM.
- Existing Forms dan Form Questions.
- Submissions.
- Submission Targets.
- Take Item Lists dan Take Items.
- Live Sheet Shares.
- Team Connections.
- Recaps dan Recap Shares.
- Earnings Ledger.
- Notifications.

### Perubahan database

**Tidak direncanakan pada MVP**, kecuali hasil inspeksi implementasi menunjukkan bahwa kebutuhan dashboard universal tidak dapat dipenuhi dari data yang tersedia.

Jika memerlukan perubahan skema, perubahan harus diajukan sebagai pekerjaan terpisah dan disertai:

- Alasan teknis.
- Dampak terhadap data lama.
- Strategi migrasi.
- Strategi rollback.
- Pengujian kompatibilitas.

### Risiko kompatibilitas

Jangan mengubah:

- ID form dan submission.
- Status submission.
- Relasi owner, member, partner, dan client.
- Logika fee dan earnings.
- Token Live Sheet.
- Mekanisme autentikasi dan otorisasi.

Perubahan identitas produk tidak boleh mengubah hak akses pengguna yang sudah ada.

---

## 9. Tahapan Implementasi

### Phase 1 — Product Identity & Dashboard

**Tujuan:** Memperbaiki persepsi pertama pengguna.

Pekerjaan:

- Memperbarui deskripsi produk.
- Mengubah banner Pendapatan menjadi Ringkasan Kinerja.
- Menentukan metrik dashboard.
- Memindahkan penekanan pendapatan ke bagian keuangan.
- Menyesuaikan teks sambutan dan deskripsi dashboard.

### Phase 2 — Terminology & UX

**Tujuan:** Membuat fitur mudah dipahami oleh industri lain.

Pekerjaan:

- Audit seluruh label UI.
- Memperbarui deskripsi fitur.
- Memperbaiki tooltip dan empty state.
- Memastikan istilah konsisten.
- Menghapus wording yang terlalu eksklusif untuk buzzer dari area umum.

### Phase 3 — Work Templates

**Tujuan:** Memperkenalkan penggunaan Forbuz di luar buzzer.

Pekerjaan:

- Membuat template Field Survey.
- Membuat template Event Operations.
- Membuat template Content Production.
- Membuat template General Work Report.
- Membuat template Data Collection.
- Menguji seluruh template menggunakan alur aplikasi aktual.

### Phase 4 — Validation

**Tujuan:** Memastikan repositioning tidak merusak produk dan dapat dipahami pengguna.

Pekerjaan:

- Uji pengguna buzzer yang sudah ada.
- Uji pengguna dari satu atau dua industri baru.
- Evaluasi pemahaman dashboard.
- Evaluasi kemudahan menemukan fitur.
- Evaluasi relevansi template.
- Perbaiki masalah berdasarkan hasil pengujian.

---

## 10. Indikator Keberhasilan MVP

Metrik yang perlu dipantau:

| Indikator | Tujuan |
|---|---|
| Dashboard comprehension | Pengguna memahami kondisi pekerjaan |
| Form creation rate | Pengguna berhasil membuat formulir |
| Template adoption | Pengguna mencoba template yang tersedia |
| Submission completion rate | Pekerjaan berhasil dikumpulkan |
| Approval completion rate | Hasil pekerjaan dapat diperiksa |
| Non-buzzer adoption | Pengguna dari industri lain mulai menggunakan produk |
| Existing user retention | Pengguna buzzer lama tetap aktif |

### Validasi kualitatif

Tanyakan kepada pengguna baru:

1. Menurut Anda, Forbuz digunakan untuk apa?
2. Apakah Anda merasa Forbuz hanya untuk buzzer?
3. Fitur apa yang paling membantu pekerjaan Anda?
4. Apakah dashboard memberikan informasi yang Anda butuhkan?
5. Apakah Anda dapat memahami alur kerja tanpa bantuan langsung?

Jangan hanya mengukur jumlah pendaftar. Repositioning berhasil jika pengguna baru memahami nilai produk dan benar-benar menggunakan fitur intinya.

---

## 11. Risiko dan Mitigasi

| Risiko | Dampak | Mitigasi |
|---|---|---|
| Positioning terlalu luas | Produk kehilangan fokus | Batasi pada pengelolaan pekerjaan berbasis hasil |
| Pengguna lama bingung | Penurunan kenyamanan penggunaan | Pertahankan fitur dan alur kerja lama |
| Dashboard salah menghitung progres | Informasi tidak dipercaya | Definisikan rumus dan sumber data |
| Terlalu banyak template | Kualitas penggunaan tidak konsisten | Mulai dengan lima template |
| Istilah baru membingungkan | Pengguna harus belajar ulang | Gunakan perubahan terminologi bertahap |
| Fitur diklaim terlalu luas | Ekspektasi tidak terpenuhi | Hindari klaim ERP atau project management lengkap |

---

## 12. Definisi Selesai (MVP Acceptance Criteria)

MVP Repositioning dinyatakan selesai apabila:

- [ ] Deskripsi produk sudah menggunakan positioning baru.
- [ ] Dashboard utama berorientasi pada kinerja pekerjaan.
- [ ] Banner Pendapatan tidak lagi menjadi elemen utama dashboard universal.
- [ ] Fitur Recap & Earnings tetap berfungsi normal.
- [ ] Terminologi umum sudah diperbarui secara konsisten.
- [ ] Form Builder memiliki deskripsi dan contoh penggunaan lintas industri.
- [ ] Take Item dan Live Sheet memiliki penjelasan yang lebih universal.
- [ ] Minimal lima template penggunaan lintas industri tersedia dan telah diuji.
- [ ] Pengguna buzzer lama tidak kehilangan fitur yang sudah digunakan.
- [ ] Hak akses dan data lama tetap kompatibel.
- [ ] Tidak ada perubahan database yang tidak diperlukan.
- [ ] Pengujian pengguna baru telah dilakukan.

---

## 13. Keputusan Strategis Akhir

Forbuz tidak perlu meninggalkan identitas awalnya sebagai platform yang kuat untuk kebutuhan buzzer dan agensi.

Namun, identitas produk harus berkembang mengikuti kemampuan sistemnya.

**Arah baru Forbuz:**

> Forbuz adalah platform pengelolaan pekerjaan kolaboratif yang membantu tim mengumpulkan hasil, membagikan pekerjaan, memantau progres, memvalidasi penyelesaian, dan mengelola rekap pekerjaan dalam satu tempat.

Buzzer dan digital agency tetap menjadi pasar utama.

Industri lain dapat menggunakan sistem yang sama melalui template dan konfigurasi pekerjaan yang sesuai.

**Prinsip akhir:**

Forbuz bukan aplikasi yang menentukan jenis pekerjaan pengguna. Forbuz menyediakan sistem untuk membantu pengguna mengelola pekerjaan mereka.

---

**Dokumen ini merupakan spesifikasi produk dan UX untuk MVP repositioning.**  
Dokumen ini bukan instruksi untuk langsung mengubah seluruh source code. Setiap implementasi harus diawali dengan pemeriksaan komponen aktual, dependensi data, dan pengujian regresi.