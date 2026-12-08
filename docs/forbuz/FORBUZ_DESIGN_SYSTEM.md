# FORBUZ --- Visual Identity & UI/UX Design System

**Dokumen:** `docs/forbuz/FORBUZ_DESIGN_SYSTEM.md`\
**Produk:** Forbuz --- *Work Smarter, Manage Better*\
**Status:** Pedoman desain produk dan implementasi frontend\
**Audiens:** AI Studio, frontend developer, product designer, reviewer\
**Tujuan:** Menjaga konsistensi identitas visual dan pengalaman pengguna
pada seluruh halaman serta setiap pengembangan fitur Forbuz.

------------------------------------------------------------------------

## 1. Tujuan dan Prinsip Utama

Forbuz adalah platform kolaborasi dan manajemen pekerjaan yang mencakup
form builder, pengumpulan data, koordinasi tim, Take Item, Live Sheet,
review, rekapitulasi, dan keuangan. Karena modulnya luas, antarmuka
tidak boleh berkembang menjadi kumpulan halaman yang masing-masing
memiliki gaya sendiri.

Dokumen ini menetapkan satu bahasa visual dan seperangkat aturan UX yang
harus digunakan lintas modul.

### Prinsip desain

1.  **Calm, clear, professional** --- tampilan bersih, tenang,
    profesional, dan tidak melelahkan.
2.  **Clarity over decoration** --- informasi, status, dan tindakan
    harus lebih menonjol daripada dekorasi.
3.  **Consistent by default** --- komponen yang memiliki fungsi sama
    harus terlihat dan berperilaku sama di seluruh aplikasi.
4.  **Progressive disclosure** --- tampilkan pilihan penting terlebih
    dahulu; opsi lanjutan ditampilkan saat relevan.
5.  **Responsive by design** --- pengalaman mobile dirancang sebagai
    susunan yang memang cocok untuk layar kecil, bukan sekadar desktop
    yang diperkecil.
6.  **Functional integrity** --- penyegaran UI tidak boleh mengubah
    aturan bisnis, hak akses, alur transaksi, atau perilaku data tanpa
    persetujuan eksplisit.

### Karakter visual Forbuz

-   Modern SaaS, ringan, rapi, dan approachable.
-   Dominan putih atau neutral surface dengan aksen biru.
-   Kartu dengan sudut membulat dan border halus.
-   Shadow sangat lembut, hanya untuk membedakan lapisan.
-   Tipografi tegas tetapi tidak berat.
-   Warna status digunakan secara semantik, bukan dekorasi.
-   Ruang kosong digunakan untuk membangun hierarki, bukan dianggap
    sebagai ruang yang harus selalu diisi.

**Hindari:** tampilan monoton yang hanya berisi tabel dan form tanpa
hierarki; terlalu banyak border; gradien mencolok; shadow tebal; tombol
berlebihan; label yang mengulang informasi; dan setiap halaman
menciptakan gaya komponen sendiri.

------------------------------------------------------------------------

## 2. Arah Identitas Visual

### 2.1 Palet warna

Nilai berikut adalah **design token awal yang direkomendasikan**, bukan
klaim bahwa seluruh nilai ini sudah digunakan pada source code saat ini.
Sebelum implementasi massal, audit token dan komponen existing agar
migrasi dapat dilakukan secara bertahap.

  Token               Nilai awal Kegunaan
  ----------------- ------------ ---------------------------------------
  `brand-50`           `#EFF5FF` Latar sorotan biru yang sangat ringan
  `brand-100`          `#DBEAFE` Selected surface / icon container
  `brand-500`          `#3B82F6` Aksen dan elemen interaktif
  `brand-600`          `#2563EB` Tombol utama dan active state
  `brand-700`          `#1D4ED8` Hover/pressed state
  `ink-900`            `#17233B` Judul dan teks utama
  `ink-700`            `#42516B` Teks sekunder yang kuat
  `ink-500`            `#718096` Deskripsi, helper text
  `surface`            `#FFFFFF` Permukaan utama
  `canvas`             `#F7F9FC` Latar halaman
  `surface-muted`      `#F3F6FB` Area sekunder
  `border`             `#E5EAF2` Border dan divider
  `success`            `#16A765` Berhasil, disetujui, tren positif
  `success-bg`         `#EAF8F0` Latar status berhasil
  `warning`            `#D97706` Perlu perhatian, mendekati tenggat
  `warning-bg`         `#FFF5E8` Latar status peringatan
  `danger`             `#DC4C4C` Gagal, ditolak, tindakan destruktif
  `danger-bg`          `#FFF0F0` Latar status bahaya
  `info`               `#3978E8` Informasi dan status netral aktif
  `info-bg`            `#EEF4FF` Latar informasi

**Aturan warna:**

-   Biru adalah warna identitas dan aksi utama Forbuz.
-   Hijau berarti berhasil/positif; oranye berarti perhatian; merah
    berarti gagal/berbahaya.
-   Jangan menggunakan warna status hanya agar kartu terlihat beragam.
-   Jangan menyampaikan status hanya dengan warna. Sertakan teks atau
    ikon yang bermakna.
-   Batasi satu area agar tidak memiliki banyak warna aksen yang
    bersaing.
-   Pastikan kontras teks dan kontrol memenuhi WCAG 2.1 AA sejauh
    memungkinkan.

### 2.2 Tipografi

Gunakan satu keluarga sans-serif yang sudah tersedia dan konsisten di
aplikasi. Jangan menambahkan font baru hanya untuk satu halaman. Jika
proyek sudah memiliki font standar, pertahankan font tersebut dan
standarkan ukuran serta weight-nya.

Skala awal:

  Peran               Ukuran desktop   Ukuran mobile   Weight
  ----------------- ---------------- --------------- --------
  Page title               24--28 px       22--24 px      700
  Section title            18--20 px       17--18 px      600
  Card title               14--16 px       14--16 px      600
  Body                     14--16 px       14--15 px      400
  Supporting text          12--13 px       12--13 px      400
  Metric / KPI             30--40 px       28--36 px      700
  Button                   13--14 px           14 px      600

Aturan: - Gunakan maksimal 3 tingkat ukuran yang dominan dalam satu
area. - Hindari semua teks dibuat bold. - Jangan gunakan teks abu-abu
terlalu pucat untuk informasi penting. - Angka KPI harus mudah dipindai
dan menggunakan format angka yang konsisten.

### 2.3 Radius, border, shadow, dan spacing

  ----------------------------------------------------------------------------------
  Token                                             Nilai awal Penggunaan
  --------------------- -------------------------------------- ---------------------
  Radius small                                            8 px Input kecil, badge

  Radius medium                                          12 px Input, tombol, menu

  Radius large                                           16 px Card dan panel

  Radius modal                                           20 px Dialog/modal besar

  Border                                   1 px solid `border` Pemisah permukaan

  Shadow card              `0 2px 10px rgba(20, 40, 80, 0.04)` Card yang perlu
                                                               sedikit elevasi

  Shadow modal            `0 16px 48px rgba(20, 35, 65, 0.16)` Modal/dialog

  Spacing scale                4, 8, 12, 16, 20, 24, 32, 40 px Jarak konsisten
  ----------------------------------------------------------------------------------

Jangan menambahkan shadow pada semua elemen. Border halus sering kali
sudah cukup. Gunakan spacing scale; hindari nilai acak tanpa alasan.

### 2.4 Ikon dan ilustrasi

-   Gunakan `lucide-react` yang sudah menjadi bagian stack frontend.
-   Pilih ikon yang maknanya jelas dan konsisten.
-   Ukuran ikon umum: 16 px untuk inline, 18--20 px untuk kontrol,
    20--24 px untuk card/section.
-   Ikon dekoratif boleh diletakkan dalam container pastel, tetapi
    jangan setiap elemen diberi ikon.
-   Jangan mencampur ikon outline, filled, emoji, dan ilustrasi berbeda
    gaya dalam satu konteks.
-   Jangan mengganti ikon hanya demi variasi visual jika maknanya sudah
    tepat.

------------------------------------------------------------------------

## 3. Layout dan Hierarki Halaman

### 3.1 Struktur halaman standar

Halaman internal Forbuz sebaiknya mengikuti pola:

1.  **Page header** --- judul halaman dan deskripsi singkat jika
    benar-benar membantu.
2.  **Primary action** --- satu tindakan utama yang paling relevan, bila
    ada.
3.  **Navigation/filter** --- tab, pencarian, filter, atau periode.
4.  **Main content** --- KPI, daftar, tabel, form, atau konten inti.
5.  **Secondary information** --- bantuan, metadata, atau informasi
    tambahan.

Jangan memaksakan seluruh bagian tersebut jika tidak dibutuhkan. Halaman
sederhana boleh langsung menampilkan konten utama.

### 3.2 Container dan grid

-   Gunakan lebar konten yang konsisten dengan layout aplikasi yang
    sudah ada.
-   Sejajarkan page title, filter, card, dan tabel pada grid yang sama.
-   Gunakan grid desktop sesuai jumlah informasi; jangan membuat kolom
    hanya untuk mengisi ruang.
-   Sisakan ruang antar section agar pengguna dapat membedakan kelompok
    informasi.
-   Hindari nested card berlapis-lapis. Jika sebuah card sudah menjadi
    konteks, gunakan divider atau spacing di dalamnya, bukan card lain
    untuk setiap field.

### 3.3 Header dan deskripsi

-   Judul halaman harus spesifik: "Ringkasan Kinerja", "Keuangan",
    "Formulir", bukan judul generik.
-   Deskripsi maksimal satu kalimat dan hanya bila menambah konteks.
-   Jangan mengulang judul dengan label lain.
-   Tempatkan tombol utama di area header pada desktop bila sesuai; pada
    mobile, tombol dapat menjadi full-width atau ditempatkan pada posisi
    yang mudah dijangkau.

------------------------------------------------------------------------

## 4. Komponen dan Aturan Penggunaan

### 4.1 Tombol

Tetapkan hierarki tombol berikut:

  -----------------------------------------------------------------------
  Jenis                   Gaya                    Aturan
  ----------------------- ----------------------- -----------------------
  Primary                 Solid brand blue        Maksimal satu primary
                                                  action dominan per area

  Secondary               Neutral/outlined        Aksi alternatif yang
                                                  masih penting

  Tertiary / Ghost        Tanpa fill, teks/ikon   Aksi ringan dan
                                                  kontekstual

  Destructive             Merah                   Hapus, batalkan
                                                  permanen, atau tindakan
                                                  berisiko
  -----------------------------------------------------------------------

Aturan: - Gunakan label berupa kata kerja yang spesifik: "Simpan", "Buat
Formulir", "Kirim Review". - Hindari label generik seperti "Proses" jika
maksudnya dapat dijelaskan. - Jangan menampilkan tombol "Batal" berulang
dalam satu konteks. - Aksi sekunder yang jarang digunakan dapat
ditempatkan dalam menu overflow. - Icon-only button wajib memiliki
tooltip atau accessible label. - Ukuran target sentuh mobile idealnya
minimal 44 × 44 px. - Jangan membuat tombol terlihat aktif jika aksi
belum dapat dijalankan.

### 4.2 Tab dan segmented control

Gunakan segmented control untuk berpindah di antara sedikit mode yang
setara, misalnya `Dikelola` dan `Dikerjakan`.

-   Active state menggunakan brand blue atau selected surface yang
    jelas.
-   Inactive state cukup menggunakan teks dan warna neutral.
-   Seluruh area tab harus mudah disentuh.
-   Jangan memakai tab untuk aksi yang sebenarnya merupakan tombol.
-   Jangan mencampur tab navigasi halaman dengan filter data dalam satu
    kontrol.
-   Pertahankan pilihan aktif ketika pengguna melakukan perubahan filter
    dalam konteks yang sama, kecuali ada alasan produk yang jelas untuk
    reset.

### 4.3 Filter dan pencarian

-   Tampilkan filter yang paling sering dipakai terlebih dahulu.
-   Gunakan chip atau segmented control untuk pilihan sedikit dan
    eksklusif.
-   Gunakan dropdown untuk daftar yang lebih panjang.
-   Gunakan pencarian ketika daftar cukup panjang untuk membutuhkannya.
-   Filter lanjutan dapat diletakkan pada panel "Filter" agar toolbar
    tidak penuh.
-   Tampilkan filter aktif dan sediakan cara mudah untuk menghapusnya.
-   Jangan menampilkan tombol "Terapkan" jika filter dapat diterapkan
    langsung dan tidak memicu beban proses yang berarti.

### 4.4 Card dan KPI

Gunakan card jika informasi perlu dikelompokkan. Tidak semua bagian
halaman harus menjadi card.

Untuk KPI: - Judul metrik singkat dan spesifik. - Angka utama paling
dominan. - Perubahan/tren ditampilkan sebagai informasi pendukung. -
Keterangan periode harus jelas. - Sparkline hanya digunakan bila datanya
benar-benar tersedia dan memberi nilai analitis. - Jangan membuat angka,
tren, atau chart ilustratif pada data produksi. - Warna card boleh
memiliki tint pastel yang sangat ringan, tetapi jangan memberi setiap
card warna berbeda tanpa makna. - Pada mobile, prioritaskan keterbacaan
dan jangan memaksakan 4 kolom.

### 4.5 Form dan input

-   Setiap input memiliki label yang jelas; placeholder bukan pengganti
    label.
-   Kelompokkan field berdasarkan tujuan, bukan sekadar berdasarkan
    urutan implementasi backend.
-   Field opsional diberi keterangan "(opsional)" secara konsisten.
-   Hilangkan field yang tidak memberikan nilai nyata kepada pengguna.
-   Gunakan helper text hanya untuk menjelaskan format, konsekuensi,
    atau aturan input.
-   Validasi ditampilkan dekat dengan field terkait.
-   Pertahankan nilai yang sudah diisi ketika validasi gagal.
-   Hindari form terlalu panjang dalam satu kolom desktop jika dapat
    dibagi menjadi kelompok yang logis.
-   Jangan membuat dua field untuk informasi yang sebenarnya sama.

### 4.6 Modal dan dialog

-   Gunakan modal untuk tugas terfokus yang tidak membutuhkan navigasi
    halaman penuh.
-   Judul menjelaskan tugas: "Buat Pembayaran", "Bagikan Live Sheet".
-   Deskripsi singkat menjelaskan konsekuensi atau konteks bila perlu.
-   Isi modal dibagi menjadi kelompok yang jelas; jangan menambahkan
    kolom hanya demi dekorasi.
-   Footer aksi konsisten: Batal di kiri dari primary action secara
    visual, primary action di ujung kanan pada desktop.
-   Modal harus memiliki close action, fokus keyboard yang terkelola,
    dan perilaku Escape yang sesuai.
-   Jika form sangat panjang atau memiliki banyak langkah, pertimbangkan
    halaman khusus atau wizard, bukan modal kecil.
-   Pada mobile, modal besar sebaiknya berubah menjadi full-screen
    sheet/page agar input tidak terhimpit.

### 4.7 Tabel dan daftar

-   Prioritaskan nama, status, dan tindakan yang paling sering
    digunakan.
-   Gunakan row height yang cukup untuk dibaca dan disentuh.
-   Header tabel harus jelas dan tidak terlalu banyak kolom.
-   Aksi sekunder dapat masuk ke menu overflow.
-   Status menggunakan badge semantik yang konsisten.
-   Hindari setiap baris memiliki banyak tombol berwarna.
-   Pada mobile, jangan sekadar mengecilkan tabel desktop. Gunakan
    list/card row, tampilkan field terpenting, dan sediakan detail untuk
    informasi tambahan.
-   Pertahankan kemampuan pencarian, filter, sort, dan aksi penting yang
    memang sudah tersedia.

### 4.8 Badge dan status

Gunakan badge hanya untuk status atau kategori yang perlu cepat
dikenali, bukan sebagai dekorasi.

Contoh semantik: - Berhasil/disetujui/aktif: success. - Menunggu/perlu
perhatian: warning. - Ditolak/gagal: danger. - Informasi/netral: info
atau neutral.

Label status harus konsisten di semua modul. Jangan mengubah makna
status backend hanya untuk menyamakan istilah UI; lakukan pemetaan label
pada layer presentasi bila diperlukan.

### 4.9 Empty, loading, error, dan success state

Setiap fitur baru harus mendesain seluruh state berikut:

-   **Loading:** gunakan skeleton atau progress indicator yang sesuai.
    Hindari spinner besar untuk seluruh halaman jika hanya satu bagian
    yang memuat data.
-   **Empty:** jelaskan mengapa belum ada data dan berikan satu tindakan
    berikutnya yang relevan.
-   **Error:** jelaskan apa yang gagal dan langkah pemulihan. Jangan
    menampilkan raw stack trace atau pesan teknis internal.
-   **Success:** berikan konfirmasi singkat dan jelas, tanpa modal
    sukses yang tidak diperlukan.
-   **Disabled:** jelaskan alasan kontrol tidak dapat digunakan jika
    alasannya tidak jelas dari konteks.

------------------------------------------------------------------------

## 5. Responsive Design

Responsive bukan sekadar mengubah ukuran font. Susunan konten, urutan
tindakan, dan cara interaksi perlu menyesuaikan ukuran layar.

### 5.1 Breakpoint acuan

Gunakan breakpoint Tailwind yang sudah dikonfigurasi dalam proyek. Jika
tidak ada kebutuhan khusus, gunakan konvensi umum berikut sebagai
panduan:

  Kategori      Lebar acuan Prinsip
  ---------- -------------- ---------------------------------------
  Mobile          \< 640 px Satu kolom, kontrol mudah disentuh
  Tablet       640--1023 px Grid fleksibel 1--2 kolom
  Desktop         ≥ 1024 px Multi-column bila membantu pemindaian

Jangan membuat breakpoint baru untuk satu halaman tanpa alasan.

### 5.2 Aturan mobile

-   Gunakan satu kolom untuk form dan KPI yang memiliki label panjang.
-   Grid 2 kolom hanya untuk item ringkas yang masih terbaca dengan
    baik.
-   Tab mode dapat full-width.
-   Filter periode dapat horizontal scroll atau membungkus secara rapi;
    jangan sampai memotong label.
-   Tombol utama harus mudah ditemukan dan dijangkau.
-   Hindari modal desktop dua kolom dipaksakan ke layar mobile.
-   Tabel kompleks berubah menjadi list/card atau memiliki pola scroll
    horizontal yang jelas.
-   Jangan menghilangkan informasi penting hanya demi membuat halaman
    lebih pendek.
-   Pastikan tidak ada horizontal overflow pada viewport umum.
-   Uji minimal pada lebar 360 px, 390 px, 768 px, 1024 px, dan desktop
    lebar.

### 5.3 Contoh penerapan pada Ringkasan Kinerja

Mode `Dikelola` dan `Dikerjakan` adalah dua mode setara. Filter
`7 Hari`, `30 Hari`, dan `90 Hari` tetap tersedia untuk mode yang sedang
aktif.

Desktop: - Header, segmented control, dan filter periode dapat berada
dalam satu baris bila ruang mencukupi. - Empat KPI dapat disusun empat
kolom.

Mobile: - Judul dan deskripsi berada di atas. - Segmented control
memenuhi lebar konten. - Filter periode berada pada baris tersendiri. -
KPI disusun satu kolom jika label dan data pendukung membutuhkan
ruang. - Jangan memaksa chart mini jika membuat angka atau label sulit
dibaca.

Isi tiap mode harus mengikuti definisi metrik produk, bukan disamakan
hanya agar layout seragam.

------------------------------------------------------------------------

## 6. UX Writing dan Terminologi

Gunakan Bahasa Indonesia yang ringkas, konsisten, dan berorientasi
tindakan. Istilah teknis boleh dipertahankan jika memang sudah dikenal
pengguna Forbuz.

Aturan: - Gunakan satu istilah untuk satu konsep di seluruh aplikasi. -
Utamakan istilah yang mudah dipahami daripada istilah internal teknis. -
Hindari campuran bahasa yang tidak perlu. - Hindari judul atau label
yang terlalu panjang. - Jelaskan konsekuensi tindakan penting sebelum
pengguna mengonfirmasi. - Gunakan format angka, mata uang, tanggal, dan
waktu yang konsisten dengan locale Indonesia.

Contoh istilah yang direkomendasikan: \| Hindari jika tidak diperlukan
\| Gunakan \| \|---\|---\| \| Payment Personal \| Pembayaran Langsung
atau Buat Pembayaran \| \| Submit \| Kirim \| \| Save \| Simpan \| \|
Cancel \| Batal \| \| Pending \| Menunggu \| \| Rejected \| Ditolak \|
\| Revision \| Perlu Revisi \| \| Completion Rate \| Tingkat Selesai \|

Istilah final tetap harus mengikuti terminologi produk dan konteks
bisnis. Jangan mengganti istilah yang memiliki makna hukum/operasional
berbeda hanya demi bahasa yang lebih sederhana.

------------------------------------------------------------------------

## 7. Motion dan Micro-interaction

Motion digunakan untuk memberi umpan balik, bukan sebagai hiasan.

-   Gunakan transisi singkat dan halus untuk hover, focus, selected
    state, dropdown, dan modal.
-   Hindari animasi berulang atau gerakan besar yang mengganggu.
-   State perubahan harus tetap jelas tanpa animasi.
-   Hormati preferensi `prefers-reduced-motion`.
-   Jangan menggunakan animasi untuk menutupi loading yang lambat.
-   Feedback aksi harus muncul setelah sistem memberikan hasil, bukan
    sebelum operasi berhasil.

------------------------------------------------------------------------

## 8. Accessibility dan Interaksi

Setiap fitur harus memperhatikan:

-   Navigasi keyboard untuk semua kontrol interaktif.
-   Focus indicator yang terlihat.
-   Label input yang terhubung dengan kontrolnya.
-   Tombol dan ikon memiliki accessible name.
-   Kontras warna yang memadai.
-   Status tidak hanya dibedakan dengan warna.
-   Heading mengikuti hierarki semantik.
-   Dialog mengelola fokus dan mengembalikan fokus setelah ditutup.
-   Area sentuh mobile cukup besar.
-   Komponen interaktif tidak hanya bergantung pada hover.

Jangan mengorbankan aksesibilitas demi tampilan minimalis.

------------------------------------------------------------------------

## 9. Konsistensi dengan Arsitektur Forbuz

Dokumentasi arsitektur Forbuz mencatat frontend React 19, TypeScript,
Tailwind CSS 4, `lucide-react`, dan struktur fitur modular di
`src/features/` serta komponen lintas fitur di `src/components/`.

Karena itu:

1.  Implementasikan visual melalui komponen React dan pola styling yang
    sudah digunakan proyek.
2.  Prioritaskan komponen reusable di shared components bila pola yang
    sama dipakai lintas fitur.
3.  Jangan menambah library UI atau icon baru sebelum memeriksa
    dependensi yang tersedia.
4.  Jangan membuat design token kedua yang bertentangan dengan token
    existing.
5.  Gunakan service layer yang sudah ada; komponen UI tidak boleh
    mengambil alih tanggung jawab API/data.
6.  Jangan menaruh business logic, authorization, atau kalkulasi
    transaksi di komponen presentasi.
7.  Jangan mengubah API, schema database, status, atau aturan akses
    sebagai bagian dari pekerjaan visual saja.
8.  Pertahankan light/dark theme yang telah tersedia. Token harus
    memiliki pasangan yang sesuai untuk kedua tema jika fitur mendukung
    keduanya.
9.  Hindari membuat komponen bersama yang terlalu generik dan penuh
    conditional khusus. Komponen reusable harus memiliki API yang jelas.
10. Ikuti pola folder dan naming yang sudah digunakan pada fitur
    terkait.

------------------------------------------------------------------------

## 10. Aturan Khusus untuk AI Studio

Bagian ini wajib dipakai sebagai instruksi ketika AI Studio mengerjakan
fitur baru atau memperbarui halaman yang sudah ada.

### 10.1 Instruksi utama

> Anda sedang mengembangkan Forbuz. Ikuti dokumen
> `docs/forbuz/FORBUZ_DESIGN_SYSTEM.md` sebagai sumber pedoman visual
> dan UX utama.
>
> Sebelum mengubah UI, periksa halaman, komponen, token styling, dan
> pola interaksi yang sudah ada. Gunakan kembali komponen serta pola
> yang konsisten; jangan membuat gaya visual baru untuk setiap fitur.
>
> Pertahankan identitas Forbuz: modern SaaS, clean, calm, profesional,
> dominan neutral surface, aksen biru, border halus, radius membulat,
> shadow lembut, tipografi jelas, dan whitespace yang cukup.
>
> Prioritaskan hierarki informasi, kejelasan status, dan pengurangan
> beban kognitif. Hindari tombol, tab, label, badge, border, dan card
> yang tidak memiliki fungsi jelas.
>
> Semua fitur harus responsif pada mobile, tablet, dan desktop. Jangan
> hanya mengecilkan layout desktop; susun ulang konten sesuai konteks
> layar.
>
> Pertahankan seluruh business logic, API contract, database schema,
> authorization, validasi, dan perilaku transaksi yang sudah berjalan,
> kecuali perubahan tersebut secara eksplisit diminta. Jangan menghapus
> fungsi yang sudah ada hanya untuk menyederhanakan tampilan.
>
> Jika kebutuhan fitur tidak jelas atau perubahan UI berpotensi mengubah
> alur bisnis, jelaskan asumsi dan dampaknya terlebih dahulu. Jangan
> mengarang data, metrik, status, atau hasil transaksi untuk kebutuhan
> mockup produksi.
>
> Setelah implementasi, periksa konsistensi visual dengan halaman Forbuz
> lain dan lakukan verifikasi responsive serta state loading, empty,
> error, success, dan disabled.

### 10.2 Checklist sebelum coding

AI Studio wajib melakukan pemeriksaan berikut:

-   [ ] Memahami tujuan halaman dan pengguna/role yang menggunakannya.
-   [ ] Membaca komponen dan pola UI existing yang relevan.
-   [ ] Mengidentifikasi token warna, tipografi, spacing, radius, dan
    button yang sudah tersedia.
-   [ ] Mengidentifikasi apakah komponen serupa sudah ada.
-   [ ] Memisahkan perubahan visual dari perubahan business logic.
-   [ ] Menentukan perilaku desktop, tablet, dan mobile.
-   [ ] Mengidentifikasi state loading, empty, error, success, dan
    disabled.
-   [ ] Mengidentifikasi dampak aksesibilitas.

### 10.3 Checklist setelah coding

-   [ ] Tidak ada gaya visual baru yang menyimpang dari design system.
-   [ ] Tidak ada tombol atau label berlebihan.
-   [ ] Hanya ada satu primary action dominan per konteks.
-   [ ] Semua kontrol memiliki fungsi nyata.
-   [ ] Spacing dan alignment konsisten.
-   [ ] Warna status digunakan secara semantik.
-   [ ] Mobile tidak mengalami horizontal overflow.
-   [ ] Form, modal, tabel, dan navigasi tetap usable pada layar kecil.
-   [ ] Light/dark theme tetap berfungsi jika didukung halaman.
-   [ ] Business logic, API, authorization, dan transaksi tidak berubah
    tanpa permintaan.
-   [ ] TypeScript/build/lint yang tersedia berhasil dijalankan atau
    kegagalannya dijelaskan.

### 10.4 Format laporan perubahan AI Studio

Setiap update UI sebaiknya diakhiri laporan singkat:

1.  **Halaman/komponen yang diubah**
2.  **Perubahan visual dan UX**
3.  **Komponen reusable yang digunakan atau dibuat**
4.  **Perubahan perilaku fungsional** (jika ada)
5.  **Konfirmasi bahwa business logic/API/database tidak berubah**, atau
    rincian perubahan dan alasannya
6.  **Hasil pemeriksaan responsive dan state UI**
7.  **Known issues atau hal yang belum diverifikasi**

------------------------------------------------------------------------

## 11. Anti-pattern yang Harus Dihindari

Jangan lakukan hal berikut:

1.  Membuat setiap halaman memiliki warna, radius, shadow, dan gaya
    tombol berbeda.
2.  Menambahkan card di dalam card secara berlapis tanpa kebutuhan
    informasi.
3.  Menampilkan terlalu banyak tombol dengan tingkat penekanan visual
    yang sama.
4.  Menggunakan tab untuk setiap pilihan kecil.
5.  Menampilkan kategori, label, atau keterangan yang mengulang
    informasi.
6.  Menggunakan badge sebagai dekorasi.
7.  Memakai warna merah/hijau hanya untuk mempercantik dashboard.
8.  Menampilkan chart atau tren palsu.
9.  Mengubah desktop menjadi mobile hanya dengan mengecilkan ukuran.
10. Menghapus fungsi penting karena tampilan dianggap terlalu ramai.
11. Mengubah business logic, skema database, atau API saat tugas hanya
    meminta redesign.
12. Membuat komponen duplikat ketika komponen bersama yang sesuai sudah
    tersedia.
13. Menggunakan placeholder sebagai satu-satunya label input.
14. Menyembunyikan tindakan penting di menu overflow hanya untuk membuat
    tampilan bersih.
15. Menambahkan animasi yang tidak memberi informasi atau feedback.

------------------------------------------------------------------------

## 12. Proses Adopsi ke Seluruh Produk

Jangan melakukan redesign seluruh Forbuz sekaligus tanpa audit. Terapkan
secara bertahap agar risiko regresi rendah.

### Tahap 1 --- UI inventory dan audit

-   Inventarisasi halaman, layout, modal, form, tabel, tombol, badge,
    dan tab.
-   Identifikasi variasi visual yang tidak konsisten.
-   Catat komponen duplikat dan komponen yang dapat distandardisasi.
-   Petakan halaman berdasarkan tingkat penggunaan dan dampak.

### Tahap 2 --- Foundation

-   Audit token warna, tipografi, spacing, radius, shadow, dan
    breakpoint existing.
-   Tentukan token final berdasarkan kondisi source code.
-   Buat atau rapikan komponen dasar: Button, Input, Select, Badge,
    Tabs, Card, Modal, Empty State, dan Skeleton.
-   Pastikan light/dark theme konsisten.

### Tahap 3 --- Pilot page

Pilih beberapa halaman dengan pola berbeda untuk menguji design
system: - Dashboard/Ringkasan Kinerja. - Keuangan/Recap. - Form Builder
atau daftar formulir.

Jangan lanjut ke seluruh halaman sebelum pola dasar terbukti bekerja
pada halaman data-heavy dan form-heavy.

### Tahap 4 --- Rollout per modul

Migrasikan modul secara bertahap menggunakan komponen bersama.
Pertahankan fungsi yang ada dan uji regresi setiap modul.

### Tahap 5 --- Governance

-   Semua fitur baru wajib mengikuti dokumen ini.
-   Perubahan design token harus diperbarui di satu sumber bersama.
-   Perubahan visual besar perlu dicatat dalam changelog desain.
-   Review UI dilakukan lintas halaman untuk mencegah penyimpangan.

------------------------------------------------------------------------

## 13. Definition of Done

Pekerjaan UI/UX dinyatakan selesai jika:

1.  Tampilan sesuai identitas visual Forbuz.
2.  Hierarki informasi jelas dan mudah dipindai.
3.  Kontrol yang ditampilkan benar-benar memiliki fungsi.
4.  Tidak ada elemen dekoratif yang mengganggu tugas utama.
5.  Desktop, tablet, dan mobile dapat digunakan dengan baik.
6.  Loading, empty, error, success, dan disabled state ditangani.
7.  Aksesibilitas dasar diperhatikan.
8.  Komponen existing digunakan kembali jika sesuai.
9.  Tidak ada regresi pada business logic atau hak akses.
10. Perubahan dan hal yang belum diverifikasi dilaporkan dengan jelas.

------------------------------------------------------------------------

## 14. Catatan Batasan dan Keputusan Desain

-   Dokumen ini menetapkan arah dan aturan desain, bukan bukti bahwa
    seluruh halaman Forbuz saat ini sudah sesuai.
-   Nilai token warna dan ukuran adalah baseline rekomendasi. AI Studio
    harus mengaudit source code dan menyelaraskannya dengan implementasi
    existing sebelum melakukan perubahan global.
-   Desain referensi Ringkasan Kinerja dan modal Buat Pembayaran menjadi
    contoh arah visual, bukan template yang harus dipaksakan pada semua
    halaman.
-   Konsistensi tidak berarti semua halaman harus memiliki layout
    identik. Halaman tabel, form builder, dashboard, dan pengaturan
    memiliki kebutuhan interaksi berbeda, tetapi harus memakai bahasa
    visual dan perilaku komponen yang sama.
-   Keputusan yang mengubah alur bisnis, hak akses, struktur data, atau
    transaksi harus dipisahkan dari pekerjaan visual dan memerlukan
    persetujuan tersendiri.

------------------------------------------------------------------------

**Prinsip penutup:** Forbuz harus terasa sebagai satu produk yang utuh.
Setiap halaman boleh memiliki struktur sesuai fungsinya, tetapi warna,
tipografi, komponen, interaksi, responsivitas, dan kualitas UX harus
berasal dari satu sistem desain yang konsisten.
