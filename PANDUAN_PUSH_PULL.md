# Panduan Aman Push & Pull (Git Workflow Forbiz)

Panduan ini disusun untuk memastikan proses kolaborasi dan sinkronisasi kode antara repository GitHub, environment lokal, dan AI Studio berjalan aman tanpa risiko:
1. Menimpa atau merusak konfigurasi produksi / multi-akun (`firebase-applet-config.json`, Cloud SQL, `.env`).
2. Menghilangkan perubahan kode lokal yang belum tersimpan.
3. Menimbulkan konflik (*merge conflict*) yang sulit diperbaiki.
4. Mendorong kode yang *error* atau mematahkan proses build.

> **Untuk deploy ke VPS Produksi (`/var/www/forbuz`):** Ikuti panduan khusus pada [`PANDUAN_DEPLOY_VPS.md`](./PANDUAN_DEPLOY_VPS.md) yang mencakup backup PostgreSQL (`pg_dump`), `git pull --ff-only`, migrasi skema Drizzle, penambahan secret baru, restart PM2, serta *Do & Don't*.

---

## 1. Prinsip Utama (Golden Rules)

1. **Jangan bekerja langsung di branch `main`**  
   Gunakan branch khusus fitur (contoh: `dev-ui`, `feature/relation-form`, `fix/navbar`). Branch `main` hanya diisi melalui Pull Request (PR) setelah lolos uji.
2. **Jangan pernah pakai `git push --force`**  
   Force push dapat menghapus commit rekan tim atau commit AI Studio sebelumnya secara permanen. Jika sangat terpaksa di branch pribadi, selalu gunakan `--force-with-lease`.
3. **Selalu uji Build & Lint sebelum Push**  
   Pastikan perintah `npm run lint` dan `npm run build` berhasil 100% tanpa error sebelum kode di-push.
4. **Amankan file kredensial & environment**  
   File `.env`, kredensial privat, dan konfigurasi khusus environment (`firebase-applet-config.json`) tidak boleh sembarangan tertimpa atau ter-push.

---

## 2. Cara Aman PULL (Mengambil Pembaruan dari Remote)

Sebelum menarik pembaruan dari GitHub, selalu periksa status kerja lokal Anda.

### Skenario A: Tidak ada perubahan lokal yang sedang diedit (Clean Working Tree)
Jalankan langkah standar:
```bash
# 1. Ambil metadata terbaru dari remote tanpa mengubah file
git fetch origin

# 2. Tarik dan satukan perubahan dengan rebase agar riwayat commit tetap rapi dan lurus
git pull --rebase origin <nama-branch>
```
*(Ganti `<nama-branch>` dengan branch yang sedang aktif, misalnya `main` atau `dev-ui`)*

---

### Skenario B: Ada perubahan lokal yang belum di-commit
Jika Anda sedang mengubah kode tapi perlu menarik update terbaru rekan tim:

#### Opsi 1 (Disarankan): Simpan sementara dengan `git stash`
```bash
# 1. Simpan perubahan lokal ke memori sementara (stash)
git stash

# 2. Tarik update terbaru
git pull --rebase origin <nama-branch>

# 3. Kembalikan perubahan lokal Anda
git stash pop
```

#### Opsi 2: Jadikan commit lokal terlebih dahulu
```bash
# 1. Simpan perubahan ke commit lokal
git add .
git commit -m "refactor/feat: deskripsi perubahan lokal"

# 2. Tarik update dan susun commit lokal Anda di atas commit terbaru
git pull --rebase origin <nama-branch>
```

---

### Cara Mengatasi Konflik Saat Pull (Jika Muncul MERGE CONFLICT)

Jika git memberitahukan adanya konflik saat rebase:
1. Periksa file yang berkonflik:
   ```bash
   git status
   ```
2. Buka file yang berstatus *both modified*. Temukan tanda pembatas konflik:
   ```text
   <<<<<<< HEAD
   Kode dari remote / orang lain
   =======
   Kode Anda yang sedang dibuat
   >>>>>>> commit-anda
   ```
3. Pilih kode yang benar, lalu hapus tanda `<<<<<<<`, `=======`, dan `>>>>>>>`.
4. Tandai file telah selesai diperbaiki:
   ```bash
   git add <nama-file>
   git rebase --continue
   ```
5. **Jika ragu atau ingin membatalkan rebase dan kembali ke kondisi semula sebelum pull**:
   ```bash
   git rebase --abort
   ```

---

## 3. Cara Aman PUSH (Mengirim Kode ke Remote)

Ikuti alur bertahap berikut agar tidak ada file yang salah terkirim:

### Langkah 1: Cek File yang Berubah
```bash
git status
```
Periksa daftar file yang diubah (*Changes not staged for commit* atau *Untracked files*).

### Langkah 2: Pastikan Tidak Ada File Kredensial / Config yang Tertular
Periksa bahwa file berikut tidak ikut di-push kecuali memang ada perubahan yang sengaja disetujui:
- `firebase-applet-config.json` (jika Anda menggunakan project Firebase yang berbeda untuk dev/staging)
- File `.env` (file `.env` sudah di-ignore oleh `.gitignore`, namun pastikan tidak dipaksa add)

> **Tips Penting:** Untuk mencegah Git melacak perubahan lokal pada `firebase-applet-config.json` tanpa menghapus file:
> ```bash
> git update-index --assume-unchanged firebase-applet-config.json
> ```
> *(Jika nanti ingin melacaknya kembali: `git update-index --no-assume-unchanged firebase-applet-config.json`)*

### Langkah 3: Verifikasi Build & Lint Lokal
Jalankan di terminal:
```bash
npm run lint
npm run build
```
Pastikan kedua perintah keluar dengan status sukses (kode exit 0). Jangan push jika masih terdapat error TypeScript atau build error.

### Langkah 4: Stage & Commit Secara Selektif
Hindari kebiasaan `git add .` secara buta. Pilih file/folder yang relevan:
```bash
# Tambahkan folder / file yang dikerjakan
git add src/
git add public/

# Buat commit dengan pesan yang jelas
git commit -m "feat(relation-form): implementasi pembagian formulir ke dashboard tim"
```

### Langkah 5: Pull Sinkronisasi Terakhir Sebelum Push
Pastikan tidak ada commit baru dari orang lain sebelum Anda mendorong commit Anda:
```bash
git pull --rebase origin <nama-branch>
```

### Langkah 6: Push ke Remote
```bash
git push origin <nama-branch>
```

Jika ini branch baru pertama kali dibuat:
```bash
git push -u origin <nama-branch>
```

---

## 4. Alur Kolaborasi Branch yang Direkomendasikan

```text
[Repo GitHub]
  │
  ├── main (Produksi - Terkunci & Dilindungi)
  │     ▲
  │     │ Pull Request (PR) setelah di-review & build sukses
  │     │
  └── feature/nama-fitur (Branch Pengembangan)
        ▲
        │ Push rutin dengan panduan aman di atas
        │
     [Workspace Developer / AI Studio]
```

1. **Buat branch fitur dari `main`**:
   ```bash
   git checkout main
   git pull origin main
   git checkout -b feature/nama-fitur-baru
   ```
2. **Kembangkan fitur**, commit, lalu push ke `feature/nama-fitur-baru`.
3. **Buka Pull Request (PR)** di GitHub dari `feature/nama-fitur-baru` menuju `main`.
4. **Review perubahan** di tab *Files Changed* GitHub sebelum merge ke `main`.

---

## 5. Ringkasan Perintah Penting (Cheat Sheet)

| Kebutuhan | Perintah Aman |
| :--- | :--- |
| **Cek status file** | `git status` |
| **Cek perubahan baris kode** | `git diff` |
| **Amankan kerjaan sementara** | `git stash` |
| **Kembalikan kerjaan sementara** | `git stash pop` |
| **Pull update terbaru (rapi)** | `git pull --rebase origin <branch>` |
| **Batal pull jika terjadi konflik** | `git rebase --abort` |
| **Cek commit yang siap di-push** | `git log origin/<branch>..HEAD --oneline` |
| **Push aman** | `git push origin <branch>` |
| **Abaikan config lokal** | `git update-index --assume-unchanged <file>` |
