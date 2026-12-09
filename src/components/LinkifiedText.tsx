import { Fragment } from 'react';

const URL_TOKEN_REGEX = /((?:https?:\/\/|www\.)[^\s<>"']+)/gi;

function splitTrailingPunctuation(rawUrl: string): {
  urlText: string;
  trailing: string;
} {
  let urlText = rawUrl;
  let trailing = '';

  while (urlText.length > 0) {
    const lastChar = urlText[urlText.length - 1];

    if (/[.,;:!?'"`]/.test(lastChar)) {
      trailing = lastChar + trailing;
      urlText = urlText.slice(0, -1);
      continue;
    }

    if (lastChar === ')' || lastChar === ']' || lastChar === '}') {
      const openChar = lastChar === ')' ? '(' : lastChar === ']' ? '[' : '{';
      const openCount = urlText.split(openChar).length - 1;
      const closeCount = urlText.split(lastChar).length - 1;
      if (closeCount > openCount) {
        trailing = lastChar + trailing;
        urlText = urlText.slice(0, -1);
        continue;
      }
    }

    break;
  }

  return { urlText, trailing };
}

function toSafeHttpUrl(urlText: string): string | null {
  const candidate = /^https?:\/\//i.test(urlText)
    ? urlText
    : `https://${urlText}`;

  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return null;
    }
    return parsed.href;
  } catch {
    return null;
  }
}

export function LinkifiedText({ text }: { text: string }) {
  const parts = text.split(URL_TOKEN_REGEX);

  return (
    <>
      {parts.map((part, index) => {
        if (!part) return null;

        if (/^(?:https?:\/\/|www\.)/i.test(part)) {
          const { urlText, trailing } = splitTrailingPunctuation(part);
          const safeHref = urlText ? toSafeHttpUrl(urlText) : null;

          if (safeHref) {
            return (
              <Fragment key={index}>
                <a
                  href={safeHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-brand-600 hover:text-brand-700 underline underline-offset-2 break-words [overflow-wrap:anywhere]"
                >
                  {urlText}
                </a>
                {trailing}
              </Fragment>
            );
          }
        }

        return <Fragment key={index}>{part}</Fragment>;
      })}
    </>
  );
}
