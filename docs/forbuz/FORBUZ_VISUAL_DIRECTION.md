# FORBUZ VISUAL DIRECTION
## Arah Art Direction, Komposisi, dan Standar Kualitas Visual

**Versi:** 1.0  
**Status:** Pedoman visual  
**Bahasa:** Indonesia  
**Ruang lingkup:** Seluruh antarmuka Forbuz  
**Dokumen terkait:**
- `FORBUZ_UI_DESIGN_SYSTEM.md` — aturan visual komponen dan token UI.
- `FORBUZ_UX_GUIDELINES.md` — aturan alur, interaksi, state, feedback, dan aksesibilitas.
- Referensi visual Forbuz — gambar halaman Keuangan yang diberikan sebagai acuan estetika.

---

# 0. Tujuan dan Posisi Dokumen

## 0.1 Tujuan

`FORBUZ_VISUAL_DIRECTION.md` menetapkan **karakter visual, arah art direction, komposisi halaman, hierarki informasi, kepadatan visual, dan standar kualitas estetika** yang harus dicapai oleh antarmuka Forbuz.

Dokumen ini dibuat karena kepatuhan terhadap aturan komponen UI saja belum menjamin halaman memiliki kualitas visual yang kuat. Sebuah halaman dapat menggunakan font, warna, tombol, ikon, dan radius yang benar, tetapi tetap terlihat generik jika komposisi, proporsi, ritme, dan hierarki visualnya tidak dirancang dengan baik.

Target dokumen ini adalah memastikan hasil akhir Forbuz:
- Memiliki identitas visual yang mudah dikenali.
- Terlihat modern, premium, bersih, dan profesional.
- Memiliki komposisi yang terencana, bukan sekadar kumpulan komponen.
- Konsisten lintas modul tanpa memaksakan semua halaman memiliki layout yang sama.
- Tetap mudah digunakan dan sesuai dengan fitur aktual Forbuz.

## 0.2 Posisi terhadap dokumen UI dan UX

Ketiga dokumen memiliki tanggung jawab yang berbeda dan harus digunakan bersama.

| Dokumen | Pertanyaan yang dijawab | Cakupan |
|---|---|---|
| UI Design System | Komponen dibangun dan ditampilkan dengan aturan apa? | Token visual, font, warna, ikon, tombol, input, card, border, radius, shadow |
| UX Guidelines | Bagaimana pengguna menyelesaikan tugas dan bagaimana sistem merespons? | Alur, navigasi, permission, interaksi, state, feedback, recovery, accessibility |
| Visual Direction | Seperti apa kualitas visual dan komposisi akhir yang harus dicapai? | Art direction, layout, hierarki, proporsi, whitespace, visual density, penggunaan ilustrasi, standar estetika |

**Aturan:** Visual Direction tidak menggantikan atau menduplikasi spesifikasi teknis komponen dalam UI Design System. Jika nilai font, warna, ukuran, atau komponen sudah ditetapkan di UI Design System, gunakan nilai tersebut. Dokumen ini menjelaskan bagaimana elemen-elemen tersebut disusun untuk menghasilkan tampilan yang berkualitas.

## 0.3 Basis penyusunan dan batas kepastian

Pedoman ini menggunakan:
- `PRODUCT_OVERVIEW.md` untuk memahami modul, fungsi, terminologi, dan konteks pengguna Forbuz.
- `SYSTEM_ARCHITECTURE.md` untuk memahami struktur aplikasi dan batas implementasi.
- `DATABASE_DOCUMENTATION.md` untuk menjaga konteks entitas/status yang ditampilkan.
- `SECURITY_AND_TECHNICAL_AUDIT.md` untuk menjaga agar visual tidak menyesatkan terkait keamanan dan status sistem.
- `FORBUZ_UX_GUIDELINES.md` untuk menjaga konsistensi perilaku.
- Gambar referensi visual Keuangan yang diberikan pengguna sebagai acuan karakter estetika.

Dokumen ini bukan audit source code terkini dan tidak mengasumsikan fitur yang tidak tercatat sudah tersedia.

Penanda:
- **[ARAH VISUAL]**: standar visual yang wajib diikuti.
- **[POLA YANG DISARANKAN]**: pendekatan desain yang diprioritaskan, tetapi dapat disesuaikan dengan kebutuhan halaman.
- **[PERLU VERIFIKASI]**: keputusan yang harus diperiksa terhadap UI Design System atau implementasi aktual.

---

# 1. Forbuz Art Direction

## 1.1 Karakter visual utama

Forbuz harus memiliki karakter:

**Modern · Clean · Confident · Approachable · Premium · Operational**

Makna tiap karakter:

- **Modern:** menggunakan komposisi kontemporer, tipografi kuat, surface yang rapi, dan detail interaksi yang halus.
- **Clean:** menghindari dekorasi dan container yang tidak memiliki fungsi.
- **Confident:** informasi utama memiliki hierarki tegas; angka dan status penting mudah ditemukan.
- **Approachable:** tidak terasa kaku atau terlalu teknis; bentuk dan bahasa visual tetap ramah.
- **Premium:** detail visual diperhatikan, spacing konsisten, shadow terkendali, dan penggunaan warna terarah.
- **Operational:** tetap mendukung pekerjaan yang padat data seperti Form Builder, Live Sheet, Take Item, Recap, dan Earnings.

## 1.2 Kesan yang ingin dibangun

Pengguna harus merasakan bahwa Forbuz adalah platform SaaS yang:
- Dapat dipercaya untuk mengelola pekerjaan dan data.
- Mampu menangani proses operasional yang kompleks.
- Mudah dipindai dan dipahami.
- Terlihat dirancang secara sengaja, bukan hasil gabungan komponen tanpa art direction.
- Memiliki identitas biru Forbuz yang konsisten tanpa menjadikan seluruh layar biru.

## 1.3 Kesan yang harus dihindari

Jangan menghasilkan tampilan yang:
- Terlihat seperti template admin dashboard generik.
- Terlalu datar, monoton, dan hanya berisi card putih berulang.
- Penuh border abu-abu yang membatasi setiap elemen.
- Terlalu banyak memakai gradient sampai mengurangi fokus.
- Menggunakan glassmorphism secara berlebihan sehingga kontras dan keterbacaan turun.
- Terlalu dekoratif seperti landing page promosi pada halaman kerja operasional.
- Terlalu padat sehingga pengguna sulit menemukan tindakan utama.
- Menggunakan ilustrasi stok yang tidak relevan dengan fungsi halaman.
- Mengubah setiap bagian menjadi kartu terpisah tanpa alasan informasi.

---

# 2. Visual Reference Standard

## 2.1 Referensi utama

Gambar halaman Keuangan yang diberikan pengguna menjadi **referensi utama arah estetika Forbuz**. Referensi ini menetapkan karakter visual, bukan spesifikasi fitur atau layout yang harus disalin secara mentah.

Karakter yang harus diambil dari referensi:
1. Header putih yang lega dan memiliki pemisahan halus dari konten.
2. Background putih dengan nuansa biru/lavender sangat lembut.
3. Hero halaman dengan ikon besar, heading tegas, dan deskripsi yang mudah dibaca.
4. Tab berbentuk segmented surface yang menyatu.
5. Highlight card dengan blue gradient yang dominan dan kontras.
6. Card sekunder berwarna putih dengan rounded corner besar, border halus, dan shadow lembut.
7. Icon container dengan permukaan berwarna lembut.
8. Alert dengan tinted background yang sesuai tingkat urgensinya.
9. Penggunaan ornamen abstrak atau ilustrasi sebagai aksen, bukan sebagai konten utama.
10. Spacing yang lapang dan ritme vertikal yang terencana.

## 2.2 Yang tidak boleh disalin dari referensi

Gambar referensi tidak boleh menjadi alasan untuk:
- Mengganti konten aktual Forbuz.
- Menambahkan fitur pembayaran atau langganan yang tidak ada pada halaman terkait.
- Mengubah nama tab, status, label, angka, atau business terminology.
- Menampilkan data dummy agar layout terlihat penuh.
- Menambahkan tombol yang tidak memiliki aksi nyata.
- Mengubah hak akses atau status data.

**Prinsip utama: tiru kualitas dan bahasa visualnya; pertahankan fungsi serta konten aktual halaman.**

## 2.3 Tingkat kemiripan

Ketika halaman yang sedang dikerjakan memiliki struktur yang sebanding dengan referensi, hasil visual harus mendekati referensi pada aspek:
- Proporsi ruang dan hierarki.
- Kualitas surface dan kedalaman.
- Treatment heading dan deskripsi.
- Treatment tab dan card.
- Pemilihan aksen biru.
- Ritme spacing.
- Kerapian detail.

Untuk halaman dengan fungsi berbeda, jangan memaksakan susunan hero-card-alert yang sama. Gunakan karakter visual yang sama dengan komposisi yang sesuai tugas.

---

# 3. Color Direction

## 3.1 Prinsip penggunaan warna

**[ARAH VISUAL]** Biru adalah warna identitas dan aksen utama Forbuz. Warna biru harus digunakan secara terarah untuk membangun pengenalan merek, menandai aksi utama, menonjolkan informasi penting, dan membangun kedalaman visual.

Gunakan hierarki:
1. Neutral surface sebagai dasar.
2. Soft blue/lavender sebagai atmosfer atau area pendukung.
3. Brand blue sebagai aksen interaksi dan identitas.
4. Strong blue gradient hanya untuk highlight yang benar-benar penting.
5. Semantic colors untuk status dan feedback.

## 3.2 Komposisi warna

- Sebagian besar area kerja harus tetap terang dan tenang.
- Background utama dapat menggunakan putih atau off-white dengan bias biru yang sangat halus.
- Surface card utama tetap cukup netral agar data terbaca.
- Brand blue digunakan untuk tombol utama, tab aktif, link penting, ikon aktif, dan highlight terpilih.
- Gradient tidak boleh diterapkan pada setiap card.
- Warna semantic seperti success, warning, danger, dan info tidak boleh diganti dengan brand blue jika maknanya berbeda.

## 3.3 Soft blue atmosphere

Background boleh menggunakan:
- Soft blue tint.
- Subtle radial gradient.
- Area lavender-blue dengan opacity rendah.
- Transisi putih ke biru pucat.

Gunakan efek ini untuk menciptakan atmosfer visual, bukan untuk menutupi seluruh halaman dengan gradient yang kuat.

## 3.4 Gradient highlight

Gradient biru merupakan salah satu ciri visual khas Forbuz, tetapi penggunaannya harus selektif.

Prioritas penggunaan:
- Ringkasan paket/plan atau status utama jika memang ada.
- Ringkasan angka utama pada dashboard.
- Callout yang benar-benar menjadi fokus halaman.
- Area hero tertentu yang membutuhkan focal point.

Jangan menggunakan gradient kuat untuk:
- Setiap card daftar.
- Setiap section.
- Form input.
- Tabel operasional.
- Semua tombol sekaligus.

## 3.5 Semantic colors

Warna semantic harus tetap menyampaikan makna yang konsisten:
- Success: tindakan berhasil atau status aktif yang benar-benar sukses.
- Warning: kondisi perlu perhatian, tetapi belum merupakan kegagalan.
- Danger: kegagalan atau tindakan berisiko.
- Info: informasi netral yang membantu pengguna.

Jangan menggunakan merah hanya untuk membuat desain lebih menarik. Jangan menggunakan hijau sebagai dekorasi bila tidak merepresentasikan status.

## 3.6 Sumber nilai warna

Nilai HEX/RGB, opacity, dan token warna final harus mengikuti `FORBUZ_UI_DESIGN_SYSTEM.md`. Visual Direction tidak menetapkan token baru yang berpotensi bertentangan dengan UI Design System.

---

# 4. Background, Surface & Depth

## 4.1 Layering visual

Gunakan kedalaman visual yang halus melalui kombinasi:
- Page background.
- Section surface.
- Card surface.
- Floating surface untuk menu/modal.
- Highlight surface untuk fokus tertentu.

Tidak semua elemen harus memiliki border dan shadow sekaligus.

## 4.2 Background halaman

- Background harus memberikan ruang visual yang tenang.
- Hindari putih polos yang terasa terlalu steril pada seluruh halaman jika soft blue atmosphere sesuai dengan konteks.
- Jangan menggunakan pattern berulang yang mengganggu pembacaan.
- Ornamen background harus berada di belakang konten dan tidak mengurangi kontras teks.

## 4.3 Card dan surface

Card digunakan ketika ada kelompok informasi yang secara makna memang perlu dikelompokkan.

Standar:
- Rounded corner terasa modern dan konsisten.
- Border tipis dan berkontras rendah.
- Shadow lembut, menyebar, dan tidak terlalu gelap.
- Padding cukup untuk memberi ruang pada konten.
- Tidak semua section wajib berada dalam card.
- Hindari nested cards berlapis-lapis.

Jika satu card berisi card lain, card di dalam harus memiliki alasan struktur yang jelas. Untuk pengelompokan sederhana, gunakan background tint atau divider daripada membuat card tambahan.

## 4.4 Shadow

Shadow harus membantu memisahkan layer, bukan menjadi dekorasi utama.

Hindari:
- Shadow hitam yang tebal.
- Shadow pada semua elemen.
- Kombinasi border tebal dan shadow kuat.
- Efek elevation yang membuat seluruh halaman tampak mengambang.

## 4.5 Glassmorphism

Glass effect boleh digunakan secara terbatas pada:
- Floating navigation atau overlay tertentu.
- Elemen dekoratif yang tidak memuat informasi padat.
- Surface yang memang perlu menunjukkan layer di atas background.

Jangan gunakan glassmorphism pada:
- Tabel padat.
- Form panjang.
- Teks dengan kontras rendah.
- Kontrol yang harus mudah dibaca.
- Seluruh card secara seragam.

---

# 5. Typography & Information Hierarchy

## 5.1 Prinsip

Typography adalah alat utama untuk membangun hierarki, bukan sekadar dekorasi.

Setiap halaman harus memiliki perbedaan yang jelas antara:
1. Page title.
2. Section heading.
3. Primary metric atau informasi utama.
4. Body copy.
5. Supporting text/helper text.
6. Metadata dan label status.

## 5.2 Page title

- Page title harus mudah ditemukan dalam satu kali pandang.
- Gunakan ukuran dan weight yang cukup kuat.
- Hindari title terlalu kecil sehingga menyatu dengan deskripsi.
- Hindari heading terlalu besar sampai menghabiskan ruang konten pada mobile.
- Jika ada ikon halaman, tempatkan sebagai pendamping yang memperkuat identitas modul, bukan mengalahkan judul.

## 5.3 Deskripsi halaman

- Deskripsi harus menjelaskan fungsi halaman secara singkat.
- Batasi lebar teks agar tidak menjadi satu baris terlalu panjang pada desktop.
- Pada mobile, biarkan wrapping berlangsung secara natural.
- Gunakan warna sekunder yang tetap memiliki kontras memadai.
- Hindari deskripsi panjang yang mengulang judul.

## 5.4 Angka dan metric

Untuk angka seperti pendapatan, jumlah submission, kuota, dan progres:
- Angka utama harus memiliki visual prominence yang jelas.
- Label metric harus lebih kecil daripada nilainya.
- Satuan mata uang dan angka harus terbaca sebagai satu kesatuan.
- Jangan menyamarkan nilai nol sebagai data kosong.
- Jangan mengubah format angka dari sumber data aktual.
- Gunakan alignment yang konsisten pada kumpulan metric.

## 5.5 Body dan metadata

- Body text harus nyaman dibaca.
- Helper text dan metadata boleh lebih kecil, tetapi tidak boleh terlalu redup.
- Label status harus mudah dikenali tanpa harus membaca warna saja.
- Hindari terlalu banyak variasi ukuran font dalam satu card.

## 5.6 Spesifikasi font

Nama font, weight, line-height, dan ukuran token mengikuti UI Design System. Jika belum ditetapkan di sana, AI Studio harus memeriksa font yang benar-benar digunakan dalam aplikasi dan mengusulkan satu sistem tipografi yang konsisten sebelum menggantinya secara global.

Jangan mengganti font secara acak per halaman.

---

# 6. Layout Composition & Page Rhythm

## 6.1 Halaman harus memiliki komposisi

Setiap halaman perlu memiliki:
- Focal point: elemen pertama yang seharusnya dilihat.
- Primary content: informasi/tugas utama.
- Secondary content: informasi pendukung.
- Supporting actions: tindakan kontekstual.
- Visual breathing room: ruang antarbagian.

Jangan memulai implementasi dengan menumpuk semua komponen secara vertikal tanpa menentukan prioritas informasi.

## 6.2 Pola susunan halaman

Pola berikut dapat digunakan sesuai kebutuhan, bukan sebagai template wajib.

### A. Page Header / Intro
Berisi:
- Page title.
- Deskripsi singkat.
- Ikon modul atau visual pendamping bila relevan.
- Aksi utama jika memang menjadi bagian dari konteks halaman.

### B. Navigation / Context Selector
Berisi tab, filter, pemilih batch, atau navigasi sub-view yang memang tersedia.

### C. Primary Highlight
Berisi satu informasi atau tugas yang paling penting. Dapat berupa summary card, progress, status, atau action panel.

### D. Main Working Area
Berisi tabel, daftar, editor, form, atau konten inti halaman.

### E. Secondary Information
Berisi informasi pendukung, tips, status tambahan, atau pengaturan yang tidak menjadi fokus pertama.

### F. Trust / System Note
Digunakan hanya jika terdapat informasi keamanan, privasi, atau status sistem yang memang relevan dan didukung implementasi.

Tidak semua halaman harus memiliki keenam bagian.

## 6.3 Ritme vertikal

- Jarak antar-kelompok konten harus lebih besar daripada jarak antar-elemen dalam satu kelompok.
- Heading harus memiliki hubungan visual yang jelas dengan konten yang dijelaskannya.
- Jangan memberikan jarak sama rata pada semua elemen tanpa mempertimbangkan hubungan informasinya.
- Hindari section yang terlalu rapat dan juga hindari ruang kosong yang tidak memiliki fungsi.
- Pada mobile, prioritaskan ritme yang nyaman untuk scroll dan pemindaian.

## 6.4 Alignment

- Gunakan alignment yang konsisten pada judul, card, tab, dan konten utama.
- Hindari card yang memiliki margin kiri/kanan berbeda tanpa alasan.
- Ikon, label, dan teks dalam satu kelompok harus memiliki alignment yang rapi.
- Angka utama dan tombol pada highlight card harus disusun berdasarkan prioritas, bukan sekadar mengisi ruang.

## 6.5 Grid dan lebar konten

- Desktop boleh menggunakan multi-column layout jika hubungan informasi mendukungnya.
- Mobile harus mengutamakan satu kolom untuk alur baca utama.
- Jangan memperlebar teks panjang sampai sulit dipindai.
- Tabel dan data padat dapat memiliki area horizontal khusus, tetapi jangan membuat seluruh halaman ikut overflow.
- Gunakan max-width dan alignment yang konsisten pada halaman desktop.

---

# 7. Visual Density & Whitespace

## 7.1 Tujuan

Forbuz harus terasa lapang tanpa menjadi boros ruang. Whitespace digunakan untuk membedakan prioritas dan kelompok informasi.

## 7.2 Aturan kepadatan

- Jangan menampilkan semua informasi dengan bobot visual yang sama.
- Ringkasan utama harus lebih menonjol daripada metadata.
- Informasi sekunder dapat diringkas atau dikelompokkan, tetapi tidak boleh dihilangkan jika penting bagi tugas.
- Hindari terlalu banyak card kecil yang membuat halaman tampak terfragmentasi.
- Hindari terlalu banyak garis pemisah.
- Gunakan whitespace sebagai pemisah utama; divider hanya ketika benar-benar membantu.

## 7.3 Mobile density

Pada mobile:
- Prioritaskan informasi yang diperlukan untuk keputusan atau tindakan saat itu.
- Jangan mengecilkan semua komponen agar seluruh informasi muat dalam satu layar.
- Gunakan progressive disclosure untuk detail sekunder jika sesuai UX.
- Jangan menyembunyikan status, harga, batas, atau konsekuensi penting.
- Pastikan satu layar tidak dipenuhi card yang masing-masing memiliki padding terlalu besar.

## 7.4 Desktop density

Pada desktop:
- Manfaatkan lebar layar untuk mengelompokkan informasi yang berhubungan.
- Jangan meregangkan card atau teks secara berlebihan.
- Hindari kolom kosong besar yang tidak memiliki fungsi.
- Pertahankan hierarki yang sama dengan mobile walaupun layout berbeda.

---

# 8. Component Composition Direction

Bagian ini mengatur karakter komposisi, bukan menggantikan spesifikasi teknis komponen di UI Design System.

## 8.1 Header

Karakter:
- Bersih dan ringan.
- Logo mudah dikenali.
- Navigasi ikon tidak mendominasi.
- Pemisahan dari konten menggunakan garis atau shadow sangat halus jika diperlukan.
- Tidak terlalu tinggi pada mobile.
- Tetap memiliki ruang napas.

Jangan:
- Membuat header menjadi card besar.
- Menggunakan banyak dekorasi di belakang logo.
- Membuat ikon navigasi terlalu kecil atau terlalu rapat.
- Mengubah urutan/fungsi navigasi aktual.

## 8.2 Page hero

Gunakan hero ketika halaman membutuhkan pengenalan konteks atau ringkasan yang kuat.

Karakter:
- Ikon modul atau ilustrasi pendamping.
- Judul dominan.
- Deskripsi singkat.
- Ruang visual yang cukup.
- Aksen background lembut jika sesuai.

Tidak semua halaman operasional memerlukan hero besar. Untuk halaman editor atau tabel yang intensif, header yang lebih ringkas lebih tepat.

## 8.3 Tabs dan segmented control

- Tab harus terlihat sebagai satu sistem navigasi.
- Active state harus jelas melalui surface, warna, weight, atau indikator.
- Inactive state tetap terbaca.
- Jangan membuat setiap tab seperti tombol CTA terpisah.
- Jumlah tab dan label harus berasal dari fitur aktual.
- Jika label panjang, atur wrapping/scroll secara terencana tanpa membuat tab terpotong.

## 8.4 Primary highlight card

Highlight card menjadi focal point, bukan wadah untuk semua informasi.

Karakter:
- Satu tujuan utama.
- Satu informasi dominan.
- Kontras teks memadai.
- Aksi utama jelas jika ada.
- Dekorasi background sangat halus dan tidak mengganggu.
- Gradient kuat boleh digunakan secara selektif.

Jangan menempatkan terlalu banyak angka, tombol, status, dan paragraf dalam satu highlight card.

## 8.5 Standard card

- Gunakan untuk mengelompokkan informasi yang saling terkait.
- Hindari card untuk setiap baris atau label.
- Gunakan heading dan deskripsi yang jelas.
- Padding harus proporsional dengan jumlah konten.
- Gunakan variasi surface secara hemat untuk membedakan tingkat kepentingan.

## 8.6 List dan data row

- Informasi utama harus mudah dipindai.
- Metadata ditempatkan sebagai informasi sekunder.
- Aksi diletakkan konsisten.
- Hindari membuat setiap row menjadi card tebal jika daftar panjang.
- Gunakan separator halus atau grouping bila lebih efisien.

## 8.7 Table dan Live Sheet

Live Sheet merupakan area kerja operasional yang padat data. Jangan memaksakan gaya kartu promosi ke tabel.

Arah visual:
- Struktur kolom jelas.
- Header tabel mudah dibedakan.
- Status mudah dipindai.
- Aksi kontekstual tidak mendominasi.
- Gunakan surface dan separator seperlunya.
- Pertahankan kepadatan informasi yang memadai.
- Pada mobile, gunakan pola detail/list yang tetap mempertahankan konteks submission dan status.

## 8.8 Form dan editor

Form Builder memiliki kompleksitas lebih tinggi daripada halaman ringkasan.

Arah visual:
- Area editor menjadi fokus utama.
- Pertanyaan/field memiliki hierarki yang jelas.
- Pengaturan sekunder tidak boleh bersaing dengan konten utama.
- Gunakan sectioning yang membantu orientasi.
- Komponen picker harus ringkas dan tidak menutupi terlalu banyak viewport mobile.
- Hindari dekorasi yang mengganggu konsentrasi pengisian atau penyusunan form.

## 8.9 Button

- Primary button harus menjadi aksi paling menonjol pada konteksnya.
- Secondary button lebih tenang.
- Destructive action harus jelas tetapi tidak mendominasi sebelum dibutuhkan.
- Jangan menampilkan beberapa tombol primary yang bersaing dalam satu kelompok.
- Label harus sesuai aksi aktual.
- Ukuran, radius, warna, dan state mengikuti UI Design System.

## 8.10 Icon

- Ikon harus konsisten dalam gaya dan tingkat detail.
- Hindari mencampur ikon outline, filled, emoji, dan ilustrasi 3D secara acak.
- Ikon navigasi cenderung lebih sederhana.
- Ikon modul boleh ditempatkan dalam rounded container.
- Ikon status harus mudah dikenali.
- Jangan menggunakan ikon dekoratif jika tidak menambah makna.
- Nama library, ukuran, stroke, dan aturan implementasi mengikuti UI Design System.

## 8.11 Alert dan callout

- Alert harus memiliki tingkat urgensi yang jelas.
- Gunakan semantic color sesuai makna.
- Hindari alert merah permanen untuk pesan yang bukan error.
- Callout tidak boleh mengambil perhatian lebih besar daripada tugas utama kecuali memang kritis.
- Teks harus menjelaskan kondisi dan tindakan berikutnya.

## 8.12 Modal dan bottom sheet

- Panel harus memiliki tujuan yang jelas.
- Hindari panel putih besar yang menutup hampir seluruh viewport untuk pilihan sederhana.
- Gunakan batas tinggi dan scroll internal untuk konten panjang.
- Background overlay harus cukup membedakan layer tanpa membuat konteks hilang total bila konteks masih diperlukan.
- Animasi masuk/keluar singkat dan halus.
- Detail perilaku penutupan dan perlindungan input mengikuti UX Guidelines.

---

# 9. Illustration, Decoration & Brand Motifs

## 9.1 Peran ilustrasi

Ilustrasi adalah aksen untuk memperkuat identitas dan membantu orientasi. Ilustrasi bukan pengganti informasi atau kontrol.

Gunakan ilustrasi pada:
- Empty state yang memang membutuhkan penjelasan visual.
- Hero halaman tertentu.
- Highlight/summary card tertentu.
- Onboarding atau halaman pengenalan bila ada.

Hindari ilustrasi:
- Pada setiap card.
- Di tabel dan area kerja padat.
- Di samping setiap field.
- Yang tidak berhubungan dengan konteks halaman.

## 9.2 Gaya ilustrasi

Arah yang disarankan:
- Bentuk sederhana dan mudah dikenali.
- Warna dominan biru Forbuz dengan aksen pendukung.
- Volume/3D ringan atau semi-3D untuk ilustrasi hero tertentu.
- Highlight dan shadow lembut.
- Tidak terlalu realistis atau kompleks.
- Tidak mencampur gaya visual yang berbeda dalam satu halaman.

## 9.3 Ornamen abstrak

Ornamen seperti kurva, lingkaran transparan, glow, atau bentuk geometris boleh digunakan untuk:
- Memberi kedalaman pada background.
- Mengarahkan mata ke highlight card.
- Memperkuat identitas visual halaman.

Aturan:
- Opacity rendah.
- Tidak mengganggu kontras teks.
- Tidak menghalangi kontrol.
- Tidak menambah noise pada area padat data.
- Tidak perlu muncul di semua halaman.

## 9.4 Brand mark

Logo dan brand mark Forbuz harus digunakan sesuai aset resmi. Jangan:
- Menggambar ulang logo dengan CSS.
- Mengubah proporsi.
- Mengganti warna brand tanpa pedoman.
- Menambahkan efek yang mengurangi keterbacaan.
- Menggunakan logo dalam ukuran yang tidak konsisten.

---

# 10. Motion & Micro-interactions

## 10.1 Karakter motion

Motion Forbuz harus:
- Halus.
- Cepat.
- Fungsional.
- Tidak menghambat tugas.
- Konsisten antarhalaman.

Motion digunakan untuk membantu pengguna memahami perubahan state, bukan sekadar membuat aplikasi terasa ramai.

## 10.2 Area penggunaan

Motion dapat digunakan pada:
- Tab active transition.
- Button press/hover feedback.
- Toggle state.
- Modal dan bottom sheet.
- Dropdown/popover.
- Loading state.
- Perubahan state card atau alert.
- Expand/collapse section.

## 10.3 Larangan

- Jangan menggunakan animasi panjang untuk aksi sederhana.
- Jangan menggunakan parallax atau gerakan background yang mengganggu.
- Jangan menganimasikan angka secara berlebihan.
- Jangan membuat elemen bergerak sehingga mengganggu pembacaan data.
- Jangan menggunakan animasi sebagai satu-satunya indikator status.
- Hormati preferensi reduced motion pengguna.

Durasi, easing, dan token motion harus mengikuti UI Design System bila tersedia. Jika belum, tetapkan sebagai token bersama sebelum membuat variasi per komponen.

---

# 11. Visual Direction per Modul Aktual Forbuz

Bagian ini menerjemahkan arah visual ke modul yang tercatat dalam `PRODUCT_OVERVIEW.md`. Contoh di bawah adalah arahan presentasi, bukan penambahan fitur.

## 11.1 Dashboard

**Konteks aktual:** Dashboard menampilkan ringkasan dan informasi terkait Recap/Earnings sesuai implementasi.

Arah visual:
- Ringkasan utama menjadi focal point.
- Metric menggunakan angka yang jelas dan mudah dipindai.
- Informasi pendukung dikelompokkan dengan surface yang lebih tenang.
- Hindari banyak card berukuran sama.
- Gunakan highlight biru hanya pada informasi yang benar-benar penting.

Jangan menambahkan grafik, metric, atau data yang tidak tersedia.

## 11.2 Keuangan / Earnings

**Konteks aktual:** Forbuz memiliki transaksi, Recap, pembagian fee, status pembayaran, Earnings Ledger, dan ekspor laporan. Detail tab dan konten yang tampil harus mengikuti implementasi halaman aktual.

Arah visual:
- Nilai uang dan status pembayaran memiliki hierarki yang kuat.
- Informasi transaksi harus mudah dipindai.
- Tab atau sub-view tampil sebagai segmented navigation bila sesuai.
- Ringkasan utama dapat menggunakan highlight card.
- Detail transaksi dan informasi pendukung tetap menggunakan surface netral.
- Status pembayaran menggunakan semantic color yang benar.
- Jangan membuat tampilan keuangan menyerupai halaman promosi paket jika tugas utamanya adalah mengelola transaksi/pendapatan.

## 11.3 Form Builder

**Konteks aktual:** Pembuatan draft, pertanyaan, template, jadwal, response limit, approvement, submission target, Take Item, dan fee.

Arah visual:
- Editor adalah area utama.
- Struktur pertanyaan harus lebih menonjol daripada dekorasi.
- Konfigurasi lanjutan dikelompokkan agar tidak membebani area editor.
- Komponen pertanyaan memiliki batas visual yang cukup, tidak berlebihan.
- Status draft/published terlihat jelas.
- Component picker harus mudah dipindai dan tidak mendominasi layar mobile.

Jangan menampilkan placeholder komponen Gambar, Section, atau Page Break sebagai fitur aktif.

## 11.4 Form Fill

**Konteks aktual:** Responden mengisi pertanyaan, memilih opsi, mengunggah file, dapat memilih Take Item/Submission Target jika dikonfigurasi, lalu mengirim.

Arah visual:
- Fokus pada pertanyaan dan jawaban.
- Instruksi harus terbaca.
- Field memiliki ruang yang cukup.
- Progress atau status hanya ditampilkan jika didukung.
- Upload area harus jelas dan tidak tampak seperti dekorasi.
- Submit menjadi aksi utama pada tahap akhir.

## 11.5 Take Item

**Konteks aktual:** Item memiliki status `available`, `reserved`, dan `claimed`, dengan reservasi sementara serta owner/respondent release.

Arah visual:
- Status item mudah dibedakan.
- Informasi item lebih penting daripada ornamen.
- Item available harus mudah ditemukan.
- Reserved dan claimed harus memiliki perlakuan visual yang berbeda.
- Aksi claim/release jelas dan tidak mudah terpencet.
- Daftar panjang harus tetap mudah dipindai.

## 11.6 Live Sheet & Shared Live Sheet

**Konteks aktual:** Tabel submission, batch group multi-tab, approvement, target, import, dan share berdasarkan role/mode.

Arah visual:
- Prioritaskan scanability dan kepadatan data yang sehat.
- Header tabel, identitas submission, dan status harus jelas.
- Filter/tab tidak boleh bersaing dengan isi tabel.
- Aksi approvement tampil kontekstual.
- Shared view harus terlihat sebagai konteks pemantauan, bukan dashboard admin penuh.
- Mobile menggunakan alternatif tampilan yang menjaga identitas submission dan status.

## 11.7 Recap & Recap Share

**Konteks aktual:** Rekap lintas form, pembagian fee, status pembayaran, share ke Partner dengan alur terima/tolak, serta ekspor PDF/Excel/CSV.

Arah visual:
- Total dan pembagian fee mudah dibandingkan.
- Penerima dan status share terlihat jelas.
- Status pembayaran tidak tercampur dengan status penerimaan recap share.
- Tabel atau daftar rincian tetap rapi.
- Aksi ekspor dan share mudah ditemukan tetapi tidak mendominasi angka utama.

## 11.8 Account, Team & Public Profile

**Konteks aktual:** Profil, kontak, visibility scope, undangan Member/Partner, payment methods, akun media sosial, dan public profile.

Arah visual:
- Kelompok pengaturan memiliki section yang jelas.
- Data sensitif tidak dibuat terlalu menonjol.
- Visibility scope harus mudah dipahami.
- Status relasi Member/Partner dibedakan dengan jelas.
- Informasi profil publik dan pengaturan privat tidak boleh tercampur secara visual.

## 11.9 Sensitive Vault

**Konteks aktual:** File sensitif dienkripsi, akses lihat/unduh khusus Owner melalui password vault dan token unlock berdurasi 15 menit.

Arah visual:
- Kesan aman dan serius, bukan dekorasi berlebihan.
- Status locked/unlocked jelas.
- Aksi sensitif dipisahkan dari aksi biasa.
- Informasi akses dan durasi hanya ditampilkan sesuai data aktual.
- Jangan menggunakan ilustrasi atau label yang menyiratkan keamanan absolut.

## 11.10 Notifications

**Konteks aktual:** Notifikasi terkait approvement, target, undangan tim, Recap Share, billing, dan peringatan storage.

Arah visual:
- Daftar mudah dipindai.
- Jenis peristiwa dapat dibedakan.
- Status dibaca/ belum dibaca terlihat.
- Metadata waktu tidak mendominasi.
- Notifikasi penting dapat menarik perhatian tanpa membuat seluruh daftar berwarna kuat.

## 11.11 Authentication & Onboarding

**Konteks aktual:** Instant Register, login username/email + password, Google login/linking, serta pengamanan akun sebelum pembelian Pass.

Arah visual:
- Fokus pada penyelesaian autentikasi.
- Form tidak dibebani ornamen.
- Pesan terkait password sementara harus menonjol dan jelas.
- Jalur Google dan login/password memiliki hierarki yang seimbang.
- Jangan menyembunyikan konsekuensi Instant Register.

---

# 12. Responsive Visual Direction

## 12.1 Prinsip

Mobile dan desktop harus memiliki identitas yang sama, tetapi tidak harus menggunakan susunan layout yang identik.

## 12.2 Mobile

- Gunakan komposisi satu kolom untuk alur utama.
- Heading tetap kuat tetapi tidak mengambil terlalu banyak viewport.
- Card tidak boleh terlalu tinggi hanya karena padding berlebihan.
- Highlight card harus tetap terbaca tanpa memaksa teks dan tombol bertumpuk secara buruk.
- Ornamen dapat dikurangi atau dihilangkan jika mengganggu.
- Tab harus tetap dapat digunakan tanpa terpotong.
- Konten utama harus mudah dijangkau dengan scroll.
- Hindari horizontal overflow.
- Jangan mengecilkan teks sampai sulit dibaca demi mempertahankan layout desktop.

## 12.3 Desktop

- Gunakan ruang horizontal secara terencana.
- Hero dan highlight dapat ditempatkan berdampingan bila hubungan informasi mendukung.
- Hindari konten terlalu melebar.
- Pertahankan hierarki yang sama dengan mobile.
- Gunakan multi-column hanya jika meningkatkan pemahaman dan efisiensi.

## 12.4 Adaptasi, bukan scaling

Jangan hanya mengecilkan ukuran elemen desktop untuk mobile. Susun ulang:
- Urutan informasi.
- Posisi aksi.
- Jumlah kolom.
- Penempatan ilustrasi.
- Kepadatan metadata.
- Cara menampilkan tabel.

---

# 13. Visual Consistency Rules

## 13.1 Konsistensi lintas halaman

Konsistensi bukan berarti semua halaman harus memiliki komposisi identik.

Yang harus konsisten:
- Identitas warna.
- Karakter tipografi.
- Treatment surface.
- Bahasa bentuk dan radius.
- Gaya ikon.
- Kualitas shadow.
- Gaya ilustrasi.
- Spacing rhythm.
- Motion.
- Treatment status dan feedback.

Yang boleh berbeda:
- Jumlah kolom.
- Urutan section.
- Ukuran hero.
- Penggunaan highlight card.
- Kepadatan data.
- Bentuk working area.
- Jumlah tab sesuai fitur aktual.

## 13.2 Hindari uniformity yang dipaksakan

Jangan:
- Membuat setiap section menjadi card.
- Membuat setiap halaman memiliki hero besar.
- Memberi gradient pada setiap halaman.
- Menempatkan ilustrasi di setiap halaman.
- Menyamakan halaman tabel dengan halaman dashboard.
- Menggunakan satu layout generik untuk Form Builder, Live Sheet, Finance, dan Profile.

## 13.3 Komponen bersama

Jika komponen dipakai lintas modul, tampilannya harus konsisten. Jika membutuhkan variasi, variasi harus memiliki alasan dan tetap mengikuti token bersama.

---

# 14. Visual Anti-Patterns

Berikut kesalahan yang harus dihindari saat implementasi.

| Anti-pattern | Mengapa bermasalah | Arah perbaikan |
|---|---|---|
| Semua konten dibungkus card | Halaman menjadi terfragmentasi dan monoton | Gunakan grouping, whitespace, dan surface seperlunya |
| Semua card memiliki border kuat | Visual terasa berat dan kuno | Border tipis atau surface separation |
| Semua card memiliki shadow | Kedalaman visual kehilangan hierarki | Shadow hanya pada layer penting |
| Semua tombol berwarna biru | Aksi utama tidak lagi menonjol | Bedakan primary, secondary, dan tertiary |
| Gradient di setiap section | Mengurangi fokus dan kesan premium | Gunakan gradient sebagai highlight selektif |
| Heading kecil dan deskripsi dominan | Hierarki halaman lemah | Perkuat page title dan batasi deskripsi |
| Terlalu banyak ikon berbeda gaya | Identitas visual tidak konsisten | Gunakan satu sistem ikon |
| Ilustrasi tidak relevan | Menambah noise dan mengurangi kepercayaan | Gunakan ilustrasi kontekstual atau hilangkan |
| Nested card berulang | Terasa seperti UI template | Gunakan divider/soft surface |
| Semua elemen sama besar | Tidak ada focal point | Tentukan prioritas informasi |
| Mobile hanya mengecilkan desktop | Layout sesak dan tidak natural | Recompose berdasarkan viewport |
| Placeholder dibuat tampak aktif | Menyesatkan pengguna | Ikuti kemampuan aktual |
| Data dummy untuk memperindah tampilan | Merusak kepercayaan dan akurasi | Gunakan data aktual dan empty state |
| Dekorasi menutupi konten | Menurunkan keterbacaan | Turunkan opacity atau hapus |

---

# 15. Visual Review Method

Setiap redesign harus dievaluasi menggunakan proses berikut.

## 15.1 Sebelum implementasi

1. Identifikasi fungsi dan pengguna halaman.
2. Inventarisasi seluruh konten, kontrol, dan status aktual.
3. Tentukan informasi primer, sekunder, dan tersier.
4. Tentukan focal point halaman.
5. Pilih pola layout yang sesuai dengan tugas.
6. Tentukan apakah halaman membutuhkan hero, highlight card, ilustrasi, atau cukup header ringkas.
7. Pastikan keputusan tidak mengubah fitur dan business logic.

## 15.2 Setelah implementasi

Bandingkan hasil dengan referensi visual dan nilai:
- Apakah identitas Forbuz terasa jelas?
- Apakah halaman memiliki focal point?
- Apakah heading dan metric memiliki hierarki kuat?
- Apakah whitespace terukur?
- Apakah card digunakan dengan alasan?
- Apakah surface dan shadow terasa ringan?
- Apakah warna biru digunakan secara terarah?
- Apakah halaman terlihat modern dan profesional?
- Apakah komposisi mobile terasa dirancang, bukan dipaksakan?
- Apakah semua fitur aktual tetap ada dan berfungsi?

## 15.3 Visual acceptance checklist

- [ ] Identitas visual Forbuz terlihat konsisten.
- [ ] Komposisi halaman memiliki focal point yang jelas.
- [ ] Page title mudah ditemukan.
- [ ] Informasi primer lebih menonjol daripada metadata.
- [ ] Whitespace membentuk grouping yang jelas.
- [ ] Tidak semua elemen dibungkus card.
- [ ] Border dan shadow tidak berlebihan.
- [ ] Gradient hanya digunakan pada area yang tepat.
- [ ] Ikon dan ilustrasi konsisten.
- [ ] Warna status tidak menyesatkan.
- [ ] Tidak ada data dummy.
- [ ] Tidak ada fitur aktual yang hilang.
- [ ] Mobile dan desktop memiliki komposisi yang tepat.
- [ ] Tidak ada overflow atau elemen terpotong.
- [ ] Tampilan tetap sesuai UI Design System.
- [ ] Perilaku tetap sesuai UX Guidelines.

---

# 16. Implementation Governance untuk Developer dan AI Studio

## 16.1 Urutan prioritas sumber

Ketika mengerjakan halaman:
1. Source code dan backend aktual menjadi sumber kebenaran fitur, data, permission, dan perilaku.
2. `FORBUZ_UX_GUIDELINES.md` menjadi acuan alur dan interaksi.
3. `FORBUZ_UI_DESIGN_SYSTEM.md` menjadi acuan token dan spesifikasi komponen.
4. `FORBUZ_VISUAL_DIRECTION.md` menjadi acuan karakter estetika dan komposisi.
5. Gambar referensi menjadi benchmark visual, bukan sumber kebenaran fitur.

Jika ada konflik, jangan menebak. Pertahankan keamanan, integritas data, dan business logic; jelaskan konflik dan minta keputusan.

## 16.2 Workflow implementasi wajib

1. Audit halaman yang akan diubah.
2. Catat seluruh fitur, komponen, data, state, dan permission yang sudah ada.
3. Kelompokkan informasi berdasarkan prioritas.
4. Buat rancangan komposisi sebelum mengubah kode.
5. Terapkan visual direction tanpa mengubah fungsi.
6. Gunakan komponen/token dari UI Design System.
7. Terapkan alur dan feedback dari UX Guidelines.
8. Uji mobile dan desktop.
9. Uji semua interaksi dan permission.
10. Jalankan lint/build/test yang tersedia.
11. Laporkan perubahan dan bagian yang belum dapat disesuaikan.

## 16.3 Instruksi utama untuk AI Studio

> Terapkan `FORBUZ_VISUAL_DIRECTION.md` sebagai standar art direction dan kualitas visual seluruh aplikasi Forbuz.
>
> Tujuan dokumen ini bukan hanya membuat komponen terlihat konsisten, tetapi memastikan komposisi halaman memiliki hierarki, proporsi, whitespace, focal point, dan kualitas visual yang setara dengan referensi desain Forbuz yang diberikan.
>
> Gunakan karakter visual modern, clean, confident, approachable, dan premium: background putih dengan soft blue atmosphere, heading yang kuat, surface yang ringan, rounded card yang proporsional, subtle border, soft shadow, aksen brand blue, gradient highlight yang selektif, serta ilustrasi/ornamen yang kontekstual.
>
> Jangan menghasilkan dashboard generik yang hanya berisi kumpulan card putih. Jangan membungkus semua section ke dalam card. Jangan memberi gradient dan shadow pada semua komponen. Tentukan focal point dan hierarki informasi sebelum menyusun layout.
>
> Gambar referensi adalah acuan estetika dan kualitas komposisi, bukan sumber fitur. Pertahankan seluruh konten, istilah, status, data, dan interaksi yang benar-benar tersedia pada halaman Forbuz. Jangan menambahkan fitur, data dummy, tombol palsu, atau placeholder yang tampak aktif.
>
> Sebelum implementasi, periksa source code aktual, komponen, API, state, dan permission. Jangan mengubah business logic, database, API contract, perhitungan, autentikasi, otorisasi, atau kontrol keamanan untuk mengejar tampilan.
>
> Gunakan `FORBUZ_UI_DESIGN_SYSTEM.md` untuk token dan spesifikasi komponen; gunakan `FORBUZ_UX_GUIDELINES.md` untuk alur, interaksi, feedback, dan state; gunakan dokumen ini untuk komposisi dan kualitas visual.
>
> Prioritaskan mobile, tetapi rancang ulang komposisi secara responsif—jangan sekadar mengecilkan layout desktop. Setelah implementasi, periksa screenshot pada viewport mobile dan desktop, uji seluruh interaksi, dan pastikan tidak ada fungsi yang hilang.
>
> Jika hasil masih terlihat seperti template dashboard generik atau hanya berupa perubahan CSS minor, redesign belum memenuhi tujuan dokumen ini.

## 16.4 Prompt singkat untuk tugas redesign halaman

> Redesign halaman ini dengan mengacu pada `FORBUZ_VISUAL_DIRECTION.md`, `FORBUZ_UI_DESIGN_SYSTEM.md`, dan `FORBUZ_UX_GUIDELINES.md`. Audit implementasi aktual terlebih dahulu. Pertahankan semua fitur, data, status, permission, dan business logic. Ubah komposisi visual secara nyata: hierarki, focal point, proporsi, whitespace, grouping, surface, dan penggunaan aksen. Jangan hanya mengganti warna/radius atau membungkus semua konten dalam card. Gunakan referensi visual Forbuz sebagai benchmark estetika, bukan sumber fitur. Prioritaskan mobile, adaptasikan desktop, lalu verifikasi seluruh interaksi dan regresi.

---

# 17. Change Governance

1. Perubahan art direction global harus diterapkan melalui token/komponen bersama jika memungkinkan.
2. Jangan membuat style lokal yang bertentangan dengan UI Design System tanpa alasan.
3. Setiap variasi visual harus memiliki alasan berdasarkan fungsi halaman.
4. Ilustrasi atau aset baru harus mengikuti gaya brand yang sama.
5. Perubahan visual tidak boleh mengubah makna status, permission, atau tindakan.
6. Jika perubahan visual membutuhkan komponen/fitur baru, pisahkan sebagai usulan produk/teknis.
7. Setelah perubahan besar, perbarui screenshot benchmark dan dokumentasi bila arah visual berubah.
8. Evaluasi konsistensi lintas halaman secara berkala.

---

# Appendix A — Ringkasan Visual Direction

| Aspek | Arah Forbuz |
|---|---|
| Personality | Modern, clean, confident, approachable, premium, operational |
| Base background | Putih/off-white dengan soft blue atmosphere |
| Brand accent | Biru Forbuz |
| Highlight | Blue gradient selektif |
| Surface | Ringan, rounded, subtle border |
| Shadow | Lembut dan hemat |
| Typography | Hierarki tegas, angka utama dominan |
| Layout | Terencana, memiliki focal point |
| Whitespace | Lega tetapi efisien |
| Icons | Satu gaya konsisten |
| Illustration | Kontekstual, terbatas, dapat menggunakan semi-3D |
| Motion | Halus, cepat, fungsional |
| Mobile | Recomposition, bukan sekadar scaling |
| Data-heavy pages | Scanability dan kepadatan informasi yang sehat |

# Appendix B — Checklist singkat sebelum menyatakan redesign selesai

- [ ] Apakah ini benar-benar redesign komposisi, bukan sekadar restyling?
- [ ] Apakah halaman memiliki focal point?
- [ ] Apakah informasi utama terlihat dalam beberapa detik?
- [ ] Apakah card hanya digunakan untuk grouping yang bermakna?
- [ ] Apakah visual memiliki karakter Forbuz?
- [ ] Apakah hasil mendekati benchmark estetika yang disepakati?
- [ ] Apakah konten dan fitur tetap aktual?
- [ ] Apakah mobile terasa dirancang secara khusus?
- [ ] Apakah desktop tetap proporsional?
- [ ] Apakah seluruh interaksi tetap bekerja?

---

**Akhir dokumen — FORBUZ VISUAL DIRECTION**
