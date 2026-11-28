## Ringkasan Perubahan
<!-- Jelaskan fitur atau perubahan tampilan yang dibuat di akun pengembangan -->

## Jenis Perubahan
- [ ] Update UI / tampilan (`src/features/*`, `src/components/*`, `src/layouts/*`, `src/index.css`)
- [ ] Fitur baru / perbaikan bug frontend atau API
- [ ] Perubahan dependensi (`package.json`)
- [ ] Perubahan skema database (`src/db/schema.ts`) — *memerlukan migrasi DB di produksi*

## Checklist Keamanan Lingkungan Produksi (Wajib Dicek)
- [ ] `firebase-applet-config.json` **TIDAK** ikut termodifikasi pada PR ini
- [ ] `firestore.rules` tidak berubah (atau perubahan sudah direview untuk produksi)
- [ ] Tidak ada API key, password, atau file `.env` yang ikut ter-commit
- [ ] `npm run lint` dan `npm run build` berjalan sukses tanpa error
