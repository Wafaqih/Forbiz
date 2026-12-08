# FORBUZ — DATABASE DOCUMENTATION

**Dokumen:** `docs/forbuz/DATABASE_DOCUMENTATION.md`  
**Mesin Database:** PostgreSQL (via `pg` Pool + Drizzle ORM `src/db/schema.ts`), dengan mode pengembangan *in-memory* `@electric-sql/pglite` ketika `NODE_ENV !== 'production'` dan konfigurasi PostgreSQL tidak tersedia (`src/db/index.ts`).

---

## 1. Entity Relationship Diagram (ERD)

Seluruh **24 tabel** di bawah ini diverifikasi langsung dari definisi `pgTable` pada `src/db/schema.ts`:

```mermaid
erDiagram
    users ||--o{ payment_methods : "has (cascade)"
    users ||--o| payment_infos : "active payment (cascade)"
    users ||--o{ social_accounts : "links (cascade)"
    users ||--o{ team_invites : "invites (logical)"
    users ||--o{ team_connections : "connects (logical)"

    user_subscriptions ||--o{ billing_transactions : "pays for (FK uid)"

    take_item_lists ||--o{ take_items : "contains (cascade)"

    forms ||--o{ form_questions : "has (cascade)"
    forms ||--o{ sensitive_file_access_logs : "audits (cascade)"
    forms ||--o{ submission_targets : "tracks (cascade)"
    forms }o--o| batch_groups : "grouped in (logical)"
    forms }o--o| take_item_lists : "uses (logical)"
    forms ||--o{ submissions : "receives (logical)"
    forms ||--o| live_sheet_shares : "shared via (logical)"
    live_sheet_shares ||--o{ live_sheet_viewers : "viewed by (logical)"

    submission_targets ||--o{ submissions : "tracks count (logical)"
    submissions }o--o{ take_items : "claims (logical)"

    recaps ||--o{ recap_shares : "shared to partners (cascade)"
    recaps ||--o{ earnings_ledger : "generates entries (logical)"
    recap_shares ||--o{ earnings_ledger : "generates entries (logical)"

    users ||--o{ notifications : "receives (logical)"
```

> **Catatan Relasi:** Sebagian relasi pada Forbuz menggunakan **Foreign Key (FK) fisik** dengan `ON DELETE CASCADE` (mis. `form_questions.form_id`, `take_items.list_id`, `recap_shares.recap_id`, `billing_transactions.uid`), sedangkan relasi lainnya (seperti `submissions.form_id`, `forms.owner_id`, `team_connections`) dikelola secara **logis di level aplikasi/transaksi DB** (`src/db/*.ts`).

---

## 2. Daftar Lengkap 24 Tabel PostgreSQL (`src/db/schema.ts`)

### A. Billing & Subscriptions

#### 1. `user_subscriptions`
Menyimpan status paket langganan, kedaluwarsa paket, flag Business permanen, serta penghitung pembuatan formulir (kumulatif & bulanan untuk Starter).
- **Primary Key:** `uid`
- **Index/Constraint:** `uid` (PK)

| Kolom | Tipe Data | Null / Default | Keterangan |
| :--- | :--- | :--- | :--- |
| `uid` | `text` | PK, NOT NULL | ID pengguna (`users.uid`) |
| `email` | `text` | NOT NULL | Email pengguna ternormalisasi (lowercase) |
| `plan_tier` | `text` | NOT NULL, default `'starter'` | `'starter' \| 'pic' \| 'creator' \| 'agency'` |
| `is_permanent_agency` | `boolean` | NOT NULL, default `false` | Status Business permanen |
| `plan_expires_at` | `timestamptz` | NULL | Waktu berakhir paket aktif |
| `forms_created_total` | `integer` | NOT NULL, default `0` | Total kumulatif formulir pernah dibuat (tidak berkurang saat hapus form) |
| `forms_created_monthly` | `integer` | NOT NULL, default `0` | Jumlah formulir dibuat pada bulan berjalan (`forms_quota_month_key`, dipakai untuk kuota bulanan Starter) |
| `forms_quota_month_key` | `text` | NULL | Kunci bulan (`YYYY-MM`, zona `Asia/Jakarta`) untuk reset kuota bulanan Starter |
| `created_at` | `timestamptz` | NOT NULL, default `now()` | Waktu pembuatan record |
| `updated_at` | `timestamptz` | NOT NULL, default `now()` | Waktu pembaruan terakhir |

#### 2. `billing_transactions`
Mencatat setiap invoice checkout QRIS Paymenku beserta status penerapan paket secara idempoten.
- **Primary Key:** `id` (`serial`)
- **Foreign Key:** `uid` → `user_subscriptions.uid`
- **Unique Constraint:** `reference_id`

| Kolom | Tipe Data | Null / Default | Keterangan |
| :--- | :--- | :--- | :--- |
| `id` | `serial` | PK | Auto-increment integer ID |
| `reference_id` | `text` | NOT NULL, UNIQUE | Kode referensi internal (`FBZ-{TIER}-{TS}-{HEX}`) |
| `uid` | `text` | NOT NULL, FK | Referensi `user_subscriptions.uid` |
| `plan_tier` | `text` | NOT NULL | Paket tujuan (`pic`/`creator`/`agency`) |
| `duration_days` | `integer` | NOT NULL, default `30` | Durasi penambahan masa aktif |
| `amount` | `integer` | NOT NULL | Nominal IDR yang ditagihkan |
| `channel_code` | `text` | NOT NULL, default `'qris'` | Kode channel Paymenku |
| `trx_id` | `text` | NULL | ID transaksi dari Paymenku |
| `status` | `text` | NOT NULL, default `'pending'` | `'pending' \| 'paid' \| 'expired' \| 'failed'` |
| `qr_string` | `text` | NULL | Payload/URL QRIS |
| `pay_url` | `text` | NULL | URL halaman pembayaran Paymenku |
| `expires_at` | `timestamptz` | NULL | Kedaluwarsa QRIS |
| `paid_at` | `timestamptz` | NULL | Waktu lunas dari gateway |
| `applied_at` | `timestamptz` | NULL | Penanda idempotensi bahwa Pass sudah diterapkan |
| `created_at` / `updated_at` | `timestamptz` | NOT NULL, default `now()` | Timestamp audit |

---

### B. Accounts, Payment Info, Social Accounts & Teams

#### 3. `users`
Tabel utama identitas, kredensial lokal, tautan Google, preferensi tema, dan pengaturan privasi pengguna.
- **Primary Key:** `uid`
- **Unique Index:** `users_username_unique` (`username`), `users_google_uid_unique` (`google_uid`)

| Kolom | Tipe Data | Null / Default | Keterangan |
| :--- | :--- | :--- | :--- |
| `uid` | `text` | PK | ID unik pengguna (Firebase UID atau `usr_...`) |
| `name` | `text` | NOT NULL | Nama tampilan |
| `username` | `text` | NULL, UNIQUE | Username unik (slug profil `/u/:username`) |
| `email` | `text` | NOT NULL, default `''` | Email akun |
| `password_hash` | `text` | NULL | Hash `scrypt$salt$hex` untuk login lokal |
| `google_uid` | `text` | NULL, UNIQUE | UID Google dari Firebase Auth |
| `google_email` | `text` | NULL | Email Google tertaut |
| `token_version` | `integer` | NOT NULL, default `1` | Versi token sesi (dinaikkan saat ganti password) |
| `photo_url` | `text` | NOT NULL, default `''` | URL foto profil |
| `account_type` | `text` | NOT NULL, default `'standard'` | `'standard' \| 'pic' \| 'creator' \| 'team'` |
| `theme_preference` | `text` | NOT NULL, default `'light'` | `'light' \| 'dark'` |
| `whatsapp` / `telegram` | `text` | NOT NULL, default `''` | Kontak opsional pengguna |
| `contact_visibility` | `text` | NOT NULL, default `'team'` | `'private' \| 'team' \| 'public'` |
| `payment_visibility` | `text` | NOT NULL, default `'team'` | `'private' \| 'team' \| 'public'` |
| `other_info_visibility` | `text` | NOT NULL, default `'team'` | `'private' \| 'team' \| 'public'` (juga dijaga via `ALTER TABLE` runtime) |
| `upgraded_at` | `timestamptz` | NULL | Waktu peningkatan tipe akun |
| `created_at` / `updated_at` | `timestamptz` | NOT NULL, default `now()` | Timestamp pembuatan & pembaruan |

#### 4. `payment_methods`
Daftar rekening bank/e-wallet milik pengguna.
- **Primary Key:** `id` | **FK:** `uid` → `users.uid` (`ON DELETE CASCADE`) | **Index:** `payment_methods_uid_idx` (`uid`)
- **Kolom:** `id` (`text`), `uid` (`text`), `provider_name` (`text`), `account_number` (`text`), `account_holder` (`text`), `created_at` (`timestamptz`), `updated_at` (`timestamptz`).

#### 5. `payment_infos`
Informasi metode pembayaran aktif yang dipilih untuk ditampilkan pada profil/rekap.
- **Primary Key & FK:** `uid` → `users.uid` (`ON DELETE CASCADE`)
- **Kolom:** `uid` (`text`), `provider_name` (`text`), `account_number` (`text`), `account_holder` (`text`), `active_method_id` (`text`, nullable), `updated_at` (`timestamptz`).

#### 6. `social_accounts`
Daftar akun media sosial pengguna yang digunakan pada profil publik & pilihan pertanyaan `social_media`.
- **Primary Key:** `id` | **FK:** `uid` → `users.uid` (`ON DELETE CASCADE`) | **Index:** `social_accounts_uid_idx` (`uid`)
- **Kolom:** `id` (`text`), `uid` (`text`), `platform` (`text`), `username` (`text`), `account_url` (`text`, default `''`), `followers_count` (`integer`, nullable), `created_at` (`timestamptz`), `updated_at` (`timestamptz`).

#### 7. `team_invites`
Undangan bergabung ke tim melalui email atau tautan undangan (*invite link*).
- **Primary Key:** `id` | **Unique:** `invite_token` | **Index:** `team_invites_inviter_idx` (`inviter_id`), `team_invites_target_email_idx` (`target_email`)
- **Kolom:** `id` (`text`), `invite_token` (`text`), `inviter_id` (`text`), `inviter_name` (`text`), `relation_type` (`text`: `'member'|'partner'`), `team_label` (`text`), `invite_mode` (`text`: `'email'|'link'`), `target_email` (`text`), `target_uid` (`text`, nullable), `status` (`text`, default `'pending'`), `accepted_by_uid` (`text`, nullable), `created_at` (`timestamptz`), `updated_at` (`timestamptz`).

#### 8. `team_connections`
Relasi aktif (atau terhapus `removed`) antara pengundang (`inviter_id`) dan anggota/partner (`member_id`).
- **Primary Key:** `connection_id` | **Index:** `team_connections_inviter_idx` (`inviter_id`), `team_connections_member_idx` (`member_id`)
- **Kolom:** `connection_id` (`text`), `inviter_id` (`text`), `inviter_name` (`text`), `member_id` (`text`), `member_name` (`text`), `member_email` (`text`), `member_account_type` (`text`, default `'standard'`), `relation_type` (`text`), `team_name` (`text`), `invite_id` (`text`), `status` (`text`, default `'active'`), `created_at` (`timestamptz`), `updated_at` (`timestamptz`).

---

### C. Take Items

#### 9. `take_item_lists`
Header daftar item/slot yang dapat diklaim pada halaman publik maupun melalui formulir.
- **Primary Key:** `id` | **Index:** `take_item_lists_owner_idx` (`owner_id`)
- **Kolom:** `id` (`text`), `title` (`text`), `description` (`text`), `owner_id` (`text`), `owner_name` (`text`), `reservation_duration_minutes` (`integer`, default `0`), `created_at` (`timestamptz`), `updated_at` (`timestamptz`).

#### 10. `take_items`
Butir-butir slot di dalam `take_item_lists`.
- **Primary Key:** `id` | **FK:** `list_id` → `take_item_lists.id` (`ON DELETE CASCADE`) | **Index:** `take_items_list_idx` (`list_id`)
- **Kolom:** `id` (`text`), `list_id` (`text`), `label` (`text`), `status` (`text`, default `'available'`: `'available'|'reserved'|'claimed'`), `taken_by` (`text`, nullable), `taken_by_name` (`text`, nullable), `taken_until` (`timestamptz`, nullable), `submission_id` (`text`, nullable), `claimed_at` (`timestamptz`, nullable), `order` (`integer`, default `0`), `created_at` (`timestamptz`), `updated_at` (`timestamptz`).

---

### D. Forms, Batch Groups, Questions, Templates & Sensitive Vault Logs

#### 11. `batch_groups`
Pengelompokan beberapa batch formulir untuk ditampilkan multi-tab di `LiveSheetPage` dan `SharedLiveSheetPage`.
- **Primary Key:** `group_id` | **Index:** `batch_groups_owner_idx` (`owner_id`)
- **Kolom:** `group_id` (`text`), `owner_id` (`text`), `title` (`text`, default `'Grup Batch'`), `items` (`jsonb`: `Array<{ formId, batchNumber }>`), `updated_at` (`timestamptz`).

#### 12. `forms`
Tabel inti definisi formulir, siklus hidup, konfigurasi target, approvement, fee privat, dan hash brankas sensitif.
- **Primary Key:** `id`
- **Index:** `forms_owner_idx` (`owner_id`), `forms_owner_archived_idx` (`owner_id`, `is_archived`), `forms_batch_group_idx` (`batch_group_id`)

| Kolom | Tipe Data | Default / Null | Keterangan |
| :--- | :--- | :--- | :--- |
| `id` | `text` | PK | ID formulir |
| `title` / `description` | `text` | NOT NULL | Judul & deskripsi formulir |
| `owner_id` / `owner_name` | `text` | NOT NULL | Pemilik formulir |
| `status` | `text` | default `'Draft'` | `'Draft' \| 'Published' \| 'Closed'` |
| `is_archived` / `archived_at` | `boolean` / `timestamptz` | `false` / NULL | Penanda & waktu pengarsipan |
| `current_version` | `integer` | default `1` | Versi formulir saat ini |
| `response_count` / `response_limit` | `integer` | `0` / NULL | Jumlah respons aktual & batas maksimal |
| `take_item_list_id` / `take_item_list_title` | `text` | NULL | Tautan Take Item List |
| `batch_group_id` / `batch_number` | `text` / `integer` | NULL | Identitas grup batch |
| `fee` | `integer` | default `0` | Fee privat pemilik form |
| `submission_open_at` / `submission_close_at` | `timestamptz` | NULL | Jadwal buka-tutup pengisian |
| `approvement_enabled` / `approvement_roles` | `boolean` / `jsonb` | `false` / `['owner']` | Konfigurasi role peninjau (`owner`, `partner`, `client`) |
| `submission_target_enabled`, `..._description`, `..._deadline_enabled`, `..._deadline_mode`, `..._fixed_deadline_at` | `boolean`, `text`, `timestamptz` | default `false`/`'respondent'` | Pengaturan target pengiriman form |
| `sensitive_vault_password_hash`, `sensitive_vault_version`, `sensitive_vault_updated_at` | `text`, `integer`, `timestamptz` | NULL / `1` | Hash `scrypt:salt:hex` brankas sensitif & versi token |
| `banner_url` | `text` | default `''` | URL gambar banner formulir |
| `published_at`, `created_at`, `updated_at` | `timestamptz` | `now()` | Timestamp siklus hidup |

#### 13. `sensitive_file_access_logs`
Log audit pembukaan, pengunduhan, kegagalan unlock, serta perubahan/reset password *Sensitive Vault*.
- **Primary Key:** `id` | **FK:** `form_id` → `forms.id` (`ON DELETE CASCADE`) | **Index:** `sensitive_logs_form_idx` (`form_id`, `created_at`), `sensitive_logs_sub_idx` (`submission_id`)
- **Kolom:** `id` (`text`), `form_id` (`text`), `submission_id` (`text`), `question_id` (`text`), `file_name` (`text`), `actor_uid` (`text`), `actor_email` (`text`), `action` (`text`), `ip_address` (`text`), `user_agent` (`text`), `created_at` (`timestamptz`).

#### 14. `form_questions`
Butir pertanyaan atau blok konten per formulir.
- **Primary Key:** `id` | **FK:** `form_id` → `forms.id` (`ON DELETE CASCADE`) | **Index:** `form_questions_form_idx` (`form_id`)
- **Kolom:** `id` (`text`), `form_id` (`text`), `type` (`text`), `title` (`text`), `description` (`text`), `required` (`boolean`), `order` (`integer`), `choice_settings` (`jsonb`), `upload_settings` (`jsonb`), `team_choice_settings` (`jsonb`), `social_media_settings` (`jsonb`), `read_only_text_settings` (`jsonb`), `content_block_settings` (`jsonb`), `created_at` (`timestamptz`), `updated_at` (`timestamptz`).

#### 15. `form_templates`
Template formulir kustom/hasil simpan dari form. *(Catatan: Juga memiliki DDL `CREATE TABLE IF NOT EXISTS` lazy runtime di `ensureFormTemplatesTableReady()` pada `src/db/formsAndSubmissions.ts:3076`).*
- **Primary Key:** `id` | **Index:** `form_templates_owner_idx` (`owner_id`)
- **Kolom:** `id` (`text`), `owner_id` (`text`), `owner_name` (`text`), `name` (`text`), `description` (`text`), `source_form_id` (`text`, nullable), `source_form_status` (`text`, nullable), `settings` (`jsonb`), `questions` (`jsonb`), `usage_count` (`integer`, default `0`), `created_at` (`timestamptz`), `updated_at` (`timestamptz`).

---

### E. Submissions & Submission Targets

#### 16. `submissions`
Data kiriman jawaban responden beserta snapshot pertanyaan, klaim Take Item, status approvement, dan referensi target.
- **Primary Key:** `id`
- **Index:** `submissions_form_idx` (`form_id`), `submissions_owner_idx` (`form_owner_id`), `submissions_user_idx` (`user_id`), `submissions_form_approval_idx` (`form_id`, `approval_status`), `submissions_target_idx` (`submission_target_id`)

| Kolom | Tipe Data | Default / Null | Keterangan |
| :--- | :--- | :--- | :--- |
| `id` | `text` | PK | ID kiriman |
| `form_id`, `form_title`, `form_owner_id`, `form_owner_name`, `form_version` | `text` / `integer` | NOT NULL | Identitas & snapshot form saat submit |
| `user_id`, `user_name` | `text` | NOT NULL | Identitas responden |
| `answers` | `jsonb` | NOT NULL | Peta `{ [questionId]: QuestionAnswerValue }` |
| `question_snapshots` | `jsonb` | NOT NULL | Array `QuestionSnapshot` |
| `take_item_list_id`, `take_items` | `text` / `jsonb` | NULL / NOT NULL | Daftar Take Item yang diklaim pada kiriman ini |
| `approval_status`, `approval_note`, `approval_by_role`, `approval_by_uid`, `approval_by_name`, `approval_updated_at` | `text` / `timestamptz` | default `'pending'` | Status peninjauan (`pending`, `approved`, `revision`, `rejected`) & jejak peninjau |
| `revision_submitted_at` | `timestamptz` | NULL | Waktu responden mengirim revisi |
| `submission_target_id` | `text` | NULL | Relasi ke `submission_targets.id` |
| `submitted_at` | `timestamptz` | NOT NULL, default `now()` | Waktu pengiriman awal |

#### 17. `submission_targets`
Target kuota pengiriman per responden pada suatu formulir.
- **Primary Key:** `id` | **FK:** `form_id` → `forms.id` (`ON DELETE CASCADE`) | **Index:** `submission_targets_form_idx` (`form_id`), `submission_targets_user_idx` (`user_id`), `submission_targets_form_user_idx` (`form_id`, `user_id`)
- **Kolom:** `id` (`text`), `form_id` (`text`), `user_id` (`text`), `user_name` (`text`), `target_quantity` (`integer`), `completed_quantity` (`integer`, default `0`), `deadline_at` (`timestamptz`, nullable), `status` (`text`, default `'in_progress'`), `was_ever_overdue` (`boolean`, default `false`), `history` (`jsonb`), `completed_at` (`timestamptz`, nullable), `cancelled_at` (`timestamptz`, nullable), `created_at` (`timestamptz`), `updated_at` (`timestamptz`).

---

### F. Live Sheet Sharing

#### 18. `live_sheet_shares`
Konfigurasi tautan berbagi *Live Sheet* per formulir untuk token umum/partner/client.
- **Primary Key:** `form_id` | **Unique:** `active_share_token` | **Index:** `live_sheet_shares_owner_idx` (`owner_id`), `live_sheet_shares_client_token_idx` (`client_share_token`), `live_sheet_shares_partner_token_idx` (`partner_share_token`)
- **Kolom:** `form_id` (`text`), `owner_id` (`text`), `active_share_token` (`text`), `client_share_token` (`text`), `partner_share_token` (`text`), `form_title` (`text`), `active` (`boolean`), `client_active` (`boolean`), `partner_active` (`boolean`), `access_mode` (`text`: `'public'|'team_only'`), `created_at` (`timestamptz`), `updated_at` (`timestamptz`).

#### 19. `live_sheet_viewers`
Pencatatan user terautentikasi yang sudah bergabung ke *Shared Live Sheet* mode `team_only`.
- **Primary Key:** `viewer_id` | **Index:** `live_sheet_viewers_form_idx` (`form_id`), `live_sheet_viewers_uid_idx` (`uid`)
- **Kolom:** `viewer_id` (`text`), `form_id` (`text`), `uid` (`text`), `share_token` (`text`), `joined_at` (`timestamptz`).

---

### G. Recaps & Earnings Ledger

#### 20. `recaps`
Rekapitulasi data beberapa formulir beserta konfigurasi *fee* dan status pembayarannya.
- **Primary Key:** `id` | **Index:** `recaps_owner_idx` (`owner_id`)
- **Kolom:** `id` (`text`), `owner_id` (`text`), `owner_name` (`text`), `title` (`text`), `selected_form_ids` (`jsonb`: `string[]`), `summary_data` (`jsonb`), `fee_config` (`jsonb`), `payment_statuses` (`jsonb`), `created_at` (`timestamptz`), `updated_at` (`timestamptz`).

#### 21. `recap_shares`
Berbagi rekap dari owner kepada partner beserta status persetujuan partner & konfigurasi *fee* per share.
- **Primary Key:** `share_id` | **FK:** `recap_id` → `recaps.id` (`ON DELETE CASCADE`) | **Index:** `recap_shares_recap_idx` (`recap_id`), `recap_shares_owner_idx` (`owner_id`), `recap_shares_partner_idx` (`partner_id`)
- **Kolom:** `share_id` (`text`), `recap_id` (`text`), `recap_title` (`text`), `owner_id` (`text`), `owner_name` (`text`), `partner_id` (`text`), `partner_name` (`text`), `connection_id` (`text`), `total_forms` (`integer`), `total_submissions` (`integer`), `recap_created_at` (`timestamptz`), `status` (`text`, default `'pending'`), `fee_config` (`jsonb`), `payment_statuses` (`jsonb`), `created_at` (`timestamptz`), `updated_at` (`timestamptz`).

#### 22. `earnings_ledger`
Buku besar catatan pendapatan (*creator*, *partner*, atau *member/responden*) dari rekap maupun pembagian rekap.
- **Primary Key:** `id` | **Index:** `earnings_ledger_user_idx` (`user_id`), `earnings_ledger_source_idx` (`source_id`)
- **Kolom:** `id` (`text`), `user_id` (`text`), `role` (`text`), `source_id` (`text`), `source_title` (`text`), `amount` (`integer`), `is_recap_deleted` (`boolean`, default `false`), `created_at` (`timestamptz`), `updated_at` (`timestamptz`).

---

### H. System & Notifications

#### 23. `notifications`
Notifikasi dalam aplikasi dengan `event_key` untuk deduplikasi (misalnya alert storage per hari atau billing paid).
- **Primary Key:** `id` | **Index:** `notifications_user_idx` (`user_id`), `notifications_user_read_idx` (`user_id`, `is_read`), `notifications_event_key_idx` (`user_id`, `event_key`)
- **Kolom:** `id` (`text`), `user_id` (`text`), `category` (`text`), `event_key` (`text`, nullable), `title` (`text`), `message` (`text`), `link` (`text`, default `'/'`), `is_read` (`boolean`, default `false`), `created_at` (`timestamptz`).

#### 24. `maintenance_settings`
Konfigurasi global mode pemeliharaan sistem (baris tunggal `id = 'global'`).
- **Primary Key:** `id`
- **Kolom:** `id` (`text`), `mode` (`text`, default `'normal'`), `lock_at` (`timestamptz`, nullable), `message` (`text`), `updated_by_email` (`text`), `updated_at` (`timestamptz`).

---

## 3. Database Migration

Status manajemen skema & migrasi berdasarkan inspeksi workspace:
- **Konfigurasi Drizzle Kit (`src/db/drizzle.config.ts` & `package.json`):** Skema menunjuk `./src/db/schema.ts` dengan direktori keluaran `./drizzle`, dialect `postgresql`, dan script `"db:push": "drizzle-kit push --config=src/db/drizzle.config.ts"`.
- **Tidak Ada Folder `drizzle/` di Repository:** Workspace saat ini tidak memiliki file migrasi SQL historis (`drizzle/*.sql`); penyelarasan skema ke PostgreSQL produksi mengandalkan `npx drizzle-kit push --config=src/db/drizzle.config.ts`.
- **Runtime Auto-DDL Terbatas di Aplikasi:**
  1. `ensureOtherInfoVisibilityColumnDb()` (`src/db/usersAndTeams.ts:191-203`) menjalankan `ALTER TABLE users ADD COLUMN IF NOT EXISTS other_info_visibility ...` saat startup.
  2. `ensureFormTemplatesTableReady()` (`src/db/formsAndSubmissions.ts:3076-3104`) menjalankan `CREATE TABLE IF NOT EXISTS "form_templates"` saat fitur template diakses.
  3. Di mode pengembangan tanpa DB aktif (`useDummyDb` di `src/db/index.ts:217-251`), aplikasi memanggil `generateMigration(generateDrizzleJson({}), generateDrizzleJson(schema))` ke `PGlite` dan mengisi data awal melalui `seedDummyDatabaseIfEmpty` (`src/db/dummySeed.ts`).

---

## 4. Mekanisme Transaksi, Concurrency, dan Retry

1. **Row-Level Locking & Idempotensi (`db.transaction` + `.for('update')`)**
   - **Billing (`src/db/billing.ts`):** `checkAndIncrementFormQuota` mengunci baris `user_subscriptions` dengan `.for('update')` sebelum memeriksa dan menambah `formsCreatedTotal`. `applyPaidTransactionIdempotent` mengunci `billing_transactions` dan `user_subscriptions` secara berurutan lalu memeriksa `txRow.appliedAt !== null` untuk mencegah aktivasi ganda dari *race condition* antara webhook Paymenku dan polling klien.
   - **Klaim Take Item & Submit (`src/db/formsAndSubmissions.ts`, `src/db/takeItemsAndRecaps.ts`):** Pembatalan reservasi kedaluwarsa, klaim atomik item menjadi `claimed`, penyisipan `submissions`, recompute `forms.responseCount`, serta sinkronisasi `submission_targets` dijalankan di dalam transaksi Drizzle (`db.transaction`).
   - **Duplikasi Batch & Form dari Template:** Proses pembuatan form baru, penyalinan seluruh `form_questions`, dan pembaruan `batch_groups` / `usage_count` dibungkus dalam satu transaksi atomik.

2. **Connection Pool & Transient Retry Guard (`src/db/index.ts` & `src/db/errors.ts`)**
   - Pool PostgreSQL menggunakan `max: 10`, `idleTimeoutMillis: 20000`, `connectionTimeoutMillis: 15000`, `keepAlive: true`.
   - `attachTransientPoolRetries` (`src/db/index.ts:39-67`) hanya melakukan *retry* otomatis (`withDbRetry`) pada query `SELECT`/`WITH` *read-only* yang **tidak** mengandung `FOR UPDATE`/`FOR SHARE` atau mutasi CTE, serta `pool.connect()`—sehingga mutasi tulis tidak terduplikasi akibat retry tingkat pool.
   - Fungsi `isTransientDbError` menangani kode error PostgreSQL & jaringan (mis. `ECONNRESET`, `ETIMEDOUT`, `53300`, `57P01`–`57P04`, `08000`–`08006`) agar API mengembalikan HTTP `503` (`DB_UNAVAILABLE`) alih-alih menjatuhkan proses Node.js.
