import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  AlertCircle,
  ArrowLeft,
  Check,
  Copy,
  CreditCard,
  ExternalLink,
  Globe,
  Loader2,
  Lock,
  MessageCircle,
  Send,
  Share2,
  ShieldCheck,
  Users,
} from 'lucide-react';
import { AccountRoleBadge } from '@/src/components/AccountRoleBadge';
import { UserAvatar } from '@/src/components/UserAvatar';
import { useAuth } from '@/src/features/auth/AuthContext';
import { getPublicUserProfileByUsername } from '@/src/services/userService';
import { formatFollowersCount } from '@/src/types/socialMedia';
import {
  maskAccountHolder,
  type PublicUserProfile,
  type VisibilityScope,
} from '@/src/types/user';
import { formatIndonesianDate } from '@/src/utils/date';
import { buildTelegramUrl, buildWhatsappUrl } from '@/src/utils/validation';

function isSafeHttpUrl(url: string): boolean {
  return /^https?:\/\//i.test(url.trim());
}

function renderVisibilityBadge(scope: VisibilityScope) {
  if (scope === 'private') {
    return (
      <>
        <Lock className="w-3 h-3" />
        Privat
      </>
    );
  }
  if (scope === 'public') {
    return (
      <>
        <Globe className="w-3 h-3" />
        Publik
      </>
    );
  }
  return (
    <>
      <Users className="w-3 h-3" />
      Tim Terhubung
    </>
  );
}

export function PublicProfilePage() {
  const { username } = useParams<{ username: string }>();
  const { profile: currentUser } = useAuth();

  const [loading, setLoading] = useState(true);
  const [target, setTarget] = useState<PublicUserProfile | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const viewerUid = currentUser?.uid ?? null;

  useEffect(() => {
    if (!username) {
      setLoading(false);
      setTarget(null);
      return;
    }

    let active = true;
    setLoading(true);
    setError(null);
    void getPublicUserProfileByUsername(username)
      .then((res) => {
        if (!active) return;
        setTarget(res);
        setLoading(false);
      })
      .catch((err) => {
        if (!active) return;
        setTarget(null);
        setError(
          err instanceof Error ? err.message : 'Gagal memuat profil pengguna.',
        );
        setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [username, viewerUid]);

  const handleCopy = async (key: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey(null), 2000);
    } catch {
      // Clipboard blocked silently
    }
  };

  if (loading) {
    return (
      <div className="max-w-3xl mx-auto py-16 flex flex-col items-center justify-center gap-3">
        <Loader2 className="w-6 h-6 text-brand-600 animate-spin" />
        <p className="text-sm text-slate-600">Memuat profil pengguna...</p>
      </div>
    );
  }

  if (!target) {
    return (
      <div className="max-w-lg mx-auto py-10">
        <div className="bg-white border border-slate-200 rounded-2xl p-8 text-center space-y-4 shadow-xs">
          <div className="w-11 h-11 rounded-full bg-slate-100 text-slate-500 flex items-center justify-center mx-auto">
            <AlertCircle className="w-5 h-5" />
          </div>
          <div className="space-y-1">
            <h1 className="text-lg font-bold text-slate-900">
              {error ? 'Gagal Memuat Profil' : 'Profil Tidak Ditemukan'}
            </h1>
            <p className="text-sm text-slate-600">
              {error ??
                'Pengguna dengan username tersebut tidak ditemukan atau tautan sudah berubah.'}
            </p>
          </div>
          <Link
            to={currentUser ? '/account' : '/'}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-white bg-brand-600 hover:bg-brand-700 rounded-xl transition-colors"
          >
            <ArrowLeft className="w-4 h-4" />
            {currentUser ? 'Kembali ke Akun' : 'Ke Beranda'}
          </Link>
        </div>
      </div>
    );
  }

  if (target.isPrivateProfile && target.viewerRelation !== 'self') {
    return (
      <div className="max-w-lg mx-auto py-10">
        <div className="bg-white border border-slate-200 rounded-2xl p-8 text-center space-y-4 shadow-xs">
          <div className="w-11 h-11 rounded-full bg-slate-100 text-slate-500 flex items-center justify-center mx-auto">
            <Lock className="w-5 h-5" />
          </div>
          <div className="space-y-1">
            <h1 className="text-lg font-bold text-slate-900">
              Profil Bersifat Privat
            </h1>
            <p className="text-sm text-slate-600">
              @{target.username} membatasi akses ke seluruh informasi profilnya.
            </p>
          </div>
          <Link
            to={currentUser ? '/account' : '/'}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-white bg-brand-600 hover:bg-brand-700 rounded-xl transition-colors"
          >
            <ArrowLeft className="w-4 h-4" />
            {currentUser ? 'Kembali ke Akun' : 'Ke Beranda'}
          </Link>
        </div>
      </div>
    );
  }

  const waUrl = target.contact?.whatsapp
    ? buildWhatsappUrl(target.contact.whatsapp)
    : '';
  const tgUrl = target.contact?.telegram
    ? buildTelegramUrl(target.contact.telegram)
    : '';

  const relationMeta =
    target.viewerRelation === 'self'
      ? {
          label: 'Profil Anda',
          tone: 'bg-brand-50 text-brand-700 border-brand-200',
        }
      : target.viewerRelation === 'team'
        ? {
            label: 'Tim Terhubung',
            tone: 'bg-emerald-50 text-emerald-700 border-emerald-200',
          }
        : {
            label: 'Tampilan Publik',
            tone: 'bg-slate-100 text-slate-700 border-slate-200',
          };

  return (
    <div className="max-w-3xl mx-auto space-y-5">
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <Link
          to={currentUser ? '/account' : '/'}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 transition-colors"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          {currentUser ? 'Kembali ke Akun' : 'Ke Beranda'}
        </Link>

        {target.viewerRelation === 'self' && (
          <Link
            to="/account"
            className="text-xs font-semibold text-brand-700 hover:text-brand-800"
          >
            Atur Visibilitas di Menu Akun
          </Link>
        )}
      </div>

      {/* Identity Header */}
      <section className="bg-white border border-slate-200/80 rounded-2xl p-6 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-4 min-w-0">
          <UserAvatar name={target.name} photoURL={target.photoURL} size="lg" />
          <div className="min-w-0 space-y-1">
            <div className="flex items-center gap-2 flex-wrap">
              <h1 className="text-xl font-bold tracking-tight text-slate-900 truncate">
                {target.name}
              </h1>
              <AccountRoleBadge accountType={target.accountType} />
            </div>
            <p className="text-sm font-mono text-slate-600 truncate">
              @{target.username}
            </p>
          </div>
        </div>

        <span
          className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium border rounded-lg self-start sm:self-center shrink-0 ${relationMeta.tone}`}
        >
          {target.viewerRelation === 'team' || target.viewerRelation === 'self' ? (
            <Users className="w-3.5 h-3.5" />
          ) : (
            <Globe className="w-3.5 h-3.5" />
          )}
          {relationMeta.label}
        </span>
      </section>

      {/* Contact Information */}
      <section className="bg-white border border-slate-200/80 rounded-2xl p-6 shadow-xs space-y-4">
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <h2 className="text-base font-semibold text-slate-900">
            Informasi Kontak
          </h2>
          <span className="inline-flex items-center gap-1 px-2 py-0.5 text-xs font-medium text-slate-600 bg-slate-100 border border-slate-200 rounded-lg">
            {renderVisibilityBadge(target.contactVisibility)}
          </span>
        </div>

        {target.contact === null ? (
          <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl flex items-start gap-2.5 text-xs text-slate-600">
            <Lock className="w-4 h-4 text-slate-400 shrink-0 mt-0.5" />
            <span>
              {target.contactVisibility === 'private'
                ? 'Informasi kontak (WhatsApp & Telegram) bersifat privat.'
                : 'Informasi kontak (WhatsApp & Telegram) hanya dapat dilihat oleh pengguna atau tim yang terhubung.'}
            </span>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-xl flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-xs font-medium text-slate-500 flex items-center gap-1.5">
                  <MessageCircle className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                  WhatsApp
                </p>
                {target.contact.whatsapp ? (
                  waUrl ? (
                    <a
                      href={waUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="mt-1 inline-flex items-center gap-1 text-sm font-semibold text-brand-700 hover:underline break-all"
                    >
                      <span>{target.contact.whatsapp}</span>
                      <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                    </a>
                  ) : (
                    <p className="mt-1 text-sm font-semibold text-slate-900 break-all">
                      {target.contact.whatsapp}
                    </p>
                  )
                ) : (
                  <p className="mt-1 text-sm text-slate-400">Belum diisi</p>
                )}
              </div>
              {target.contact.whatsapp && (
                <button
                  type="button"
                  onClick={() => void handleCopy('wa', target.contact!.whatsapp)}
                  aria-label="Salin nomor WhatsApp"
                  className="min-w-11 min-h-11 sm:min-w-9 sm:min-h-9 inline-flex items-center justify-center text-slate-500 hover:text-slate-900 hover:bg-white rounded-xl border border-transparent hover:border-slate-200 transition-colors cursor-pointer shrink-0"
                  title="Salin WhatsApp"
                >
                  {copiedKey === 'wa' ? (
                    <Check className="w-4 h-4 text-emerald-600" />
                  ) : (
                    <Copy className="w-4 h-4" />
                  )}
                </button>
              )}
            </div>

            <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-xl flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-xs font-medium text-slate-500 flex items-center gap-1.5">
                  <Send className="w-3.5 h-3.5 text-sky-600 shrink-0" />
                  Telegram
                </p>
                {target.contact.telegram ? (
                  tgUrl ? (
                    <a
                      href={tgUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="mt-1 inline-flex items-center gap-1 text-sm font-semibold text-brand-700 hover:underline break-all"
                    >
                      <span>@{target.contact.telegram}</span>
                      <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                    </a>
                  ) : (
                    <p className="mt-1 text-sm font-semibold text-slate-900 break-all">
                      @{target.contact.telegram}
                    </p>
                  )
                ) : (
                  <p className="mt-1 text-sm text-slate-400">Belum diisi</p>
                )}
              </div>
              {target.contact.telegram && (
                <button
                  type="button"
                  onClick={() =>
                    void handleCopy('tg', `@${target.contact!.telegram}`)
                  }
                  aria-label="Salin username Telegram"
                  className="min-w-11 min-h-11 sm:min-w-9 sm:min-h-9 inline-flex items-center justify-center text-slate-500 hover:text-slate-900 hover:bg-white rounded-xl border border-transparent hover:border-slate-200 transition-colors cursor-pointer shrink-0"
                  title="Salin Telegram"
                >
                  {copiedKey === 'tg' ? (
                    <Check className="w-4 h-4 text-emerald-600" />
                  ) : (
                    <Copy className="w-4 h-4" />
                  )}
                </button>
              )}
            </div>
          </div>
        )}
      </section>

      {/* Payment Information */}
      <section className="bg-white border border-slate-200/80 rounded-2xl p-6 shadow-xs space-y-4">
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <h2 className="text-base font-semibold text-slate-900">
            Informasi Pembayaran
          </h2>
          <span className="inline-flex items-center gap-1 px-2 py-0.5 text-xs font-medium text-slate-600 bg-slate-100 border border-slate-200 rounded-lg">
            {renderVisibilityBadge(target.paymentVisibility)}
          </span>
        </div>

        {target.payment ? (
          <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl flex items-start justify-between gap-3">
            <div className="min-w-0 space-y-0.5">
              <div className="flex items-center gap-1.5 text-sm font-semibold text-slate-900">
                <CreditCard className="w-4 h-4 text-brand-600 shrink-0" />
                <span>{target.payment.providerName}</span>
              </div>
              <p className="text-sm font-mono tabular-nums text-slate-800">
                {target.payment.accountNumber}
              </p>
              <p className="text-xs text-slate-500 truncate">
                a.n. {maskAccountHolder(target.payment.accountHolder)}
              </p>
            </div>
            <button
              type="button"
              onClick={() =>
                void handleCopy('payment', target.payment!.accountNumber)
              }
              aria-label="Salin nomor rekening atau pembayaran"
              className="min-h-10 sm:min-h-9 inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-brand-700 bg-white hover:bg-brand-50 border border-slate-200 rounded-xl transition-colors cursor-pointer shrink-0"
            >
              {copiedKey === 'payment' ? (
                <>
                  <Check className="w-3.5 h-3.5 text-emerald-600" />
                  Tersalin
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" />
                  Salin
                </>
              )}
            </button>
          </div>
        ) : target.paymentVisibility === 'private' &&
          target.viewerRelation !== 'self' ? (
          <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl flex items-start gap-2.5 text-xs text-slate-600">
            <Lock className="w-4 h-4 text-slate-400 shrink-0 mt-0.5" />
            <span>Informasi pembayaran bersifat privat.</span>
          </div>
        ) : target.viewerRelation === 'public' &&
          target.paymentVisibility === 'team' ? (
          <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl flex items-start gap-2.5 text-xs text-slate-600">
            <Lock className="w-4 h-4 text-slate-400 shrink-0 mt-0.5" />
            <span>
              Informasi pembayaran hanya dapat dilihat oleh pengguna atau tim yang terhubung.
            </span>
          </div>
        ) : (
          <p className="p-4 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-500">
            Pengguna ini belum mengisi informasi pembayaran.
          </p>
        )}
      </section>

      {/* Other Information */}
      <section className="bg-white border border-slate-200/80 rounded-2xl p-6 shadow-xs space-y-4">
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <h2 className="text-base font-semibold text-slate-900">
            Info Lainnya
          </h2>
          <span className="inline-flex items-center gap-1 px-2 py-0.5 text-xs font-medium text-slate-600 bg-slate-100 border border-slate-200 rounded-lg">
            {renderVisibilityBadge(target.otherInfoVisibility)}
          </span>
        </div>

        {target.otherInfo === null ? (
          <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl flex items-start gap-2.5 text-xs text-slate-600">
            <Lock className="w-4 h-4 text-slate-400 shrink-0 mt-0.5" />
            <span>
              {target.otherInfoVisibility === 'private'
                ? 'Info lainnya (tanggal bergabung & media sosial) bersifat privat.'
                : 'Info lainnya (tanggal bergabung & media sosial) hanya dapat dilihat oleh pengguna atau tim yang terhubung.'}
            </span>
          </div>
        ) : (
          <div className="space-y-4">
            <dl className="divide-y divide-slate-100 border border-slate-200 rounded-xl text-xs">
              <div className="px-4 py-3 flex items-center justify-between gap-3">
                <dt className="text-slate-500">Bergabung Sejak</dt>
                <dd className="font-medium text-slate-900 tabular-nums">
                  {formatIndonesianDate(target.otherInfo.createdAt)}
                </dd>
              </div>
              <div className="px-4 py-3 flex items-center justify-between gap-3">
                <dt className="text-slate-500">Username</dt>
                <dd className="font-mono font-medium text-slate-900">
                  @{target.username}
                </dd>
              </div>
            </dl>

            <div className="space-y-2">
              <p className="text-xs font-medium text-slate-500 flex items-center gap-1.5">
                <Share2 className="w-3.5 h-3.5" />
                Akun Media Sosial
              </p>
              {target.otherInfo.socialAccounts.length === 0 ? (
                <p className="text-xs text-slate-500">
                  Belum ada akun media sosial yang ditambahkan.
                </p>
              ) : (
                <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl overflow-hidden">
                  {target.otherInfo.socialAccounts.map((acc) => (
                    <div
                      key={acc.id}
                      className="px-4 py-2.5 flex items-center justify-between gap-3 text-xs bg-white"
                    >
                      <div className="min-w-0">
                        <span className="font-semibold text-slate-900">
                          {acc.platform}
                        </span>
                        <span className="text-slate-500"> · @{acc.username}</span>
                        {acc.followersCount !== null &&
                          acc.followersCount !== undefined && (
                            <span className="text-slate-500 font-mono tabular-nums">
                              {' '}
                              · {formatFollowersCount(acc.followersCount)} followers
                            </span>
                          )}
                      </div>
                      {acc.accountUrl && isSafeHttpUrl(acc.accountUrl) && (
                        <a
                          href={acc.accountUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-brand-600 hover:underline shrink-0"
                        >
                          <span>Buka</span>
                          <ExternalLink className="w-3 h-3" />
                        </a>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </section>

      {/* Strict Privacy Footer */}
      <div className="p-4 bg-slate-50 border border-slate-200 rounded-2xl flex items-start gap-2.5 text-xs text-slate-600">
        <ShieldCheck className="w-4 h-4 text-slate-500 shrink-0 mt-0.5" />
        <span>
          <strong>Privasi Terjaga:</strong> Alamat email dan akun Gmail bersifat privat dan tidak dapat dilihat oleh siapa pun.
        </span>
      </div>
    </div>
  );
}
