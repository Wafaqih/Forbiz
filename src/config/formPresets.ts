import type {
  FormTemplateQuestionSnapshot,
  FormTemplateSettingsSnapshot,
} from '../types/form.ts';

export type SystemFormPresetKey =
  | 'campaign_management'
  | 'general_work_report'
  | 'content_production'
  | 'data_collection'
  | 'event_operations';

export interface SystemFormPreset {
  key: SystemFormPresetKey;
  name: string;
  category: string;
  description: string;
  settings: FormTemplateSettingsSnapshot;
  questions: FormTemplateQuestionSnapshot[];
}

export const SYSTEM_FORM_PRESETS: SystemFormPreset[] = [
  {
    key: 'campaign_management',
    name: 'Manajemen Kampanye & Promosi',
    category: 'Kampanye & Promosi',
    description:
      'Formulir pelaporan tugas kampanye tim dengan tautan bukti, media sosial pelaksana, dan verifikasi approval berjenjang.',
    settings: {
      responseLimit: null,
      fee: 0,
      approvementEnabled: true,
      approvementRoles: ['owner', 'partner', 'client'],
      submissionTargetEnabled: true,
      submissionTargetDescription:
        'Laporkan setiap eksekusi tugas atau item yang diambil beserta tautan bukti publikasi.',
      submissionTargetDeadlineEnabled: false,
      submissionTargetDeadlineMode: 'owner',
    },
    questions: [
      {
        type: 'choice_team',
        title: 'Tim / Divisi Pelaksana',
        description: 'Pilih tim yang bertanggung jawab atas laporan ini.',
        required: true,
        order: 0,
        teamChoiceSettings: {
          teams: [],
          allowOther: true,
        },
      },
      {
        type: 'social_media',
        title: 'Akun Media Sosial Pelaksana',
        description: 'Pilih akun yang digunakan untuk publikasi kampanye.',
        required: true,
        order: 1,
        socialMediaSettings: {
          platforms: ['Instagram', 'Tiktok', 'X'],
          allowManual: true,
        },
      },
      {
        type: 'choice',
        title: 'Jenis Aktivitas',
        description: 'Pilih format eksekusi yang dikerjakan.',
        required: true,
        order: 2,
        choiceSettings: {
          allowMultiple: false,
          options: [
            'Unggahan Feed / Video',
            'Komentar / Interaksi',
            'Share / Repost',
          ],
          allowOther: true,
        },
      },
      {
        type: 'short_text',
        title: 'Tautan Bukti Publikasi',
        description: 'Masukkan URL unggahan atau bukti aktivitas yang dapat diakses.',
        required: true,
        order: 3,
      },
      {
        type: 'upload_file',
        title: 'Tangkapan Layar Bukti',
        description: 'Opsional — unggah tangkapan layar jika diperlukan verifikasi visual.',
        required: false,
        order: 4,
        uploadSettings: {
          acceptedTypes: ['image'],
          maxSizeMB: 2,
        },
      },
      {
        type: 'long_text',
        title: 'Catatan Pelaksanaan',
        description: 'Tambahkan keterangan atau kendala selama pengerjaan (opsional).',
        required: false,
        order: 5,
      },
    ],
  },
  {
    key: 'general_work_report',
    name: 'Laporan Pekerjaan Umum',
    category: 'Operasional Tim',
    description:
      'Pelaporan progres kerja harian atau tugas operasional dengan status pengerjaan, lampiran hasil, dan review atasan.',
    settings: {
      responseLimit: null,
      fee: 0,
      approvementEnabled: true,
      approvementRoles: ['owner', 'partner'],
      submissionTargetEnabled: false,
      submissionTargetDescription: '',
      submissionTargetDeadlineEnabled: false,
      submissionTargetDeadlineMode: 'owner',
    },
    questions: [
      {
        type: 'short_text',
        title: 'Nama Tugas / Pekerjaan',
        description: 'Tuliskan judul tugas atau aktivitas yang dilaporkan.',
        required: true,
        order: 0,
      },
      {
        type: 'choice',
        title: 'Status Pengerjaan',
        description: 'Pilih kondisi terkini dari pekerjaan ini.',
        required: true,
        order: 1,
        choiceSettings: {
          allowMultiple: false,
          options: ['Selesai', 'Butuh Tindak Lanjut', 'Terkendala'],
          allowOther: false,
        },
      },
      {
        type: 'long_text',
        title: 'Ringkasan Hasil Pekerjaan',
        description: 'Jelaskan poin utama hasil kerja atau tindak lanjut yang dilakukan.',
        required: true,
        order: 2,
      },
      {
        type: 'short_text',
        title: 'Tautan Dokumen / Referensi',
        description: 'Opsional — sertakan tautan file kerja atau dokumen pendukung.',
        required: false,
        order: 3,
      },
      {
        type: 'upload_file',
        title: 'Lampiran Bukti Kerja',
        description: 'Opsional — unggah dokumen, foto, atau laporan pendukung.',
        required: false,
        order: 4,
        uploadSettings: {
          acceptedTypes: ['any'],
          maxSizeMB: 2,
        },
      },
    ],
  },
  {
    key: 'content_production',
    name: 'Produksi & Review Konten',
    category: 'Kreatif & Konten',
    description:
      'Alur pengumpulan draf desain, video, atau artikel lengkap dengan review dan catatan revisi dari koordinator maupun klien.',
    settings: {
      responseLimit: null,
      fee: 0,
      approvementEnabled: true,
      approvementRoles: ['owner', 'partner', 'client'],
      submissionTargetEnabled: false,
      submissionTargetDescription: '',
      submissionTargetDeadlineEnabled: false,
      submissionTargetDeadlineMode: 'owner',
    },
    questions: [
      {
        type: 'short_text',
        title: 'Judul / Nama Aset Konten',
        description: 'Contoh: Reels Peluncuran Produk Batch 1.',
        required: true,
        order: 0,
      },
      {
        type: 'choice',
        title: 'Format Konten',
        description: 'Pilih jenis materi kreatif yang dikirim.',
        required: true,
        order: 1,
        choiceSettings: {
          allowMultiple: false,
          options: [
            'Desain Grafis',
            'Video Pendek / Reels',
            'Artikel / Copywriting',
            'Audio / Podcast',
          ],
          allowOther: true,
        },
      },
      {
        type: 'short_text',
        title: 'Tautan Draf / Pratinjau Konten',
        description: 'Masukkan tautan folder atau pratinjau draf untuk ditinjau.',
        required: true,
        order: 2,
      },
      {
        type: 'upload_file',
        title: 'File Aset / Pratinjau',
        description: 'Opsional — unggah pratinjau materi secara langsung.',
        required: false,
        order: 3,
        uploadSettings: {
          acceptedTypes: ['any'],
          maxSizeMB: 2,
        },
      },
      {
        type: 'long_text',
        title: 'Catatan Produksi & Konteks',
        description: 'Tuliskan detail versi draf, copywriting, atau catatan untuk reviewer.',
        required: false,
        order: 4,
      },
    ],
  },
  {
    key: 'data_collection',
    name: 'Pengumpulan & Verifikasi Data',
    category: 'Pendataan & Survei',
    description:
      'Formulir pencatatan data terstruktur untuk pendaftaran, pendataan lapangan, atau verifikasi dokumen tanpa antrean approval.',
    settings: {
      responseLimit: null,
      fee: 0,
      approvementEnabled: false,
      approvementRoles: ['owner'],
      submissionTargetEnabled: false,
      submissionTargetDescription: '',
      submissionTargetDeadlineEnabled: false,
      submissionTargetDeadlineMode: 'owner',
    },
    questions: [
      {
        type: 'short_text',
        title: 'Nama Lengkap / Entitas',
        description: 'Tuliskan nama lengkap individu, peserta, atau instansi.',
        required: true,
        order: 0,
      },
      {
        type: 'short_text',
        title: 'Kontak (WhatsApp / Email)',
        description: 'Nomor atau alamat kontak aktif yang dapat dihubungi.',
        required: true,
        order: 1,
      },
      {
        type: 'choice',
        title: 'Kategori Data',
        description: 'Pilih kelompok atau jenis pencatatan.',
        required: true,
        order: 2,
        choiceSettings: {
          allowMultiple: false,
          options: ['Umum', 'Internal Tim', 'Mitra / Eksternal'],
          allowOther: true,
        },
      },
      {
        type: 'long_text',
        title: 'Keterangan / Data Tambahan',
        description: 'Isi rincian informasi sesuai kebutuhan pendataan.',
        required: false,
        order: 3,
      },
      {
        type: 'upload_file',
        title: 'Lampiran Dokumen Pendukung',
        description: 'Opsional — unggah berkas verifikasi jika diminta.',
        required: false,
        order: 4,
        uploadSettings: {
          acceptedTypes: ['any'],
          maxSizeMB: 2,
        },
      },
    ],
  },
  {
    key: 'event_operations',
    name: 'Operasional & Koordinasi Acara',
    category: 'Event & Lapangan',
    description:
      'Laporan kesiapan pos lapangan, PIC sesi, dan dokumentasi lokasi acara dengan pelacakan target serta verifikasi koordinator.',
    settings: {
      responseLimit: null,
      fee: 0,
      approvementEnabled: true,
      approvementRoles: ['owner', 'partner'],
      submissionTargetEnabled: true,
      submissionTargetDescription:
        'Laporkan kesiapan setiap pos atau sesi acara yang menjadi tanggung jawab Anda.',
      submissionTargetDeadlineEnabled: false,
      submissionTargetDeadlineMode: 'owner',
    },
    questions: [
      {
        type: 'short_text',
        title: 'Nama Pos / Area Tugas',
        description: 'Contoh: Meja Registrasi Utama atau Area Panggung.',
        required: true,
        order: 0,
      },
      {
        type: 'short_text',
        title: 'Penanggung Jawab (PIC)',
        description: 'Nama petugas yang berjaga di pos terkait.',
        required: true,
        order: 1,
      },
      {
        type: 'choice',
        title: 'Status Kesiapan',
        description: 'Tandai kondisi kesiapan area sebelum atau saat acara.',
        required: true,
        order: 2,
        choiceSettings: {
          allowMultiple: false,
          options: ['Siap Berjalan', 'Dalam Persiapan', 'Butuh Bantuan'],
          allowOther: false,
        },
      },
      {
        type: 'long_text',
        title: 'Laporan Kondisi / Kendala',
        description: 'Catat kebutuhan perlengkapan atau kendala lapangan.',
        required: false,
        order: 3,
      },
      {
        type: 'upload_file',
        title: 'Foto Dokumentasi Lokasi',
        description: 'Unggah foto kondisi area atau perlengkapan yang sudah terpasang.',
        required: false,
        order: 4,
        uploadSettings: {
          acceptedTypes: ['image'],
          maxSizeMB: 2,
        },
      },
      {
        type: 'read_only_text',
        title: 'Panduan Dokumentasi',
        description: '',
        required: false,
        order: 5,
        readOnlyTextSettings: {
          text: 'Pastikan foto lokasi terlihat jelas sebelum mengirim laporan.',
          fontSize: 'sm',
          isBold: false,
          isItalic: true,
          displayStyle: 'paragraph',
        },
      },
    ],
  },
];

export function getSystemFormPresetByKey(
  key: string,
): SystemFormPreset | undefined {
  return SYSTEM_FORM_PRESETS.find((preset) => preset.key === key);
}
