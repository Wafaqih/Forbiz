import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ClipboardCheck, Eye } from 'lucide-react';
import { useAuth } from '@/src/features/auth/AuthContext';
import { subscribeUserSubmissions } from '@/src/services/dashboardService';
import type { SubmissionSummary } from '@/src/types/form';
import { formatIndonesianDateTime } from '@/src/utils/date';

export function SubmittedFormsPage() {
  const { profile } = useAuth();
  const [submissions, setSubmissions] = useState<SubmissionSummary[]>([]);
  const [loading, setLoading] = useState(true);

  const profileUid = profile?.uid ?? null;

  useEffect(() => {
    if (!profileUid) {
      setSubmissions([]);
      setLoading(false);
      return;
    }

    setLoading(true);
    const unsubscribe = subscribeUserSubmissions(profileUid, (items) => {
      setSubmissions(items);
      setLoading(false);
    });

    return () => unsubscribe();
  }, [profileUid]);

  return (
    <div className="space-y-6">
      <div className="pb-6 border-b border-slate-200">
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">
          Formulir Diisi
        </h1>
        <p className="mt-1 text-sm text-slate-600">
          Riwayat formulir yang pernah Anda kirim.
        </p>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl p-6">
        {loading ? (
          <div className="space-y-3">
            <div className="h-14 bg-slate-100 rounded-lg animate-pulse" />
            <div className="h-14 bg-slate-100 rounded-lg animate-pulse" />
          </div>
        ) : submissions.length === 0 ? (
          <div className="py-10 text-center max-w-md mx-auto">
            <div className="w-10 h-10 rounded-lg bg-slate-100 text-slate-600 flex items-center justify-center mx-auto mb-3">
              <ClipboardCheck className="w-5 h-5" />
            </div>
            <p className="text-sm font-medium text-slate-900">
              Belum ada pengiriman formulir
            </p>
            <p className="mt-1 text-sm text-slate-500">
              Formulir yang Anda isi dan kirim melalui tautan akan tampil di sini.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 text-xs font-medium text-slate-500">
                  <th className="py-3 pr-4">Judul Formulir</th>
                  <th className="py-3 px-4">Pemilik</th>
                  <th className="py-3 px-4 text-right">Tanggal Pengiriman</th>
                  <th className="py-3 pl-4 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {submissions.map((item) => (
                  <tr key={item.id} className="hover:bg-slate-50 transition-colors">
                    <td className="py-3.5 pr-4 font-medium text-slate-900">
                      {item.formTitle}
                    </td>
                    <td className="py-3.5 px-4 text-slate-600">
                      {item.formOwnerName}
                    </td>
                    <td className="py-3.5 px-4 text-right text-slate-500 whitespace-nowrap font-mono tabular-nums text-xs">
                      {formatIndonesianDateTime(item.submittedAt)}
                    </td>
                    <td className="py-3.5 pl-4 text-right whitespace-nowrap">
                      <Link
                        to={`/submitted/${item.id}`}
                        className="inline-flex items-center gap-1.5 text-xs font-medium text-brand-600 hover:text-brand-700"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        Lihat Jawaban
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
