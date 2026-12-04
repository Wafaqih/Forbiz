# Forbuz UI Design System

## Visual & Interaction Guidelines --- Finance Dashboard Reference

**Status:** Draft standar UI\
**Basis visual:** Eksplorasi desain ulang halaman Keuangan Forbuz\
**Tujuan:** Menjadi pedoman konsisten untuk pengembangan dan pembaruan
UI Forbuz, termasuk implementasi melalui AI Studio.

------------------------------------------------------------------------

## 1. Prinsip desain

Forbuz menggunakan pendekatan **Modern, Minimal, Functional**.

1.  **Modern:** tampilan bersih, kontemporer, dan terasa profesional.
2.  **Minimal:** kurangi dekorasi, garis pembatas, dan elemen yang tidak
    membantu pemahaman.
3.  **Functional:** informasi dan aksi utama harus mudah ditemukan serta
    mudah digunakan.
4.  **Consistent:** pola komponen, jarak, radius, tipografi, dan warna
    harus konsisten lintas halaman.
5.  **Responsive-first:** desain harus nyaman di layar ponsel terlebih
    dahulu, lalu berkembang secara proporsional untuk tablet dan
    desktop.

### Prinsip yang tidak boleh dilanggar

-   Jangan mengubah fungsi, alur bisnis, label, status, atau struktur
    data hanya demi mengikuti gambar referensi.
-   Gambar referensi adalah acuan estetika, bukan sumber kebenaran
    fitur.
-   Jangan menambahkan komponen, tombol, ilustrasi, status paket, metode
    pembayaran, atau informasi yang belum tersedia di implementasi
    aktual.
-   Prioritaskan keterbacaan dan kepadatan informasi yang wajar
    dibanding dekorasi.
-   Gunakan warna aksen untuk menandai hierarki dan status, bukan
    sebagai hiasan di semua elemen.

------------------------------------------------------------------------

## 2. Identitas visual

### 2.1 Karakter visual

  Atribut           Aturan
  ----------------- ----------------------------------------------------
  Kesan             Profesional, modern, ringan, terpercaya
  Gaya              Minimal, soft UI, clean interface
  Warna utama       Biru Forbuz
  Latar halaman     Putih atau abu-abu kebiruan yang sangat muda
  Permukaan kartu   Putih
  Garis pembatas    Tipis, kontras rendah
  Elevasi           Shadow lembut dan terbatas
  Sudut             Rounded, konsisten
  Dekorasi          Gradien dan ilustrasi hanya jika mendukung konteks

### 2.2 Palet warna

Gunakan token berikut sebagai **nilai awal desain**. Jika repository
sudah memiliki design token yang setara, gunakan token repository dan
jangan membuat warna duplikat.

  Token                    Nilai       Penggunaan
  ------------------------ ----------- --------------------------------------
  `--fbz-primary`          `#2563EB`   Tombol utama, tab aktif, link, fokus
  `--fbz-primary-dark`     `#1D4ED8`   Hover/pressed tombol utama
  `--fbz-primary-soft`     `#EFF6FF`   Latar ikon, highlight lembut
  `--fbz-primary-tint`     `#DBEAFE`   Permukaan aksen ringan
  `--fbz-text`             `#111827`   Judul dan teks utama
  `--fbz-text-secondary`   `#64748B`   Deskripsi dan metadata
  `--fbz-text-muted`       `#94A3B8`   Teks bantuan yang tidak dominan
  `--fbz-page`             `#F8FAFC`   Latar halaman
  `--fbz-surface`          `#FFFFFF`   Kartu dan modal
  `--fbz-border`           `#E2E8F0`   Border dan divider
  `--fbz-success`          `#16A34A`   Status berhasil/aktif
  `--fbz-success-soft`     `#F0FDF4`   Latar status berhasil
  `--fbz-warning`          `#D97706`   Peringatan
  `--fbz-warning-soft`     `#FFFBEB`   Latar peringatan
  `--fbz-danger`           `#DC2626`   Error dan aksi destruktif
  `--fbz-danger-soft`      `#FEF2F2`   Latar error
  `--fbz-info`             `#0284C7`   Informasi netral
  `--fbz-info-soft`        `#F0F9FF`   Latar informasi

**Aturan warna:**

-   Biru adalah aksen interaksi utama, bukan warna untuk semua teks.
-   Teks utama harus memiliki kontras kuat dengan latar.
-   Status tidak boleh dibedakan hanya dengan warna; sertakan label atau
    ikon.
-   Hindari penggunaan merah untuk promosi, upgrade, atau informasi
    biasa. Merah khusus untuk error, bahaya, atau tindakan destruktif.
-   Gradien biru boleh digunakan pada satu area highlight penting,
    tetapi bukan sebagai latar setiap kartu.
-   Jangan memakai banyak warna aksen dalam satu viewport.

------------------------------------------------------------------------

## 3. Tipografi

### 3.1 Font

Gunakan **Inter** sebagai pilihan utama karena bentuknya netral, modern,
dan terbaca baik pada UI aplikasi.

Urutan fallback:

``` css
font-family: Inter, ui-sans-serif, system-ui, -apple-system,
  BlinkMacSystemFont, "Segoe UI", sans-serif;
```

Jika proyek sudah menggunakan font lain secara konsisten, jangan
mengganti font global tanpa audit dampak. Terapkan Inter hanya setelah
font tersedia dan diuji pada seluruh halaman.

### 3.2 Skala tipografi

  Peran                Ukuran desktop   Ukuran mobile     Weight   Line height
  ------------------ ---------------- --------------- ---------- -------------
  Page title                28--32 px       24--28 px        700           1.2
  Section title             20--22 px       18--20 px   600--700           1.3
  Card title                16--18 px       16--17 px        600          1.35
  Body                      14--16 px       14--15 px        400           1.5
  Supporting text           13--14 px       12--13 px        400          1.45
  Label / metadata          12--13 px       11--12 px        500           1.4
  Button                    14--15 px       13--14 px        600           1.2
  Financial amount          32--40 px       28--36 px        700           1.1

### 3.3 Aturan tipografi

-   Gunakan maksimal 3 tingkat weight yang dominan dalam satu halaman:
    400, 600, dan 700.
-   Judul halaman harus jelas, tetapi tidak terlalu besar hingga
    mendorong konten utama jauh ke bawah.
-   Angka keuangan menggunakan angka tabular jika tersedia
    (`font-variant-numeric: tabular-nums`).
-   Hindari teks deskripsi yang terlalu pucat atau terlalu kecil.
-   Jangan menggunakan huruf kapital penuh untuk judul atau tombol
    kecuali singkatan yang memang diperlukan.

------------------------------------------------------------------------

## 4. Ikonografi

### 4.1 Library

Gunakan **Lucide React** sebagai standar ikon, sesuai stack frontend
Forbuz yang sudah menggunakan `lucide-react`.

### 4.2 Gaya ikon

-   Gunakan ikon outline dengan stroke konsisten.
-   Default stroke width: `1.8` sampai `2`.
-   Ikon harus memiliki makna yang jelas dan mudah dikenali.
-   Jangan mencampur ikon outline, filled, emoji, dan ilustrasi 3D dalam
    satu kelompok kontrol.
-   Ikon dekoratif tidak boleh menggantikan label aksi yang penting.

### 4.3 Ukuran ikon

  Konteks                        Ukuran
  ------------------------- -----------
  Ikon inline dengan teks     14--16 px
  Tombol kecil                    16 px
  Tombol standar                  18 px
  Navigasi/header             20--22 px
  Ikon dalam container        20--24 px
  Ilustrasi ikon fitur        28--32 px

### 4.4 Aturan penggunaan

-   Tombol ikon tanpa teks wajib memiliki tooltip atau accessible label.
-   Ikon status harus konsisten: check-circle untuk berhasil,
    alert-circle untuk peringatan, x-circle untuk error.
-   Gunakan ikon dari Lucide yang paling dekat dengan makna fungsi;
    jangan membuat ikon baru jika ikon standar sudah tersedia.
-   Hindari penggunaan ikon hanya sebagai ornamen di setiap judul.

------------------------------------------------------------------------

## 5. Layout dan spacing

Gunakan sistem spacing berbasis kelipatan 4 px.

  Token          Nilai Contoh penggunaan
  ------------ ------- ---------------------------------
  `space-1`       4 px Jarak ikon dan label yang rapat
  `space-2`       8 px Jarak elemen inline
  `space-3`      12 px Jarak label dan input
  `space-4`      16 px Padding komponen kecil
  `space-5`      20 px Jarak antar elemen dalam kartu
  `space-6`      24 px Padding kartu standar
  `space-8`      32 px Jarak antar section
  `space-10`     40 px Pemisah area besar

### 5.1 Lebar dan alignment

-   Konten halaman desktop sebaiknya memiliki batas lebar yang sesuai
    dengan layout aplikasi; hindari baris teks yang terlalu panjang.
-   Pada mobile, gunakan padding horizontal sekitar 16--20 px.
-   Seluruh kartu dalam satu section harus mengikuti alignment yang
    sama.
-   Jangan membuat kartu lebih lebar dari container halaman.
-   Pertahankan ruang kosong yang cukup, tetapi hindari whitespace
    berlebihan yang mengurangi jumlah informasi yang terlihat.

### 5.2 Responsive behavior

**Mobile** - Satu kolom sebagai default. - Tombol utama dapat full-width
jika menjadi aksi utama section. - Kartu bertumpuk vertikal. - Kontrol
tab dapat memenuhi lebar container. - Hindari modal yang menutupi hampir
seluruh layar tanpa kebutuhan. - Jangan mengecilkan teks hingga sulit
dibaca.

**Tablet** - Pertahankan satu atau dua kolom sesuai kepadatan konten. -
Jangan memaksakan layout desktop jika membuat kolom terlalu sempit.

**Desktop** - Manfaatkan ruang horizontal untuk pengelompokan
informasi. - Batasi lebar konten agar tetap mudah dipindai. - Jangan
memperbesar semua komponen hanya karena layar lebih lebar.

------------------------------------------------------------------------

## 6. Surface, card, border, dan shadow

### 6.1 Card

-   Background default: putih.
-   Border: `1px solid var(--fbz-border)` atau border dengan kontras
    rendah.
-   Radius kartu utama: 16--20 px.
-   Radius kartu kecil/sub-card: 12--16 px.
-   Padding kartu mobile: 16--20 px.
-   Padding kartu desktop: 20--24 px.

### 6.2 Shadow

Gunakan shadow lembut dan tipis, misalnya:

``` css
box-shadow: 0 4px 16px rgba(15, 23, 42, 0.04);
```

-   Shadow hanya untuk membedakan elevasi.
-   Jangan menumpuk beberapa shadow pada satu elemen.
-   Jangan memakai shadow gelap atau blur besar untuk kartu biasa.
-   Elemen yang sudah dibedakan dengan border tidak selalu membutuhkan
    shadow.

### 6.3 Divider

-   Gunakan divider hanya untuk memisahkan kelompok informasi yang
    memang berbeda.
-   Warna divider harus rendah kontras.
-   Hindari garis pembatas di setiap baris jika spacing sudah cukup
    membedakan kelompok.

------------------------------------------------------------------------

## 7. Tombol dan kontrol interaksi

### 7.1 Primary button

Untuk aksi utama seperti menyimpan, melanjutkan, atau mengonfirmasi.

-   Background: `--fbz-primary`.
-   Text: putih.
-   Radius: 10--12 px.
-   Tinggi: 40--44 px.
-   Padding horizontal: 16--20 px.
-   Weight: 600.
-   Hover: `--fbz-primary-dark`.
-   Disabled: warna netral/aksen yang dilemahkan, dengan status disabled
    yang jelas.

### 7.2 Secondary button

Untuk aksi pendamping.

-   Background putih atau `--fbz-primary-soft`.
-   Border tipis bila diperlukan.
-   Teks biru atau warna teks utama.
-   Hindari menjadikan semua tombol sebagai primary.

### 7.3 Tertiary / ghost button

Untuk aksi ringan seperti batal, kembali, atau aksi tambahan.

-   Background transparan.
-   Tanpa border kecuali diperlukan.
-   Teks netral atau biru.
-   Hover menggunakan latar netral/aksen sangat muda.

### 7.4 Destructive button

-   Gunakan merah hanya untuk aksi yang benar-benar destruktif.
-   Label harus menyebutkan tindakan secara eksplisit.
-   Untuk penghapusan permanen atau aksi berisiko, tampilkan konfirmasi.

### 7.5 Button states

Setiap tombol interaktif wajib memiliki state:

-   Default
-   Hover (perangkat pointer)
-   Focus-visible
-   Active/pressed
-   Disabled
-   Loading (untuk proses asynchronous)

Jangan menghilangkan indikator fokus keyboard. Jangan menampilkan
loading palsu atau mengubah label sebelum proses benar-benar berjalan.

### 7.6 Ukuran target sentuh

-   Target sentuh ideal minimal 44 × 44 px.
-   Tombol ikon di header harus memiliki area klik yang cukup walaupun
    ikon visualnya lebih kecil.
-   Beri jarak antar kontrol agar tidak mudah salah tekan.

------------------------------------------------------------------------

## 8. Form, input, tabs, dan toggle

### 8.1 Input

-   Tinggi standar 40--44 px.
-   Radius 10--12 px.
-   Border netral.
-   Focus ring biru yang terlihat jelas.
-   Label ditempatkan konsisten di atas input.
-   Placeholder bukan pengganti label.
-   Pesan validasi muncul dekat dengan field terkait.

### 8.2 Tabs / segmented control

-   Gunakan segmented control untuk kelompok halaman setara seperti tab
    Transaksi dan Dompet Saya.
-   Container dapat menggunakan latar netral yang lembut.
-   Tab aktif menggunakan surface putih atau aksen biru yang jelas.
-   Gunakan teks yang cukup kontras.
-   Tinggi kontrol sekitar 40--44 px.
-   Jangan memakai tab untuk aksi yang sebenarnya merupakan tombol.

### 8.3 Toggle switch

Gunakan toggle hanya untuk pengaturan boolean yang dapat
diaktifkan/nonaktifkan.

-   Tampilkan label yang menjelaskan apa yang dikontrol.
-   Status aktif dan nonaktif harus terlihat jelas.
-   Jangan gunakan toggle untuk navigasi atau menjalankan aksi satu
    kali.
-   Berikan accessible label dan state yang dapat dibaca teknologi
    bantu.

------------------------------------------------------------------------

## 9. Alert, status, dan feedback

### 9.1 Prinsip

Alert harus proporsional dengan tingkat urgensi. Jangan biarkan pesan
error mengambil perhatian lebih besar daripada konten utama kecuali
memang membutuhkan tindakan segera.

### 9.2 Jenis alert

  Jenis     Warna   Penggunaan
  --------- ------- -------------------------------------------------
  Success   Hijau   Operasi berhasil
  Info      Biru    Informasi dan panduan
  Warning   Amber   Perlu perhatian, tetapi tidak kritis
  Error     Merah   Operasi gagal atau masalah yang perlu ditangani

### 9.3 Bentuk alert

-   Gunakan inline alert yang ringkas untuk error biasa.
-   Gunakan alert yang lebih menonjol hanya untuk masalah yang
    menghalangi pekerjaan.
-   Ikon dan teks harus menjelaskan jenis masalah.
-   Tombol retry hanya ditampilkan jika retry memang dapat dilakukan.
-   Sertakan pesan yang dapat dipahami pengguna; kode teknis seperti
    `429` dapat menjadi informasi sekunder, bukan satu-satunya pesan.

### 9.4 Loading dan empty state

-   Loading harus menjelaskan bahwa sistem sedang memproses.
-   Hindari spinner besar jika skeleton atau indikator inline lebih
    sesuai.
-   Empty state harus menjelaskan kondisi dan langkah berikutnya.
-   Jangan menampilkan empty state seolah-olah terjadi error.

------------------------------------------------------------------------

## 10. Header dan navigasi

-   Header harus ringkas dan konsisten antarhalaman.
-   Logo Forbuz menggunakan aset logo resmi dari repository; jangan
    menggambar ulang atau mengganti proporsi logo.
-   Ikon navigasi mengikuti standar Lucide.
-   Beri area klik yang cukup untuk setiap ikon.
-   Status aktif navigasi harus mudah dikenali tanpa bergantung pada
    warna saja.
-   Jangan menambahkan ikon atau menu yang tidak tersedia pada fitur
    aktual.

------------------------------------------------------------------------

## 11. Penggunaan gradien dan ilustrasi

Gambar referensi menunjukkan kemungkinan penggunaan gradien biru dan
ilustrasi sebagai aksen. Penggunaannya **opsional**, bukan kewajiban
global.

Aturan: - Gunakan gradien hanya pada highlight yang benar-benar penting,
misalnya kartu ringkasan utama. - Gunakan maksimal satu area gradien
dominan dalam satu viewport. - Jangan menggunakan gradien pada seluruh
kartu, tombol, tab, dan latar secara bersamaan. - Ilustrasi harus
relevan dengan fitur dan tidak boleh menggeser informasi penting. -
Jangan menambahkan ilustrasi 3D jika membuat halaman terasa tidak
konsisten dengan ikon outline Lucide. - Untuk halaman operasional yang
padat, prioritaskan data dan kontrol daripada ilustrasi.

------------------------------------------------------------------------

## 12. Aksesibilitas

-   Pastikan kontras teks dan latar memadai.
-   Semua kontrol harus dapat dioperasikan dengan keyboard.
-   Sediakan `aria-label` untuk tombol ikon.
-   Jangan menggunakan warna sebagai satu-satunya penanda status.
-   Gunakan elemen semantik yang sesuai.
-   Pastikan ukuran teks dan target sentuh nyaman di perangkat mobile.
-   Animasi harus singkat dan tidak mengganggu; hormati preferensi
    `prefers-reduced-motion`.

------------------------------------------------------------------------

## 13. Motion dan micro-interaction

Animasi digunakan untuk memperjelas perubahan state, bukan sekadar
dekorasi.

  Interaksi                       Rekomendasi
  ------------------------------- -------------
  Hover tombol/kartu interaktif   120--180 ms
  Perubahan warna/focus           120--180 ms
  Modal muncul                    180--240 ms
  Dropdown/popover                140--200 ms
  Expand/collapse                 180--240 ms

-   Gunakan easing yang halus.
-   Hindari animasi berulang yang menarik perhatian tanpa alasan.
-   Jangan menganimasikan layout besar sehingga menyebabkan pergeseran
    konten yang mengganggu.
-   Nonaktifkan atau kurangi motion jika `prefers-reduced-motion` aktif.

------------------------------------------------------------------------

## 14. Penerapan pada halaman Keuangan

Bagian ini menjelaskan bagaimana estetika referensi diterapkan tanpa
mengubah fungsi halaman aktual.

### 14.1 Yang dapat diadopsi

-   Tipografi lebih tegas dan memiliki hierarki yang jelas.
-   Latar halaman yang lebih ringan.
-   Kartu putih dengan radius dan shadow yang halus.
-   Tab yang lebih modern.
-   Ikon konsisten dengan Lucide.
-   Angka pendapatan menjadi fokus visual.
-   Alert error lebih ringkas dan proporsional.
-   Toggle widget lebih rapi dan mudah dipahami.

### 14.2 Yang tidak boleh disalin secara otomatis dari gambar

Elemen berikut pada gambar hanyalah konten contoh dan **tidak boleh
dianggap sebagai fitur aktual**:

-   Kartu atau ilustrasi dompet.
-   Label dan deskripsi paket langganan yang tidak sesuai data aktual.
-   Tombol upgrade atau promosi baru.
-   Metode pembayaran Voucher/QRIS sebagai pengaturan aktif.
-   Status aktif yang tidak berasal dari backend.
-   Footer keamanan atau klaim enkripsi yang belum menjadi bagian
    halaman.
-   Tab atau menu baru yang tidak ada pada implementasi aktual.

### 14.3 Struktur aktual harus dipertahankan

Implementasi desain ulang harus mempertahankan elemen yang memang sudah
ada pada halaman Keuangan, termasuk: - Judul dan deskripsi halaman. -
Tab **Transaksi** dan **Dompet Saya**. - Ringkasan **Total Pendapatan
Tercatat**. - Deskripsi sumber/akumulasi pendapatan sesuai
implementasi. - Pengaturan **Widget Banner Dashboard** dan toggle-nya. -
Feedback error beserta aksi **Coba Lagi**, jika memang dikembalikan oleh
sistem.

Jangan mengubah nama, urutan, perilaku, atau sumber data elemen tersebut
tanpa persetujuan perubahan produk.

------------------------------------------------------------------------

## 15. Aturan implementasi untuk developer dan AI Studio

Sebelum mengubah UI:

1.  Baca komponen dan halaman yang akan diubah.
2.  Identifikasi data, state, API, permission, dan alur bisnis yang
    digunakan.
3.  Petakan setiap elemen UI yang ada ke komponen desain baru.
4.  Pertahankan semua fungsi, event handler, validasi, loading state,
    error state, dan aksesibilitas.
5.  Gunakan komponen bersama dan design token yang sudah ada jika
    tersedia.
6.  Hindari duplikasi CSS atau pembuatan komponen baru jika komponen
    bersama sudah memenuhi kebutuhan.
7.  Jangan mengubah backend, schema database, endpoint, atau kontrak API
    untuk pekerjaan yang hanya meminta pembaruan UI.
8.  Periksa tampilan mobile, tablet, dan desktop.
9.  Uji state normal, loading, empty, error, disabled, dan data panjang.
10. Jalankan lint/build dan perbaiki regresi yang muncul.

### Instruksi wajib untuk AI Studio

> Terapkan Forbuz UI Design System sebagai standar visual untuk seluruh
> halaman dan fitur baru. Gunakan gambar referensi hanya sebagai acuan
> estetika, bukan sebagai sumber kebenaran fitur. Sebelum mengubah
> halaman, periksa implementasi aktual dan pertahankan seluruh fungsi,
> data, alur bisnis, permission, validasi, serta integrasi API. Jangan
> menambahkan komponen atau informasi yang tidak tersedia. Gunakan token
> warna, tipografi, ikon Lucide React, spacing, radius, button state,
> alert, dan responsive behavior yang ditetapkan dalam dokumen ini.
> Prioritaskan konsistensi lintas halaman, aksesibilitas, dan mobile
> usability. Jika design token atau komponen bersama sudah tersedia di
> codebase, audit dan gunakan kembali daripada membuat duplikat.

------------------------------------------------------------------------

## 16. Checklist review UI

Gunakan checklist berikut sebelum UI dinyatakan selesai:

-   [ ] Struktur dan fungsi aktual tidak berubah tanpa persetujuan.
-   [ ] Hierarki judul, section, body, dan metadata jelas.
-   [ ] Font dan skala tipografi konsisten.
-   [ ] Ikon menggunakan Lucide React dengan gaya konsisten.
-   [ ] Warna mengikuti design token.
-   [ ] Tombol memiliki state default, hover, focus, active, disabled,
    dan loading yang relevan.
-   [ ] Input memiliki label dan feedback validasi.
-   [ ] Alert proporsional dengan tingkat urgensi.
-   [ ] Radius, border, shadow, dan spacing konsisten.
-   [ ] Mobile tidak overflow dan kontrol mudah disentuh.
-   [ ] Tablet dan desktop tetap proporsional.
-   [ ] Keyboard navigation dan accessible label tersedia.
-   [ ] Loading, empty, error, dan data panjang sudah diperiksa.
-   [ ] Tidak ada klaim, label, atau status yang dibuat-buat.
-   [ ] Lint/build berhasil.

------------------------------------------------------------------------

## 17. Catatan keputusan desain

Nilai warna, ukuran, radius, dan durasi animasi pada dokumen ini
merupakan **design tokens awal yang direkomendasikan dari eksplorasi
visual**, bukan hasil pengukuran otomatis terhadap gambar dan bukan
klaim bahwa seluruh nilai tersebut sudah digunakan di codebase.

Sebelum dijadikan implementasi global: - Cocokkan dengan stylesheet dan
komponen aktual. - Konsolidasikan token yang tumpang tindih. - Hindari
perubahan global yang menimbulkan regresi pada halaman yang sudah
stabil. - Lakukan penerapan bertahap, dimulai dari satu halaman sebagai
pilot.
