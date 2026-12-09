import { useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Info,
} from 'lucide-react';
import type { ContentBlockSettings, ContentBlockVariant } from '@/src/types/form';
import { getCanonicalRichHtmlFromTextOrHtml } from '@/src/utils/richText';
import { RichTextDisplay } from '@/src/components/RichTextDisplay';

interface ContentBlockDisplayProps {
  title?: string;
  settings?: ContentBlockSettings;
  className?: string;
}

const VARIANT_STYLES: Record<
  ContentBlockVariant,
  {
    wrapper: string;
    iconWrapper: string;
    icon: typeof BookOpen;
    stepBadge: string;
    stepBorder: string;
  }
> = {
  default: {
    wrapper: 'bg-white border-slate-200 border-l-4 border-l-slate-400',
    iconWrapper: 'bg-slate-100 text-slate-600',
    icon: BookOpen,
    stepBadge: 'bg-slate-800 text-white',
    stepBorder: 'border-slate-200 bg-slate-50/70',
  },
  info: {
    wrapper: 'bg-blue-50/60 border-blue-200 border-l-4 border-l-blue-500',
    iconWrapper: 'bg-blue-100 text-blue-700',
    icon: Info,
    stepBadge: 'bg-blue-600 text-white',
    stepBorder: 'border-blue-200/80 bg-white/90',
  },
  warning: {
    wrapper: 'bg-amber-50/60 border-amber-200 border-l-4 border-l-amber-500',
    iconWrapper: 'bg-amber-100 text-amber-700',
    icon: AlertTriangle,
    stepBadge: 'bg-amber-600 text-white',
    stepBorder: 'border-amber-200/80 bg-white/90',
  },
  success: {
    wrapper: 'bg-emerald-50/60 border-emerald-200 border-l-4 border-l-emerald-500',
    iconWrapper: 'bg-emerald-100 text-emerald-700',
    icon: CheckCircle2,
    stepBadge: 'bg-emerald-600 text-white',
    stepBorder: 'border-emerald-200/80 bg-white/90',
  },
};

export function ContentBlockDisplay({
  title,
  settings,
  className = '',
}: ContentBlockDisplayProps) {
  const [isCollapsed, setIsCollapsed] = useState(false);

  if (!settings) return null;

  const variant: ContentBlockVariant =
    settings.variant && settings.variant in VARIANT_STYLES
      ? settings.variant
      : 'default';
  const style = VARIANT_STYLES[variant];
  const Icon = style.icon;

  const displayTitle = (settings.title ?? title ?? '').trim();
  const bodyHtml = getCanonicalRichHtmlFromTextOrHtml(settings.html, settings.text);
  const steps =
    settings.stepsEnabled && Array.isArray(settings.steps)
      ? settings.steps.filter(
          (step) =>
            Boolean(step.title?.trim()) ||
            Boolean(step.html?.trim()) ||
            Boolean(step.text?.trim()) ||
            Boolean(step.imageUrl?.trim()),
        )
      : [];

  if (!displayTitle && !bodyHtml && !settings.imageUrl && steps.length === 0) {
    return null;
  }

  return (
    <div
      className={`w-full min-w-0 rounded-xl border transition-colors ${
        isCollapsed ? 'px-4 py-3 sm:px-6 sm:py-4' : 'p-4 sm:p-6'
      } ${style.wrapper} ${className}`}
    >
      <div
        className={`flex min-w-0 ${
          isCollapsed ? 'items-center' : 'items-start'
        } gap-3 sm:gap-3.5`}
      >
        <div
          className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
            isCollapsed ? '' : 'mt-0.5'
          } ${style.iconWrapper}`}
          aria-hidden="true"
        >
          <Icon className="w-4 h-4" />
        </div>

        <div className="flex-1 min-w-0 space-y-3">
          <div
            className={`flex min-w-0 ${
              isCollapsed ? 'items-center' : 'items-start'
            } justify-between gap-2`}
          >
            {displayTitle ? (
              <h3
                className={`min-w-0 flex-1 text-base sm:text-lg font-semibold text-slate-900 break-words [overflow-wrap:anywhere] leading-snug ${
                  isCollapsed ? '' : 'pt-0.5'
                }`}
              >
                {displayTitle}
              </h3>
            ) : isCollapsed ? (
              <span className="text-sm font-semibold text-slate-900 truncate">
                {steps.length > 0 ? `Panduan (${steps.length} langkah)` : 'Informasi'}
              </span>
            ) : bodyHtml ? (
              <div className="flex-1 min-w-0">
                <RichTextDisplay
                  html={bodyHtml}
                  baseSizeClass="text-sm leading-relaxed"
                  className="text-slate-700"
                />
              </div>
            ) : (
              <span />
            )}

            <button
              type="button"
              onClick={() => setIsCollapsed((prev) => !prev)}
              aria-expanded={!isCollapsed}
              aria-label={isCollapsed ? 'Perluas content block' : 'Ciutkan content block'}
              title={isCollapsed ? 'Perluas' : 'Ciutkan'}
              className="p-1.5 -mr-1 text-slate-500 hover:text-slate-900 hover:bg-slate-900/5 rounded-lg transition-colors shrink-0 cursor-pointer"
            >
              {isCollapsed ? (
                <ChevronDown className="w-4 h-4" />
              ) : (
                <ChevronUp className="w-4 h-4" />
              )}
            </button>
          </div>

          {!isCollapsed && (
            <>
              {displayTitle && bodyHtml && (
                <RichTextDisplay
                  html={bodyHtml}
                  baseSizeClass="text-sm leading-relaxed"
                  className="text-slate-700"
                />
              )}

              {settings.imageUrl && (
                <div className="pt-1">
                  <img
                    src={settings.imageUrl}
                    alt={displayTitle || 'Ilustrasi panduan'}
                    loading="lazy"
                    className="max-w-full max-h-80 w-auto rounded-lg border border-slate-200/80 bg-white object-contain"
                  />
                </div>
              )}

              {steps.length > 0 && (
                <div className="pt-3 border-t border-slate-200/70 space-y-3">
                  <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                    Langkah Panduan
                  </p>
                  <ol className="space-y-3">
                    {steps.map((step, idx) => {
                      const stepHtml = getCanonicalRichHtmlFromTextOrHtml(
                        step.html,
                        step.text,
                      );
                      return (
                        <li
                          key={step.id || idx}
                          className={`min-w-0 rounded-lg border p-3.5 sm:p-4 flex items-start gap-3 ${style.stepBorder}`}
                        >
                          <span
                            className={`w-6 h-6 rounded-full flex items-center justify-center font-semibold text-xs shrink-0 mt-0.5 tabular-nums ${style.stepBadge}`}
                          >
                            {idx + 1}
                          </span>
                          <div className="flex-1 min-w-0 space-y-2">
                            {step.title?.trim() && (
                              <h4 className="text-sm font-semibold text-slate-900 break-words [overflow-wrap:anywhere]">
                                {step.title.trim()}
                              </h4>
                            )}
                            {stepHtml && (
                              <RichTextDisplay
                                html={stepHtml}
                                baseSizeClass="text-xs sm:text-sm leading-relaxed"
                                className="text-slate-700"
                              />
                            )}
                            {step.imageUrl && (
                              <div className="pt-1">
                                <img
                                  src={step.imageUrl}
                                  alt={step.title?.trim() || `Ilustrasi langkah ${idx + 1}`}
                                  loading="lazy"
                                  className="max-w-full max-h-64 w-auto rounded-md border border-slate-200 bg-white object-contain"
                                />
                              </div>
                            )}
                          </div>
                        </li>
                      );
                    })}
                  </ol>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
