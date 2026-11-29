# Proposal Fitur: Submission Target
## Forbiz — Dokumen untuk Review dan Diskusi di Builder AI Studio

**Status:** Proposal konseptual — belum menjadi spesifikasi implementasi final  
**Nama fitur:** Submission Target  
**Tujuan dokumen:** Menjelaskan kebutuhan, perilaku yang diharapkan, aturan bisnis, rancangan UX, dan poin yang perlu diverifikasi sebelum implementasi.

---

## 1. Ringkasan

**Submission Target** adalah fitur opsional pada Form Builder Forbiz yang memungkinkan responden menentukan sendiri jumlah respons yang berkomitmen untuk mereka kirimkan pada suatu formulir.

Sistem mencatat target tersebut, menghubungkannya dengan submission yang benar-benar dikirim oleh akun pemilik target, menghitung progres secara otomatis, dan—jika deadline sistem diaktifkan—memantau keterlambatan serta mengirim notifikasi.

Fitur ini ditujukan untuk mengatasi kesulitan owner/supervisor dalam mengidentifikasi responden yang belum menyelesaikan jumlah respons yang mereka targetkan. Saat ini, aktivitas Take Item dan pengiriman formulir dapat berjalan terpisah sehingga pencocokan antara jumlah item yang diambil dan jumlah submission sering harus dilakukan secara manual melalui Live Sheet.

**Prinsip utama:** Submission Target adalah mekanisme komitmen dan monitoring, bukan pembatasan pengiriman respons.

## 2. Latar Belakang Masalah

Dalam pekerjaan seperti komentar di media sosial, Take Item digunakan untuk membagikan item pekerjaan yang dapat disalin dan dikerjakan. Sistem dapat mencatat siapa yang mengambil item, tetapi aktivitas tersebut tidak selalu sepenuhnya terhubung dengan submission formulir.

Contoh kondisi:
- Pengguna A mengambil 10 item, tetapi hanya mengirim 7 respons formulir.
- Pengguna A mengambil item, tetapi pekerjaan sebenarnya dilakukan orang lain.
- Owner harus memeriksa dan mencocokkan data Take Item dengan Live Sheet satu per satu.

Kebutuhan utama bukan mengintegrasikan seluruh mekanisme Take Item dengan Form Builder, melainkan menyediakan cara yang lebih langsung untuk mengetahui target respons yang ditetapkan masing-masing responden dan apakah target tersebut sudah terpenuhi.

## 3. Tujuan dan Batasan Fitur

### Tujuan
1. Responden dapat menetapkan target jumlah submission sendiri.
2. Responden dapat melihat progres targetnya.
3. Owner dapat memantau target dan progres seluruh responden pada formulirnya.
4. Sistem dapat mengidentifikasi target yang belum terpenuhi.
5. Deadline sistem dapat digunakan secara opsional untuk pemantauan keterlambatan.
6. Fitur menggunakan link formulir yang sama, tanpa link khusus untuk membuat target.

### Bukan tujuan
- Menggantikan atau mengubah fungsi utama Take Item.
- Menjadi sistem pembatasan jumlah submission.
- Memastikan siapa manusia yang mengerjakan tugas apabila formulir dikirim menggunakan akun orang lain.
- Memaksa setiap formulir menggunakan deadline.
- Mengharuskan integrasi langsung antara Take Item dan Submission Target pada tahap awal.

## 4. Posisi Fitur pada Form Builder

Submission Target ditambahkan sebagai pengaturan opsional di Form Builder, sejajar dengan pengaturan formulir lain yang dapat diaktifkan.

Rancangan pengaturan:
- Toggle: **Enable Submission Target**.
- Deskripsi/panduan Submission Target yang ditampilkan kepada responden.
- Opsi **Use system deadline** (opsional).
- Jika deadline sistem aktif, responden mengisi deadline ketika membuat target.
- Jika deadline sistem tidak aktif, responden tidak perlu mengisi deadline.

Pembuat formulir dapat menyampaikan ketentuan waktu eksternal melalui deskripsi formulir, deskripsi Submission Target, grup WhatsApp, atau media komunikasi lain. Ketentuan eksternal tersebut tidak divalidasi oleh sistem.

**Batas maksimal deadline:** tidak menjadi validasi teknis sistem. Jika owner memiliki rekomendasi batas waktu, informasi tersebut disampaikan sebagai panduan/kebijakan operasional. Responden tetap dapat memilih deadline sendiri. Belum ditetapkan apakah sistem perlu menyediakan teks informasi batas rekomendasi yang dapat dikonfigurasi owner.

## 5. Alur Responden

### 5.1 Pertama kali membuka link formulir
1. Responden membuka link formulir seperti biasa.
2. Sistem memeriksa apakah Submission Target aktif pada formulir.
3. Sistem memeriksa apakah akun tersebut sudah memiliki target aktif untuk formulir itu.
4. Jika belum memiliki target aktif, tampilkan modal/panel pembuatan Submission Target.
5. Modal menampilkan deskripsi/panduan dari owner.
6. Responden mengisi jumlah target.
7. Jika deadline sistem diaktifkan oleh owner, responden juga mengisi deadline.
8. Setelah target berhasil dibuat, responden melanjutkan ke formulir yang sama.

### 5.2 Membuka link kembali
- Jika responden sudah memiliki target aktif, jangan tampilkan modal pembuatan target berulang kali.
- Responden langsung dapat mengakses formulir.
- Tampilkan ringkasan target dan progres, serta tombol **Edit Submission Target** jika target masih dapat diubah.
- Jika target sudah selesai, tampilkan status selesai dan informasi target tersebut.
- Jika target sudah Overdue, tampilkan status keterlambatan, tetapi responden tetap dapat melanjutkan pengisian formulir.

### 5.3 Satu link
Pembuatan dan pengelolaan Submission Target harus berada dalam alur link formulir yang sama. Tidak dibuat link terpisah untuk target dan link lain untuk pengisian formulir.

## 6. Kepemilikan dan Identitas

Keputusan konsep saat ini adalah **satu target dimiliki dan diselesaikan oleh akun pemilik target**.

Pisahkan secara konseptual:
- **Owner Form:** pembuat/pemilik formulir.
- **Target Owner / Respondent:** akun yang membuat Submission Target.
- **Submitter:** akun yang mengirim submission.

Untuk tahap awal, submission hanya dihitung ke target apabila dikirim oleh akun pemilik target. Submission dari akun lain tidak dihitung ke target tersebut.

Catatan penting:
- Sistem hanya dapat mengidentifikasi akun yang terautentikasi, bukan memastikan identitas manusia yang secara fisik mengerjakan pekerjaan.
- Jika formulir mengizinkan submission anonim atau tanpa login, atribusi target tidak dapat dijamin. Perlu diputuskan apakah Submission Target mewajibkan login atau hanya tersedia untuk responden yang terautentikasi.
- Keputusan sebelumnya untuk mendukung pelaksana lain (delegation/attribution) dibatalkan. Desain saat ini menggunakan model pemilik target sendiri.

## 7. Penghitungan Progres

Setiap Submission Target memiliki:
- Target Quantity: jumlah submission yang ditetapkan responden.
- Completed Quantity: jumlah submission valid yang dikaitkan dengan target.
- Remaining Quantity: target dikurangi submission valid, minimum nol.
- Progress Percentage: completed quantity dibagi target quantity dikali 100%.

Rumus:

`progress = completedQuantity / targetQuantity * 100`

Aturan yang direkomendasikan:
1. Satu submission hanya dihitung satu kali.
2. Submission harus berasal dari form yang sesuai.
3. Submission harus berasal dari akun pemilik target.
4. Submission yang tidak memenuhi syarat tidak menambah progres.
5. Submission tetap disimpan sesuai mekanisme submission Forbiz yang berlaku.
6. Submission Target tidak mengubah kuota respons formulir (`maxResponsesPerForm`).
7. Target bukan reservasi kuota dan tidak mengurangi kuota respons formulir.
8. Jika target terpenuhi, status menjadi Completed atau Completed Late, sesuai kondisi deadline.

**Poin yang perlu diputuskan:** apakah submission yang dikirim sebelum target dibuat dapat dihitung ke target baru, atau hanya submission setelah target dibuat yang dihitung. Rekomendasi awal: hanya submission setelah target dibuat, agar komitmen dan progres memiliki titik awal yang jelas.

## 8. Deadline Sistem (Opsional)

Deadline sistem merupakan alat monitoring, bukan batas pengiriman submission.

### Jika deadline diaktifkan
- Responden menentukan deadline saat membuat target.
- Sebelum deadline, target yang belum selesai berstatus In Progress.
- Ketika deadline terlewati dan target belum terpenuhi, status berubah menjadi Overdue.
- Sistem mengirim notifikasi keterlambatan kepada pemilik target.
- Target tidak dikunci dan submission tetap dapat dilanjutkan.
- Jika target akhirnya terpenuhi setelah deadline, status menjadi Completed Late.

### Jika deadline tidak diaktifkan
- Responden tidak perlu menentukan deadline.
- Target yang belum selesai tetap berstatus In Progress.
- Tidak ada status Overdue atau Completed Late.
- Tidak ada notifikasi keterlambatan berbasis deadline.
- Ketika target terpenuhi, status menjadi Completed.

Deadline eksternal yang disepakati di luar Forbiz (misalnya melalui grup WhatsApp) tidak dipantau atau divalidasi oleh sistem.

## 9. Status Target

Status yang diusulkan:

| Status | Kondisi |
|---|---|
| In Progress | Target belum terpenuhi dan belum melewati deadline, atau target tidak menggunakan deadline. |
| Completed | Target terpenuhi sebelum atau tepat pada deadline, atau target tanpa deadline terpenuhi. |
| Overdue | Deadline sistem terlewati dan target belum terpenuhi. |
| Completed Late | Target terpenuhi setelah deadline sistem. |
| Cancelled | Target dibatalkan, jika fitur pembatalan disetujui. |

Lifecycle dengan deadline:
- In Progress → Completed
- In Progress → Overdue → Completed Late

Lifecycle tanpa deadline:
- In Progress → Completed

Target yang Overdue tetap dapat dilanjutkan. Tidak diperlukan perpanjangan deadline untuk melanjutkan submission. Deadline awal dan waktu penyelesaian tetap disimpan agar keterlambatan dapat diketahui.

**Catatan:** aturan pembatalan, penghapusan, dan pengaktifan kembali target belum diputuskan.

## 10. Edit Target

Tombol **Edit Submission Target** tersedia pada tampilan responden untuk target yang masih dapat diedit.

Aturan yang direkomendasikan:
- Target quantity dapat diubah selama target belum selesai.
- Target quantity tidak boleh diturunkan di bawah jumlah submission valid yang sudah tercatat.
- Deadline dapat diubah jika deadline sistem diaktifkan.
- Perubahan target dan deadline sebaiknya dicatat dalam audit/history.
- Mengubah target tidak boleh menghapus histori submission.
- Target Completed tidak dapat diedit kembali.
- Target Overdue tetap dapat diedit sesuai aturan, tetapi perubahan deadline tidak boleh menghapus histori bahwa deadline sebelumnya pernah terlewati.

Perlu keputusan tambahan apakah edit deadline setelah status Overdue dapat mengubah status kembali menjadi In Progress. Rekomendasi: jangan menghapus fakta keterlambatan; simpan riwayat deadline dan pertimbangkan status tetap Overdue sampai target selesai.

## 11. Dashboard Responden

Submission Target sebaiknya tampil pada dashboard pengisi formulir sebagai ringkasan lintas formulir.

Informasi yang disarankan:
- Total target aktif.
- Total target selesai.
- Total target Overdue.
- Daftar target milik responden.
- Nama formulir.
- Target quantity, completed quantity, remaining quantity.
- Progress bar dan status.
- Deadline jika digunakan.
- Tombol untuk membuka formulir terkait.
- Tombol edit untuk target yang masih dapat diedit.
- Riwayat target yang selesai atau dibatalkan.

Dashboard responden hanya menampilkan target milik akun tersebut.

## 12. Dashboard Owner Formulir

Submission Target juga perlu tersedia pada dashboard owner, baik sebagai ringkasan lintas formulir maupun monitoring per formulir.

Informasi yang disarankan:
- Total target pada formulir.
- Jumlah In Progress.
- Jumlah Completed.
- Jumlah Overdue.
- Jumlah Completed Late.
- Daftar responden.
- Target quantity, completed quantity, remaining quantity.
- Progress dan status.
- Deadline jika digunakan.
- Waktu target dibuat dan diselesaikan.
- Filter status dan pencarian responden.
- Detail target dan histori perubahan.

Owner hanya dapat melihat target dari formulir yang berada dalam kewenangannya.

Owner dashboard ditujukan untuk menjawab pertanyaan: **siapa yang belum memenuhi target, berapa kekurangannya, dan apakah target tersebut sudah melewati deadline sistem?**

## 13. Notifikasi

Notifikasi yang diusulkan:
- Target berhasil dibuat (opsional; evaluasi apakah perlu karena responden sendiri yang membuat).
- Target berhasil diselesaikan.
- Deadline terlewati dan target belum terpenuhi.
- Target dibatalkan (jika pembatalan diimplementasikan).

Notifikasi Overdue harus idempotent/dikirim satu kali untuk satu peristiwa keterlambatan, bukan berulang setiap kali dashboard atau formulir dibuka.

Jika tidak ada deadline sistem, notifikasi keterlambatan tidak dikirim.

Perlu ditentukan kanal notifikasi yang digunakan dengan memanfaatkan sistem notifikasi Forbiz yang sudah ada.

## 14. Hubungan dengan Take Item dan Live Sheet

Submission Target tidak harus terintegrasi wajib dengan Take Item pada tahap awal.

Pembagian tanggung jawab:
- **Take Item:** distribusi/pengambilan item pekerjaan.
- **Submission Target:** komitmen jumlah submission dan monitoring progres.
- **Form Submission:** catatan respons aktual.
- **Live Sheet:** tampilan data submission dan alat pemeriksaan data.

Ketiganya dapat digunakan bersama, tetapi Submission Target harus tetap dapat digunakan pada formulir yang tidak menggunakan Take Item.

Tujuan Submission Target adalah mengurangi pencocokan manual dengan menyediakan progres target berdasarkan submission yang valid.

## 15. Pertimbangan Teknis Awal

Dokumentasi teknis Forbiz yang tersedia menggambarkan penggunaan React + TypeScript, Firebase Authentication/Firestore, backend Node.js/Express, serta adanya bagian sistem yang menggunakan PostgreSQL dan Drizzle ORM untuk billing. Karena itu, implementasi harus terlebih dahulu memeriksa struktur kode dan sumber data aktual untuk forms, submissions, users, notifications, dan authorization.

Jangan mengasumsikan seluruh data aplikasi tersimpan di satu database. Tentukan penyimpanan Submission Target berdasarkan arsitektur aktual modul form/submission.

Skema konseptual (bukan skema final):

### Submission Target
- `id`
- `formId`
- `ownerUserId` / `respondentId`
- `targetQuantity`
- `completedQuantity` (dapat dihitung atau disimpan dengan mekanisme konsistensi yang aman)
- `deadlineAt` (nullable)
- `status`
- `createdAt`
- `updatedAt`
- `completedAt` (nullable)

### Relasi submission
Submission perlu memiliki referensi target, misalnya `submissionTargetId` (nullable), jika submission tersebut dihitung ke target.

Hal yang harus diverifikasi sebelum implementasi:
1. Bagaimana autentikasi responden bekerja pada public form.
2. Apakah public form mengharuskan login atau mendukung anonymous submission.
3. Bagaimana submission disimpan dan bagaimana identitas responden ditentukan.
4. Bagaimana kuota respons form ditegakkan saat ini.
5. Bagaimana notifikasi dibuat dan bagaimana scheduled/deadline processing dijalankan.
6. Apakah ada mekanisme background job/cron yang sudah tersedia.
7. Bagaimana owner form dan role tim diberi hak untuk melihat monitoring.
8. Bagaimana mencegah satu submission dikaitkan ke lebih dari satu target.
9. Bagaimana menjaga konsistensi progres jika submission dihapus, dibatalkan, atau dimodifikasi.
10. Bagaimana menangani dua submission bersamaan ketika target hampir terpenuhi.

### Rekomendasi integritas data
- Validasi kepemilikan dan hak akses di backend.
- Jangan mempercayai `respondentId`, `formId`, atau `submissionTargetId` dari client tanpa validasi.
- Gunakan operasi atomik/transaksi yang sesuai dengan database aktual untuk menghindari penghitungan ganda.
- Buat proses deadline yang idempotent.
- Pastikan perubahan submission memperbarui progres target secara konsisten.
- Jangan menjadikan perhitungan frontend sebagai sumber kebenaran.

## 16. Poin yang Belum Diputuskan

Bagian ini sengaja dibiarkan terbuka untuk dibahas kembali di Builder AI Studio sebelum implementasi.

1. **Login responden:** Apakah Submission Target hanya tersedia untuk pengguna login? Bagaimana perilaku public form anonim?
2. **Satu atau banyak target aktif:** Apakah satu pengguna hanya boleh memiliki satu target aktif per formulir, atau boleh membuat beberapa target aktif?
   - Rekomendasi awal: satu target aktif per pengguna per formulir untuk menghindari satu submission ambigu masuk ke beberapa target.
3. **Submission sebelum target dibuat:** Apakah submission lama ikut dihitung?
   - Rekomendasi awal: tidak; hitung submission setelah target dibuat.
4. **Edit target:** Apakah target quantity dan deadline boleh diedit setelah target Overdue?
5. **Cancel:** Apakah responden boleh membatalkan target? Apakah owner boleh membatalkan target?
6. **Target Completed:** Apakah target yang sudah selesai benar-benar terkunci permanen?
7. **Penghapusan submission:** Jika submission yang sudah dihitung dihapus atau dinyatakan tidak valid, bagaimana progres dan status target diperbarui?
8. **Notifikasi:** Apakah notifikasi dibuat untuk setiap peristiwa atau hanya peristiwa penting?
9. **Dashboard:** Di halaman mana dashboard responden dan owner akan ditempatkan mengikuti navigasi Forbiz yang sudah ada?
10. **Akses owner/tim:** Role mana saja yang dapat melihat monitoring target: owner saja, atau manager/supervisor yang memiliki akses formulir?

## 17. Kriteria Penerimaan (Acceptance Criteria)

Fitur dapat dianggap memenuhi kebutuhan awal apabila:
1. Owner dapat mengaktifkan atau menonaktifkan Submission Target di Form Builder.
2. Owner dapat mengisi deskripsi/panduan yang terlihat oleh responden.
3. Owner dapat mengaktifkan deadline sistem secara opsional.
4. Responden menggunakan link formulir yang sama untuk membuat target dan mengisi formulir.
5. Responden dapat menentukan target quantity.
6. Responden hanya dapat melihat dan mengelola target miliknya.
7. Submission yang valid dari akun pemilik target memperbarui progres secara otomatis.
8. Submission dari akun lain tidak dihitung ke target tersebut.
9. Target tidak mengurangi kuota respons formulir dan tidak membatasi submission.
10. Jika deadline aktif, sistem menandai Overdue ketika deadline terlewati dan target belum terpenuhi.
11. Target Overdue tetap dapat menerima progres dari submission berikutnya.
12. Target yang selesai setelah deadline menjadi Completed Late.
13. Jika deadline tidak aktif, tidak ada status Overdue atau notifikasi keterlambatan.
14. Owner dapat melihat monitoring target untuk formulir yang menjadi kewenangannya.
15. Dashboard responden dan owner menampilkan data sesuai hak akses.
16. Progres tidak mengalami penghitungan ganda akibat request bersamaan atau pemrosesan ulang.
17. Riwayat dan waktu perubahan penting dapat ditelusuri.

## 18. Instruksi Review untuk Builder AI Studio

Sebelum menulis atau mengubah kode, lakukan review terhadap codebase aktual dan jawab hal berikut:

1. Identifikasi halaman Form Builder, halaman public form, dashboard responden, dashboard owner, model data forms/submissions, autentikasi, dan notifikasi yang benar-benar digunakan.
2. Jelaskan titik integrasi paling aman untuk Submission Target tanpa merusak alur submission dan kuota respons yang sudah ada.
3. Verifikasi apakah identitas responden tersedia dan dapat dipercaya pada setiap submission.
4. Usulkan skema data final sesuai database aktual, bukan berdasarkan asumsi dokumen.
5. Usulkan mekanisme deadline yang andal dan idempotent sesuai infrastruktur backend yang tersedia.
6. Identifikasi risiko security rules, backend authorization, race condition, duplikasi submission, serta penghapusan submission.
7. Buat rencana implementasi bertahap beserta file yang akan terdampak.
8. Jangan langsung mengimplementasikan sebelum poin keputusan pada Bagian 16 dibahas dan disetujui.

**Prioritas diskusi:** validitas identitas responden, aturan satu target aktif, hubungan target dengan submission, dan mekanisme deadline. Keempat hal ini menentukan integritas data fitur.

---

**Catatan akhir:** Dokumen ini merangkum keputusan dan rekomendasi hasil diskusi awal. Bagian yang diberi label rekomendasi atau belum diputuskan bukan keputusan final. Builder AI Studio harus memverifikasi semuanya terhadap codebase Forbiz aktual sebelum implementasi.
