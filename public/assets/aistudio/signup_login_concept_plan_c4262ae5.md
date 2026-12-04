# Rencana Perencanaan & Dokumentasi Konsep Pendaftaran/Login Forbiz (Frictionless MVP)

## 1. Latar Belakang & Tujuan
- **Masalah:** Mewajibkan pengguna mengaitkan akun Google secara langsung saat pertama kali mendaftar atau mengisi formulir di Forbiz dapat menurunkan tingkat kepercayaan (*trust barrier*), mengingat Forbiz masih dalam tahap pengembangan (MVP).
- **Solusi:** Menerapkan konsep *Frictionless Onboarding* (Pendaftaran Cepat Tanpa Hambatan). Pengguna baru dapat langsung menggunakan aplikasi hanya dengan memasukkan **Nama Tampilan**, di mana sistem akan otomatis men-generate **username unik** (misalnya `@namapengguna`), dan sesi lokal langsung tersimpan di browser.

---

## 2. Alur Pengguna (User Flow) Baru

### A. Pendaftaran Pertama Kali (1 Langkah Sederhana)
1. **Input Nama Tampilan:** Pengguna cukup mengetikkan nama sapaan atau nama lengkap (minimal 2 karakter).
2. **Auto-Generate Username:** Sistem secara otomatis membuatkan username unik (contoh: `@budi_santoso`), yang bersifat fleksibel dan dapat diubah kapan saja di halaman pengaturan akun.
3. **Sesi Browser Lokal:** Sesi dan riwayat aktivitas (pengisian formulir, *take item*) langsung tersimpan di browser tanpa memerlukan verifikasi eksternal di awal.

### B. Pengamanan Akun Bertahap (*Progressive Onboarding*)
- Pengguna tidak dipaksa mengaitkan akun Google di gerbang depan.
- Di dalam aplikasi (terutama pada menu **Akun**), Forbiz menyediakan opsi pengamanan opsional yang transparan:
  - **Buat Password:** Memungkinkan pengguna masuk dari perangkat lain menggunakan `@username` + *password*.
  - **Kaitkan Akun Google:** Memungkinkan login 1-klik di mana saja serta mempermudah kolaborasi tim dan penerimaan undangan email.

---

## 3. Penyesuaian Teknis & Keamanan

- **Kolom Email Opsional:** Saat pendaftaran instan, akun dicatat dengan identitas nama dan username lokal. Fitur berbasis email (seperti undangan tim via email atau notifikasi sistem) akan aktif otomatis setelah pengguna menambahkan email atau mengaitkan Google.
- **Pencegahan Kehilangan Data:** Banner pengingat ringan akan muncul di halaman Akun untuk menyarankan pembuatan *password* atau tautan Google jika pengguna ingin mengamankan data jangka panjang atau berpindah perangkat.
- **Aksi Finansial & Kreator:** Untuk fitur sensitif seperti menyimpan rekening pencairan dana atau berlangganan *Kreator Pass*, sistem akan mengarahkan pengguna untuk melengkapi pengamanan akun (*password* / Google).

---

## 4. Keunggulan Konsep Ini
1. **Konversi Responden Tinggi:** Pengisi formulir dan pengklaim *take item* dapat langsung berpartisipasi dalam hitungan detik tanpa ragu.
2. **Identitas Terjaga:** Kreator formulir tetap dapat mengenali siapa pengirim respons atau pengambil item melalui nama tampilan dan username.
3. **Membangun Kepercayaan Alami:** Pengguna mengaitkan Google atau *password* atas kesadaran sendiri setelah merasakan kenyamanan dan kegunaan aplikasi Forbiz.
