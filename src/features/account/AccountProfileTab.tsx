import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertCircle,
  Check,
  Copy,
  ExternalLink,
  Globe,
  Loader2,
  Lock,
  MessageCircle,
  Pencil,
  QrCode,
  Send,
  Users,
} from 'lucide-react';
import { CustomWatermarkEditor } from '@/src/components/CustomWatermarkEditor';
import { QrCodeModal } from '@/src/components/QrCodeModal';
import type { UserEntitlement } from '@/src/services/billingService';
import type { UserProfile, VisibilityScope } from '@/src/types/user';
import { buildShareUrl } from '@/src/utils/shareUrl';
import {
  buildTelegramUrl,
  buildWhatsappUrl,
  TELEGRAM_MAX_LENGTH,
  USER_NAME_MAX_LENGTH,
  USER_NAME_MIN_LENGTH,
  USERNAME_MAX_LENGTH,
  USERNAME_MIN_LENGTH,
  WHATSAPP_MAX_LENGTH,
} from '@/src/utils/validation';

export interface ProfileFieldErrors {
  name?: string;
  username?: string;
  email?: string;
}

export interface ContactFieldErrors {
  whatsapp?: string;
  telegram?: string;
}

interface AccountProfileTabProps {
  profile: UserProfile;
  nameInput: string;
  accountUsernameInput: string;
  emailInput: string;
  editingProfile: boolean;
  savingProfile: boolean;
  isProfileUnchanged: boolean;
  profileFieldErrors: ProfileFieldErrors;
  profileFeedback: { type: 'error'; message: string } | null;
  onNameInputChange: (val: string) => void;
  onAccountUsernameInputChange: (val: string) => void;
  onEmailInputChange: (val: string) => void;
  onOpenEditProfile: () => void;
  onCancelEditProfile: () => void;
  onSaveProfile: (e: FormEvent) => Promise<void>;
  whatsappInput: string;
  telegramInput: string;
  editingContact: boolean;
  savingContact: boolean;
  contactFieldErrors: ContactFieldErrors;
  contactFeedback: { type: 'error'; message: string } | null;
  onWhatsappInputChange: (val: string) => void;
  onTelegramInputChange: (val: string) => void;
  onOpenEditContact: () => void;
  onCancelEditContact: () => void;
  onSaveContact: (e: FormEvent) => Promise<void>;
  copiedContactKey: string | null;
  onCopyText: (key: string, value: string) => Promise<void>;
  savingVisibilityField: 'contact' | 'otherInfo' | 'all' | null;
  visibilityFeedback: { type: 'error'; message: string } | null;
  onChangeVisibility: (
    field: 'contact' | 'otherInfo',
    scope: VisibilityScope,
  ) => Promise<void>;
  onMakeAllPrivate: () => Promise<void>;
  entitlement: UserEntitlement;
  onEntitlementUpdated: (next: UserEntitlement) => void;
  onOpenCustomWatermarkUpgrade: () => void;
}

export function AccountProfileTab({
  profile,
  nameInput,
  accountUsernameInput,
  emailInput,
  editingProfile,
  savingProfile,
  isProfileUnchanged,
  profileFieldErrors,
  profileFeedback,
  onNameInputChange,
  onAccountUsernameInputChange,
  onEmailInputChange,
  onOpenEditProfile,
  onCancelEditProfile,
  onSaveProfile,
  whatsappInput,
  telegramInput,
  editingContact,
  savingContact,
  contactFieldErrors,
  contactFeedback,
  onWhatsappInputChange,
  onTelegramInputChange,
  onOpenEditContact,
  onCancelEditContact,
  onSaveContact,
  copiedContactKey,
  onCopyText,
  savingVisibilityField,
  visibilityFeedback,
  onChangeVisibility,
  onMakeAllPrivate,
  entitlement,
  onEntitlementUpdated,
  onOpenCustomWatermarkUpgrade,
}: AccountProfileTabProps) {
  const waUrl = profile.whatsapp ? buildWhatsappUrl(profile.whatsapp) : '';
  const tgUrl = profile.telegram ? buildTelegramUrl(profile.telegram) : '';
  const profileShareUrl = buildShareUrl(`/u/${profile.username}`);
  const [profileQrOpen, setProfileQrOpen] = useState(false);

  return (
    <div
      id="account-panel-profil"
      role="tabpanel"
      aria-labelledby="account-tab-profil"
      className="space-y-6 fb-panel-enter"
    >
      {/* Detail Profil */}
      <section className="fb-finance-surface border border-slate-200/80 rounded-3xl p-5 sm:p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Detail Profil
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Informasi identitas yang digunakan pada akun Anda.
            </p>
          </div>
          {!editingProfile && (
            <button
              type="button"
              onClick={onOpenEditProfile}
              className="inline-flex items-center justify-center gap-1.5 px-4 min-h-11 sm:min-h-9 text-xs font-semibold text-slate-700 bg-white hover:bg-slate-50 border border-slate-200 rounded-full transition-colors cursor-pointer whitespace-nowrap shrink-0 self-start sm:self-auto"
            >
              <Pencil className="w-3.5 h-3.5" />
              Ubah Profil
            </button>
          )}
        </div>

        {!editingProfile ? (
          <div className="space-y-4 pt-4 border-t border-slate-100">
            <dl className="grid grid-cols-1 sm:grid-cols-3 gap-5">
              <div className="min-w-0">
                <dt className="text-xs font-medium text-slate-500">
                  Nama Tampilan
                </dt>
                <dd className="mt-1 text-sm font-semibold text-slate-900 truncate">
                  {profile.name}
                </dd>
              </div>
              <div className="min-w-0">
                <dt className="text-xs font-medium text-slate-500">
                  Username
                </dt>
                <dd className="mt-1 text-sm font-mono text-slate-900 truncate">
                  @{profile.username}
                </dd>
              </div>
              <div className="min-w-0">
                <dt className="text-xs font-medium text-slate-500 flex items-center gap-1.5">
                  <span>Email</span>
                  <span className="inline-flex items-center gap-0.5 text-[11px] font-normal text-slate-400">
                    <Lock className="w-3 h-3" />
                    Privat
                  </span>
                </dt>
                <dd
                  className={`mt-1 text-sm truncate ${
                    profile.email ? 'text-slate-900' : 'text-slate-400'
                  }`}
                >
                  {profile.email || 'Belum diisi'}
                </dd>
              </div>
            </dl>

            <div className="pt-4 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-xs font-medium text-slate-500">
                  Tautan Profil
                </p>
                <p className="mt-0.5 text-xs font-mono text-slate-700 truncate">
                  {profileShareUrl}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => void onCopyText('profile-url', profileShareUrl)}
                  aria-label="Salin tautan profil"
                  className="inline-flex items-center justify-center gap-1.5 px-3.5 min-h-11 sm:min-h-9 text-xs font-semibold text-slate-700 bg-white hover:bg-slate-100 border border-slate-200 rounded-full transition-colors cursor-pointer whitespace-nowrap"
                >
                  {copiedContactKey === 'profile-url' ? (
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
                <button
                  type="button"
                  onClick={() => setProfileQrOpen(true)}
                  aria-label="QR Code tautan profil"
                  className="inline-flex items-center justify-center gap-1.5 px-3.5 min-h-11 sm:min-h-9 text-xs font-semibold text-slate-700 bg-white hover:bg-slate-100 border border-slate-200 rounded-full transition-colors cursor-pointer whitespace-nowrap"
                >
                  <QrCode className="w-3.5 h-3.5" />
                  QR Code
                </button>
                <Link
                  to={`/u/${profile.username}`}
                  className="inline-flex items-center justify-center gap-1.5 px-3.5 min-h-11 sm:min-h-9 text-xs font-semibold text-brand-700 bg-brand-50 hover:bg-brand-100 border border-brand-200 rounded-full transition-colors whitespace-nowrap"
                >
                  <span>Lihat Profil</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </Link>
              </div>
            </div>
          </div>
        ) : (
          <form
            noValidate
            onSubmit={(e) => void onSaveProfile(e)}
            className="pt-4 border-t border-slate-100 space-y-4"
          >
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label
                  htmlFor="account-display-name"
                  className="block text-xs font-medium text-slate-700 mb-1.5"
                >
                  Nama Tampilan
                </label>
                <input
                  id="account-display-name"
                  type="text"
                  required
                  minLength={USER_NAME_MIN_LENGTH}
                  maxLength={USER_NAME_MAX_LENGTH}
                  aria-invalid={Boolean(profileFieldErrors.name)}
                  aria-describedby={
                    profileFieldErrors.name ? 'account-display-name-error' : undefined
                  }
                  value={nameInput}
                  onChange={(e) => onNameInputChange(e.target.value)}
                  className={`w-full px-3.5 py-2.5 text-sm text-slate-900 bg-white border rounded-2xl focus:outline-none focus:ring-2 shadow-xs ${
                    profileFieldErrors.name
                      ? 'border-red-300 focus:ring-red-500'
                      : 'border-slate-200 focus:ring-brand-500'
                  }`}
                />
                {profileFieldErrors.name && (
                  <p
                    id="account-display-name-error"
                    className="mt-1 text-xs text-red-600"
                  >
                    {profileFieldErrors.name}
                  </p>
                )}
              </div>

              <div>
                <label
                  htmlFor="account-username"
                  className="block text-xs font-medium text-slate-700 mb-1.5"
                >
                  Username
                </label>
                <div className="relative">
                  <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-sm text-slate-400 select-none">
                    @
                  </span>
                  <input
                    id="account-username"
                    type="text"
                    required
                    minLength={USERNAME_MIN_LENGTH}
                    maxLength={USERNAME_MAX_LENGTH}
                    aria-invalid={Boolean(profileFieldErrors.username)}
                    aria-describedby={
                      profileFieldErrors.username ? 'account-username-error' : undefined
                    }
                    value={accountUsernameInput}
                    onChange={(e) =>
                      onAccountUsernameInputChange(e.target.value.replace(/^@+/, ''))
                    }
                    className={`w-full pl-8 pr-3.5 py-2.5 text-sm font-mono text-slate-900 bg-white border rounded-2xl focus:outline-none focus:ring-2 shadow-xs ${
                      profileFieldErrors.username
                        ? 'border-red-300 focus:ring-red-500'
                        : 'border-slate-200 focus:ring-brand-500'
                    }`}
                  />
                </div>
                {profileFieldErrors.username && (
                  <p
                    id="account-username-error"
                    className="mt-1 text-xs text-red-600"
                  >
                    {profileFieldErrors.username}
                  </p>
                )}
              </div>

              <div>
                <label
                  htmlFor="account-email"
                  className="block text-xs font-medium text-slate-700 mb-1.5"
                >
                  Email (Privat · opsional)
                </label>
                <input
                  id="account-email"
                  type="email"
                  aria-invalid={Boolean(profileFieldErrors.email)}
                  aria-describedby={
                    profileFieldErrors.email ? 'account-email-error' : undefined
                  }
                  value={emailInput}
                  onChange={(e) => onEmailInputChange(e.target.value)}
                  placeholder="nama@email.com"
                  className={`w-full px-3.5 py-2.5 text-sm text-slate-900 bg-white border rounded-2xl focus:outline-none focus:ring-2 shadow-xs ${
                    profileFieldErrors.email
                      ? 'border-red-300 focus:ring-red-500'
                      : 'border-slate-200 focus:ring-brand-500'
                  }`}
                />
                {profileFieldErrors.email && (
                  <p
                    id="account-email-error"
                    className="mt-1 text-xs text-red-600"
                  >
                    {profileFieldErrors.email}
                  </p>
                )}
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2">
              <button
                type="button"
                disabled={savingProfile}
                onClick={onCancelEditProfile}
                className="px-4 min-h-11 sm:min-h-10 text-sm font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-full transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={savingProfile || isProfileUnchanged}
                className="inline-flex items-center justify-center gap-2 px-5 min-h-11 sm:min-h-10 text-sm font-semibold text-white bg-brand-600 hover:bg-brand-700 disabled:opacity-50 disabled:cursor-not-allowed rounded-full shadow-xs transition-all active:scale-[0.98] cursor-pointer whitespace-nowrap"
              >
                {savingProfile && <Loader2 className="w-4 h-4 animate-spin" />}
                Simpan Profil
              </button>
            </div>
          </form>
        )}

        {profileFeedback && (
          <div
            role="alert"
            className="flex items-start gap-2.5 p-3.5 rounded-2xl border text-sm bg-red-50 border-red-200 text-red-700"
          >
            <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
            <span>{profileFeedback.message}</span>
          </div>
        )}
      </section>

      {/* Informasi Kontak: WhatsApp & Telegram */}
      <section className="fb-finance-surface border border-slate-200/80 rounded-3xl p-5 sm:p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="text-base font-semibold text-slate-900">
                Informasi Kontak
              </h2>
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 text-xs font-medium text-slate-600 bg-slate-100 border border-slate-200 rounded-full">
                {profile.contactVisibility === 'private' ? (
                  <>
                    <Lock className="w-3 h-3" />
                    Privat
                  </>
                ) : profile.contactVisibility === 'public' ? (
                  <>
                    <Globe className="w-3 h-3" />
                    Publik
                  </>
                ) : (
                  <>
                    <Users className="w-3 h-3" />
                    Tim Terhubung
                  </>
                )}
              </span>
            </div>
            <p className="mt-0.5 text-xs text-slate-500">
              Tambahkan nomor WhatsApp dan username Telegram untuk memudahkan komunikasi dengan tim atau klien.
            </p>
          </div>
          {!editingContact && (
            <button
              type="button"
              onClick={onOpenEditContact}
              className="inline-flex items-center justify-center gap-1.5 px-4 min-h-11 sm:min-h-9 text-xs font-semibold text-slate-700 bg-white hover:bg-slate-50 border border-slate-200 rounded-full transition-colors cursor-pointer whitespace-nowrap shrink-0 self-start sm:self-auto"
            >
              <Pencil className="w-3.5 h-3.5" />
              Ubah Kontak
            </button>
          )}
        </div>

        {!editingContact ? (
          <dl className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-4 border-t border-slate-100">
            <div className="p-4 bg-slate-50/70 border border-slate-200/80 rounded-2xl flex items-center justify-between gap-3 min-w-0">
              <div className="min-w-0">
                <dt className="text-xs font-medium text-slate-500 flex items-center gap-1.5">
                  <MessageCircle className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                  WhatsApp
                </dt>
                <dd className="mt-1 text-sm font-semibold truncate">
                  {profile.whatsapp ? (
                    waUrl ? (
                      <a
                        href={waUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-brand-700 hover:underline"
                      >
                        <span>{profile.whatsapp}</span>
                        <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                      </a>
                    ) : (
                      <span className="text-slate-900">{profile.whatsapp}</span>
                    )
                  ) : (
                    <span className="font-normal text-slate-400">Belum diisi</span>
                  )}
                </dd>
              </div>
              {profile.whatsapp && (
                <button
                  type="button"
                  onClick={() => void onCopyText('my-wa', profile.whatsapp)}
                  aria-label="Salin nomor WhatsApp"
                  title="Salin nomor WhatsApp"
                  className="inline-flex items-center justify-center min-w-11 min-h-11 sm:min-w-9 sm:min-h-9 text-slate-500 hover:text-slate-900 hover:bg-white rounded-full border border-transparent hover:border-slate-200 transition-colors cursor-pointer shrink-0"
                >
                  {copiedContactKey === 'my-wa' ? (
                    <Check className="w-4 h-4 text-emerald-600" />
                  ) : (
                    <Copy className="w-4 h-4" />
                  )}
                </button>
              )}
            </div>

            <div className="p-4 bg-slate-50/70 border border-slate-200/80 rounded-2xl flex items-center justify-between gap-3 min-w-0">
              <div className="min-w-0">
                <dt className="text-xs font-medium text-slate-500 flex items-center gap-1.5">
                  <Send className="w-3.5 h-3.5 text-sky-600 shrink-0" />
                  Telegram
                </dt>
                <dd className="mt-1 text-sm font-semibold truncate">
                  {profile.telegram ? (
                    tgUrl ? (
                      <a
                        href={tgUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-brand-700 hover:underline"
                      >
                        <span>@{profile.telegram}</span>
                        <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                      </a>
                    ) : (
                      <span className="text-slate-900">@{profile.telegram}</span>
                    )
                  ) : (
                    <span className="font-normal text-slate-400">Belum diisi</span>
                  )}
                </dd>
              </div>
              {profile.telegram && (
                <button
                  type="button"
                  onClick={() => void onCopyText('my-tg', `@${profile.telegram}`)}
                  aria-label="Salin username Telegram"
                  title="Salin username Telegram"
                  className="inline-flex items-center justify-center min-w-11 min-h-11 sm:min-w-9 sm:min-h-9 text-slate-500 hover:text-slate-900 hover:bg-white rounded-full border border-transparent hover:border-slate-200 transition-colors cursor-pointer shrink-0"
                >
                  {copiedContactKey === 'my-tg' ? (
                    <Check className="w-4 h-4 text-emerald-600" />
                  ) : (
                    <Copy className="w-4 h-4" />
                  )}
                </button>
              )}
            </div>
          </dl>
        ) : (
          <form
            noValidate
            onSubmit={(e) => void onSaveContact(e)}
            className="pt-4 border-t border-slate-100 space-y-4"
          >
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label
                  htmlFor="account-whatsapp"
                  className="block text-xs font-medium text-slate-700 mb-1.5"
                >
                  WhatsApp (opsional)
                </label>
                <input
                  id="account-whatsapp"
                  type="text"
                  maxLength={WHATSAPP_MAX_LENGTH}
                  aria-invalid={Boolean(contactFieldErrors.whatsapp)}
                  aria-describedby={
                    contactFieldErrors.whatsapp ? 'account-whatsapp-error' : undefined
                  }
                  value={whatsappInput}
                  onChange={(e) => onWhatsappInputChange(e.target.value)}
                  placeholder="081234567890 atau +6281234567890"
                  className={`w-full px-3.5 py-2.5 text-sm text-slate-900 bg-white border rounded-2xl focus:outline-none focus:ring-2 shadow-xs ${
                    contactFieldErrors.whatsapp
                      ? 'border-red-300 focus:ring-red-500'
                      : 'border-slate-200 focus:ring-brand-500'
                  }`}
                />
                {contactFieldErrors.whatsapp && (
                  <p
                    id="account-whatsapp-error"
                    className="mt-1 text-xs text-red-600"
                  >
                    {contactFieldErrors.whatsapp}
                  </p>
                )}
              </div>

              <div>
                <label
                  htmlFor="account-telegram"
                  className="block text-xs font-medium text-slate-700 mb-1.5"
                >
                  Telegram (opsional)
                </label>
                <div className="relative">
                  <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-sm text-slate-400 select-none">
                    @
                  </span>
                  <input
                    id="account-telegram"
                    type="text"
                    maxLength={TELEGRAM_MAX_LENGTH}
                    aria-invalid={Boolean(contactFieldErrors.telegram)}
                    aria-describedby={
                      contactFieldErrors.telegram ? 'account-telegram-error' : undefined
                    }
                    value={telegramInput}
                    onChange={(e) =>
                      onTelegramInputChange(e.target.value.replace(/^@+/, ''))
                    }
                    placeholder="username_telegram"
                    className={`w-full pl-8 pr-3.5 py-2.5 text-sm font-mono text-slate-900 bg-white border rounded-2xl focus:outline-none focus:ring-2 shadow-xs ${
                      contactFieldErrors.telegram
                        ? 'border-red-300 focus:ring-red-500'
                        : 'border-slate-200 focus:ring-brand-500'
                    }`}
                  />
                </div>
                {contactFieldErrors.telegram && (
                  <p
                    id="account-telegram-error"
                    className="mt-1 text-xs text-red-600"
                  >
                    {contactFieldErrors.telegram}
                  </p>
                )}
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2">
              <button
                type="button"
                disabled={savingContact}
                onClick={onCancelEditContact}
                className="px-4 min-h-11 sm:min-h-10 text-sm font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-full transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={savingContact}
                className="inline-flex items-center justify-center gap-2 px-5 min-h-11 sm:min-h-10 text-sm font-semibold text-white bg-brand-600 hover:bg-brand-700 disabled:opacity-50 disabled:cursor-not-allowed rounded-full shadow-xs transition-all active:scale-[0.98] cursor-pointer whitespace-nowrap"
              >
                {savingContact && <Loader2 className="w-4 h-4 animate-spin" />}
                Simpan Kontak
              </button>
            </div>
          </form>
        )}

        {contactFeedback && (
          <div
            role="alert"
            className="flex items-start gap-2.5 p-3.5 rounded-2xl border text-sm bg-red-50 border-red-200 text-red-700"
          >
            <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
            <span>{contactFeedback.message}</span>
          </div>
        )}
      </section>

      {/* Privasi & Visibilitas Informasi */}
      <section className="fb-finance-surface border border-slate-200/80 rounded-3xl p-5 sm:p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Privasi &amp; Visibilitas Informasi
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Atur siapa yang dapat melihat info kontak dan profil Anda.
            </p>
          </div>
          {((profile.contactVisibility ?? 'team') !== 'private' ||
            (profile.otherInfoVisibility ?? 'team') !== 'private') && (
            <button
              type="button"
              disabled={savingVisibilityField !== null}
              onClick={() => void onMakeAllPrivate()}
              className="inline-flex items-center justify-center gap-1.5 px-4 min-h-11 sm:min-h-9 text-xs font-semibold text-slate-700 bg-white hover:bg-slate-50 border border-slate-200 rounded-full transition-colors cursor-pointer whitespace-nowrap shrink-0 self-start sm:self-auto disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {savingVisibilityField === 'all' ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Lock className="w-3.5 h-3.5" />
              )}
              Privatkan Semua
            </button>
          )}
        </div>

        {visibilityFeedback && (
          <div
            role="alert"
            className="flex items-start gap-2.5 p-3.5 rounded-2xl border text-sm bg-red-50 border-red-200 text-red-700"
          >
            <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
            <span>{visibilityFeedback.message}</span>
          </div>
        )}

        <div className="divide-y divide-slate-100 border border-slate-200 rounded-2xl overflow-hidden">
          {(
            [
              {
                field: 'contact' as const,
                title: 'Info Kontak (WhatsApp & Telegram)',
                ariaLabel: 'Visibilitas info kontak',
                value: profile.contactVisibility ?? 'team',
                descriptions: {
                  private: 'Hanya dapat dilihat oleh Anda sendiri.',
                  team: 'Hanya dapat dilihat oleh pengguna atau tim yang terhubung.',
                  public: 'Dapat dilihat oleh siapa pun melalui tautan profil.',
                },
              },
              {
                field: 'otherInfo' as const,
                title: 'Info Lainnya (Tanggal Bergabung & Media Sosial)',
                ariaLabel: 'Visibilitas info lainnya',
                value: profile.otherInfoVisibility ?? 'team',
                descriptions: {
                  private:
                    'Hanya dapat dilihat oleh Anda sendiri. Jika semua privat, profil publik ikut dikunci.',
                  team: 'Hanya dapat dilihat oleh pengguna atau tim yang terhubung.',
                  public: 'Dapat dilihat oleh siapa pun melalui tautan profil.',
                },
              },
            ] as const
          ).map((item) => {
            const isBusy =
              savingVisibilityField === item.field ||
              savingVisibilityField === 'all';
            return (
              <div
                key={item.field}
                className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white"
              >
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-slate-900">
                    {item.title}
                  </p>
                  <p className="text-xs text-slate-500">
                    {item.descriptions[item.value]}
                  </p>
                </div>

                <div
                  role="group"
                  aria-label={item.ariaLabel}
                  className="grid grid-cols-3 sm:inline-flex items-center p-1 bg-slate-100 border border-slate-200 rounded-full shrink-0 w-full sm:w-auto"
                >
                  <button
                    type="button"
                    disabled={isBusy}
                    aria-pressed={item.value === 'private'}
                    onClick={() =>
                      void onChangeVisibility(item.field, 'private')
                    }
                    className={`inline-flex items-center justify-center gap-1.5 px-3 min-h-10 sm:min-h-8 text-xs font-medium rounded-full transition-colors cursor-pointer whitespace-nowrap disabled:opacity-50 disabled:cursor-not-allowed ${
                      item.value === 'private'
                        ? 'bg-white text-slate-900 shadow-xs font-semibold'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <Lock className="w-3.5 h-3.5" />
                    Privat
                  </button>
                  <button
                    type="button"
                    disabled={isBusy}
                    aria-pressed={item.value === 'team'}
                    onClick={() => void onChangeVisibility(item.field, 'team')}
                    className={`inline-flex items-center justify-center gap-1.5 px-3 min-h-10 sm:min-h-8 text-xs font-medium rounded-full transition-colors cursor-pointer whitespace-nowrap disabled:opacity-50 disabled:cursor-not-allowed ${
                      item.value === 'team'
                        ? 'bg-white text-slate-900 shadow-xs font-semibold'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <Users className="w-3.5 h-3.5" />
                    Tim
                  </button>
                  <button
                    type="button"
                    disabled={isBusy}
                    aria-pressed={item.value === 'public'}
                    onClick={() =>
                      void onChangeVisibility(item.field, 'public')
                    }
                    className={`inline-flex items-center justify-center gap-1.5 px-3 min-h-10 sm:min-h-8 text-xs font-medium rounded-full transition-colors cursor-pointer whitespace-nowrap disabled:opacity-50 disabled:cursor-not-allowed ${
                      item.value === 'public'
                        ? 'bg-white text-brand-700 shadow-xs font-semibold'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <Globe className="w-3.5 h-3.5" />
                    Publik
                  </button>
                </div>
              </div>
            );
          })}

          <div className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-slate-50/50">
            <div className="min-w-0">
              <p className="text-sm font-semibold text-slate-900">
                Email &amp; Akun Gmail
              </p>
              <p className="text-xs text-slate-500">
                Selalu disembunyikan dan tidak dapat dilihat oleh siapa pun.
              </p>
            </div>
            <span className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-200 rounded-full shrink-0 self-start sm:self-center">
              <Lock className="w-3.5 h-3.5 text-slate-500" />
              Privat
            </span>
          </div>
        </div>
      </section>

      {/* Watermark & Logo PDF */}
      <section className="fb-finance-surface border border-slate-200/80 rounded-3xl p-5 sm:p-6 space-y-4">
        <div>
          <h2 className="text-base font-semibold text-slate-900">
            Watermark &amp; Logo PDF
          </h2>
          <p className="mt-0.5 text-xs text-slate-500">
            Tambahkan logo dan teks watermark Anda sendiri pada hasil ekspor PDF rekap dan pembayaran.
          </p>
        </div>

        <CustomWatermarkEditor
          allowCustomPdfWatermark={entitlement.limits.allowCustomPdfWatermark}
          config={entitlement.pdfWatermarkConfig}
          onSaved={onEntitlementUpdated}
          onRequestUpgrade={onOpenCustomWatermarkUpgrade}
        />
      </section>

      <QrCodeModal
        target={
          profileQrOpen
            ? {
                url: profileShareUrl,
                title: profile.name,
                category: 'Profil Publik Forbuz',
                subtitle: `@${profile.username}`,
                fileName: `profil-${profile.username}`,
              }
            : null
        }
        onClose={() => setProfileQrOpen(false)}
      />
    </div>
  );
}
