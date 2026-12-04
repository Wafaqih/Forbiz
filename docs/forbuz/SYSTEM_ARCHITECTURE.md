# FORBUZ — SYSTEM ARCHITECTURE

**Dokumen:** `docs/forbuz/SYSTEM_ARCHITECTURE.md`  
**Aplikasi:** Forbuz (`https://forbuz.com`)  
**Sumber Kebenaran:** Source code aktual workspace Forbuz

---

## 1. Technology Stack

Seluruh teknologi diidentifikasi langsung dari `package.json`, `vite.config.ts`, `server.ts`, dan `src/`:

| Lapisan | Teknologi & Versi (`package.json`) | Keterangan Implementasi Aktual |
| :--- | :--- | :--- |
| **Runtime Server** | Node.js (target `@types/node: ^22.14.0`, `tsx: ^4.21.0`) | Produksi dijalankan via `node server.ts` (ESM + native TypeScript stripping pada Node 22+); dev menggunakan `tsx server.ts`. |
| **Backend Framework** | Express `^4.21.2` | Single server HTTP yang melayani API `/api/*`, webhook, SSR metadata Open Graph, dan static/Vite SPA fallback di port `3000` (atau `PORT`). |
| **Frontend Framework** | React `^19.0.1`, React DOM `^19.0.1`, React Router DOM `^7.18.6` | Arsitektur SPA (*Single Page Application*) modular berbasis hook dan context. |
| **Bundler & Styling** | Vite `^8.3.0`, `@vitejs/plugin-react ^6.1.1`, Tailwind CSS `^4.3.3` (`@tailwindcss/vite`), `lucide-react`, `motion` | Build frontend menghasilkan aset statis di `dist/` sekaligus menyalin `src/assets/` ke `dist/src/assets/` (`vite.config.ts`). |
| **Bahasa & Compiler** | TypeScript `^7.0.2` | `npm run lint` menjalankan `tsc --noEmit`. |
| **Database & ORM** | PostgreSQL (`pg ^8.23.1`), Drizzle ORM `^0.45.4`, Drizzle Kit `^0.31.11` | Mode dev fallback memakai `@electric-sql/pglite ^0.6.1` (*in-memory* PostgreSQL) jika `NODE_ENV !== 'production'` dan konfigurasi DB tidak tersedia (`src/db/index.ts`). |
| **Autentikasi Eksternal** | Firebase Client SDK `^13.4.0` & Firebase Admin SDK `^14.5.1` | Digunakan khusus untuk Google Sign-In (`verifyIdToken` di backend). Sesi utama dikelola sendiri via HMAC-SHA256 cookie & bearer token. |
| **Object & Media Storage** | Cloudinary (REST API + Signed/Unsigned client upload) & Cloudflare R2 (`@aws-sdk/client-s3 ^3.1181.0`) | Cloudinary untuk unggahan reguler & folder `forbiz/forms/...`; R2 (dengan fallback `.sensitive-vault-data/` & memori) untuk file terenkripsi *Sensitive Vault*. |
| **Payment Gateway** | Paymenku REST API (QRIS) | Integrasi server-side di `server.ts` untuk checkout QRIS dan verifikasi status transaksi. |
| **Ekspor Dokumen** | `jspdf ^4.2.1`, `jspdf-autotable ^5.0.9`, `html2canvas ^1.4.1`, `xlsx ^0.18.5`, `qrcode ^1.5.4` | Pembuatan QR Code pembayaran/tautan, ekspor PDF, serta ekspor/impor file Excel & CSV di sisi klien. |
| **Dependensi Belum Terpakai di Runtime** | `@google/genai ^2.4.0` | Tercantum di `package.json` & `metadata.json` (`MAJOR_CAPABILITY_SERVER_SIDE_GEMINI_API`), namun tidak ditemukan impor atau pemanggilan Gemini API di `server.ts` maupun `src/`. |

---

## 2. Diagram Arsitektur Sistem

```mermaid
flowchart TB
    subgraph Client["Browser / Klien (React 19 SPA + Vite)"]
        UI["Pages & Components<br/>(FormBuilder, LiveSheet, Recap, Vault Modal, Auth)"]
        API["apiClient.ts<br/>(Bearer fbz + Credentials Cookie + SSE Client)"]
        FB_SDK["Firebase Client SDK<br/>(Google Sign-In Popup)"]
        UI --> API
        UI --> FB_SDK
    end

    subgraph Edge["Jaringan Publik (HTTPS -> Port 3000)"]
        PROXY["Cloudflare Tunnel / Reverse Proxy<br/>(Detail produksi: Belum terverifikasi)"]
    end

    subgraph Server["Node.js + Express Server (server.ts)"]
        OG["SSR Open Graph Injector<br/>(src/lib/ogMetadata.ts)"]
        MAINT["Maintenance Lock Middleware<br/>(503 jika fase = locked)"]
        BILL["Billing & Cloudinary Endpoints<br/>(server.ts)"]
        VAULT_UP["Raw Upload & AES-256-GCM Encryptor<br/>(/api/sensitive-files/upload)"]
        ROUTES["App Router (/api/*)<br/>(src/routes/appRoutes.ts)"]
        AUTH_MW["Auth & CSRF Middleware<br/>(src/middleware/auth.ts, authSession.ts)"]
        SSE["SSE Hub In-Memory<br/>(src/realtime/sseHub.ts)"]
        MON["Storage Monitor Scheduler<br/>(src/lib/storageMonitor.ts)"]
        DB_LAYER["DB Data Access Modules<br/>(src/db/*.ts via Drizzle ORM)"]
        
        PROXY --> OG
        PROXY --> MAINT
        PROXY --> VAULT_UP
        MAINT --> BILL
        MAINT --> ROUTES
        ROUTES --> AUTH_MW
        BILL --> AUTH_MW
        VAULT_UP --> AUTH_MW
        ROUTES --> SSE
        ROUTES --> DB_LAYER
        BILL --> DB_LAYER
        MON --> DB_LAYER
    end

    subgraph Infra["Penyimpanan & Layanan Eksternal"]
        PG[("PostgreSQL Database<br/>(24 Tabel / PGlite Dev Fallback)")]
        R2[("Cloudflare R2 / Disk Lokal<br/>.sensitive-vault-data")]
        CLD[("Cloudinary Media Storage<br/>(forbiz/forms/...)")]
        PAY["Paymenku Payment Gateway<br/>(QRIS Create & Verify)"]
        FB_ADMIN["Firebase Auth / Google Certs<br/>(adminAuth.verifyIdToken)"]
        HOOK["Optional Storage Alert Webhook<br/>(HTTPS Outbound)"]
    end

    API <-->|"REST JSON + text/event-stream"| PROXY
    UI -->|"Direct Upload (Signed/Unsigned)"| CLD
    FB_SDK -->|"Google OAuth"| FB_ADMIN
    DB_LAYER <-->|"TCP Pool / SSL"| PG
    VAULT_UP -->|"Ciphertext FBZV"| R2
    ROUTES -->|"Decrypt via X-Vault-Unlock-Token"| R2
    BILL <-->|"REST API + Webhook"| PAY
    ROUTES <-->|"Verify ID Token"| FB_ADMIN
    MON -->|"Usage API + Cleanup"| CLD
    MON -->|"POST Alert"| HOOK
```

---

## 3. Arsitektur Frontend & Backend

### A. Arsitektur Frontend (`src/`)
- **Entry & Providers (`src/main.tsx`, `src/App.tsx`):** Memasang `ErrorBoundary` → `AuthProvider` → `ThemeProvider` → `MaintenanceProvider` → `BrowserRouter`.
- **Komunikasi HTTP & Realtime (`src/utils/apiClient.ts`):**
  - `apiFetch<T>` secara otomatis menyertakan header `X-Requested-With: XMLHttpRequest`, `credentials: 'include'`, dan `Authorization: Bearer fbz:<token>` (jika token tersimpan di `localStorage` key `forbiz_session_token`). Memiliki mekanisme *retry* otomatis untuk metode `GET` pada status transien (`0`, `408`, `502`, `503`).
  - `createRealtimeSubscription` menggabungkan **satu koneksi SSE bersama** (`POST /api/realtime/stream` dibaca manual dengan `fetch` + `ReadableStream` karena `EventSource` standar tidak mendukung metode `POST` dan custom header) dengan *fallback polling* setiap 25 detik serta sinkronisasi saat tab kembali aktif (`visibilitychange`) atau jaringan pulih (`online`).
  - `createPollingSubscription` digunakan untuk data seperti *fee* privat form (`10s`) atau daftar tertentu tanpa SSE.
- **Lapisan Service (`src/services/*.ts`):** Memisahkan panggilan API & hidrasi timestamp (`CompatTimestamp`) dari komponen UI.

### B. Arsitektur Backend (`server.ts`, `src/routes/appRoutes.ts`, `src/db/*.ts`)
- **Urutan Pipeline Request di `server.ts`:**
  1. `app.set('trust proxy', 1)` agar `req.ip` dan `req.protocol` menghormati reverse proxy.
  2. **7 Rute SSR OG Metadata** (`GET /take/:listId`, `/f/:formId`, `/share/:shareToken`, `/invite/:inviteToken`, `/u/:username`, `/forms/:formId/preview`, `/forms/:formId/sheet`): Membaca `index.html`, menyuntikkan `<title>`, meta `og:*`, dan `twitter:*` via `injectOgMetadataIntoHtml`, serta mentransformasi HTML lewat Vite pada mode dev.
  3. **`POST /api/sensitive-files/upload`**: Didaftarkan **sebelum** `express.json()` karena menggunakan `express.raw({ type: 'application/octet-stream', limit: '26mb' })` dan pengecekan *maintenance lock* tersendiri.
  4. **`express.json({ limit: '5mb', verify })`**: Menyimpan `req.rawBody` untuk verifikasi signature HMAC webhook Paymenku.
  5. **Global `/api` Maintenance Gate (`server.ts:613-668`)**: Menahan semua request mutasi (selain `GET`/`HEAD`/`OPTIONS`) dengan HTTP `503` (`MAINTENANCE_LOCKED`) bila `maintenance.phase === 'locked'`, kecuali `/realtime/stream`, `/billing/webhook`, `/admin/maintenance`, `/auth/logout`, serta admin `forbuzzers@gmail.com`. *(Catatan: `/webhook/paymenku` berada di luar prefix `/api` sehingga tidak terkena middleware `/api`).*
  6. **Router Aplikasi (`app.use('/api', createAppRoutes())`)**, **Billing & Cloudinary endpoints (`server.ts:672-1235`)**, lalu **Vite Dev Middleware** atau **Static `dist/` + SPA fallback (`server.ts:1237-1255`)**.
- **In-Memory SSE Hub (`src/realtime/sseHub.ts`):** Menyimpan `Map<internalTopic, Set<SseClient>>` di memori proses Node.js, mengirim event `connected`, `topic`, serta heartbeat `: ping` setiap 25 detik dan `X-Accel-Buffering: no`.

---

## 4. Struktur Folder Utama

| Path | Peran Utama |
| :--- | :--- |
| `server.ts` | Bootstrap Express, SSR OG routes, Billing Paymenku, Cloudinary signing, Sensitive File raw upload, Maintenance gate, Vite/Static serving, scheduler Storage Monitor. |
| `src/App.tsx` | Definisi seluruh rute SPA dan pembungkus Context Provider. |
| `src/config/` | `plans.ts` (definisi paket, harga, kuota), `firebase.ts` (inisialisasi Firebase Auth klien). |
| `src/routes/` | `appRoutes.ts` (110+ endpoint REST API bisnis & SSE stream). |
| `src/middleware/` | `auth.ts` (`requireAuth`, `resolveAuthenticatedUser`, `resolveOptionalAuthUserFromRequest`). |
| `src/lib/` | `authSession.ts` (scrypt, HMAC session token, cookie, CSRF), `firebase-admin.ts`, `sensitiveVault.ts` (AES-256-GCM + R2/disk vault), `storageMonitor.ts` (cek SQL/Cloudinary & cleanup), `ogMetadata.ts`. |
| `src/realtime/` | `sseHub.ts` (manajemen subscriber & broadcast SSE). |
| `src/db/` | `schema.ts`, `index.ts`, `drizzle.config.ts`, `errors.ts`, `billing.ts`, `maintenance.ts`, `notifications.ts`, `submissionTargets.ts`, `usersAndTeams.ts`, `formsAndSubmissions.ts`, `takeItemsAndRecaps.ts`, `legacyImport.ts`, `dummySeed.ts`. |
| `src/features/` | Modul UI berdasarkan domain: `auth`, `dashboard`, `forms`, `form-builder`, `form-submission`, `live-sheet`, `take-item`, `recap`, `account`. |
| `src/components/` | Komponen bersama lintas fitur (`MaintenanceGuard`, `NotificationBell`, `RichTextEditor`, `SensitiveVaultModals`, `UpgradePassModal`, dll.). |
| `src/services/` | Klien API frontend untuk masing-masing domain (`authService`, `billingService`, `formBuilderService`, `submissionService`, `takeItemService`, `liveSheetService`, `liveSheetShareService`, `recapService`, `sensitiveFileService`, `teamService`, dll.). |
| `src/types/` & `src/utils/` | Definisi tipe TypeScript (`form.ts`, `user.ts`, `recap.ts`, `socialMedia.ts`, `notification.ts`, `timestamp.ts`) & utilitas (`apiClient.ts`, `richText.ts`, `validation.ts`, `recapPdfExport.ts`, `recapSpreadsheetExport.ts`, `spreadsheetImport.ts`, `imageCompression.ts`). |
| `scripts/` | Skrip CLI operasional & pemulihan data (`export-legacy-firebase.ts`, `restore-legacy-to-pg.ts`, `restore-xlsx-to-pg.ts`, `fix-team-choice-options.ts`). |

---

## 5. Routing Frontend dan Backend API Endpoints

### A. Routing Frontend SPA (`src/App.tsx`)

| Path SPA | Komponen Halaman | Pembungkus Layout | Keterangan |
| :--- | :--- | :--- | :--- |
| `/share/:shareToken` | `SharedLiveSheetPage` | Tanpa `AppLayout` (di luar *auth loading blocker*) | Akses publik/tim/client ke Live Sheet terbagi. |
| `/f/:formId` | `FormFillPage` | Standalone | Halaman pengisian formulir publik/tim. |
| `/take/:listId` | `TakeItemPublicPage` | Standalone | Halaman klaim/reservasi publik daftar Take Item. |
| `/` | `DashboardPage` | `AppLayout` | Ringkasan dashboard & pendapatan pengguna. |
| `/forms` | `MyFormsPage` | `AppLayout` | Daftar formulir, grup batch, arsip, & template. |
| `/forms/templates/new`, `/forms/templates/:templateId/edit` | `TemplateBuilderPage` | `AppLayout` | Editor template formulir kustom. |
| `/forms/:formId/edit` | `FormBuilderPage` | `AppLayout` | Editor formulir, pertanyaan, jadwal, vault, dan share. |
| `/forms/:formId/preview` | `FormPreviewPage` | `AppLayout` | Pratinjau interaktif formulir. |
| `/forms/:formId/sheet` | `LiveSheetPage` | `AppLayout` | Tabel Live Sheet pemilik formulir. |
| `/take-items`, `/take-items/:listId/edit` | `TakeItemsPage`, `TakeItemEditorPage` | `AppLayout` | Pengelolaan daftar & item Take Item. |
| `/submitted`, `/submitted/:submissionId` | `SubmittedFormsPage`, `SubmissionDetailPage` | `AppLayout` | Riwayat kiriman, status approvement, & revisi responden. |
| `/recap` | `RecapPage` | `AppLayout` | Manajemen Rekap, Fee, Recap Share, & Ekspor. |
| `/account` | `AccountPage` | `AppLayout` | Profil, keamanan akun, Pass & Billing, Tim, Media Sosial, Pembayaran, & Panel Admin. |
| `/u/:username` | `PublicProfilePage` | `AppLayout` | Profil publik pengguna sesuai pengaturan visibilitas. |
| `/invite/:inviteToken` | `InviteAcceptPage` | `AppLayout` | Halaman penerimaan/penolakan undangan tim. |
| `*` | `<Navigate to="/" replace />` | `AppLayout` | Redirect fallback rute tidak dikenal. |

### B. Seluruh Backend API Endpoints (`server.ts` & `src/routes/appRoutes.ts`)

#### 1) Endpoints pada `server.ts` (di luar router `appRoutes.ts`)

| Method & Path | Auth | Ringkasan Fungsi |
| :--- | :--- | :--- |
| `GET /take/:listId`, `/f/:formId`, `/share/:shareToken`, `/invite/:inviteToken`, `/u/:username`, `/forms/:formId/preview`, `/forms/:formId/sheet` | Publik | SSR penyuntikan Open Graph metadata ke `index.html` (`renderPublicSharePage`). |
| `POST /api/sensitive-files/upload` | `requireAuth` | Menerima biner `application/octet-stream` (maks 26 MB), validasi terhadap `uploadSettings`, enkripsi AES-256-GCM, simpan ke R2 / `.sensitive-vault-data`. |
| `GET /api/billing/me` | `requireAuth` | Mengembalikan paket aktif (`serializeEntitlement`), kuota, batas tier, & 8 transaksi terakhir. |
| `POST /api/billing/forms/check-and-increment` | `requireAuth` | Cek kuota pembuatan form secara transaksional & increment `formsCreatedTotal`. |
| `POST /api/billing/checkout` | `requireAuth` | Membuat transaksi QRIS di Paymenku & mencatat `billing_transactions` status `pending`. |
| `GET /api/billing/status/:id` | `requireAuth` | Cek status transaksi (dengan verifikasi aktif ke Paymenku jika `pending`) & apply Pass idempoten. |
| `POST /api/billing/webhook`, `POST /webhook/paymenku` | Webhook Secret (opsional) | Menerima callback Paymenku, memverifikasi ulang status ke API Paymenku, & mengaktifkan Pass. |
| `GET /api/cloudinary/status` | Publik | Mengecek mode (`signed`/`unsigned`/`unconfigured`) dan melakukan `/ping` API Cloudinary. |
| `POST /api/cloudinary/sign` | `requireAuth` | Menghasilkan signature SHA-1 upload Cloudinary (atau parameter unsigned fallback) & memicu cek storage. |

#### 2) Endpoints pada `src/routes/appRoutes.ts` (di-mount di `/api`)

| Kategori | Method & Path (Relatif terhadap `/api`) | Auth | Fungsi Utama |
| :--- | :--- | :--- | :--- |
| **Auth & Session** | `GET /auth/session` | Opsional | Memeriksa sesi aktif & mengembalikan profil. |
| | `POST /auth/instant-register` | Publik | Membuat akun instan + set session cookie & token. |
| | `POST /auth/login` | Publik | Login dengan username/email + password. |
| | `POST /auth/google` | Publik | Verifikasi Firebase `idToken` -> login/register Google. |
| | `POST /auth/logout` | Publik | Menghapus cookie sesi `forbiz_session`. |
| **Users & Migration** | `GET /users/me`, `POST /users/me` | `requireAuth` | Membaca atau membuat profil user terautentikasi. |
| | `PATCH /users/me/name`, `/username`, `/email`, `/account-type`, `/theme`, `/contact`, `/visibility` | `requireAuth` | Pembaruan atribut profil, preferensi, dan privasi. |
| | `PUT /users/me/password`, `POST /users/me/link-google` | `requireAuth` | Mengatur/mengubah password (rotasi `tokenVersion`) & menautkan Google. |
| | `GET /users/by-username/:username/public-profile`, `GET /users/:uid/public-profile` | Opsional | Profil publik dengan masking sesuai relasi viewer. |
| | `POST /migration/import-legacy` | `requireAuth` | Impor data Firestore legacy dari sisi klien (`importLegacyFirestoreDataDb`). |
| **Payment & Social** | `GET /payment-info/:uid` | Opsional | Membaca info pembayaran aktif sesuai visibilitas viewer. |
| | `PUT /payment-info/me`, `DELETE /payment-info/me` | `requireAuth` | Simpan atau hapus info pembayaran utama. |
| | `GET /payment-methods/me`, `POST /payment-methods/me`, `PUT /payment-methods/me/:methodId`, `POST /payment-methods/me/:methodId/select`, `DELETE /payment-methods/me/:methodId` | `requireAuth` | CRUD daftar metode pembayaran & memilih metode aktif. |
| | `GET /social-accounts/me`, `POST /social-accounts/me`, `PUT /social-accounts/me/:accountId`, `DELETE /social-accounts/me/:accountId` | `requireAuth` | CRUD akun media sosial tertaut milik user. |
| **Team Invites & Connections** | `POST /team-invites`, `POST /team-invites/link/activate`, `POST /team-invites/link/disable`, `POST /team-invites/link/regenerate` | `requireAuth` | Membuat undangan email atau mengelola tautan undangan permanen. |
| | `GET /team-invites/sent`, `GET /team-invites/incoming` | `requireAuth` | Daftar undangan terkirim & masuk. |
| | `GET /team-invites/:token` | Opsional | Detail undangan berdasarkan token untuk halaman `/invite/:inviteToken`. |
| | `POST /team-invites/:inviteId/revoke`, `DELETE /team-invites/:inviteId`, `POST .../decline`, `POST .../accept` | `requireAuth` | Pencabutan, penghapusan, penolakan, atau penerimaan undangan. |
| | `GET /team-connections/owned`, `GET /team-connections/joined`, `POST /team-connections/sync-name`, `POST .../:connectionId/promote`, `POST .../:connectionId/downgrade`, `DELETE /team-connections/:connectionId` | `requireAuth` | Manajemen koneksi Member/Partner & sinkronisasi nama tim. |
| **Forms & Batches & Templates** | `GET /forms/mine`, `POST /forms`, `GET /forms/:formId` | `requireAuth` (kecuali `GET /forms/:formId` opsional utk form Published) | Daftar formulir milik user, buat draft, & baca metadata form. |
| | `PATCH /forms/:formId/metadata`, `/response-limit`, `/schedule`, `/approvement`, `/submission-target-config`, `/take-item-config` | `requireAuth` | Pembaruan konfigurasi & metadata formulir (Owner). |
| | `GET /forms/:formId/fee`, `PUT /forms/:formId/fee` | `requireAuth` | Baca/ubah nilai fee privat form (Owner). |
| | `POST /forms/:formId/publish`, `/close`, `/archive`, `DELETE /forms/:formId` | `requireAuth` | Perubahan siklus hidup form & hapus permanen beserta aset R2/Cloudinary. |
| | `POST /forms/:formId/batches`, `GET /batch-groups/:groupId`, `PATCH /batch-groups/:groupId`, `POST /batch-groups/:groupId/archive` | `requireAuth` | Duplikasi batch & pengelolaan grup batch. |
| | `GET /form-templates/mine`, `POST /form-templates`, `GET /form-templates/:templateId`, `POST /forms/:formId/template`, `PATCH /form-templates/:templateId`, `DELETE /form-templates/:templateId`, `POST /form-templates/:templateId/use` | `requireAuth` | CRUD template formulir & pembuatan formulir baru dari template. |
| **Sensitive Vault** | `PUT /forms/:formId/sensitive-vault/password`, `POST .../reset`, `POST .../unlock`, `GET .../logs`, `POST /forms/:formId/sensitive-files/access` | `requireAuth` | Pengaturan/reset password brankas, unlock token (15 menit), log audit, & dekripsi file biner (Owner-only). |
| **Form Questions** | `GET /forms/:formId/questions`, `POST .../questions`, `PUT .../questions/reorder`, `PUT .../questions/:questionId`, `POST .../questions/duplicate`, `DELETE .../questions/:questionId` | `GET` opsional; mutasi `requireAuth` | Membaca & mengelola daftar pertanyaan formulir. |
| **Submissions & Targets** | `GET /submissions/mine`, `GET /submissions/form/:formId`, `GET /submissions/:submissionId` | `requireAuth` | Daftar kiriman responden, kiriman per form (Owner), & detail kiriman. |
| | `POST /submissions`, `POST /forms/:formId/import-submissions` | `requireAuth` | Submit respons formulir (termasuk klaim Take Item) & impor penyelamatan dari Excel. |
| | `GET /forms/:formId/my-revision`, `PATCH /submissions/:submissionId/revise`, `PATCH /submissions/:submissionId/approval`, `DELETE /submissions/:submissionId` | `requireAuth` | Revisi responden, tinjauan approvement (Owner), & hapus respons beserta file terkait. |
| | `GET /submission-targets/mine`, `GET /forms/:formId/my-submission-target`, `GET /forms/:formId/submission-targets`, `POST /forms/:formId/submission-targets`, `PATCH /submission-targets/:targetId`, `POST /submission-targets/:targetId/cancel` | `requireAuth` | Pengelolaan target pengiriman & progres responden. |
| **Take Items** | `GET /take-items/mine`, `POST /take-items`, `GET /take-items/:listId`, `PUT /take-items/:listId`, `DELETE /take-items/:listId` | `GET /:listId` publik/opsional; lainnya `requireAuth` | CRUD daftar Take Item. |
| | `GET /take-items/:listId/items`, `POST .../items`, `PUT .../items/:itemId/label`, `DELETE .../items/:itemId`, `POST .../owner-release`, `POST .../take`, `POST .../release` | `GET` publik/opsional; lainnya `requireAuth` | Tambah, ubah, hapus, reservasi (`take`), & lepas item. |
| **Live Sheets & Shared Sheets** | `GET /live-sheets/:formId/secret`, `POST .../enable`, `PUT .../access-mode`, `POST .../disable`, `POST .../regenerate` | `requireAuth` | Pengelolaan token & mode share Live Sheet oleh Owner. |
| | `GET /shared-sheets/:shareToken`, `POST .../join`, `GET .../batch-group`, `GET .../forms/:formId`, `GET .../forms/:formId/questions`, `GET .../forms/:formId/submissions`, `PATCH .../submissions/:submissionId/approval`, `GET .../forms/:formId/submission-targets`, `GET .../take-items/:listId`, `GET .../take-items/:listId/items` | Token-based (`join` `requireAuth`, lainnya verifikasi token + mode `public`/`team_only`) | Akses baca Shared Live Sheet & *approvement* khusus partner/client via `shareToken`. |
| **Recaps & Earnings** | `GET /earnings/summary`, `GET /recaps/mine`, `POST /recaps`, `GET /recaps/:recapId`, `PATCH .../title`, `PUT .../fee-config`, `PUT .../payment-statuses`, `DELETE /recaps/:recapId` | `requireAuth` | CRUD Rekap keuangan & ringkasan pendapatan dari `earnings_ledger`. |
| | `GET /recap-shares/owned`, `GET /recap-shares/incoming`, `GET .../pending-count`, `POST /recap-shares/send`, `POST .../respond`, `PUT .../fee-config`, `PUT .../payment-statuses`, `DELETE /recap-shares/:shareId` | `requireAuth` | Pengiriman, penerimaan/penolakan, & konfigurasi *Recap Share* ke Partner. |
| **Notifications, Admin & SSE** | `GET /notifications`, `POST /notifications/read-all`, `POST /notifications/:notificationId/read` | `requireAuth` | Membaca & menandai notifikasi telah dibaca. |
| | `GET /admin/storage-status`, `POST /admin/storage-status/check` | `requireAuth` + Storage Alert Email | Status kuota PostgreSQL & Cloudinary serta pemicu cek manual. |
| | `GET /maintenance/status`, `POST /admin/maintenance` | Publik (`GET`) / `requireAuth` + `forbuzzers@gmail.com` (`POST`) | Membaca & mengendalikan *Maintenance Mode* sistem. |
| | `POST /realtime/stream` | Opsional / Terotorisasi per topik | Membuka stream `text/event-stream` untuk topik yang diizinkan (`authorizeRealtimeTopicsDb`). |

---

## 6. Authentication Flow

Forbuz mengimplementasikan **Dual Authentication (Username/Password Lokal + Google OAuth via Firebase)** yang disatukan ke dalam sistem sesi stateless bertanda tangan **HMAC-SHA256**:

```mermaid
sequenceDiagram
    participant U as Browser / Client
    participant FB as Firebase Auth (Google)
    participant API as Express (/api/auth/* & Middleware)
    participant DB as PostgreSQL (users)

    alt Instant Register atau Login Username/Email + Password
        U->>API: POST /api/auth/instant-register atau /api/auth/login
        API->>DB: Cek username/email & verifikasi scrypt$ passwordHash
    else Login dengan Google
        U->>FB: signInWithPopup(googleProvider)
        FB-->>U: Firebase idToken
        U->>API: POST /api/auth/google { idToken }
        API->>FB: adminAuth.verifyIdToken(idToken)
        API->>DB: Cocokkan / Buat user berdasarkan google_uid atau email
    end

    DB-->>API: User Record (uid, token_version)
    API->>API: createSignedSessionToken(uid, tokenVersion, 30d)<br/>HMAC-SHA256(AUTH_SESSION_SECRET)
    API-->>U: Set-Cookie: forbiz_session (HttpOnly; Secure; SameSite=None; Partitioned)<br/>+ JSON { profile, sessionToken }
    U->>U: Simpan sessionToken di localStorage ('forbiz_session_token')

    Note over U,API: Request API Terautentikasi Berikutnya
    U->>API: Request + Cookie forbiz_session + Header Bearer fbz:<token> + X-Requested-With
    API->>API: resolveAuthenticatedUser():<br/>1. Prioritas Bearer fbz:<token> (atau Firebase Bearer)<br/>2. Fallback Cookie forbiz_session + hasValidCookieMutationCsrf()
    API->>DB: Cek users.token_version === payload.ver
    DB-->>API: Valid -> Teruskan ke Route Handler
```

Catatan penting dari `src/middleware/auth.ts` & `src/lib/authSession.ts`:
- Pengubahan password (`PUT /api/users/me/password`) menaikkan `users.tokenVersion` dan langsung menerbitkan ulang `sessionToken` serta cookie baru, sehingga sesi lama di perangkat lain otomatis tertolak.
- `GET /api/auth/logout` menghapus cookie `forbiz_session` di browser (token HMAC sebelumnya tetap berlaku sampai `exp` atau `tokenVersion` berubah jika ada pihak yang menyalin nilai `Bearer fbz:...`).

---

## 7. Integrasi Layanan Eksternal & Data Flow Antar-Komponen

| Layanan Eksternal | Konfigurasi & File Integrasi | Mekanisme & Alur Data |
| :--- | :--- | :--- |
| **Firebase Authentication & Admin SDK** | `src/config/firebase.ts`, `src/lib/firebase-admin.ts`, `firebase-applet-config.json` | Klien memicu login popup Google untuk mendapatkan ID token; backend memverifikasi token tersebut via `firebase-admin` (menggunakan env `FIREBASE_API_KEY` dan project ID dari `firebase-applet-config.json`). Firestore tidak lagi dipakai sebagai DB utama (hanya tersisa rute & skrip migrasi legacy). |
| **Paymenku (QRIS Gateway)** | `server.ts` (`PAYMENKU_API_BASE`, `PAYMENKU_API_KEY`, `PAYMENKU_QRIS_CHANNEL`, `PAYMENKU_WEBHOOK_SECRET`) | Backend memanggil `POST /transaction/create` dan `GET /check-status/{trxId}` / `GET /transaction/{trxId}`. Webhook masuk diverifikasi ulang via API Paymenku sebelum mengaktifkan Pass di `user_subscriptions`. |
| **Cloudinary** | `server.ts`, `src/lib/storageMonitor.ts`, `src/services/submissionService.ts` | Client meminta parameter tanda tangan dari `POST /api/cloudinary/sign` (atau fallback `VITE_CLOUDINARY_*` unsigned) lalu mengunggah file langsung ke `https://api.cloudinary.com/v1_1/{cloudName}/auto/upload` pada folder `forbiz/forms/{formId}/{submissionId}`. Penghapusan form/submission & pengecekan kuota dipanggil server-side menggunakan Basic Auth `apiKey:apiSecret`. |
| **Cloudflare R2 (S3-Compatible)** | `src/lib/sensitiveVault.ts` (`@aws-sdk/client-s3`) | Menerima payload ciphertext berformat biner `FBZV` (AES-256-GCM) dari `POST /api/sensitive-files/upload`. Diambil kembali dan didekripsi di server hanya ketika owner menyertakan `X-Vault-Unlock-Token` yang valid ke `POST /api/forms/:formId/sensitive-files/access`. Jika R2 tidak terkonfigurasi, data ditulis ke `MEMORY_VAULT_STORE` + folder lokal `.sensitive-vault-data/`. |
| **Optional Alert Webhook** | `src/lib/storageMonitor.ts` (`STORAGE_ALERT_WEBHOOK_URL`) | Saat penggunaan SQL atau Cloudinary melewati ambang batas (`75%`, `90%`, `95%`), server mengirim notifikasi `POST` JSON ke URL HTTPS eksternal (dengan penyaringan blokir alamat IP privat/lokal). |

### Data Flow Pengisian Formulir & Pembaruan Realtime
1. Responden membuka `/f/:formId` → SPA mengambil metadata & pertanyaan form (`GET /api/forms/:formId`, `/questions`) serta membuka stream SSE (`POST /api/realtime/stream`) untuk memantau ketersediaan slot atau status form.
2. Untuk pertanyaan `upload_file` reguler → file dikompresi opsional di klien → minta signature ke `/api/cloudinary/sign` → unggah langsung ke Cloudinary → simpan URL & `storagePath` ke state jawaban.
3. Untuk `upload_file` sensitif → kirim biner mentah ke `POST /api/sensitive-files/upload` → server enkripsi AES-256-GCM → unggah ke R2 → kembalikan `storagePath` bertipe `sensitive:...` dengan `downloadURL: ""`.
4. Responden menekan **Kirim** (`POST /api/submissions`) → backend menjalankan transaksi SQL (validasi jadwal & batas respons, klaim `take_items`, simpan `submissions`, perbarui `forms.response_count`, update progres `submission_targets`) → `broadcastTopics(...)` memicu refresh instan pada `LiveSheetPage`, `SharedLiveSheetPage`, dan daftar kiriman responden.
