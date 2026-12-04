# FORBUZ UX GUIDELINES
## Pedoman Pengalaman Pengguna dan Perilaku Interaksi

**Versi:** 1.0  
**Status:** Draft pedoman UX  
**Bahasa:** Indonesia dengan istilah teknis Inggris  
**Ruang lingkup:** Seluruh aplikasi Forbuz  
**Dokumen pasangan:** `FORBUZ_UI_DESIGN_SYSTEM.md`

---

## 0. Tujuan, ruang lingkup, dan cara membaca dokumen

Dokumen ini menetapkan standar tentang **bagaimana pengguna menyelesaikan pekerjaan dan bagaimana sistem merespons tindakan mereka**. Dokumen ini melengkapi UI Design System, tetapi tidak menggantikan aturan visual seperti warna, font, ikon, radius, shadow, dan ukuran komponen.

### 0.1 Tujuan

1. Membuat alur kerja Forbuz mudah dipahami dan dapat diprediksi.
2. Mengurangi langkah, pengulangan, dan kesalahan yang tidak perlu.
3. Menjelaskan status data dan hasil tindakan secara eksplisit.
4. Menjaga pengalaman yang sesuai dengan konteks peran dan hak akses.
5. Mencegah kehilangan data, duplikasi tindakan, dan kebingungan saat terjadi kegagalan.
6. Menjaga konsistensi pengalaman pada desktop dan perangkat mobile.

### 0.2 Sumber kebenaran dan batas informasi

Pedoman ini disusun dengan mengacu pada dokumentasi proyek yang tersedia:

- `PRODUCT_OVERVIEW.md`: tujuan produk, target pengguna, modul, role, alur kerja, dan business logic.
- `SYSTEM_ARCHITECTURE.md`: arsitektur frontend, API, SSE, polling, upload, dan integrasi layanan.
- `DATABASE_DOCUMENTATION.md`: struktur entitas dan status data.
- `SECURITY_AND_TECHNICAL_AUDIT.md`: kontrol keamanan dan temuan risiko teknis.

Dokumen tersebut merupakan basis informasi yang tersedia untuk penyusunan pedoman ini. Pedoman ini **bukan hasil audit ulang seluruh source code terkini**. Sebelum implementasi pada suatu halaman, developer/AI Studio tetap wajib memeriksa komponen, service, endpoint, state, dan permission aktual.

### 0.3 Penanda tingkat kepastian

Agar tidak mencampur fakta dan rekomendasi, gunakan klasifikasi berikut:

- **[FAKTA PRODUK]**: kemampuan atau perilaku yang secara eksplisit tercatat dalam dokumentasi proyek.
- **[ATURAN UX]**: standar perilaku yang wajib diterapkan pada pengembangan UI/UX.
- **[REKOMENDASI]**: peningkatan yang disarankan dan perlu pemeriksaan implementasi serta persetujuan bila mengubah perilaku produk.
- **[PERLU VERIFIKASI]**: detail yang tidak dapat dipastikan hanya dari dokumentasi yang tersedia.

Jangan mengubah rekomendasi menjadi klaim bahwa fitur sudah tersedia.

### 0.4 Prinsip non-regression

Penerapan pedoman ini tidak memberi izin untuk:
- Mengubah struktur database, API, permission, business logic, perhitungan, status, atau kontrak integrasi.
- Mengubah nama fitur, istilah bisnis, atau urutan proses yang sudah menjadi bagian dari workflow tanpa persetujuan produk.
- Menambahkan fitur, opsi, status, notifikasi, atau aksi yang belum didukung sistem.
- Menghilangkan kontrol keamanan untuk mengurangi jumlah langkah.
- Mengubah konten aktual hanya karena berbeda dari contoh dalam dokumen ini.

Perubahan UX yang membutuhkan perubahan backend harus dipisahkan sebagai usulan teknis dan dinilai dampaknya terlebih dahulu.

---

# 1. UX Philosophy & Principles

Forbuz menggunakan prinsip **Simple to Operate, Powerful to Manage**: pengguna dapat menyelesaikan tugas dengan alur yang jelas tanpa menghilangkan kemampuan pengelolaan yang memang dibutuhkan.

## 1.1 Prinsip inti

### A. Clarity before cleverness
Pengguna harus memahami:
- Di halaman atau konteks apa mereka berada.
- Data apa yang sedang dilihat atau diubah.
- Tindakan apa yang dapat dilakukan.
- Apa konsekuensi tindakan tersebut.

Jangan membuat interaksi tersembunyi atau bergantung pada tebakan.

### B. Minimize unnecessary effort
Kurangi langkah administratif, pengisian ulang, navigasi bolak-balik, dan konfirmasi yang tidak memberi nilai perlindungan. Namun jangan menghapus langkah validasi atau konfirmasi yang diperlukan untuk keamanan dan integritas data.

### C. Predictable behavior
Kontrol dengan fungsi yang sama harus memiliki perilaku yang sama di seluruh modul. Tombol Simpan, Hapus, Publikasikan, Kirim, dan Coba Lagi tidak boleh memiliki konsekuensi berbeda tanpa alasan kontekstual yang jelas.

### D. Feedback for every meaningful action
Setiap tindakan yang mengubah data atau memulai proses harus memberi respons yang dapat dipahami: sedang diproses, berhasil, gagal, atau membutuhkan tindakan lanjutan.

### E. Prevent errors instead of merely reporting them
Validasi sedekat mungkin dengan sumber kesalahan. Cegah submit ganda, tampilkan batas file sebelum upload, dan jelaskan konsekuensi perubahan sebelum pengguna mengonfirmasi.

### F. Preserve user context
Saat terjadi error, refresh, atau perpindahan langkah, pertahankan input dan konteks sejauh aman dan didukung implementasi. Jangan menghapus data formulir tanpa pemberitahuan.

### G. Role-aware, not role-confusing
Tampilkan tindakan sesuai hak akses aktual. Jangan membuat pengguna menyangka bahwa mereka memiliki kontrol yang sebenarnya hanya tersedia bagi Owner atau role tertentu.

### H. Mobile is a first-class context
Pengalaman mobile harus dirancang sebagai alur interaksi yang utuh, bukan sekadar layout desktop yang dipersempit.

## 1.2 Prioritas keputusan UX

Jika dua prinsip bertentangan, gunakan urutan prioritas berikut:

1. Keamanan, privasi, dan integritas data.
2. Kejelasan status dan konsekuensi tindakan.
3. Penyelesaian tugas utama pengguna.
4. Konsistensi perilaku.
5. Efisiensi langkah.
6. Preferensi dekoratif atau kenyamanan minor.

Contoh: jangan menghilangkan konfirmasi tindakan destruktif hanya demi menghemat satu tap.

---

# 2. User Roles & Experience Context

## 2.1 Model peran Forbuz

**[FAKTA PRODUK]** Forbuz membedakan tipe akun profil, relasi kolaborasi per resource, serta hak administratif/paket. Karena itu, `account_type` tidak boleh dianggap sebagai satu-satunya penentu akses semua resource.

| Konteks pengguna | Kebutuhan utama | Pengalaman yang relevan |
|---|---|---|
| Agency / Koordinator Proyek | Mengelola banyak kampanye, batch, share, recap, dan distribusi fee | Overview lintas proyek, pengelompokan, pemantauan, rekap |
| PIC / Tim Operasional | Mengelola kegiatan lapangan, slot, target submit, dan approvement | Status operasional, daftar kerja, tindakan review |
| Creator / Partner | Meninjau Shared Live Sheet dan menerima Recap Share | Akses terbatas sesuai relasi dan share yang diterima |
| Member / Responden / Talent | Mengisi form, mengklaim item, memantau kiriman, mengirim revisi | Form publik, status kiriman, instruksi revisi |
| Client / Guest Viewer | Memantau progres melalui tautan Shared Live Sheet | Tampilan pemantauan tanpa fitur pengelolaan yang tidak diizinkan |
| System Administrator | Mengelola maintenance dan memantau storage | Kontrol administratif yang terpisah dari workflow pengguna umum |

## 2.2 Konteks otorisasi

**[FAKTA PRODUK]**
- Owner resource memiliki kontrol penuh atas resource miliknya, termasuk form, pertanyaan, konfigurasi fee privat, Live Sheet Share, Sensitive Vault, owner release Take Item, dan penghapusan submission.
- Partner dengan koneksi aktif dapat mengakses kemampuan tertentu, termasuk Recap Share dan approvement apabila role `partner` diaktifkan dalam `approvementRoles`.
- Member/responden dapat mengisi form yang dipublikasikan, mengelola kiriman/target miliknya, mengajukan revisi saat status `revision`, serta mengklaim/melepas Take Item.
- Client/Guest Viewer mengakses Shared Live Sheet melalui token atau mode akses yang sesuai. Kemampuan approvement hanya tersedia bila role `client` diaktifkan.
- Sensitive Vault hanya dapat dibuka, diatur, dan diakses oleh Owner.

### Aturan UX

1. Tampilkan identitas konteks resource: nama form, batch, recap, atau daftar item yang sedang dikelola.
2. Jangan menyamakan label akun dengan hak akses resource.
3. Sebelum menampilkan aksi, periksa permission yang benar-benar diberikan oleh aplikasi/backend.
4. Jika aksi tidak tersedia, jangan tampilkan kontrol aktif yang akan selalu gagal. Jika informasi akses diperlukan, tampilkan penjelasan singkat.
5. Jika akses ditolak oleh server, tampilkan pesan akses yang aman dan arahkan pengguna ke langkah yang sah. Jangan membocorkan detail internal permission.
6. Jangan menganggap pemegang tautan share sebagai Owner.
7. Jangan pernah memberikan Partner, Member, atau Client akses Sensitive Vault berdasarkan asumsi atau kemudahan UX.

## 2.3 Role matrix sebagai acuan UX

Matriks ini merupakan ringkasan konteks yang didokumentasikan, bukan pengganti pemeriksaan otorisasi backend.

| Tugas | Owner | Partner | Member/Responden | Client |
|---|---|---|---|---|
| Mengelola form dan pertanyaan | Ya | Tidak secara umum | Tidak | Tidak |
| Mengisi form yang dipublikasikan | Dapat sesuai konteks | Dapat sesuai konteks | Ya | Tidak menjadi fungsi utama |
| Mengklaim/melepas Take Item | Owner dapat mengelola/release | Bergantung akses resource | Ya, untuk item miliknya | Tidak menjadi fungsi utama |
| Melihat Live Sheet | Ya | Melalui share/akses yang diizinkan | Bukan fungsi utama | Melalui share |
| Approvement | Sesuai konfigurasi workflow | Jika `partner` diaktifkan | Tidak sebagai reviewer | Jika `client` diaktifkan |
| Sensitive Vault | Owner saja | Tidak | Tidak | Tidak |
| Mengelola Recap | Owner | Menerima/mengelola share yang diberikan | Tidak | Tidak |

**[PERLU VERIFIKASI]** Setiap kombinasi permission yang lebih spesifik harus dicek di route dan service aktual sebelum mengubah tampilan atau menyimpulkan kemampuan.

---

# 3. Navigation & Information Architecture

## 3.1 Prinsip navigasi

1. Navigasi utama harus konsisten antarhalaman.
2. Nama menu harus menggunakan istilah yang dipahami pengguna dan konsisten dengan istilah produk.
3. Pengguna harus dapat mengenali lokasi saat ini dan konteks resource yang sedang dibuka.
4. Jangan menempatkan aksi utama jauh dari data yang menjadi objek aksi tersebut.
5. Hindari menu yang terlalu dalam jika tugas sering dilakukan.
6. Jangan menambahkan menu hanya untuk mengakomodasi fitur yang belum tersedia.

## 3.2 Navigasi antarhalaman

- Perpindahan halaman harus mempertahankan konteks yang relevan bila pengguna kembali.
- Jika halaman memiliki filter, tab, atau pilihan batch, jangan reset tanpa alasan yang jelas.
- Tautan langsung seperti `/f/:formId`, `/take/:listId`, `/submitted/:submissionId`, `/share/:shareToken`, `/u/:username`, dan `/invite/:inviteToken` harus memberikan konteks yang sesuai dengan resource.
- Jika resource tidak ditemukan, kedaluwarsa, atau tidak dapat diakses, tampilkan state yang berbeda secara jelas apabila backend membedakan kondisi tersebut.
- Jangan mengarahkan semua kondisi gagal ke pesan generik “Terjadi kesalahan” jika ada pesan aman yang lebih spesifik.

## 3.3 Navigasi mobile

- Prioritaskan menu dan tugas yang paling sering digunakan.
- Jangan menyembunyikan status penting hanya karena ruang layar terbatas.
- Gunakan bottom sheet atau modal hanya bila sesuai kompleksitas pilihan dan pola aplikasi.
- Tutup menu setelah navigasi berhasil, bukan sebelum tindakan yang berpotensi gagal.
- Pastikan tombol kembali tidak menghilangkan input yang belum disimpan.

## 3.4 Tab dan filter

**[ATURAN UX]**
- Tab digunakan untuk berpindah antar-subview yang setara, bukan untuk menjalankan aksi.
- Tab aktif harus tetap terlihat dan memiliki state semantik yang benar.
- Filter harus menjelaskan cakupan data yang sedang ditampilkan.
- Jika filter memengaruhi hasil, tampilkan indikator filter aktif dan sediakan cara untuk menghapusnya.
- Jangan reset filter secara diam-diam ketika pengguna berpindah tab jika hal itu membuat hasil berubah secara tidak terduga.

---

# 4. User Flow & Task Design

## 4.1 Standar perancangan alur

Setiap fitur baru atau perubahan fitur harus memiliki:
1. **Entry point** — dari mana pengguna memulai.
2. **Goal** — hasil yang ingin dicapai.
3. **Preconditions** — syarat sebelum tindakan dapat dilakukan.
4. **Main path** — langkah normal.
5. **Alternative path** — jalur yang sah untuk kondisi berbeda.
6. **Failure path** — apa yang terjadi jika proses gagal.
7. **Completion state** — bagaimana pengguna tahu tugas selesai.
8. **Permission context** — siapa yang boleh menjalankan tugas.

Hindari membuat alur yang hanya mendokumentasikan jalur sukses.

## 4.2 Contoh aktual: onboarding dan pengamanan akun

**[FAKTA PRODUK]** Pengguna dapat menggunakan Instant Register yang membuat username dan password sementara untuk sekali lihat, atau masuk dengan Google. Sebelum membeli Pass berbayar, akun harus diamankan dengan email valid dan password atau Google yang tertaut.

**[ATURAN UX]**
- Jelaskan bahwa kredensial hasil Instant Register perlu disimpan oleh pengguna.
- Password sementara yang hanya ditampilkan sekali harus diberi instruksi yang jelas sebelum pengguna meninggalkan layar.
- Jangan menyamarkan proses pengamanan akun sebagai gangguan yang tidak berkaitan dengan checkout.
- Jika akun belum memenuhi prasyarat pembelian, jelaskan item yang belum lengkap dan berikan jalur menuju pengaturan akun.
- Jangan mengklaim bahwa kredensial dapat dipulihkan jika kemampuan pemulihan tersebut tidak tersedia.

**[PERLU VERIFIKASI]** Mekanisme pemulihan username/password, reset password, dan detail tampilan onboarding perlu dicek pada implementasi terkini sebelum menambahkan instruksi spesifik.

## 4.3 Contoh aktual: pembuatan dan publikasi Form

**[FAKTA PRODUK]** Owner membuat draft kosong atau dari template, menyusun pertanyaan, mengatur jadwal, batas respons, approvement, submission target, Take Item List, dan fee, lalu memublikasikan form. Tipe pertanyaan yang tercatat meliputi `short_text`, `long_text`, `choice`, `upload_file`, `choice_team`, `social_media`, `read_only_text`, `content_block`, dan `separator`.

**[ATURAN UX]**
- Bedakan dengan jelas status draft dan published.
- Kelompokkan pengaturan berdasarkan tujuan: isi pertanyaan, jadwal/respons, workflow, target, Take Item, dan fee.
- Tampilkan ringkasan konfigurasi penting sebelum publikasi jika tersedia dalam alur aktual.
- Validasi field yang wajib sebelum publikasi dan arahkan pengguna ke field bermasalah.
- Jangan mengaktifkan atau menampilkan tipe komponen yang masih berupa placeholder nonaktif.
- Jangan mengubah aturan kuota atau batas paket saat mendesain ulang alur.
- Sebelum meninggalkan editor, berikan indikasi bila ada perubahan yang belum tersimpan jika mekanisme tersebut didukung.

**[REKOMENDASI]** Sediakan checklist kesiapan publikasi yang merangkum konfigurasi penting. Ini adalah usulan UX, bukan klaim bahwa checklist sudah ada.

## 4.4 Contoh aktual: responden mengisi Form

**[FAKTA PRODUK]** Responden membuka `/f/:formId`, mengisi jawaban, dapat mengunggah file reguler atau sensitif, memilih/mengklaim Take Item jika form terhubung, memilih Submission Target bila relevan, lalu menekan Kirim. Backend memvalidasi jadwal dan batas respons, mengelola klaim item secara transaksional, menyimpan submission, memperbarui response count dan target.

**[ATURAN UX]**
- Jelaskan konteks form dan instruksi sebelum pengguna mulai mengisi.
- Label pertanyaan, required state, format, dan batas unggahan harus jelas.
- Validasi sedekat mungkin dengan field.
- Pertahankan jawaban ketika validasi gagal atau proses kirim gagal, selama aman dan didukung.
- Saat submit berjalan, cegah pemicu submit berulang.
- Jangan menyatakan submission berhasil sebelum server mengonfirmasi.
- Setelah berhasil, tampilkan konfirmasi dan identitas/rujukan submission jika tersedia.
- Jangan menganggap item sudah claimed hanya karena pengguna memilih item; status final mengikuti hasil server.

## 4.5 Contoh aktual: Take Item

**[FAKTA PRODUK]** Item memiliki status `available`, `reserved`, atau `claimed`. Reservasi sementara memiliki `taken_until` dan dapat dilepas otomatis setelah kedaluwarsa saat item dibaca/diakses atau diklaim ulang. Klaim permanen terikat pada `submissionId`. Terdapat owner release dan respondent release.

**[ATURAN UX]**
- Status item harus dapat dibedakan secara tekstual, bukan hanya warna.
- Untuk item reserved, tampilkan keterangan bahwa item sedang ditahan sementara bila informasi waktu tersedia.
- Jangan menampilkan item reserved sebagai claimed.
- Jelaskan bahwa reservasi bersifat sementara jika durasi reservasi diberlakukan.
- Jika klaim gagal karena item sudah diambil pengguna lain, perbarui daftar dan berikan opsi memilih item lain.
- Setelah release, tampilkan status baru hanya setelah server mengonfirmasi.
- Bedakan tindakan release oleh Owner dari release oleh Responden bila keduanya tersedia.

**[REKOMENDASI]** Jika ada countdown reservasi, gunakan waktu server sebagai acuan dan hindari menjanjikan item tetap tersedia setelah timer habis.

## 4.6 Contoh aktual: Live Sheet dan Approvement

**[FAKTA PRODUK]** Owner, Partner, atau Client yang memiliki akses dapat memantau submission melalui LiveSheetPage atau SharedLiveSheetPage. Status approvement yang tercatat adalah `pending`, `approved`, `revision`, dan `rejected`; reviewer dapat menyertakan catatan. Ketika status `revision`, responden menerima notifikasi dan dapat mengirim ulang melalui `/submitted/:submissionId`.

**[ATURAN UX]**
- Tampilkan status submission dengan label yang konsisten.
- Tampilkan identitas submission dan konteks form/batch agar reviewer tidak salah memproses data.
- Tindakan perubahan status harus menjelaskan konsekuensi.
- Catatan revisi harus mudah dikaitkan dengan submission yang tepat.
- Jangan menampilkan aksi approvement kepada role yang tidak diizinkan oleh konfigurasi.
- Jika perubahan status gagal, pertahankan pilihan sebelumnya dan tampilkan error yang dapat ditindaklanjuti.
- Setelah perubahan berhasil, perbarui status dan berikan feedback.
- Jangan menyamakan `rejected` dengan `revision`; keduanya memiliki konsekuensi berbeda.

**[PERLU VERIFIKASI]** Apakah catatan wajib pada setiap status, apakah status dapat diubah kembali, dan apakah ada aturan transisi khusus harus diperiksa pada implementasi aktual.

## 4.7 Contoh aktual: revisi submission

**[FAKTA PRODUK]** Responden dapat mengirim ulang jawaban saat submission berstatus `revision` melalui `/submitted/:submissionId`.

**[ATURAN UX]**
- Tampilkan alasan/catatan revisi yang diberikan reviewer jika tersedia.
- Tunjukkan jawaban atau lampiran yang perlu diperbaiki bila konteks tersebut tersedia.
- Jangan membuat pengguna mengisi ulang semua data jika sistem mendukung pengeditan jawaban yang relevan.
- Tampilkan bahwa pengiriman ulang akan memperbarui submission yang sedang direvisi, bukan membuat submission baru, hanya jika itu sesuai implementasi aktual.
- Setelah revisi dikirim, tampilkan konfirmasi dan status terbaru dari server.

## 4.8 Contoh aktual: Shared Live Sheet

**[FAKTA PRODUK]** Live Sheet dapat dibagikan melalui `activeShareToken`, `clientShareToken`, dan `partnerShareToken`, dengan mode akses `public` atau `team_only`. Client dan Partner memiliki konteks akses berbeda.

**[ATURAN UX]**
- Sebelum membuat atau membagikan tautan, jelaskan siapa yang dapat mengaksesnya dan cakupan data yang dibagikan.
- Bedakan tautan Partner dan Client secara eksplisit.
- Tampilkan mode akses yang sedang aktif.
- Jangan mengasumsikan tautan public sama dengan tautan team_only.
- Berikan feedback saat tautan dibuat, dinonaktifkan, atau diperbarui jika tindakan tersebut tersedia.
- Jangan tampilkan token rahasia secara berlebihan atau menyimpannya di area yang tidak semestinya.
- Pastikan tampilan Shared Live Sheet tidak menyiratkan bahwa viewer dapat mengelola form jika mereka hanya memiliki akses pemantauan.

## 4.9 Contoh aktual: Recap, Recap Share, dan Earnings

**[FAKTA PRODUK]** Owner memilih beberapa form ke dalam Recap, mengatur pembagian fee dan status pembayaran, membagikan recap ke Partner melalui Recap Share dengan alur terima/tolak, memperbarui earnings ledger, dan mengekspor PDF/Excel/CSV.

**[ATURAN UX]**
- Bedakan nilai total, bagian penerima, dan status pembayaran.
- Tampilkan mata uang dan konteks periode/rekap secara konsisten.
- Sebelum membagikan recap, jelaskan penerima dan informasi yang akan dibagikan.
- Bedakan status share (misalnya diterima/ditolak sesuai implementasi) dari status pembayaran.
- Jangan menyimpulkan pembayaran berhasil hanya karena recap dibagikan atau diterima.
- Pada ekspor, jelaskan format file dan cakupan data yang diekspor.
- Jika proses ekspor gagal, jangan menghapus konfigurasi recap.

## 4.10 Contoh aktual: Finance dan Billing

**[FAKTA PRODUK]** Forbuz memiliki paket Starter, PIC Pass, Creator Pass, dan Agency Pass; Pass berbayar berdurasi 30 hari per transaksi dan tidak menggunakan auto-debit menurut dokumentasi produk. Checkout menggunakan Paymenku QRIS, dan aktivasi paket dilakukan setelah verifikasi transaksi.

**[ATURAN UX]**
- Bedakan harga yang ditagihkan saat checkout dari harga normal/referensi bila keduanya ditampilkan.
- Jelaskan durasi Pass dan bahwa tidak ada auto-debit bila informasi itu ditampilkan.
- Tampilkan status transaksi sesuai status backend, bukan berdasarkan halaman checkout yang baru dibuka.
- Jangan menyatakan paket aktif sebelum pembayaran diverifikasi dan diterapkan.
- Jika status pembayaran belum pasti, gunakan status menunggu verifikasi dan berikan cara memeriksa kembali bila tersedia.
- Hindari mendorong pengguna mengulang pembayaran ketika transaksi sebelumnya masih pending.
- Jangan menampilkan klaim harga, kuota, atau fitur paket yang tidak sesuai `src/config/plans.ts`.

---

# 5. Interaction Behavior

## 5.1 Aturan umum tindakan

Setiap kontrol harus memiliki satu tujuan yang jelas. Label aksi harus menjelaskan hasil, bukan hanya “OK” atau “Lanjut” bila konteksnya tidak jelas.

| Jenis kontrol | Perilaku UX |
|---|---|
| Button | Menjalankan satu aksi yang jelas |
| Link | Berpindah ke halaman/resource lain |
| Toggle | Mengubah pengaturan boolean |
| Tab | Berpindah antar-view setara |
| Dropdown | Memilih satu atau beberapa opsi |
| Modal | Menyelesaikan tugas fokus tanpa kehilangan konteks |
| Popover | Menampilkan informasi/aksi kontekstual ringan |
| Checkbox | Mengubah pilihan independen atau persetujuan |
| Radio | Memilih satu opsi dari kelompok |
| Retry | Mengulang proses yang aman untuk diulang |

## 5.2 Double submission dan idempotency

- Setelah pengguna memulai aksi mutasi, nonaktifkan pemicu berulang sampai hasil diketahui.
- Untuk aksi yang dapat dipanggil ulang secara aman, gunakan mekanisme idempotensi backend bila tersedia.
- Jangan mengandalkan disabled button sebagai satu-satunya proteksi terhadap duplikasi.
- Jika hasil request tidak diketahui karena koneksi terputus, jangan otomatis mengirim ulang aksi non-idempotent tanpa memeriksa status.
- Berikan pesan seperti “Memeriksa status pengiriman…” hanya jika aplikasi benar-benar melakukan pemeriksaan tersebut.

## 5.3 Confirmation

Gunakan konfirmasi bila:
- Aksi menghapus atau menghilangkan data.
- Aksi mengubah akses/share.
- Aksi dapat mengubah status yang berdampak pada pengguna lain.
- Aksi sulit dibatalkan.
- Aksi membuka atau mengubah akses ke data sensitif.

Jangan meminta konfirmasi untuk setiap navigasi atau perubahan ringan yang dapat dibatalkan dengan mudah.

Konfirmasi harus menyebutkan objek dan konsekuensi. Contoh: “Hapus formulir [nama]?” lebih jelas daripada “Apakah Anda yakin?”.

## 5.4 Toggle

- Perubahan harus mencerminkan status aktual.
- Jika toggle memanggil API, tampilkan state pending.
- Jika penyimpanan gagal, kembalikan tampilan ke nilai server atau tampilkan status belum tersimpan secara eksplisit.
- Jangan mengubah toggle secara optimistik tanpa strategi rollback yang benar.
- Jelaskan dampak pengaturan dengan label atau helper text.

## 5.5 Modal dan bottom sheet

- Modal harus memiliki tujuan tunggal dan judul yang jelas.
- Pertahankan konteks halaman asal.
- Sediakan cara menutup yang jelas.
- Jika ada input belum tersimpan, tangani penutupan sesuai risiko kehilangan data.
- Pada mobile, modal tidak boleh menutupi seluruh viewport tanpa alasan kuat.
- Gunakan bottom sheet untuk pilihan/aksi ringkas yang cocok dengan konteks mobile, bukan untuk formulir panjang yang lebih tepat menjadi halaman.
- Jangan membuka modal bertingkat tanpa kebutuhan yang kuat.

## 5.6 Retry

- Tampilkan Retry hanya bila pengulangan memang relevan.
- Jelaskan apa yang akan diulang.
- Jangan mengulang transaksi pembayaran atau submit non-idempotent secara buta.
- Pertahankan data pengguna saat retry.
- Bedakan retry untuk memuat ulang data dari retry untuk mengirim mutasi.

---

# 6. Feedback & System Response

## 6.1 Model feedback standar

Setiap proses harus memiliki lifecycle yang bisa dipahami:

1. **Idle** — belum ada proses.
2. **Pending/Loading** — proses sedang berjalan.
3. **Success** — server mengonfirmasi berhasil.
4. **Error** — proses gagal.
5. **Unknown/Pending confirmation** — hasil belum diketahui, misalnya koneksi terputus setelah request dikirim.

Jangan menyamakan timeout dengan kegagalan pasti. Server mungkin telah memproses request walaupun browser tidak menerima respons.

## 6.2 Bahasa feedback

Gunakan pesan:
- Singkat dan spesifik.
- Menyebutkan apa yang terjadi.
- Menyebutkan tindakan berikutnya bila ada.
- Tidak menyalahkan pengguna.
- Tidak membeberkan stack trace, query SQL, token, atau detail internal.

Contoh:
- Baik: “File gagal diunggah. Periksa koneksi lalu coba lagi.”
- Kurang baik: “Upload error.”
- Baik: “Perubahan belum tersimpan. Coba simpan kembali.”
- Kurang baik: “Something went wrong.”

## 6.3 Success feedback

- Tampilkan setelah server mengonfirmasi.
- Sebutkan objek yang berhasil diproses bila relevan.
- Jangan membuat toast sukses permanen untuk setiap perubahan kecil.
- Untuk proses penting seperti submit, publikasi, pembayaran, atau pembagian recap, gunakan konfirmasi yang cukup jelas dan dapat ditemukan kembali bila perlu.

## 6.4 Error feedback

- Tempatkan error dekat dengan kontrol atau data yang bermasalah.
- Untuk error halaman, tampilkan ringkasan dan opsi pemulihan.
- Jangan menampilkan kode HTTP sebagai satu-satunya penjelasan.
- Kode seperti `429` dapat ditampilkan sebagai detail sekunder bila membantu support, bukan menggantikan bahasa pengguna.
- Jangan menyatakan data hilang kecuali sistem memang memastikan demikian.

## 6.5 Loading dan progress

- Gunakan loading pada kontrol yang memulai proses.
- Untuk proses panjang, tampilkan progress jika progress aktual dapat diukur.
- Jangan membuat persentase palsu.
- Jangan memblokir seluruh halaman jika hanya satu panel yang sedang memuat.
- Pertahankan layout agar loading tidak menyebabkan pergeseran konten besar.

## 6.6 Realtime feedback

**[FAKTA ARSITEKTUR]** Aplikasi menggunakan satu koneksi SSE bersama dengan fallback polling, sinkronisasi saat tab kembali aktif, dan saat jaringan pulih. Beberapa data tertentu menggunakan polling tersendiri.

**[ATURAN UX]**
- Perubahan realtime harus terlihat tanpa membuat pengguna kehilangan konteks.
- Jangan mengubah fokus keyboard atau posisi scroll secara tidak perlu ketika data diperbarui.
- Jika koneksi realtime terputus dan status koneksi dapat diketahui, jelaskan bahwa data mungkin belum mutakhir.
- Setelah koneksi pulih, sinkronkan data dan hindari menampilkan status stale sebagai data terbaru.
- Jangan mengklaim “real-time” untuk data yang sebenarnya hanya diperbarui melalui polling berkala.

---

# 7. State Management Experience

## 7.1 State yang wajib dipertimbangkan

Setiap halaman atau komponen data harus dievaluasi untuk state berikut:

| State | Makna | Respons UX |
|---|---|---|
| Initial | Data belum diminta/ditampilkan | Tampilkan struktur awal yang jelas |
| Loading | Data sedang dimuat | Skeleton atau indikator yang sesuai |
| Empty | Permintaan berhasil tetapi belum ada data | Jelaskan kondisi dan langkah berikutnya |
| Populated | Data tersedia | Tampilkan data dan aksi yang diizinkan |
| Partial | Sebagian data berhasil dimuat | Jelaskan bagian yang belum tersedia |
| Error | Permintaan gagal | Tampilkan error dan pemulihan |
| Disabled | Aksi tidak dapat dilakukan | Jelaskan alasan bila relevan |
| Stale | Data mungkin belum terbaru | Tampilkan indikasi dan mekanisme refresh jika tersedia |
| Offline | Koneksi terputus | Jelaskan batas kemampuan dan pertahankan input lokal bila aman |

## 7.2 Empty state

Empty state harus menjawab:
- Mengapa belum ada data?
- Apakah ini kondisi normal?
- Apa langkah berikutnya?

Contoh kontekstual:
- Daftar form kosong: arahkan ke pembuatan form bila pengguna memiliki izin.
- Recap kosong: jelaskan bahwa belum ada recap yang dibuat atau dipilih.
- Submission kosong: bedakan antara belum ada respons dan data gagal dimuat.
- Take Item kosong: bedakan daftar tanpa item dari daftar yang tidak dapat diakses.

Jangan menampilkan tombol Create kepada role yang tidak memiliki izin membuat resource.

## 7.3 Error state dan pemulihan

- Sediakan Retry untuk kegagalan pemuatan data yang aman diulang.
- Pertahankan input form bila proses simpan gagal.
- Jangan menghapus hasil upload yang sudah berhasil hanya karena field lain gagal, kecuali mekanisme aktual memang mengharuskannya.
- Jelaskan bila pengguna perlu login kembali karena sesi berakhir.
- Jika maintenance mode mengunci mutasi, jelaskan bahwa tindakan sementara tidak dapat dilakukan dan jangan terus menampilkan tombol submit seolah dapat digunakan.

## 7.4 Data stale dan refresh

- Bedakan refresh manual dari pembaruan realtime.
- Jangan menghapus filter atau posisi pengguna ketika refresh.
- Untuk tabel Live Sheet, hindari mengganti seluruh tabel jika pembaruan parsial dapat mempertahankan konteks.
- Jika data berubah akibat pengguna lain, tampilkan perubahan secara terarah bila memungkinkan.

---

# 8. Form & Data Entry Experience

## 8.1 Form sebagai alur kerja utama

Form Builder dan Form Fill merupakan area inti Forbuz. Desain pengalaman harus meminimalkan kesalahan tanpa mengurangi kontrol konfigurasi.

## 8.2 Label dan instruksi

- Setiap field harus memiliki label yang jelas.
- Tampilkan format, contoh, batas, atau syarat sebelum pengguna mengisi.
- Tandai field wajib dan opsional secara konsisten.
- Jangan menggunakan placeholder sebagai satu-satunya label.
- Instruksi harus spesifik pada pertanyaan atau field yang bersangkutan.

## 8.3 Validasi

- Validasi format sedini mungkin.
- Validasi server tetap menjadi sumber keputusan final.
- Pesan validasi menyebutkan cara memperbaiki, bukan hanya menyebut “invalid”.
- Jangan menghapus nilai field ketika validasi gagal.
- Ringkas error form di bagian yang mudah ditemukan jika banyak field bermasalah, lalu fokuskan ke field terkait.
- Jangan menampilkan validasi seolah gagal sebelum pengguna memiliki kesempatan mengisi field, kecuali validasi awal memang diperlukan.

## 8.4 Upload file

**[FAKTA PRODUK/ARSITEKTUR]**
- File reguler diunggah ke Cloudinary melalui proses signature/fallback yang didokumentasikan.
- File sensitif menggunakan jalur upload server dan dienkripsi AES-256-GCM sebelum disimpan pada R2 atau fallback lokal/memori.
- Komponen upload memiliki pengaturan, dan audit teknis mencatat perlunya konsistensi validasi batas ukuran/jenis file.

**[ATURAN UX]**
- Tampilkan batas ukuran dan jenis file berdasarkan konfigurasi aktual sebelum pengguna memilih file.
- Bedakan unggahan reguler dan unggahan sensitif dengan penjelasan yang tidak menakut-nakuti tetapi jujur.
- Tampilkan nama file, status upload, dan hasil upload.
- Jangan menampilkan file sebagai berhasil diunggah sebelum proses selesai.
- Jika upload gagal, jelaskan file mana yang gagal dan apakah pengguna dapat mencoba kembali.
- Jangan menampilkan URL unduhan publik untuk file sensitif.
- Jangan mengklaim bahwa file sensitif hanya dapat dibaca oleh pemilik secara kriptografis di luar jaminan yang didokumentasikan. Secara produk, akses aplikasi Sensitive Vault dibatasi kepada Owner; rincian keamanan infrastruktur harus mengikuti audit teknis.

## 8.5 Draft dan perubahan belum tersimpan

**[REKOMENDASI]**
- Berikan indikator perubahan belum tersimpan bila editor tidak melakukan autosave.
- Jika autosave ada, tampilkan status seperti menyimpan/tersimpan/gagal hanya berdasarkan hasil aktual.
- Saat pengguna berpindah halaman, beri peringatan bila perubahan akan hilang.
- Jangan menjanjikan autosave jika mekanisme tersebut belum ada.

## 8.6 Data entry pada mobile

- Gunakan input type dan keyboard virtual yang sesuai dengan data.
- Jangan menutupi field aktif dengan modal atau footer yang menghalangi keyboard.
- Pastikan tombol submit tetap dapat dijangkau.
- Hindari input terlalu rapat.
- Pertahankan posisi field ketika validasi menampilkan pesan.

---

# 9. Mobile UX & Responsive Interaction

## 9.1 Prinsip mobile

Mobile memiliki konteks penggunaan yang berbeda: layar terbatas, input sentuh, keyboard virtual, koneksi yang dapat berubah, dan kemungkinan penggunaan sambil bergerak.

## 9.2 Aturan

1. Tampilkan informasi utama sebelum detail sekunder.
2. Hindari tabel lebar tanpa strategi responsive.
3. Gunakan pola kartu/list untuk data tabular bila lebih mudah dipindai.
4. Jangan mengandalkan hover untuk menemukan aksi.
5. Pastikan target sentuh nyaman.
6. Modal tidak boleh menutupi hampir seluruh layar untuk pilihan sederhana.
7. Form panjang harus memiliki urutan dan progress yang mudah dipahami bila memang multi-step.
8. Sticky action bar tidak boleh menutupi field atau pesan validasi.
9. Jangan membuat pengguna harus melakukan horizontal scroll untuk membaca informasi utama jika dapat dihindari.
10. Jangan menghilangkan informasi status penting demi menghemat ruang.

## 9.3 Live Sheet pada mobile

**[REKOMENDASI]**
- Prioritaskan informasi identitas submission dan status.
- Sediakan detail row atau tampilan detail bila kolom tabel tidak muat.
- Pertahankan akses ke aksi approvement yang diizinkan.
- Jangan mengubah status hanya melalui gesture yang mudah terpencet.
- Jika operasi tabel hanya nyaman di desktop, sediakan alternatif mobile yang tetap fungsional.

## 9.4 Modal, bottom sheet, dan pemilihan komponen

- Untuk daftar pilihan panjang, gunakan pola pencarian/filter jika didukung.
- Untuk pilihan ringkas, gunakan popover atau bottom sheet.
- Batasi tinggi panel dan sediakan scroll internal.
- Hindari latar modal putih besar yang membuat konten di belakang hilang total jika konteks masih penting.
- Animasi harus singkat dan tidak menghambat interaksi.
- Hormati `prefers-reduced-motion`.

---

# 10. Privacy, Security & Trust Experience

## 10.1 Prinsip

Keamanan harus dijelaskan melalui pengalaman yang jelas. Jangan mengorbankan kontrol akses demi mengurangi langkah.

## 10.2 Visibilitas profil

**[FAKTA PRODUK]** Kontak, informasi pembayaran, dan informasi lain memiliki pengaturan visibility scope `private`, `team`, dan `public`. Relasi `team` memeriksa koneksi aktif.

**[ATURAN UX]**
- Jelaskan perbedaan Private, Team, dan Public sebelum pengguna menyimpan pengaturan.
- Tampilkan cakupan siapa yang dapat melihat informasi, bukan hanya istilah teknis.
- Jangan menyamakan `team` dengan semua pengguna yang login.
- Jangan menampilkan informasi rekening atau kontak melebihi visibility yang diizinkan.
- Masking harus dipertahankan pada tampilan yang memang memerlukan penyamaran.

## 10.3 Shared links

- Jelaskan siapa yang dapat membuka tautan.
- Bedakan akses publik, team-only, partner, dan client sesuai konfigurasi aktual.
- Jika tautan dinonaktifkan atau diganti, jelaskan konsekuensi bagi pemegang tautan lama bila informasi itu tersedia.
- Jangan menampilkan data di luar cakupan share.
- Jangan menambahkan klaim bahwa link memiliki expiry atau password jika fitur tersebut tidak terdokumentasi.

## 10.4 Sensitive Vault

**[FAKTA PRODUK]**
- File sensitif dienkripsi dengan AES-256-GCM di server.
- Akses lihat/unduh khusus Owner menggunakan password brankas per formulir.
- Token buka vault berdurasi 15 menit dan akses dicatat pada audit log.

**[ATURAN UX]**
- Jelaskan bahwa Owner perlu membuka vault sebelum mengakses file sensitif.
- Jangan menyimpan atau menampilkan password vault dalam bentuk teks biasa setelah proses selesai.
- Beri feedback jika vault terkunci atau token akses kedaluwarsa.
- Saat sesi unlock berakhir, minta Owner membuka kembali vault melalui alur resmi.
- Jangan mengizinkan role lain melewati alur unlock.
- Catat dan tampilkan status akses hanya sesuai informasi yang aman untuk pengguna.

**[CATATAN TEKNIS]** Audit keamanan mencatat risiko pada fallback penyimpanan dan pengelolaan master key. UX tidak boleh menyatakan keamanan absolut atau “zero-knowledge” tanpa perubahan teknis yang benar-benar telah diverifikasi.

## 10.5 Sesi dan autentikasi

- Jika sesi tidak valid/kedaluwarsa, jelaskan bahwa pengguna perlu login kembali.
- Pertahankan draft lokal hanya bila aman dan tidak mengandung data sensitif yang tidak seharusnya disimpan.
- Jangan meminta password berulang tanpa alasan.
- Jangan pernah menampilkan token sesi, secret, atau detail internal autentikasi dalam pesan UI.
- Proses keamanan tambahan tidak boleh dihapus hanya karena dianggap mengganggu.

## 10.6 Maintenance mode

**[FAKTA PRODUK]** Maintenance mode memiliki fase `normal`, `countdown`, dan `locked`. Pada fase locked, mutasi tertentu diblokir dengan respons 503, dengan pengecualian teknis yang didokumentasikan.

**[ATURAN UX]**
- Berikan pemberitahuan sebelum maintenance bila fase countdown aktif dan informasi jadwal tersedia.
- Saat locked, jelaskan bahwa perubahan data sementara tidak dapat dilakukan.
- Jangan biarkan tombol mutasi terlihat aktif jika sistem sedang menolak mutasi.
- Jangan menganggap semua halaman baca ikut terkunci jika backend masih mengizinkannya.
- Setelah layanan pulih, pengguna harus dapat memuat ulang data dan memeriksa apakah tindakan sebelumnya berhasil.

---

# 11. Real-time & Collaboration UX

## 11.1 Prinsip kolaborasi

Forbuz digunakan lintas Owner, PIC, Partner, Member, dan Client. UX harus membantu pengguna memahami:
- Resource apa yang sedang dibagikan.
- Siapa yang memiliki akses.
- Siapa yang dapat mengubah data.
- Status terbaru yang diketahui.
- Apakah data mungkin sedang diperbarui oleh pengguna lain.

## 11.2 SSE dan polling

**[FAKTA ARSITEKTUR]** Arsitektur menggunakan SSE bersama, fallback polling, sinkronisasi ketika tab aktif kembali, serta sinkronisasi ketika jaringan pulih. Beberapa data memakai polling berkala.

**[ATURAN UX]**
- Jangan membuat notifikasi perubahan data mengganggu tugas yang sedang berjalan.
- Jangan memindahkan fokus atau scroll secara otomatis.
- Saat ada perubahan pada record yang sedang diedit, hindari menimpa input pengguna secara diam-diam.
- Berikan indikator data terbaru/stale jika status koneksi tersedia.
- Jangan mengklaim bahwa semua bagian aplikasi selalu realtime.

## 11.3 Konflik perubahan

**[REKOMENDASI]**
- Jika dua pengguna mengubah resource yang sama dan backend mendeteksi konflik, tampilkan bahwa data telah berubah dan minta pengguna memuat versi terbaru atau meninjau perubahan.
- Jangan menimpa perubahan pengguna tanpa informasi.
- Jika backend belum memiliki version conflict handling, jangan membuat UI seolah konflik sudah dapat diselesaikan otomatis.

## 11.4 Notifikasi

**[FAKTA PRODUK]** Notifikasi dalam aplikasi mencakup perubahan approvement, target, undangan tim, Recap Share, billing, dan peringatan penyimpanan.

**[ATURAN UX]**
- Notifikasi harus menjelaskan peristiwa dan resource terkait.
- Klik notifikasi harus menuju konteks yang relevan bila deep link tersedia.
- Bedakan notifikasi informasional dari tindakan yang membutuhkan respons.
- Jangan mengirim notifikasi sukses untuk event yang belum dikonfirmasi.
- Jangan mengarang notifikasi untuk event yang belum diimplementasikan.

---

# 12. Error Prevention & Recovery

## 12.1 Prinsip recovery

Error handling harus menjawab tiga hal:
1. Apa yang gagal?
2. Apakah data/tindakan sebelumnya sudah tersimpan?
3. Apa langkah aman berikutnya?

## 12.2 Skenario penting

| Skenario | Aturan UX |
|---|---|
| Submit form timeout | Jangan langsung menyuruh submit ulang; periksa status jika kemampuan tersedia dan pertahankan jawaban |
| Upload gagal | Identifikasi file yang gagal dan sediakan retry yang aman |
| Item telah diklaim orang lain | Refresh status item dan minta pengguna memilih item lain |
| Session expired | Arahkan login kembali dan pertahankan data non-sensitif jika aman |
| Approvement gagal | Pertahankan status sebelumnya dan catatan yang belum terkirim |
| Payment pending | Jangan memicu checkout baru tanpa menjelaskan transaksi yang masih berjalan |
| Realtime terputus | Tampilkan bahwa data mungkin tidak terbaru jika status koneksi diketahui |
| Maintenance locked | Jelaskan mutasi sementara tidak tersedia |
| Share access denied | Jelaskan akses tidak tersedia tanpa membocorkan data resource |
| Vault unlock expired | Minta Owner membuka vault kembali |

## 12.3 Error code dan pesan pengguna

- HTTP status dan kode internal adalah detail teknis.
- UI harus menerjemahkan error menjadi bahasa yang relevan.
- Kode error boleh ditampilkan sebagai detail sekunder untuk dukungan teknis.
- Jangan menampilkan stack trace, query, path server, atau rahasia.
- Pesan harus konsisten antara toast, inline alert, dan halaman error.

## 12.4 Retry policy

**[FAKTA ARSITEKTUR]** `apiFetch` memiliki retry otomatis untuk metode GET pada status transien tertentu (`0`, `408`, `502`, `503`).

**[ATURAN UX]**
- Jangan menambahkan retry otomatis pada operasi mutasi tanpa analisis idempotensi.
- Jangan menampilkan beberapa indikator retry yang saling bertentangan.
- Jika retry otomatis terjadi, pengguna tidak perlu menerima pesan error sementara yang menyesatkan.
- Jika retry gagal, tampilkan status akhir dan langkah berikutnya.
- Pastikan retry tidak menghapus input atau pilihan.

---

# 13. Accessibility & Usability

## 13.1 Aksesibilitas interaksi

- Semua aksi utama harus dapat diakses menggunakan keyboard.
- Urutan fokus harus mengikuti urutan visual dan logis.
- Modal harus mengelola fokus dengan benar dan mengembalikan fokus setelah ditutup.
- Tombol ikon harus memiliki accessible name.
- Field harus memiliki label yang terhubung secara semantik.
- Error field harus dapat dikenali teknologi bantu.
- Status tidak boleh disampaikan hanya melalui warna.
- Hindari interaksi yang hanya mengandalkan drag, hover, atau gesture kompleks.

## 13.2 Bahasa dan terminologi

- Gunakan Bahasa Indonesia yang ringkas dan konsisten.
- Istilah domain yang telah digunakan produk seperti Form, Live Sheet, Take Item, Approvement, Recap, Partner, dan Sensitive Vault dapat dipertahankan.
- Jangan mengganti satu istilah dengan beberapa sinonim pada halaman berbeda.
- Hindari istilah teknis backend pada UI kecuali memang dibutuhkan.
- Gunakan format tanggal, waktu, dan mata uang yang konsisten dengan konteks Indonesia.

## 13.3 Usability testing

Pengujian sebaiknya melibatkan tugas nyata, bukan hanya pertanyaan “apakah tampilannya bagus?”.

Contoh tugas:
- Owner membuat draft form dan memublikasikannya.
- Responden mengisi form dengan upload.
- Responden mengklaim Take Item dan mengirim submission.
- Reviewer meminta revisi.
- Responden memperbaiki dan mengirim ulang.
- Partner membuka Shared Live Sheet.
- Owner membagikan Recap.
- Client memantau data melalui share link.

Catat apakah pengguna:
- Menyelesaikan tugas tanpa bantuan.
- Memahami status dan konsekuensi tindakan.
- Melakukan kesalahan.
- Kehilangan input.
- Mengulang langkah.
- Salah memahami hak akses.

---

# 14. UX Quality Assurance & Acceptance Criteria

## 14.1 Checklist sebelum rilis

### Task flow
- [ ] Tujuan halaman dan tugas utama jelas.
- [ ] Entry point dan langkah penyelesaian dapat dipahami.
- [ ] Jalur sukses dan jalur gagal telah diuji.
- [ ] Tidak ada langkah yang tidak perlu.
- [ ] Konteks resource tetap jelas.

### Permission
- [ ] Aksi mengikuti permission backend.
- [ ] Owner, Partner, Member, dan Client tidak tertukar.
- [ ] Share link menampilkan cakupan yang benar.
- [ ] Sensitive Vault tetap khusus Owner.

### Feedback dan state
- [ ] Loading, success, empty, error, disabled, dan stale state diperiksa sesuai kebutuhan.
- [ ] Tidak ada success message sebelum server mengonfirmasi.
- [ ] Error memberi langkah pemulihan.
- [ ] Input dipertahankan ketika aman.
- [ ] Retry tidak menggandakan mutasi.

### Form dan data
- [ ] Validasi field jelas.
- [ ] Batas upload sesuai konfigurasi aktual.
- [ ] Status upload tidak menyesatkan.
- [ ] Submit ganda dicegah.
- [ ] Status submission sesuai backend.

### Mobile
- [ ] Tidak ada overflow yang menghalangi tugas.
- [ ] Kontrol dapat digunakan dengan sentuhan.
- [ ] Keyboard virtual tidak menutupi input/aksi.
- [ ] Modal dan bottom sheet proporsional.
- [ ] Tabel memiliki alternatif mobile yang layak.

### Accessibility
- [ ] Navigasi keyboard berfungsi.
- [ ] Focus state terlihat.
- [ ] Label dan accessible name tersedia.
- [ ] Status tidak hanya dibedakan dengan warna.
- [ ] Reduced motion dihormati.

### Regression
- [ ] Tidak ada perubahan API/database tanpa persetujuan.
- [ ] Tidak ada perubahan perhitungan atau business logic.
- [ ] Tidak ada fitur placeholder yang diaktifkan tanpa implementasi.
- [ ] Lint/build dan pengujian relevan berhasil.

## 14.2 Acceptance criteria minimum

Sebuah perubahan UX dapat diterima jika:
1. Pengguna memahami tujuan dan konsekuensi aksi utama.
2. Semua jalur penting memiliki feedback.
3. Data pengguna tidak hilang secara diam-diam.
4. Aksi hanya tersedia bagi role yang diizinkan.
5. Tidak ada duplikasi mutasi akibat interaksi berulang.
6. Tampilan mobile tetap menyelesaikan tugas utama.
7. Perubahan tidak merusak alur atau business logic yang sudah ada.

---

# 15. Instruksi Implementasi untuk Developer dan AI Studio

## 15.1 Prosedur wajib sebelum mengubah fitur

1. Identifikasi halaman, komponen, service, API, dan state yang terkait.
2. Baca implementasi aktual; jangan mengandalkan nama file atau screenshot saja.
3. Identifikasi role, permission, dan konteks resource.
4. Petakan alur sukses, loading, empty, error, dan recovery.
5. Catat perilaku yang sudah ada sebelum perubahan.
6. Terapkan UX Guidelines tanpa mengubah kontrak bisnis.
7. Periksa dampak mobile dan accessibility.
8. Uji regresi untuk tindakan utama dan permission.
9. Jalankan lint/build serta pengujian yang tersedia.
10. Laporkan perubahan perilaku jika memang diperlukan dan minta persetujuan sebelum mengubah backend/business logic.

## 15.2 Instruksi wajib untuk AI Studio

> Terapkan `FORBUZ_UX_GUIDELINES.md` sebagai standar perilaku dan pengalaman pengguna untuk seluruh halaman dan fitur Forbuz. Dokumen ini terpisah dari `FORBUZ_UI_DESIGN_SYSTEM.md`: UX Guidelines mengatur alur, navigasi, interaksi, state, feedback, recovery, permission-aware experience, mobile usability, dan accessibility; UI Design System mengatur tampilan visual dan komponen.
>
> Sebelum mengubah kode, audit implementasi aktual pada halaman, komponen, service, API, state, dan permission terkait. Gunakan fitur serta alur yang benar-benar ada di Forbuz. Jangan mengarang fitur, status, notifikasi, role, opsi, atau perilaku yang tidak didukung.
>
> Pertahankan business logic, kontrak API, database schema, perhitungan, autentikasi, otorisasi, dan kontrol keamanan. Jangan menghapus konfirmasi atau validasi penting demi mengurangi langkah. Jangan menganggap `account_type` sebagai satu-satunya sumber permission; periksa konteks resource dan otorisasi aktual.
>
> Setiap tindakan bermakna harus memiliki feedback yang akurat. Jangan menampilkan status berhasil sebelum server mengonfirmasi. Cegah submit ganda, tangani hasil request yang tidak pasti dengan aman, pertahankan input saat error jika memungkinkan, dan sediakan recovery yang sesuai. Uji role yang relevan, loading/empty/error state, mobile, keyboard, serta regresi.
>
> Jika rekomendasi UX membutuhkan perubahan backend atau business logic, jangan mengimplementasikannya diam-diam. Jelaskan kebutuhan, dampak, risiko, dan minta persetujuan terlebih dahulu.
>
> Gunakan `FORBUZ_UI_DESIGN_SYSTEM.md` untuk keputusan visual. Jika kedua dokumen tampak bertentangan, pertahankan keamanan, integritas data, dan perilaku bisnis; eskalasikan konflik alih-alih menebak.

## 15.3 Cara menggunakan dua dokumen

| Pertanyaan implementasi | Dokumen acuan |
|---|---|
| Font, warna, ikon, radius, shadow? | UI Design System |
| Ukuran tombol dan visual state? | UI Design System |
| Kapan tombol dinonaktifkan dan apa feedback-nya? | UX Guidelines |
| Bagaimana alur publikasi form? | UX Guidelines |
| Bagaimana error submit ditangani? | UX Guidelines |
| Bagaimana modal ditampilkan secara visual? | UI Design System |
| Kapan modal perlu konfirmasi dan bagaimana menjaga input? | UX Guidelines |
| Bagaimana tampilan mobile? | Keduanya: UI untuk layout, UX untuk perilaku |

---

# 16. Known Constraints & Items Requiring Verification

Dokumentasi produk dan audit teknis yang tersedia mengungkap beberapa hal yang harus diperlakukan hati-hati:

1. **Session token:** audit keamanan mencatat token sesi Bearer disimpan di `localStorage` meskipun cookie `HttpOnly` juga digunakan. Ini isu keamanan teknis, bukan keputusan UX. Jangan menambah paparan token dalam UI; perbaikan harus melalui pekerjaan keamanan tersendiri.
2. **Rate limiting:** audit mencatat sejumlah endpoint penting belum memiliki rate limiting global. UX tidak boleh menjanjikan perlindungan percobaan berulang yang belum tersedia.
3. **Upload validation:** audit mencatat potensi ketidakkonsistenan validasi ukuran/jenis file pada jalur signing/upload. Batas yang ditampilkan di UI harus diselaraskan dengan validasi backend aktual.
4. **Sensitive Vault storage:** audit mencatat fallback penyimpanan lokal/memori jika R2 tidak tersedia dan risiko pengelolaan master key. Jangan membuat klaim ketersediaan atau keamanan absolut.
5. **Realtime authorization:** audit mencatat potensi celah otorisasi pada topik SSE Take Item. UX tidak dapat menggantikan perbaikan otorisasi backend.
6. **Maintenance mode:** arsitektur memiliki gate mutasi dan pengecualian rute tertentu. Jangan menyimpulkan semua operasi baca/tulis diblokir dengan cara yang sama.
7. **Form component placeholders:** beberapa pilihan komponen tercatat sebagai placeholder nonaktif. Jangan memperlakukannya sebagai fitur yang tersedia.
8. **Submission target deadline mode:** audit mencatat bug sinkronisasi nilai konfigurasi. Jangan menjanjikan pilihan tertentu tersimpan benar sebelum bug diverifikasi/diperbaiki.

Daftar ini bukan audit keamanan baru dan tidak menyatakan bahwa temuan telah diperbaiki. Status terkini harus diperiksa pada source code dan environment aktif.

---

# 17. Change Governance

Agar dokumen tidak menjadi aturan yang kaku dan usang:

1. Setiap perubahan UX yang memengaruhi workflow harus memiliki alasan produk.
2. Perubahan permission atau data access memerlukan review keamanan/backend.
3. Perubahan alur kritis harus disertai skenario uji.
4. Perubahan label/status harus konsisten dengan istilah domain dan data backend.
5. Rekomendasi yang belum diimplementasikan harus tetap ditandai sebagai rekomendasi.
6. Setelah fitur berubah, dokumentasi harus diperbarui agar tidak bertentangan dengan implementasi aktual.
7. UI Guidelines dan UX Guidelines harus ditinjau bersama, tetapi tetap dipelihara sebagai dua dokumen terpisah.

---

# Appendix A — Referensi fitur dan rute yang tercatat

Daftar berikut membantu AI Studio menghubungkan aturan UX dengan modul aktual. Ini bukan daftar lengkap semua route aplikasi.

| Area | Referensi yang terdokumentasi |
|---|---|
| Form publik | `/f/:formId` |
| Take Item publik | `/take/:listId` |
| Submission milik responden | `/submitted` |
| Detail submission/revisi | `/submitted/:submissionId` |
| Shared Live Sheet | `/share/:shareToken` |
| Profil publik | `/u/:username` |
| Penerimaan undangan | `/invite/:inviteToken` |
| Preview form | `/forms/:formId/preview` |
| Live Sheet form | `/forms/:formId/sheet` |
| Billing webhook | `/api/billing/webhook` (backend; bukan navigasi pengguna) |

# Appendix B — Glosarium

| Istilah | Makna dalam konteks Forbuz |
|---|---|
| Owner | Pemilik resource/form |
| PIC | Peran operasional/akun PIC |
| Partner | Kolaborator dengan relasi partner aktif |
| Member | Anggota tim |
| Responden | Pengguna yang mengirim jawaban form |
| Client | Pihak eksternal yang memantau melalui share |
| Form Builder | Modul pembuatan dan pengaturan form |
| Submission | Kiriman jawaban form |
| Take Item | Daftar item/slot yang dapat direservasi atau diklaim |
| Live Sheet | Tabel pemantauan submission |
| Shared Live Sheet | Live Sheet yang dibagikan melalui token/mode akses |
| Approvement | Proses review status submission |
| Revision | Status yang meminta responden memperbaiki/mengirim ulang jawaban |
| Recap | Rekap lintas form dan perhitungan fee |
| Recap Share | Pembagian recap kepada Partner |
| Earnings Ledger | Buku besar pencatatan pendapatan |
| Sensitive Vault | Mekanisme penyimpanan dan akses file sensitif |
| Submission Target | Target pengiriman yang dipantau progres dan tenggatnya |

---

**Akhir dokumen — FORBUZ UX GUIDELINES**
