/**
 * Pedagogical chess move formatting helpers:
 * - Translates English SAN moves into plain-language piece + action + square descriptions
 *   so learners understand moves immediately alongside the standard SAN code.
 * - Provides a shared prompt instruction block for all AI endpoints.
 */

const PIECE_NAMES: Record<'pt-BR' | 'en', Record<string, string>> = {
  'pt-BR': {
    K: 'Rei',
    Q: 'Dama',
    R: 'Torre',
    B: 'Bispo',
    N: 'Cavalo',
    P: 'Peão',
  },
  en: {
    K: 'King',
    Q: 'Queen',
    R: 'Rook',
    B: 'Bishop',
    N: 'Knight',
    P: 'Pawn',
  },
};

/**
 * Converts a SAN token (with optional leading move number like `5. Qd2` or `4...Qb4+`)
 * into a concise human-readable description (e.g. `Dama para d2`, `Cavalo captura em c3`,
 * `Dama para b4 (xeque)`, `Roque curto`).
 */
export function describeSanMove(rawSan: string, locale: 'pt-BR' | 'en'): string {
  const cleaned = rawSan
    .trim()
    .replace(/^(?:\d+\s*)?\.{1,3}\s*/, '')
    .replace(/[!?]+$/g, '');

  if (!cleaned) return rawSan.trim();

  const isMate = cleaned.endsWith('#');
  const isCheck = !isMate && cleaned.endsWith('+');
  const core = cleaned.replace(/[+#]+$/, '');
  const isPt = locale === 'pt-BR';
  const suffix = isMate
    ? isPt
      ? ' (xeque-mate)'
      : ' (checkmate)'
    : isCheck
      ? isPt
        ? ' (xeque)'
        : ' (check)'
      : '';

  if (core === 'O-O' || core === '0-0') {
    return `${isPt ? 'Roque curto' : 'Kingside castle'}${suffix}`;
  }
  if (core === 'O-O-O' || core === '0-0-0') {
    return `${isPt ? 'Roque grande' : 'Queenside castle'}${suffix}`;
  }

  const promoMatch = core.match(/=([QRBN])$/);
  const promoPiece = promoMatch ? PIECE_NAMES[locale][promoMatch[1]!] : null;
  const withoutPromo = promoMatch ? core.slice(0, -2) : core;

  const isCapture = withoutPromo.includes('x');
  const firstChar = withoutPromo[0] ?? '';
  const hasPieceLetter = /^[KQRBN]$/.test(firstChar);
  const pieceName = hasPieceLetter ? PIECE_NAMES[locale][firstChar]! : PIECE_NAMES[locale].P!;

  const destMatch = withoutPromo.match(/([a-h][1-8])$/);
  if (!destMatch) {
    return rawSan.trim();
  }
  const dest = destMatch[1]!;

  const body = isCapture
    ? isPt
      ? `${pieceName} captura em ${dest}`
      : `${pieceName} takes on ${dest}`
    : isPt
      ? `${pieceName} para ${dest}`
      : `${pieceName} to ${dest}`;

  const promoText = promoPiece
    ? isPt
      ? ` promovendo a ${promoPiece}`
      : ` promoting to ${promoPiece}`
    : '';

  return `${body}${promoText}${suffix}`;
}

/**
 * Extracts a leading move prefix like `5.` or `4...` if present, otherwise returns empty string.
 */
export function extractMovePrefix(rawMoveLabel: string): string {
  const m = rawMoveLabel.trim().match(/^(\d+\s*\.{1,3})\s*/);
  return m ? m[1]!.replace(/\s+/g, '') : '';
}

/**
 * Shared pedagogical notation instruction appended to all AI system prompts so every
 * prose explanation teaches the piece name + target square with SAN in parentheses.
 */
export function buildPedagogicalNotationRule(locale: 'pt-BR' | 'en'): string {
  if (locale === 'pt-BR') {
    return (
      'NOTAÇÃO DIDÁTICA OBRIGATÓRIA NOS TEXTOS: sempre que citar qualquer lance em texto explicativo (resumos, comentários, planos, erros, perguntas sugeridas ou respostas), descreva o lance usando o nome da peça, a ação e a casa em português claro, colocando o código SAN entre parênteses logo em seguida — exemplos: "o Cavalo captura em c3 (...Nxc3)", "a Dama salta para b4 dando xeque (...Qb4+)", "o Bispo recua para d2 (5. Bd2)", "roque curto (O-O)". Nunca solte códigos algébricos crus como "...Nxc3" ou "5. Bd2 Qxb2" sem o nome da peça em português. (Em campos JSON técnicos como "san", "continuationSan" e "betterSan", mantenha APENAS o SAN inglês puro.)'
    );
  }
  return (
    'PEDAGOGICAL NOTATION IN PROSE: whenever mentioning a move in explanatory text (summaries, comments, plans, mistakes, suggested questions, or answers), write the piece name, action, and square in plain English followed by the SAN code in parentheses — e.g. "the Knight captures on c3 (...Nxc3)", "the Queen jumps to b4 with check (...Qb4+)", "the Bishop retreats to d2 (5. Bd2)", "castling kingside (O-O)". Never drop bare algebraic codes without naming the piece. (Keep technical JSON fields like "san", "continuationSan", and "betterSan" strictly pure English SAN.)'
  );
}
