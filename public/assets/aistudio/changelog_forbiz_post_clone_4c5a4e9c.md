# Dokumentasi Perubahan Aplikasi Forbiz (Awal Clone → Kondisi Saat Ini)

> **Catatan Sumber Analisis:** Direktori `.git` tidak tersedia di workspace hasil clone/import ini sehingga riwayat commit Git tidak dapat dibaca langsung. Dokumentasi ini disusun berdasarkan perbandingan dua gelombang *timestamp* file di workspace (`09:05:31` sebagai kondisi baseline saat clone, dan `09:07:31` sebagai 25 file yang diperbarui setelahnya), dokumen perencanaan internal, serta inspeksi langsung kode aktual.

---

## 1. Kondisi Awal Saat Pertama Kali di-Clone (Baseline)

Pada kondisi awal clone (`09:05:31`), Forbiz sudah menggunakan arsitektur full-stack **React + TypeScript + Vite + Express (`server.ts`)** dengan penyimpanan utama **Cloud SQL (PostgreSQL + Drizzle ORM)** dan **Firebase Authentication / Admin SDK**:

- **Panduan Pengembangan & Keamanan:**
  - `DEV_CLONE_WORKFLOW.md`: Panduan pemisahan branch (`main` vs `dev-ui`), isolasi `firebase-applet-config.json`, setup Cloud SQL, dan konfigurasi environment.
  - `security_spec.md`: Spesifikasi keamanan fase 1–12 untuk user ownership, Form, Take Item, Response Limit, Live Sheet sharing, Batch Group, Team Invite/Connection, Payment Methods isolation, dan Recap sharing.
- **Modul Fungsional Dasar:**
  - **Form Builder & Pengisian Publik:** Editor form (`FormBuilderPage.tsx`), preview (`FormPreviewPage.tsx`), form publik (`/f/:formId`), jadwal buka-tutup, kuota respons (`responseLimit`), dan duplikasi batch (`batchGroups`).
  - **Take Item Mandiri:** Pembuatan & pengelolaan daftar item (`TakeItemsPage.tsx`, `TakeItemEditorPage.tsx`, `TakeItemPublicPage.tsx`) yang dapat diklaim dan dilepas secara atomik.
  - **Live Sheet, Sharing & Approvement:** Spreadsheet real-time (`LiveSheetPage.tsx`), tautan berbagi (`public`, `client`, `partner`), serta review dan revisi submission (`ApprovementReviewModal.tsx`).
  - **Sensitive File Vault:** Penyimpanan file sensitif terenkripsi dengan password khusus per form dan pencatatan audit (`sensitiveFileAccessLogs`).
  - **Recap, Earnings & Billing:** Rekap multi-form (`RecapPage.tsx`), ekspor PDF & Spreadsheet, berbagi rekap ke Partner, `earningsLedger`, notifikasi in-app + SSE hub (`src/realtime/sseHub.ts`), serta integrasi pembayaran QRIS via **Paymenku** (`server.ts`, `src/db/billing.ts`).

---

## 2. Ringkasan Perubahan Pasca-Clone hingga Kondisi Saat Ini

Perubahan setelah proses clone berfokus pada **5 area utama** berikut:

### A. Autentikasi *Frictionless Onboarding*, `@username` & Keamanan Bertahap
Mengimplementasikan alur pendaftaran tanpa hambatan sesuai rancangan di `signup_login_concept_plan.md`:
- **Pendaftaran Instan 1 Langkah:** Pengguna baru dapat langsung mendaftar hanya dengan memasukkan **Nama Tampilan** (`instantRegister` di `AuthContext.tsx`, endpoint `POST /api/auth/instant-register`, dan `instantRegisterUserDb` di `src/db/usersAndTeams.ts`). Sistem otomatis membuat `@username` unik (`generateUniqueUsernameDb`) dan mengaktifkan sesi cookie.
- **Login Fleksibel (`@username` / Email + Password):** Mendukung autentikasi menggunakan `@username` atau email beserta password (`POST /api/auth/login` / `authenticateWithIdentifierPasswordDb`).
- **Pengamanan Akun Opsional & Bertahap:**
  - Pengguna dapat mengatur atau mengubah `@username` (`PATCH /api/users/me/username`), menambahkan alamat email (`PATCH /api/users/me/email`), dan mengatur password (`PUT /api/users/me/password`).
  - Pengguna yang mendaftar instan dapat menautkan akun Google kapan saja dari menu **Akun** (`POST /api/users/me/link-google` / `linkGoogleAccount`).
- **Proteksi Aksi Sensitif:** Fungsi `assertAccountSecuredDb` memastikan aksi penting/transaksi tetap mewajibkan akun memiliki password atau Google yang tertaut.

### B. Profil Publik (`/u/:username`), Kontak & Kontrol Privasi
- **Halaman Profil Publik (`src/features/account/PublicProfilePage.tsx`):** Menambahkan rute `/u/:username` di `src/App.tsx` beserta endpoint publik `GET /api/users/by-username/:username/public-profile` dan `GET /api/users/:uid/public-profile`.
- **Informasi Kontak WhatsApp & Telegram:** Menambahkan kolom `whatsapp` dan `telegram` pada tabel `users`, form pengaturan di `AccountPage.tsx`, validasi di `src/utils/validation.ts`, serta tautan langsung `wa.me` dan `t.me`.
- **Kontrol Visibilitas Granular:** Menambahkan pengaturan `contactVisibility` dan `paymentVisibility` (`'team'` atau `'public'`) melalui `PATCH /api/users/me/visibility`, sedangkan alamat email dan akun Google tetap dijaga privat.
- **Undangan & Share Berbasis `@username`:**
  - Pengiriman undangan tim di `AccountPage.tsx` dan `src/services/teamService.ts` kini menerima target **email atau `@username`**.
  - `InviteAcceptPage.tsx` menampilkan identitas tujuan berbasis email atau `@username`.
  - `ShareRecapModal.tsx` menampilkan `@username` Partner alih-alih email.

### C. Penyempurnaan *Submission Target* & Integrasi Otomatis dengan *Take Item*
- **Integrasi Take Item → Submission Target:** Pada `src/db/submissionTargets.ts` (`incrementOrCreateSubmissionTargetFromTakeItemTx`) dan `src/db/takeItemsAndRecaps.ts`, ketika responden mengambil item pada daftar Take Item yang terhubung ke formulir ber-Submission Target aktif:
  - Jika responden belum memiliki target aktif di form terkait, sistem otomatis membuat target baru dengan jumlah `1`.
  - Jika sudah memiliki target aktif, sistem otomatis menambah `targetQuantity` sebesar `+1`.
  - `TakeItemPublicPage.tsx` dan `takeItemService.ts` menampilkan umpan balik langsung dan memicu pembaruan SSE real-time (`authorizeRealtimeTopicsDb`).
- **Kebijakan Deadline oleh Owner:** Pada `FormBuilderPage.tsx`, `formBuilderService.ts`, dan `updateFormSubmissionTargetConfigDb`, pengaturan deadline diarahkan ke mode tetap oleh pemilik formulir (`submissionTargetDeadlineMode: 'owner'` dan `submissionTargetFixedDeadlineAt`) yang otomatis tersinkron ke target aktif.
- **Pembatalan, Notifikasi Peringatan & Monitoring:**
  - Responden dapat membatalkan target (`cancelSubmissionTargetDb`) selama belum ada respons tercatat.
  - Perubahan jumlah target secara manual mengirimkan notifikasi peringatan kepada responden dan owner form jika terhubung ke Take Item.
  - Penambahan ringkasan status target responden pada `DashboardPage.tsx`, penanganan target di `FormFillPage.tsx`, serta monitoring target bagi akses **Partner** pada Shared Live Sheet (`getSharedFormSubmissionTargetsDb`).

### D. Penambahan Tier Baru **PIC Pass**
- Menambahkan paket **PIC Pass** (`tier: 'pic'`) pada `src/config/plans.ts` di antara `starter` dan `creator`:
  - Harga promo **Rp4.900** (normal **Rp19.000**) untuk durasi **30 hari** tanpa auto-debit.
  - Kapasitas: maks. **10 formulir**, **500 respons/form**, **5 daftar item** (150 item/daftar) + Import Spreadsheet, duplikasi hingga **3 sheet/grup**, upload maks. **5 MB**, Share Live Sheet, hingga **150 Anggota**, **5 Partner/Tim**, serta maks. **3 Rekap** (hingga 5 form/rekap).
- Menambahkan tipe peran `'pic'` pada `AccountType` (`src/types/user.ts`) dan menyinkronkan peran otomatis di `AuthContext.tsx`, `usersAndTeams.ts`, `AccountPage.tsx`, dan `FormBuilderPage.tsx`.

### E. Fallback Mock Database In-Memory & Pembaruan `.env.example`
- **Mock Drizzle DB (`src/db/index.ts`):** Menambahkan/menyempurnakan `createMockDrizzleDb()` yang aktif otomatis apabila `SQL_HOST` dan `SQL_DB_NAME` belum dikonfigurasi, mendukung operasi dasar `select`, `innerJoin`/`leftJoin`, `insert`, `update`, `delete`, dan `transaction` di memori.
- **Template Environment (`.env.example`):** Diperbarui dengan daftar lengkap variabel lingkungan untuk `AUTH_SESSION_SECRET`, Cloudinary, `FIREBASE_API_KEY`, Paymenku, Cloudflare R2, Sensitive Vault, Cloud SQL, dan Storage Alert.

---

## 3. Daftar File yang Diperbarui Pasca-Clone (25 File)

| Kategori | File |
|---|---|
| **Auth & Tipe Pengguna** | `src/features/auth/AuthContext.tsx`, `src/types/user.ts`, `src/utils/validation.ts` |
| **Akun, Profil & Tim** | `src/features/account/AccountPage.tsx`, `src/features/account/PublicProfilePage.tsx`, `src/features/account/InviteAcceptPage.tsx`, `src/services/userService.ts`, `src/services/teamService.ts`, `src/db/usersAndTeams.ts` |
| **Submission Target & Take Item** | `src/db/submissionTargets.ts`, `src/db/takeItemsAndRecaps.ts`, `src/services/submissionTargetService.ts`, `src/services/takeItemService.ts`, `src/features/take-item/TakeItemPublicPage.tsx` |
| **Form, Dashboard & Recap** | `src/features/form-builder/FormBuilderPage.tsx`, `src/services/formBuilderService.ts`, `src/features/form-submission/FormFillPage.tsx`, `src/features/dashboard/DashboardPage.tsx`, `src/features/recap/ShareRecapModal.tsx` |
| **Routing, Skema, Paket & Infra** | `src/App.tsx`, `src/routes/appRoutes.ts`, `src/db/schema.ts`, `src/db/index.ts`, `src/config/plans.ts`, `.env.example` |
