function escapeControlCharsInsideJsonStrings(input: string): string {
  let out = '';
  let inString = false;
  let escaped = false;
  for (let i = 0; i < input.length; i += 1) {
    const ch = input[i]!;
    if (inString) {
      if (escaped) {
        out += ch;
        escaped = false;
      } else if (ch === '\\') {
        out += ch;
        escaped = true;
      } else if (ch === '"') {
        out += ch;
        inString = false;
      } else if (ch === '\n') {
        out += '\\n';
      } else if (ch === '\r') {
        out += '\\r';
      } else if (ch === '\t') {
        out += '\\t';
      } else {
        out += ch;
      }
    } else {
      if (ch === '"') {
        inString = true;
      }
      out += ch;
    }
  }
  return out;
}

function closeTruncatedJson(input: string): string {
  let inString = false;
  let escaped = false;
  const stack: Array<'}' | ']'> = [];
  for (let i = 0; i < input.length; i += 1) {
    const ch = input[i]!;
    if (inString) {
      if (escaped) {
        escaped = false;
      } else if (ch === '\\') {
        escaped = true;
      } else if (ch === '"') {
        inString = false;
      }
      continue;
    }
    if (ch === '"') {
      inString = true;
    } else if (ch === '{') {
      stack.push('}');
    } else if (ch === '[') {
      stack.push(']');
    } else if ((ch === '}' || ch === ']') && stack[stack.length - 1] === ch) {
      stack.pop();
    }
  }
  let repaired = input;
  if (inString) {
    repaired += '"';
  }
  repaired = repaired.replace(/,\s*$/, '');
  while (stack.length > 0) {
    repaired = repaired.replace(/,\s*$/, '');
    repaired += stack.pop();
  }
  return repaired;
}

export function extractJsonObject(raw: string): Record<string, unknown> | null {
  const cleaned = raw.replace(/^\uFEFF/, '').trim();
  const fencedClosed = cleaned.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const fencedOpen = !fencedClosed ? cleaned.match(/```(?:json)?\s*([\s\S]*)$/i) : null;
  const candidate = (fencedClosed?.[1] ?? fencedOpen?.[1] ?? cleaned).trim();

  const tryParse = (text: string): Record<string, unknown> | null => {
    try {
      const parsed = JSON.parse(text) as unknown;
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        return parsed as Record<string, unknown>;
      }
      return null;
    } catch {
      return null;
    }
  };

  const direct = tryParse(candidate);
  if (direct) return direct;

  const firstBrace = candidate.indexOf('{');
  const sliced = firstBrace >= 0 ? candidate.slice(firstBrace) : candidate;
  const lastBrace = sliced.lastIndexOf('}');
  if (lastBrace > 0) {
    const exactSpan = tryParse(sliced.slice(0, lastBrace + 1));
    if (exactSpan) return exactSpan;
  }

  const normalized = escapeControlCharsInsideJsonStrings(
    (lastBrace > 0 ? sliced.slice(0, lastBrace + 1) : sliced).replace(/,\s*([}\]])/g, '$1'),
  );
  const repairedSpan = tryParse(normalized);
  if (repairedSpan) return repairedSpan;

  const closedFull = closeTruncatedJson(
    escapeControlCharsInsideJsonStrings(sliced).replace(/,\s*([}\]])/g, '$1'),
  );
  return tryParse(closedFull);
}

export function looksLikeRawJson(text: string): boolean {
  const t = text.trim();
  return (
    t.startsWith('{') ||
    t.startsWith('[') ||
    t.startsWith('```json') ||
    /"(mainLine|executiveSummary|whitePlans|blackPlans|overview)"\s*:/.test(t)
  );
}

export function extractJsonStringField(raw: string, field: string): string | null {
  const regex = new RegExp(`"${field}"\\s*:\\s*"((?:\\\\.|[^"\\\\])*)"`);
  const match = raw.match(regex);
  if (!match?.[1]) return null;
  try {
    return JSON.parse(`"${match[1]}"`) as string;
  } catch {
    return match[1].replace(/\\n/g, '\n').replace(/\\"/g, '"').trim();
  }
}

export function asNonEmptyString(val: unknown, fallback = ''): string {
  return typeof val === 'string' && val.trim().length > 0 ? val.trim() : fallback;
}

export function asValidPly(val: unknown, totalPlies: number): number | null {
  const num = typeof val === 'number' ? val : Number(val);
  if (!Number.isFinite(num)) return null;
  const rounded = Math.round(num);
  if (rounded < 1 || rounded > totalPlies) return null;
  return rounded;
}
