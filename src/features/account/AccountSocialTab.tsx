import type { FormEvent, RefObject } from 'react';
import {
  AlertCircle,
  Loader2,
  Pencil,
  Plus,
  RefreshCw,
  Share2,
  Trash2,
} from 'lucide-react';
import {
  SOCIAL_URL_MAX_LENGTH,
  SOCIAL_USERNAME_MAX_LENGTH,
} from '@/src/services/socialMediaService';
import {
  buildSocialAccountUrl,
  formatFollowersCount,
  SOCIAL_PLATFORMS,
  type SocialAccount,
  type SocialPlatform,
} from '@/src/types/socialMedia';

export interface SocialFieldErrors {
  username?: string;
  followers?: string;
}

interface AccountSocialTabProps {
  socialSectionRef: RefObject<HTMLElement | null>;
  socialAccounts: SocialAccount[];
  socialLoading: boolean;
  socialLoadError: string | null;
  onRetrySocialLoad: () => void;
  socialFormMode: 'closed' | 'add' | 'edit';
  activeSocialPlatform: SocialPlatform | null;
  usernameInput: string;
  urlInput: string;
  followersInput: string;
  savingSocial: boolean;
  socialFieldErrors: SocialFieldErrors;
  socialFeedback: { type: 'error'; message: string } | null;
  onOpenAddSocialForm: (platform: SocialPlatform) => void;
  onOpenEditSocialForm: (acc: SocialAccount) => void;
  onCloseSocialForm: () => void;
  onSocialUsernameChange: (val: string) => void;
  onUrlInputChange: (val: string) => void;
  onFollowersInputChange: (val: string) => void;
  onSaveSocial: (e: FormEvent) => Promise<void>;
  onDeleteSocialAccount: (accId: string) => Promise<void>;
}

export function AccountSocialTab({
  socialSectionRef,
  socialAccounts,
  socialLoading,
  socialLoadError,
  onRetrySocialLoad,
  socialFormMode,
  activeSocialPlatform,
  usernameInput,
  urlInput,
  followersInput,
  savingSocial,
  socialFieldErrors,
  socialFeedback,
  onOpenAddSocialForm,
  onOpenEditSocialForm,
  onCloseSocialForm,
  onSocialUsernameChange,
  onUrlInputChange,
  onFollowersInputChange,
  onSaveSocial,
  onDeleteSocialAccount,
}: AccountSocialTabProps) {
  return (
    <div
      id="account-panel-sosial"
      role="tabpanel"
      aria-labelledby="account-tab-sosial"
      className="space-y-6 fb-panel-enter"
    >
      <section
        id="sosial"
        ref={socialSectionRef}
        className="fb-finance-surface border border-slate-200/80 rounded-3xl overflow-hidden scroll-mt-6"
      >
        <div className="px-5 sm:px-6 py-5 border-b border-slate-100 flex items-start gap-3">
          <div className="w-10 h-10 rounded-2xl bg-brand-50 border border-brand-100 text-brand-600 flex items-center justify-center shrink-0">
            <Share2 className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Akun Media Sosial
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Simpan akun berdasarkan platform agar cepat dipilih saat mengisi formulir.
            </p>
          </div>
        </div>

        {socialLoadError && (
          <div className="px-5 sm:px-6 pt-4">
            <div
              role="alert"
              className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3.5 rounded-2xl border text-xs bg-red-50 border-red-200 text-red-700"
            >
              <div className="flex items-start gap-2.5">
                <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
                <span>{socialLoadError}</span>
              </div>
              <button
                type="button"
                onClick={onRetrySocialLoad}
                className="inline-flex items-center justify-center gap-1.5 px-3.5 min-h-9 text-xs font-semibold text-red-700 bg-white hover:bg-red-100/70 border border-red-200 rounded-full cursor-pointer shrink-0 self-start sm:self-auto"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                Coba Lagi
              </button>
            </div>
          </div>
        )}

        {socialFeedback && (
          <div className="px-5 sm:px-6 pt-4">
            <div
              role="alert"
              className="flex items-start gap-2.5 p-3.5 rounded-2xl border text-sm bg-red-50 border-red-200 text-red-700"
            >
              <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
              <span>{socialFeedback.message}</span>
            </div>
          </div>
        )}

        {socialLoading ? (
          <div className="divide-y divide-slate-100">
            {[1, 2, 3].map((row) => (
              <div
                key={row}
                className="px-5 sm:px-6 py-4 flex items-center justify-between gap-3"
              >
                <div className="space-y-2 flex-1">
                  <div className="h-4 w-28 bg-slate-100 rounded animate-pulse" />
                  <div className="h-3 w-44 bg-slate-100 rounded animate-pulse" />
                </div>
                <div className="h-9 w-24 bg-slate-100 rounded-full animate-pulse shrink-0" />
              </div>
            ))}
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {SOCIAL_PLATFORMS.map((platform) => {
              const platformAccounts = socialAccounts.filter(
                (acc) => acc.platform === platform,
              );
              const isFormOpenHere =
                socialFormMode !== 'closed' && activeSocialPlatform === platform;

              return (
                <div key={platform} className="px-5 sm:px-6 py-4 space-y-3">
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2 min-w-0">
                      <h3 className="text-sm font-semibold text-slate-900">
                        {platform}
                      </h3>
                      {platformAccounts.length > 0 && (
                        <span className="text-xs font-['Inter',ui-sans-serif,system-ui,sans-serif] text-slate-500 tabular-nums">
                          ({platformAccounts.length})
                        </span>
                      )}
                    </div>

                    {!isFormOpenHere && (
                      <button
                        type="button"
                        onClick={() => onOpenAddSocialForm(platform)}
                        className="inline-flex items-center justify-center gap-1.5 px-4 min-h-11 sm:min-h-9 text-xs font-semibold text-brand-700 bg-brand-50 hover:bg-brand-100 border border-brand-200 rounded-full transition-colors cursor-pointer whitespace-nowrap shrink-0"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        Tambah
                      </button>
                    )}
                  </div>

                  {platformAccounts.length > 0 && (
                    <div className="divide-y divide-slate-100 border border-slate-200 rounded-2xl overflow-hidden">
                      {platformAccounts.map((acc) => (
                        <div
                          key={acc.id}
                          className="px-4 py-3 flex items-center justify-between gap-3 bg-white hover:bg-slate-50/60 transition-colors"
                        >
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="text-sm font-semibold text-slate-900">
                                @{acc.username}
                              </span>
                              {acc.followersCount !== null &&
                                acc.followersCount !== undefined && (
                                  <span className="text-xs font-['Inter',ui-sans-serif,system-ui,sans-serif] text-slate-500 tabular-nums">
                                    · {formatFollowersCount(acc.followersCount)}{' '}
                                    followers
                                  </span>
                                )}
                            </div>
                            {acc.accountUrl && (
                              <a
                                href={acc.accountUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="mt-0.5 text-xs text-brand-600 hover:underline truncate block"
                              >
                                {acc.accountUrl}
                              </a>
                            )}
                          </div>

                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              disabled={savingSocial}
                              onClick={() => onOpenEditSocialForm(acc)}
                              aria-label={`Ubah ${acc.username}`}
                              title="Ubah"
                              className="inline-flex items-center justify-center min-w-11 min-h-11 sm:min-w-9 sm:min-h-9 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-full transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                            >
                              <Pencil className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              disabled={savingSocial}
                              onClick={() => void onDeleteSocialAccount(acc.id)}
                              aria-label={`Hapus ${acc.username}`}
                              title="Hapus"
                              className="inline-flex items-center justify-center min-w-11 min-h-11 sm:min-w-9 sm:min-h-9 text-slate-500 hover:text-red-600 hover:bg-red-50 rounded-full transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}

                  {isFormOpenHere && (
                    <form
                      noValidate
                      onSubmit={(e) => void onSaveSocial(e)}
                      className="p-4 sm:p-5 bg-slate-50/70 border border-slate-200 rounded-2xl space-y-3"
                    >
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                          <label
                            htmlFor={`social-username-${platform}`}
                            className="block text-xs font-medium text-slate-700 mb-1.5"
                          >
                            Username
                          </label>
                          <input
                            id={`social-username-${platform}`}
                            type="text"
                            required
                            maxLength={SOCIAL_USERNAME_MAX_LENGTH}
                            aria-invalid={Boolean(socialFieldErrors.username)}
                            aria-describedby={
                              socialFieldErrors.username
                                ? `social-username-error-${platform}`
                                : undefined
                            }
                            value={usernameInput}
                            onChange={(e) => onSocialUsernameChange(e.target.value)}
                            placeholder="namapengguna"
                            className={`w-full px-3.5 py-2.5 text-sm text-slate-900 bg-white border rounded-2xl focus:outline-none focus:ring-2 ${
                              socialFieldErrors.username
                                ? 'border-red-300 focus:ring-red-500'
                                : 'border-slate-200 focus:ring-brand-500'
                            }`}
                          />
                          {socialFieldErrors.username && (
                            <p
                              id={`social-username-error-${platform}`}
                              className="mt-1 text-xs text-red-600"
                            >
                              {socialFieldErrors.username}
                            </p>
                          )}
                        </div>

                        <div>
                          <label
                            htmlFor={`social-followers-${platform}`}
                            className="block text-xs font-medium text-slate-700 mb-1.5"
                          >
                            Jumlah Followers (opsional)
                          </label>
                          <input
                            id={`social-followers-${platform}`}
                            type="text"
                            inputMode="numeric"
                            aria-invalid={Boolean(socialFieldErrors.followers)}
                            aria-describedby={
                              socialFieldErrors.followers
                                ? `social-followers-error-${platform}`
                                : undefined
                            }
                            value={followersInput}
                            onChange={(e) => onFollowersInputChange(e.target.value)}
                            placeholder="Contoh: 15000"
                            className={`w-full px-3.5 py-2.5 text-sm text-slate-900 bg-white border rounded-2xl focus:outline-none focus:ring-2 tabular-nums ${
                              socialFieldErrors.followers
                                ? 'border-red-300 focus:ring-red-500'
                                : 'border-slate-200 focus:ring-brand-500'
                            }`}
                          />
                          {socialFieldErrors.followers && (
                            <p
                              id={`social-followers-error-${platform}`}
                              className="mt-1 text-xs text-red-600"
                            >
                              {socialFieldErrors.followers}
                            </p>
                          )}
                        </div>
                      </div>

                      <div>
                        <label
                          htmlFor={`social-url-${platform}`}
                          className="block text-xs font-medium text-slate-700 mb-1.5"
                        >
                          Tautan Akun (opsional)
                        </label>
                        <input
                          id={`social-url-${platform}`}
                          type="url"
                          maxLength={SOCIAL_URL_MAX_LENGTH}
                          value={urlInput}
                          onChange={(e) => onUrlInputChange(e.target.value)}
                          placeholder={
                            buildSocialAccountUrl(platform, 'username') ||
                            'https://...'
                          }
                          className="w-full px-3.5 py-2.5 text-sm text-slate-900 bg-white border border-slate-200 rounded-2xl focus:outline-none focus:ring-2 focus:ring-brand-500"
                        />
                      </div>

                      <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
                        <button
                          type="button"
                          disabled={savingSocial}
                          onClick={onCloseSocialForm}
                          className="px-4 min-h-11 sm:min-h-10 text-sm font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-full transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                        >
                          Batal
                        </button>
                        <button
                          type="submit"
                          disabled={savingSocial}
                          className="inline-flex items-center justify-center gap-2 px-5 min-h-11 sm:min-h-10 text-sm font-semibold text-white bg-brand-600 hover:bg-brand-700 disabled:opacity-50 disabled:cursor-not-allowed rounded-full shadow-xs transition-all active:scale-[0.98] cursor-pointer whitespace-nowrap"
                        >
                          {savingSocial && (
                            <Loader2 className="w-4 h-4 animate-spin" />
                          )}
                          {socialFormMode === 'edit' ? 'Perbarui' : 'Simpan'}
                        </button>
                      </div>
                    </form>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
