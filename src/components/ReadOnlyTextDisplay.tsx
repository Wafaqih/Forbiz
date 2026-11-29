import type { ReadOnlyTextSettings } from '@/src/types/form';
import {
  getCanonicalRichHtmlFromSettings,
  getReadOnlyTextSizeClass,
} from '@/src/utils/richText';
import { RichTextDisplay } from '@/src/components/RichTextDisplay';

export { getReadOnlyTextSizeClass };

interface ReadOnlyTextDisplayProps {
  title: string;
  description?: string;
  settings?: ReadOnlyTextSettings;
}

export function ReadOnlyTextDisplay({
  title,
  description,
  settings,
}: ReadOnlyTextDisplayProps) {
  const canonicalHtml = getCanonicalRichHtmlFromSettings(settings, description);
  const fallbackSizeClass = getReadOnlyTextSizeClass(settings?.fontSize);
  const cleanTitle = title.trim();

  if (!cleanTitle && !canonicalHtml) {
    return null;
  }

  return (
    <div className="bg-white border border-slate-200 border-l-4 border-l-brand-600 rounded-xl p-5 sm:p-6 space-y-2.5">
      {cleanTitle && (
        <h3 className="text-base sm:text-lg font-semibold text-slate-900 break-words">
          {cleanTitle}
        </h3>
      )}
      {canonicalHtml && (
        <RichTextDisplay
          html={canonicalHtml}
          baseSizeClass={fallbackSizeClass}
        />
      )}
    </div>
  );
}
