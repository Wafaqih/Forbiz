import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { AlertCircle, CheckCircle2, Loader2, Users } from 'lucide-react';
import { useAuth } from '@/src/features/auth/AuthContext';
import {
  acceptTeamInvite,
  declineTeamInvite,
  getTeamInviteByToken,
} from '@/src/services/teamService';
import type { TeamInvite, UserProfile } from '@/src/types/user';

export function InviteAcceptPage() {
  const { inviteToken } = useParams<{ inviteToken: string }>();
  const { profile, openAuthPrompt } = useAuth();
  const navigate = useNavigate();

  const [loading, setLoading] = useState(true);
  const [invite, setInvite] = useState<TeamInvite | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<'accepted' | 'declined' | null>(null);

  const profileUid = profile?.uid ?? null;

  useEffect(() => {
    if (!inviteToken) {
      setLoading(false);
      return;
    }

    let active = true;
    setError(null);
    setLoading(true);
    void getTeamInviteByToken(inviteToken)
      .then((res) => {
        if (!active) return;
        setInvite(res);
        setLoading(false);
      })
      .catch((err) => {
        if (!active) return;
        setInvite(null);
        setError(
          err instanceof Error ? err.message : 'Gagal memuat detail undangan.',
        );
        setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [inviteToken, profileUid]);

  const isCreator = profile?.accountType === 'creator';
  const blockedAsCreator = Boolean(
    profile && invite?.relationType === 'member' && isCreator,
  );
  const eligibilityMessage = blockedAsCreator
    ? 'Undangan Anggota hanya ditujukan untuk pengguna Starter/Standar.'
    : null;

  const executeAccept = async (accepter: UserProfile) => {
    if (!invite || busy) return;
    if (invite.inviterId === accepter.uid) return;
    if (invite.relationType === 'member' && accepter.accountType === 'creator') {
      setError('Undangan Anggota hanya ditujukan untuk pengguna Starter/Standar.');
      return;
    }
    setError(null);
    setBusy(true);
    try {
      await acceptTeamInvite(invite, accepter);
      setDone('accepted');
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Gagal menyetujui undangan tim.',
      );
    } finally {
      setBusy(false);
    }
  };

  const executeDecline = async () => {
    if (!invite || busy) return;
    setError(null);
    setBusy(true);
    try {
      await declineTeamInvite(invite.id);
      setDone('declined');
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Gagal menolak undangan tim.',
      );
    } finally {
      setBusy(false);
    }
  };

  const handleAccept = async () => {
    if (!invite || busy || eligibilityMessage) return;
    if (!profile) {
      openAuthPrompt(
        'Daftar atau masuk akun Forbuz untuk menerima undangan tim ini.',
        (freshProfile) => {
          void executeAccept(freshProfile);
        },
      );
      return;
    }
    await executeAccept(profile);
  };

  const handleDecline = async () => {
    if (!invite || busy) return;
    if (!profile) {
      openAuthPrompt(
        'Masuk dengan akun yang diundang untuk menolak undangan ini.',
        () => {
          void executeDecline();
        },
      );
      return;
    }
    await executeDecline();
  };

  return (
    <div className="max-w-lg mx-auto py-8">
      {loading ? (
        <div className="py-16 flex flex-col items-center justify-center gap-3">
          <Loader2 className="w-6 h-6 text-brand-600 animate-spin" />
          <p className="text-sm text-slate-600">Memuat undangan tim...</p>
        </div>
      ) : !invite || invite.status !== 'pending' ? (
        <div className="bg-white border border-slate-200/80 rounded-2xl p-8 text-center space-y-4 shadow-xs">
          <h1 className="text-lg font-semibold text-slate-900">
            {error && !invite ? 'Gagal Memuat Undangan' : 'Undangan Tidak Tersedia'}
          </h1>
          <p className="text-sm text-slate-600">
            {error && !invite
              ? error
              : 'Tautan undangan tidak ditemukan atau sudah dinonaktifkan.'}
          </p>
          <Link
            to={profile ? '/account' : '/'}
            className="inline-flex items-center justify-center min-h-11 sm:min-h-10 px-4 py-2 text-sm font-medium text-white bg-brand-600 hover:bg-brand-700 rounded-xl transition-colors"
          >
            {profile ? 'Ke Menu Akun' : 'Ke Dashboard'}
          </Link>
        </div>
      ) : done === 'accepted' ? (
        <div className="bg-white border border-slate-200/80 rounded-2xl p-8 text-center space-y-4 shadow-xs">
          <div className="w-11 h-11 rounded-full bg-emerald-50 text-emerald-600 flex items-center justify-center mx-auto">
            <CheckCircle2 className="w-6 h-6" />
          </div>
          <h1 className="text-lg font-semibold text-slate-900">
            Berhasil Bergabung
          </h1>
          <p className="text-sm text-slate-600">
            Anda kini terhubung dengan <strong>{invite.inviterName}</strong> sebagai{' '}
            {invite.relationType === 'partner' ? 'Partner/Tim' : 'Anggota'}.
          </p>
          <button
            type="button"
            onClick={() => navigate('/account')}
            className="inline-flex items-center justify-center min-h-11 sm:min-h-10 px-4 py-2 text-sm font-medium text-white bg-brand-600 hover:bg-brand-700 rounded-xl transition-colors cursor-pointer"
          >
            Lihat di Menu Akun
          </button>
        </div>
      ) : done === 'declined' ? (
        <div className="bg-white border border-slate-200/80 rounded-2xl p-8 text-center space-y-4 shadow-xs">
          <h1 className="text-lg font-semibold text-slate-900">
            Undangan Ditolak
          </h1>
          <Link
            to="/account"
            className="inline-flex items-center justify-center min-h-11 sm:min-h-10 px-4 py-2 text-sm font-medium text-white bg-brand-600 hover:bg-brand-700 rounded-xl transition-colors"
          >
            Ke Menu Akun
          </Link>
        </div>
      ) : (
        <div className="bg-white border border-slate-200/80 rounded-2xl p-6 sm:p-8 space-y-5 shadow-xs">
          <div className="w-10 h-10 rounded-xl bg-brand-50 text-brand-600 flex items-center justify-center">
            <Users className="w-5 h-5" />
          </div>

          <div>
            <h1 className="text-xl font-bold text-slate-900">
              Undangan Bergabung Tim
            </h1>
            <p className="mt-1.5 text-sm text-slate-600">
              <strong>{invite.inviterName}</strong> mengundang{' '}
              {profile
                ? `akun Anda (${profile.email || `@${profile.username}`})`
                : 'Anda'}{' '}
              untuk bergabung sebagai{' '}
              <strong>
                {invite.relationType === 'partner' ? 'Partner/Tim' : 'Anggota'}
              </strong>
              .
            </p>
          </div>

          {!profile && invite.inviteMode === 'email' && (
            <p className="text-xs text-slate-600 p-3 bg-brand-50/70 border border-brand-200/70 rounded-xl">
              Undangan ini dikirim khusus ke alamat email tujuan. Masuk dengan akun yang sesuai untuk menerima atau menolak undangan.
            </p>
          )}

          <p className="text-xs text-slate-500 p-3 bg-slate-50 border border-slate-200 rounded-xl">
            Setelah menerima undangan, informasi pembayaran yang Anda simpan di menu Akun dapat dilihat oleh {invite.inviterName}.
          </p>

          {(eligibilityMessage || error) && (
            <div
              role="alert"
              className="flex items-start gap-2.5 p-3 rounded-xl bg-red-50 border border-red-200 text-sm text-red-700"
            >
              <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
              <span>{eligibilityMessage ?? error}</span>
            </div>
          )}

          {profile && invite.inviterId === profile.uid ? (
            <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
              <span className="text-xs text-slate-500">
                Ini adalah tautan undangan yang Anda buat sendiri.
              </span>
              <Link
                to="/account"
                className="inline-flex items-center justify-center min-h-11 sm:min-h-10 px-4 py-2 text-sm font-medium text-white bg-brand-600 hover:bg-brand-700 rounded-xl transition-colors whitespace-nowrap"
              >
                Kembali ke Akun
              </Link>
            </div>
          ) : (
            <div className="flex flex-wrap items-center justify-end gap-2.5 pt-2">
              {invite.inviteMode === 'email' && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleDecline()}
                  className="min-h-11 sm:min-h-10 px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 disabled:opacity-60 disabled:cursor-not-allowed rounded-xl transition-colors cursor-pointer"
                >
                  Tolak
                </button>
              )}
              <button
                type="button"
                disabled={busy || Boolean(eligibilityMessage)}
                onClick={() => void handleAccept()}
                className="min-h-11 sm:min-h-10 inline-flex items-center justify-center gap-2 px-4 py-2 text-sm font-medium text-white bg-brand-600 hover:bg-brand-700 disabled:opacity-60 disabled:cursor-not-allowed rounded-xl transition-colors cursor-pointer"
              >
                {busy && <Loader2 className="w-4 h-4 animate-spin" />}
                Terima Undangan
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
