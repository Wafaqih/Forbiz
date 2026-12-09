import { Fragment } from 'react';
import {
  getReadOnlyTextSizeClass,
  parseCanonicalHtmlToBlocks,
  type RichInlinePart,
} from '@/src/utils/richText';

interface RichTextDisplayProps {
  html: string;
  baseSizeClass?: string;
  className?: string;
}

function renderInlineParts(
  parts: RichInlinePart[],
  fallbackSizeClass: string,
) {
  return parts.map((part, idx) => {
    if (part.kind === 'br') {
      return <br key={idx} />;
    }
    const sizeClass = part.size
      ? getReadOnlyTextSizeClass(part.size)
      : fallbackSizeClass;

    let content: React.ReactNode = part.text;
    if (part.bold && part.italic) {
      content = (
        <strong className="font-semibold">
          <em className="italic">{part.text}</em>
        </strong>
      );
    } else if (part.bold) {
      content = <strong className="font-semibold">{part.text}</strong>;
    } else if (part.italic) {
      content = <em className="italic">{part.text}</em>;
    }

    if (part.href) {
      return (
        <a
          key={idx}
          href={part.href}
          target="_blank"
          rel="noopener noreferrer"
          className={`${sizeClass} text-brand-600 hover:text-brand-700 underline underline-offset-2 break-words [overflow-wrap:anywhere]`}
        >
          {content}
        </a>
      );
    }

    return (
      <span key={idx} className={sizeClass}>
        {content}
      </span>
    );
  });
}

export function RichTextDisplay({
  html,
  baseSizeClass = 'text-sm leading-relaxed',
  className = '',
}: RichTextDisplayProps) {
  const blocks = parseCanonicalHtmlToBlocks(html);
  if (blocks.length === 0) return null;

  return (
    <div className={`min-w-0 space-y-2 text-slate-700 break-words [overflow-wrap:anywhere] ${className}`}>
      {blocks.map((block, idx) => {
        if (block.kind === 'list') {
          const ListTag = block.ordered ? 'ol' : 'ul';
          const listStyleClass = block.ordered
            ? 'list-decimal pl-5 space-y-1'
            : 'list-disc pl-5 space-y-1';
          return (
            <ListTag key={idx} className={`${listStyleClass} ${baseSizeClass}`}>
              {block.items.map((itemParts, itemIdx) => (
                <li key={itemIdx} className="min-w-0">
                  <Fragment>{renderInlineParts(itemParts, baseSizeClass)}</Fragment>
                </li>
              ))}
            </ListTag>
          );
        }

        const isEmptyBrOnly =
          block.parts.length === 1 && block.parts[0].kind === 'br';
        if (isEmptyBrOnly) {
          return <div key={idx} className="h-2" aria-hidden="true" />;
        }

        return (
          <p key={idx} className={baseSizeClass}>
            {renderInlineParts(block.parts, baseSizeClass)}
          </p>
        );
      })}
    </div>
  );
}
