import { useState, type ComponentType } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  ChevronDown,
  ClipboardCheck,
  ClipboardList,
  FileText,
  Layers,
  Lock,
  ShieldCheck,
  Table2,
  Users,
  Wallet,
} from 'lucide-react';
import { useAuth } from '@/src/features/auth/AuthContext';

type WorkflowTabKey = 'collect' | 'review' | 'settle';

interface WorkflowModuleItem {
  title: string;
  description: string;
  to: string;
  actionLabel: string;
  icon: ComponentType<{ className?: string }>;
}

interface WorkflowStage {
  key: WorkflowTabKey;
  tabLabel: string;
  heading: string;
  summary: string;
  modules: WorkflowModuleItem[];
}

const COMMITMENTS = [
  {
    number: '01.',
    title: 'Keamanan & Privasi Data Pengguna',
    description:
      'Lampiran sensitif dilindungi oleh Brankas Sensitif terenkripsi AES-256-GCM dengan kata sandi brankas khusus pemilik formulir dan pencatatan log akses. Pemilik akun juga memegang kendali penuh atas visibilitas profil, kontak, dan rekening secara privat, khusus tim, atau publik.',
  },
  {
    number: '02.',
    title: 'Transparansi Kolaborasi Real-Time',
    description:
      'Dashboard memisahkan pekerjaan yang Anda kelola dan yang Anda kerjakan dengan metrik Ringkasan Kinerja yang akurat. Pembaruan Live Sheet, target kuantitas, dan status Review & Approval tersinkronisasi langsung agar pemilik, partner, klien, dan pelaksana selalu melihat data yang sama.',
  },
  {
    number: '03.',
    title: 'Integritas Proses & Kejujuran Kemampuan',
    description:
      'Alokasi pekerjaan pada Take Item berjalan secara atomik untuk mencegah bentrokan klaim ganda, dan setiap kiriman menyimpan snapshot pertanyaan agar riwayat jawaban tetap terbaca meski formulir diubah. Kami hanya menyampaikan kemampuan yang benar-benar tersedia di dalam sistem.',
  },
  {
    number: '04.',
    title: 'Harga Jelas Tanpa Auto-Debit',
    description:
      'Paket Starter gratis selamanya dengan reset kuota 3 formulir setiap bulan. Peningkatan ke Plus, Pro, Business, maupun add-on Ketengan bersifat prabayar satu kali tanpa perpanjangan otomatis yang mengejutkan.',
  },
] as const;

const IDENTITY_PILLARS = [
  {
    name: 'Flexible',
    detail:
      'Dapat dipakai lintas kebutuhan, dari kampanye digital, acara, produksi konten, hingga pendataan operasional.',
  },
  {
    name: 'Collaborative',
    detail:
      'Menghubungkan pemilik pekerjaan, PIC, anggota/pelaksana, partner, dan klien eksternal dalam alur yang terstruktur.',
  },
  {
    name: 'Measurable',
    detail:
      'Setiap pekerjaan dipantau lewat target kuantitas, progres, status Review & Approval, dan tingkat penyelesaian.',
  },
] as const;

const ROLES_SERVED = [
  {
    role: 'Kampanye Digital',
    detail:
      'Mengelola kampanye multi-batch, pembagian tugas ke anggota atau pelaksana, pengumpulan bukti hasil, Review & Approval, serta distribusi fee dan rekap ke partner.',
  },
  {
    role: 'Event Organizer & Tim Operasional',
    detail:
      'Mendata panitia dan relawan, membagikan daftar pekerjaan acara, mengumpulkan laporan serta dokumentasi kegiatan, dan memantau penyelesaian tim.',
  },
  {
    role: 'Creative Agency & Produksi Konten',
    detail:
      'Mengumpulkan brief, menampung draf dan hasil produksi, menjalankan alur Review & Approval beserta revisi terstruktur, hingga rekap proyek.',
  },
  {
    role: 'Pengumpulan Data & Operasional Bisnis',
    detail:
      'Menjalankan pendataan responden atau anggota, laporan aktivitas berkala, pengumpulan dokumen, dan pemantauan Live Sheet secara langsung.',
  },
  {
    role: 'Partner & Klien Eksternal',
    detail:
      'Meninjau progres melalui Shared Live Sheet sesuai peran serta menerima pembagian rekap pekerjaan tanpa perlu mengelola ruang kerja utama.',
  },
] as const;

const WORKFLOW_STAGES: Record<WorkflowTabKey, WorkflowStage> = {
  collect: {
    key: 'collect',
    tabLabel: '01. Kumpulkan & Alokasi',
    heading: 'Penyusunan formulir, template bawaan, dan alokasi pekerjaan',
    summary:
      'Buat formulir dari awal atau gunakan 5 template sistem siap pakai (Campaign Management, General Work Report, Content Production, Data Collection, dan Event Operations), lalu hubungkan daftar item pekerjaan bila diperlukan.',
    modules: [
      {
        title: 'Form Builder & Template Sistem',
        description:
          'Susun formulir dengan komponen teks, pilihan, pilihan tim, unggah berkas, serta komponen media sosial opsional. Gunakan template bawaan untuk memulai lebih cepat tanpa memotong kuota saat pratinjau.',
        to: '/forms',
        actionLabel: 'Buka Formulir Saya',
        icon: FileText,
      },
      {
        title: 'Take Item (Ambil Pekerjaan / Item)',
        description:
          'Kelola daftar pekerjaan atau item yang dapat diambil oleh anggota secara atomik agar tidak terjadi klaim ganda, lengkap dengan kontrol pelepasan item oleh pemilik maupun pelaksana.',
        to: '/take-items',
        actionLabel: 'Kelola Daftar Item',
        icon: Layers,
      },
      {
        title: 'Pengisian & Target Kiriman',
        description:
          'Pelaksana mengisi formulir publik atau tim, memantau target pengiriman masing-masing, serta mengirim revisi secara langsung apabila pemeriksaan meminta perbaikan.',
        to: '/submitted',
        actionLabel: 'Lihat Formulir Diisi',
        icon: ClipboardCheck,
      },
    ],
  },
  review: {
    key: 'review',
    tabLabel: '02. Pantau & Tinjau',
    heading: 'Pemantauan Live Sheet real-time dan alur Review & Approval',
    summary:
      'Pantau setiap kiriman yang masuk tanpa rekap manual, lakukan pemeriksaan dengan status yang terdefinisi jelas, bagikan akses pantau ke partner atau klien, dan lindungi dokumen sensitif.',
    modules: [
      {
        title: 'Live Sheet Real-Time',
        description:
          'Lihat tabel respons yang diperbarui otomatis melalui Server-Sent Events, lengkap dengan dukungan tab batch group, filter status, dan penugasan target pengiriman.',
        to: '/sheets',
        actionLabel: 'Buka Live Sheet',
        icon: Table2,
      },
      {
        title: 'Shared Sheet & Review & Approval',
        description:
          'Bagikan tautan pantau khusus Owner, Partner, atau Client dengan mode akses publik maupun tim, disertai pemeriksaan status Disetujui, Perlu Revisi, atau Ditolak.',
        to: '/sheets',
        actionLabel: 'Kelola Berbagi Sheet',
        icon: Users,
      },
      {
        title: 'Brankas Sensitif (Sensitive Vault)',
        description:
          'Lampiran berkas yang ditandai sensitif dienkripsi AES-256-GCM di server dan hanya dapat dibuka oleh pemilik formulir dengan kata sandi brankas berdurasi sesi aman.',
        to: '/forms',
        actionLabel: 'Atur di Formulir',
        icon: Lock,
      },
    ],
  },
  settle: {
    key: 'settle',
    tabLabel: '03. Rekap & Keuangan',
    heading: 'Rekapitulasi lintas formulir, pembagian partner, dan catatan keuangan',
    summary:
      'Konsolidasikan hasil pekerjaan ke dalam rekapitulasi yang rapi, atur fee atau imbalan apabila pekerjaan bersifat berbayar, bagikan ke partner, dan ekspor laporan siap arsip.',
    modules: [
      {
        title: 'Rekapitulasi Lintas Formulir',
        description:
          'Gabungkan beberapa formulir dalam satu rekapitulasi untuk meringkas hasil pekerjaan, pembagian fee per anggota atau tim, serta pengiriman Recap Share ke partner.',
        to: '/recap',
        actionLabel: 'Buka Rekapitulasi',
        icon: ClipboardList,
      },
      {
        title: 'Keuangan & Pendapatan Saya',
        description:
          'Kelola pembayaran berbasis rekap maupun pembayaran langsung, lampirkan bukti pembayaran sesuai kuota, dan pantau buku besar pendapatan Anda di satu tempat.',
        to: '/finance',
        actionLabel: 'Buka Keuangan',
        icon: Wallet,
      },
      {
        title: 'Ekspor PDF & Spreadsheet',
        description:
          'Unduh laporan rekapitulasi dan pembayaran dalam format PDF maupun Excel/CSV, termasuk opsi logo dan watermark kustom pada paket Pro dan Business.',
        to: '/recap',
        actionLabel: 'Lihat Ekspor Laporan',
        icon: ShieldCheck,
      },
    ],
  },
};

const FAQ_ITEMS = [
  {
    id: 'fokus',
    question: 'Untuk jenis pekerjaan apa saja Forbuz dirancang?',
    answer:
      'Forbuz adalah Work & Campaign Operations Platform untuk pekerjaan kolaboratif yang melibatkan pembagian tugas, pengumpulan data atau bukti hasil, pemantauan progres, Review & Approval, dan rekapitulasi—mulai dari kampanye digital dan agensi, manajemen acara, produksi konten kreatif, hingga pendataan operasional tim. Forbuz bukan ERP, HRIS/payroll, LMS, atau software akuntansi penuh.',
  },
  {
    id: 'gratis',
    question: 'Apakah Forbuz dapat digunakan secara gratis?',
    answer:
      'Ya. Paket Starter gratis selamanya dengan 3 kuota pembuatan formulir baru setiap bulan (reset otomatis tiap awal bulan), maksimal 50 respons per formulir, 1 daftar Take Item, serta hingga 10 anggota & 2 partner tim.',
  },
  {
    id: 'autodebit',
    question: 'Apakah paket berbayar Forbuz menerapkan perpanjangan otomatis?',
    answer:
      'Tidak. Seluruh paket berbayar (Plus, Pro, Business) dengan durasi 30, 90, atau 180 hari serta add-on Ketengan dibeli secara prabayar tanpa auto-debit. Masa aktif hanya bertambah saat Anda melakukan transaksi secara sadar.',
  },
  {
    id: 'keamanan',
    question: 'Bagaimana Forbuz menjaga keamanan lampiran dokumen sensitif?',
    answer:
      'Untuk pertanyaan unggah berkas yang ditandai sensitif, file dienkripsi di server menggunakan AES-256-GCM. Hanya pemilik formulir yang dapat membuka brankas tersebut menggunakan kata sandi brankas, dan setiap akses dicatat dalam log audit.',
  },
  {
    id: 'kolaborasi',
    question: 'Bisakah klien atau partner memantau hasil tanpa mengakses seluruh akun saya?',
    answer:
      'Bisa. Melalui Shared Live Sheet, Anda dapat membuat tautan pantauan terpisah untuk Partner atau Client dengan kontrol akses publik maupun khusus tim, dan menentukan apakah pihak tersebut diizinkan melakukan Review & Approval.',
  },
] as const;

export function AboutPage() {
  const { profile } = useAuth();
  const [activeTab, setActiveTab] = useState<WorkflowTabKey>('collect');
  const [openFaqId, setOpenFaqId] = useState<string | null>(FAQ_ITEMS[0].id);

  const currentStage = WORKFLOW_STAGES[activeTab];

  return (
    <div className="-mx-4 sm:-mx-8 -my-8 px-4 sm:px-8 py-8 sm:py-10 min-h-[calc(100vh-3.5rem)] md:min-h-screen fb-finance-canvas relative overflow-x-clip">
      <svg
        aria-hidden="true"
        viewBox="0 0 1200 220"
        preserveAspectRatio="none"
        className="pointer-events-none select-none absolute inset-x-0 bottom-0 w-full h-36 sm:h-48 text-brand-100/70 dark:text-brand-900/20"
      >
        <path
          fill="currentColor"
          d="M0,120 C240,190 480,70 760,125 C960,165 1090,115 1200,85 L1200,220 L0,220 Z"
        />
      </svg>

      <div className="max-w-5xl mx-auto relative z-10 space-y-8 sm:space-y-10 fb-panel-enter">
        {/* Hero / Header Section */}
        <header className="space-y-5">
          <div className="space-y-3 max-w-3xl">
            <p className="text-xs sm:text-sm font-medium text-brand-600">
              Tentang Forbuz · Work &amp; Campaign Operations Platform
            </p>
            <h1 className="text-2xl sm:text-4xl font-bold tracking-tight text-slate-900 leading-[1.15] text-balance">
              Mengelola pekerjaan kolaboratif secara terstruktur, dari pengumpulan hingga rekapitulasi.
            </h1>
            <p className="text-sm sm:text-base text-slate-600 leading-relaxed">
              Forbuz adalah platform untuk membantu individu, tim, dan organisasi menjalankan alur kerja yang melibatkan banyak orang dan target terukur—mulai dari alokasi pekerjaan, pengumpulan data serta bukti hasil, pemantauan Live Sheet secara real-time, Review &amp; Approval, hingga rekapitulasi pekerjaan dan keuangan.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3 pt-1">
            <Link
              to={profile ? '/forms' : '/'}
              className="inline-flex items-center justify-center gap-2 min-h-11 px-5 py-2.5 text-sm font-semibold text-white bg-brand-600 hover:bg-brand-700 rounded-xl shadow-xs transition-all active:scale-[0.98] whitespace-nowrap shrink-0"
            >
              <span>{profile ? 'Kelola Formulir' : 'Mulai di Dashboard'}</span>
              <ArrowRight className="w-4 h-4" />
            </Link>
            <Link
              to={profile ? '/account?tab=tagihan' : '/account'}
              className="inline-flex items-center justify-center gap-2 min-h-11 px-5 py-2.5 text-sm font-semibold text-slate-700 bg-white hover:bg-slate-50 border border-slate-200 rounded-xl transition-colors whitespace-nowrap shrink-0"
            >
              <span>{profile ? 'Lihat Paket & Kuota' : 'Masuk atau Daftar'}</span>
            </Link>
          </div>
        </header>

        {/* Key Platform Facts Strip */}
        <section
          aria-label="Ringkasan positioning dan kapabilitas Forbuz"
          className="fb-finance-surface border border-slate-200/80 rounded-2xl p-5 sm:p-6"
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-slate-100">
            <div className="py-3.5 first:pt-0 last:pb-0 sm:py-0 sm:px-5 sm:first:pl-0 sm:last:pr-0">
              <div className="text-xs font-medium text-slate-500">Alur Inti Platform</div>
              <div className="mt-1 text-xl sm:text-2xl font-bold tabular-nums text-slate-900">
                5 Tahap Kerja
              </div>
              <p className="mt-1 text-xs text-slate-600 leading-relaxed">
                Buat pekerjaan, distribusikan, kumpulkan hasil, periksa, lalu susun rekapitulasi.
              </p>
            </div>
            <div className="py-3.5 first:pt-0 last:pb-0 sm:py-0 sm:px-5 sm:first:pl-0 sm:last:pr-0">
              <div className="text-xs font-medium text-slate-500">Pemantauan Progres</div>
              <div className="mt-1 text-xl sm:text-2xl font-bold text-slate-900">
                Live Sheet Real-Time
              </div>
              <p className="mt-1 text-xs text-slate-600 leading-relaxed">
                Pembaruan kiriman, target kuantitas, dan status Review &amp; Approval via SSE.
              </p>
            </div>
            <div className="py-3.5 first:pt-0 last:pb-0 sm:py-0 sm:px-5 sm:first:pl-0 sm:last:pr-0">
              <div className="text-xs font-medium text-slate-500">Proteksi Berkas</div>
              <div className="mt-1 text-xl sm:text-2xl font-bold font-mono tabular-nums text-slate-900">
                AES-256-GCM
              </div>
              <p className="mt-1 text-xs text-slate-600 leading-relaxed">
                Brankas Sensitif terenkripsi dengan akses khusus pemilik formulir dan log audit.
              </p>
            </div>
            <div className="py-3.5 first:pt-0 last:pb-0 sm:py-0 sm:px-5 sm:first:pl-0 sm:last:pr-0">
              <div className="text-xs font-medium text-slate-500">Model Paket</div>
              <div className="mt-1 text-xl sm:text-2xl font-bold text-slate-900">
                Tanpa Auto-Debit
              </div>
              <p className="mt-1 text-xs text-slate-600 leading-relaxed">
                Starter gratis bulanan, Plus/Pro/Business, serta add-on Ketengan via QRIS.
              </p>
            </div>
          </div>
        </section>

        {/* Narrative + Roles Served */}
        <section
          aria-labelledby="about-story-heading"
          className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start"
        >
          <div className="lg:col-span-5 fb-finance-surface border border-slate-200/80 rounded-2xl p-6 space-y-5">
            <div className="space-y-3">
              <h2
                id="about-story-heading"
                className="text-lg sm:text-xl font-semibold tracking-tight text-slate-900"
              >
                Posisi &amp; Prinsip Produk
              </h2>
              <p className="text-sm text-slate-600 leading-relaxed">
                Forbuz tumbuh dari kebutuhan pengelolaan kampanye digital, agensi, dan koordinasi pelaksana lapangan. Fondasi tersebut kini dirancang dengan bahasa dan struktur yang universal agar dapat dipakai oleh berbagai tim tanpa menghilangkan kekuatan operasionalnya.
              </p>
              <p className="text-sm text-slate-600 leading-relaxed">
                Kami memilih fokus yang jelas: mengelola pekerjaan dari pengumpulan hingga rekapitulasi—bukan menumpuk kerumitan seperti ERP, HRIS, LMS, atau software akuntansi penuh.
              </p>
            </div>

            <div className="pt-4 border-t border-slate-100 space-y-3">
              <h3 className="text-xs font-semibold text-slate-500">
                Tiga Karakter Utama Forbuz
              </h3>
              <ul className="space-y-2.5">
                {IDENTITY_PILLARS.map((pillar) => (
                  <li key={pillar.name} className="text-xs sm:text-sm text-slate-600 leading-relaxed">
                    <span className="font-semibold text-slate-900">{pillar.name}:</span>{' '}
                    {pillar.detail}
                  </li>
                ))}
              </ul>
            </div>
          </div>

          <div className="lg:col-span-7 fb-finance-surface border border-slate-200/80 rounded-2xl p-6">
            <div className="mb-4">
              <h2 className="text-lg sm:text-xl font-semibold tracking-tight text-slate-900">
                Siapa yang Menggunakan Forbuz
              </h2>
              <p className="mt-1 text-xs sm:text-sm text-slate-500">
                Setiap peran mendapatkan tampilan dan kontrol sesuai tanggung jawabnya—baik saat mengelola pekerjaan maupun saat mengerjakan tugas.
              </p>
            </div>
            <ul className="divide-y divide-slate-100">
              {ROLES_SERVED.map((item) => (
                <li
                  key={item.role}
                  className="py-3.5 first:pt-1 last:pb-0 flex flex-col sm:flex-row sm:items-baseline gap-1 sm:gap-4"
                >
                  <span className="text-sm font-semibold text-slate-900 sm:w-56 shrink-0">
                    {item.role}
                  </span>
                  <span className="text-xs sm:text-sm text-slate-600 leading-relaxed">
                    {item.detail}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        </section>

        {/* Commitments Section */}
        <section aria-labelledby="about-commitments-heading" className="space-y-4">
          <div className="max-w-2xl">
            <h2
              id="about-commitments-heading"
              className="text-lg sm:text-xl font-semibold tracking-tight text-slate-900"
            >
              Komitmen Kami
            </h2>
            <p className="mt-1 text-sm text-slate-600">
              Empat prinsip yang menjaga keandalan data, kejelasan kolaborasi, dan kenyamanan pengguna di seluruh modul Forbuz.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {COMMITMENTS.map((item) => (
              <article
                key={item.number}
                className="fb-finance-surface border border-slate-200/80 rounded-2xl p-5 sm:p-6 space-y-2.5"
              >
                <div className="flex items-baseline gap-2.5">
                  <span className="text-sm font-mono tabular-nums font-semibold text-brand-600 shrink-0">
                    {item.number}
                  </span>
                  <h3 className="text-base font-semibold text-slate-900">
                    {item.title}
                  </h3>
                </div>
                <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
                  {item.description}
                </p>
              </article>
            ))}
          </div>
        </section>

        {/* Interactive Module Ecosystem Explorer */}
        <section
          aria-labelledby="about-ecosystem-heading"
          className="fb-finance-surface border border-slate-200/80 rounded-2xl p-5 sm:p-6 space-y-6"
        >
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div className="min-w-0">
              <h2
                id="about-ecosystem-heading"
                className="text-lg sm:text-xl font-semibold tracking-tight text-slate-900"
              >
                Alur Ekosistem Modul Forbuz
              </h2>
              <p className="mt-1 text-xs sm:text-sm text-slate-500">
                Pilih tahapan kerja untuk melihat modul yang saling terhubung dari pengumpulan hingga rekapitulasi.
              </p>
            </div>

            <div
              role="tablist"
              aria-label="Tahapan alur kerja Forbuz"
              className="grid grid-cols-1 sm:grid-cols-3 gap-1 p-1 bg-slate-100 border border-slate-200/80 rounded-xl shrink-0"
            >
              {(Object.keys(WORKFLOW_STAGES) as WorkflowTabKey[]).map((key) => {
                const stage = WORKFLOW_STAGES[key];
                const isSelected = activeTab === key;
                return (
                  <button
                    key={key}
                    type="button"
                    role="tab"
                    aria-selected={isSelected}
                    onClick={() => setActiveTab(key)}
                    className={`px-3.5 py-2 text-xs rounded-lg transition-colors duration-150 whitespace-nowrap cursor-pointer ${
                      isSelected
                        ? 'bg-white text-brand-700 font-semibold shadow-xs'
                        : 'text-slate-600 hover:text-slate-900 font-medium'
                    }`}
                  >
                    {stage.tabLabel}
                  </button>
                );
              })}
            </div>
          </div>

          <div
            role="tabpanel"
            aria-label={currentStage.heading}
            className="pt-5 border-t border-slate-100 space-y-5"
          >
            <div className="max-w-3xl space-y-1.5">
              <h3 className="text-base sm:text-lg font-semibold text-slate-900">
                {currentStage.heading}
              </h3>
              <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
                {currentStage.summary}
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 divide-y md:divide-y-0 md:divide-x divide-slate-100">
              {currentStage.modules.map((mod) => {
                const Icon = mod.icon;
                return (
                  <div
                    key={mod.title}
                    className="py-5 first:pt-0 last:pb-0 md:py-0 md:px-6 md:first:pl-0 md:last:pr-0 flex flex-col justify-between gap-4"
                  >
                    <div className="space-y-2.5">
                      <div className="w-9 h-9 rounded-xl bg-brand-50 border border-brand-100 text-brand-600 flex items-center justify-center shrink-0">
                        <Icon className="w-4.5 h-4.5" />
                      </div>
                      <h4 className="text-sm font-semibold text-slate-900">
                        {mod.title}
                      </h4>
                      <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
                        {mod.description}
                      </p>
                    </div>
                    <Link
                      to={mod.to}
                      className="inline-flex items-center gap-1.5 text-xs font-semibold text-brand-600 hover:text-brand-700 transition-colors whitespace-nowrap self-start"
                    >
                      <span>{mod.actionLabel}</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </Link>
                  </div>
                );
              })}
            </div>
          </div>
        </section>

        {/* FAQ Accordion */}
        <section
          aria-labelledby="about-faq-heading"
          className="fb-finance-surface border border-slate-200/80 rounded-2xl p-5 sm:p-6 space-y-4"
        >
          <div>
            <h2
              id="about-faq-heading"
              className="text-lg sm:text-xl font-semibold tracking-tight text-slate-900"
            >
              Pertanyaan yang Sering Diajukan
            </h2>
            <p className="mt-1 text-xs sm:text-sm text-slate-500">
              Penjelasan singkat mengenai cakupan, keamanan, dan sistem paket di Forbuz.
            </p>
          </div>

          <div className="divide-y divide-slate-100 border-t border-slate-100">
            {FAQ_ITEMS.map((item) => {
              const isOpen = openFaqId === item.id;
              return (
                <div key={item.id} className="py-1">
                  <button
                    type="button"
                    aria-expanded={isOpen}
                    onClick={() => setOpenFaqId(isOpen ? null : item.id)}
                    className="w-full py-3.5 flex items-center justify-between gap-4 text-left cursor-pointer group"
                  >
                    <span className="text-sm font-semibold text-slate-900 group-hover:text-brand-700 transition-colors">
                      {item.question}
                    </span>
                    <ChevronDown
                      className={`w-4 h-4 text-slate-500 shrink-0 transition-transform duration-200 ${
                        isOpen ? 'rotate-180 text-brand-600' : ''
                      }`}
                    />
                  </button>
                  {isOpen && (
                    <p className="pb-4 text-xs sm:text-sm text-slate-600 leading-relaxed max-w-3xl">
                      {item.answer}
                    </p>
                  )}
                </div>
              );
            })}
          </div>
        </section>

        {/* Highlight Closing Banner */}
        <section
          aria-label="Mulai menggunakan Forbuz"
          className="fb-finance-highlight rounded-2xl p-6 sm:p-8 text-white relative overflow-hidden"
        >
          <svg
            aria-hidden="true"
            viewBox="0 0 320 220"
            fill="none"
            className="pointer-events-none select-none absolute -right-8 -bottom-10 w-64 sm:w-80 h-auto opacity-[0.14]"
          >
            <circle cx="230" cy="145" r="104" stroke="white" strokeWidth="26" />
            <circle cx="145" cy="190" r="68" stroke="white" strokeWidth="18" />
          </svg>

          <div className="relative z-10 flex flex-col md:flex-row md:items-center justify-between gap-5">
            <div className="max-w-xl space-y-2">
              <h2 className="text-xl sm:text-2xl font-bold tracking-tight text-white text-balance">
                Siap menata alur kerja tim Anda bersama Forbuz?
              </h2>
              <p className="text-xs sm:text-sm text-blue-50/90 leading-relaxed">
                Mulai gratis dengan 3 formulir setiap bulan atau kelola pekerjaan dan kampanye tim dari pembagian tugas hingga rekapitulasi.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3 shrink-0">
              <Link
                to="/"
                className="fb-highlight-pill-cta inline-flex items-center justify-center gap-2 min-h-11 px-5 py-2.5 text-sm font-semibold rounded-xl transition-all active:scale-[0.98] whitespace-nowrap shrink-0"
              >
                <span>{profile ? 'Kembali ke Dashboard' : 'Mulai Sekarang'}</span>
                <ArrowRight className="w-4 h-4" />
              </Link>
              <Link
                to="/account"
                className="fb-highlight-pill-ghost inline-flex items-center justify-center min-h-11 px-4 py-2.5 text-sm font-semibold rounded-xl transition-colors whitespace-nowrap shrink-0"
              >
                <span>{profile ? 'Pengaturan Akun' : 'Masuk / Daftar'}</span>
              </Link>
            </div>
          </div>
        </section>

        {/* Quiet Footer */}
        <footer className="pt-2 pb-4 border-t border-slate-200/80 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-slate-500">
          <p>© {new Date().getFullYear()} Forbuz · Work &amp; Campaign Operations Platform</p>
          <nav aria-label="Tautan cepat Forbuz" className="flex flex-wrap items-center gap-x-5 gap-y-2">
            <Link to="/" className="hover:text-slate-900 transition-colors whitespace-nowrap">
              Dashboard
            </Link>
            <Link to="/forms" className="hover:text-slate-900 transition-colors whitespace-nowrap">
              Formulir Saya
            </Link>
            <Link to="/sheets" className="hover:text-slate-900 transition-colors whitespace-nowrap">
              Live Sheet
            </Link>
            <Link to="/recap" className="hover:text-slate-900 transition-colors whitespace-nowrap">
              Rekapitulasi
            </Link>
            <Link to="/finance" className="hover:text-slate-900 transition-colors whitespace-nowrap">
              Keuangan
            </Link>
          </nav>
        </footer>
      </div>
    </div>
  );
}
