import { Fragment } from 'react';

interface AiFormattedTextProps {
  text: string;
  className?: string;
}

/**
 * Lightweight, safe renderer for AI prose (no dangerouslySetInnerHTML):
 * - Preserves paragraph breaks (\n\n) and line breaks (\n)
 * - Renders **bold** spans cleanly instead of showing literal asterisks
 * - Renders `code` spans and parenthesized SAN codes like (...Nxc3) or (5. Bd2) as subtle monospace chips
 */
const INLINE_TOKEN_RE =
  /(\*\*[^*\n]+?\*\*|`[^`\n]+?`|\((?:\d+\s*\.{1,3}\s*|\.{3}\s*)?(?:O-O-O|O-O|[KQRBN]?[a-h]?[1-8]?x?[a-h][1-8](?:=[QRBN])?[+#!?]*)\))/g;

function renderInline(line: string, keyPrefix: string) {
  const parts = line.split(INLINE_TOKEN_RE);
  return parts.map((part, idx) => {
    if (!part) return null;
    const key = `${keyPrefix}-${idx}`;

    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      return (
        <strong key={key} className="font-semibold text-stone-900 dark:text-stone-50">
          {part.slice(2, -2)}
        </strong>
      );
    }

    if (part.startsWith('`') && part.endsWith('`') && part.length > 2) {
      return (
        <code
          key={key}
          className="font-mono text-[0.92em] px-1 py-0.5 rounded bg-surface-inset text-stone-800 dark:text-stone-200"
        >
          {part.slice(1, -1)}
        </code>
      );
    }

    if (part.startsWith('(') && part.endsWith(')') && part.length > 3) {
      return (
        <span key={key} className="inline-flex items-baseline">
          <span className="text-stone-500 dark:text-stone-400">(</span>
          <code className="font-mono text-[0.92em] px-1 py-0.2 rounded bg-surface-inset text-stone-800 dark:text-stone-200">
            {part.slice(1, -1)}
          </code>
          <span className="text-stone-500 dark:text-stone-400">)</span>
        </span>
      );
    }

    return <Fragment key={key}>{part}</Fragment>;
  });
}

export function AiFormattedText({ text, className = '' }: AiFormattedTextProps) {
  const paragraphs = text
    .trim()
    .split(/\n{2,}/)
    .filter((p) => p.trim().length > 0);

  if (paragraphs.length <= 1) {
    const lines = text.trim().split('\n');
    return (
      <p className={className}>
        {lines.map((line, idx) => (
          <Fragment key={idx}>
            {idx > 0 && <br />}
            {renderInline(line, `p0-l${idx}`)}
          </Fragment>
        ))}
      </p>
    );
  }

  return (
    <div className="space-y-1.5">
      {paragraphs.map((para, pIdx) => {
        const lines = para.split('\n');
        return (
          <p key={pIdx} className={className}>
            {lines.map((line, lIdx) => (
              <Fragment key={lIdx}>
                {lIdx > 0 && <br />}
                {renderInline(line, `p${pIdx}-l${lIdx}`)}
              </Fragment>
            ))}
          </p>
        );
      })}
    </div>
  );
}
