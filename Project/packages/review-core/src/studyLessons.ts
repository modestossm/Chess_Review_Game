import { Chess } from 'chess.js';
import { applyMove, INITIAL_FEN, type Color, type Square } from '@chess/chess-core';

export type StudyPerspective = 'w' | 'b' | 'both';
export type StudyLength = 'essential' | 'deep';
export type StudyCategory = 'opening' | 'endgame' | 'tactics';

export interface ValidatedStudyBranch {
  id: string;
  label: string;
  comment: string;
  steps: ValidatedStudyStep[];
}

export interface ValidatedStudyStep {
  plyOffset: number;
  moveNumber: number;
  color: Color;
  san: string;
  uci: string;
  from: Square;
  to: Square;
  fenBefore: string;
  fenAfter: string;
  comment: string;
  whiteIdea?: string;
  blackIdea?: string;
  threat?: string;
  alternatives: ValidatedStudyBranch[];
}

export interface StudyCommonMistake {
  san: string;
  moveLabel?: string;
  whyBad: string;
  betterSan?: string;
  fenBefore?: string;
}

export interface StudyLesson {
  id: string;
  source: 'curated' | 'ai';
  title: string;
  topic: string;
  category?: StudyCategory;
  eco?: string;
  perspective: StudyPerspective;
  startingFen: string;
  overview: string;
  whitePlans: string[];
  blackPlans: string[];
  commonMistakes: StudyCommonMistake[];
  mainLine: ValidatedStudyStep[];
  suggestedQuestions: string[];
  truncatedInvalidCount?: number;
}

export interface RawStudyAlternativeInput {
  label?: string;
  comment?: string;
  san: string;
  continuationSan?: string[];
}

export interface RawStudyStepInput {
  san: string;
  comment?: string;
  whiteIdea?: string;
  blackIdea?: string;
  threat?: string;
  alternatives?: RawStudyAlternativeInput[];
}

export interface RawStudyLessonInput {
  id?: string;
  source?: 'curated' | 'ai';
  title?: string;
  topic?: string;
  category?: StudyCategory;
  eco?: string;
  perspective?: StudyPerspective;
  startingFen?: string;
  overview?: string;
  whitePlans?: string[];
  blackPlans?: string[];
  commonMistakes?: StudyCommonMistake[];
  mainLine?: RawStudyStepInput[];
  suggestedQuestions?: string[];
}

const PT_PIECE_MAP: Record<string, string> = {
  R: 'K',
  D: 'Q',
  T: 'R',
  C: 'N',
  B: 'B',
};

function tryApplySanOrPt(fen: string, rawSan: string, ply: number) {
  const cleaned = rawSan
    .trim()
    .replace(/^\d+\.{1,3}\s*/, '')
    .replace(/[!?]+$/g, '')
    .replace(/^0-0-0$/, 'O-O-O')
    .replace(/^0-0$/, 'O-O');
  if (!cleaned) return null;

  const direct = applyMove(fen, cleaned, ply);
  if (direct) return direct;

  const first = cleaned[0];
  if (first && PT_PIECE_MAP[first]) {
    const translated = `${PT_PIECE_MAP[first]}${cleaned.slice(1)}`;
    const ptApplied = applyMove(fen, translated, ply);
    if (ptApplied) return ptApplied;
  }

  return null;
}

function getSafeStartingFen(candidateFen: string | undefined, fallbackFen: string): string {
  if (candidateFen && candidateFen.trim()) {
    try {
      const check = new Chess(candidateFen.trim());
      return check.fen();
    } catch {
      // Fallback below
    }
  }
  try {
    return new Chess(fallbackFen).fen();
  } catch {
    return INITIAL_FEN;
  }
}

function asStringArray(value: unknown, maxItems = 5): string[] {
  if (!Array.isArray(value)) return [];
  return value
    .filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
    .map((item) => item.trim())
    .slice(0, maxItems);
}

/**
 * Validates every move and variation in a raw study lesson sequentially via `chess.js`.
 * Guarantees zero illegal moves reach the interactive study board; truncates cleanly on error.
 */
export function validateStudyLesson(
  raw: RawStudyLessonInput,
  fallbackFen: string = INITIAL_FEN,
): StudyLesson {
  const startingFen = getSafeStartingFen(raw.startingFen, fallbackFen);
  const startChess = new Chess(startingFen);
  const basePly = Math.max(0, (startChess.moveNumber() - 1) * 2 + (startChess.turn() === 'b' ? 1 : 0));

  let fen = startingFen;
  let truncatedInvalidCount = 0;
  const mainLine: ValidatedStudyStep[] = [];
  const rawMain = Array.isArray(raw.mainLine) ? raw.mainLine : [];

  for (let i = 0; i < rawMain.length; i += 1) {
    const stepInput = rawMain[i]!;
    if (!stepInput || typeof stepInput.san !== 'string') {
      truncatedInvalidCount += 1;
      break;
    }

    const applied = tryApplySanOrPt(fen, stepInput.san, basePly + i + 1);
    if (!applied) {
      truncatedInvalidCount += rawMain.length - i;
      break;
    }

    const alternatives: ValidatedStudyBranch[] = [];
    const rawAlts = Array.isArray(stepInput.alternatives) ? stepInput.alternatives : [];
    for (let aIdx = 0; aIdx < rawAlts.length; aIdx += 1) {
      const alt = rawAlts[aIdx];
      if (!alt || typeof alt.san !== 'string') continue;

      const altFirst = tryApplySanOrPt(fen, alt.san, basePly + i + 1);
      if (!altFirst) {
        truncatedInvalidCount += 1;
        continue;
      }

      const branchSteps: ValidatedStudyStep[] = [
        {
          plyOffset: i + 1,
          moveNumber: altFirst.move.moveNumber,
          color: altFirst.move.color,
          san: altFirst.move.san,
          uci: altFirst.move.uci,
          from: altFirst.move.from,
          to: altFirst.move.to,
          fenBefore: altFirst.move.fenBefore,
          fenAfter: altFirst.move.fenAfter,
          comment: typeof alt.comment === 'string' ? alt.comment.trim() : '',
          alternatives: [],
        },
      ];

      let altFen = altFirst.fenAfter;
      const cont = Array.isArray(alt.continuationSan) ? alt.continuationSan : [];
      for (let cIdx = 0; cIdx < cont.length; cIdx += 1) {
        const contSan = cont[cIdx];
        if (typeof contSan !== 'string') break;
        const contApplied = tryApplySanOrPt(altFen, contSan, basePly + i + 2 + cIdx);
        if (!contApplied) {
          truncatedInvalidCount += 1;
          break;
        }
        branchSteps.push({
          plyOffset: i + 2 + cIdx,
          moveNumber: contApplied.move.moveNumber,
          color: contApplied.move.color,
          san: contApplied.move.san,
          uci: contApplied.move.uci,
          from: contApplied.move.from,
          to: contApplied.move.to,
          fenBefore: contApplied.move.fenBefore,
          fenAfter: contApplied.move.fenAfter,
          comment: '',
          alternatives: [],
        });
        altFen = contApplied.fenAfter;
      }

      alternatives.push({
        id: `alt-${i + 1}-${aIdx + 1}`,
        label:
          typeof alt.label === 'string' && alt.label.trim().length > 0
            ? alt.label.trim()
            : `${altFirst.move.moveNumber}${altFirst.move.color === 'w' ? '.' : '...'} ${altFirst.move.san}`,
        comment: typeof alt.comment === 'string' ? alt.comment.trim() : '',
        steps: branchSteps,
      });
    }

    mainLine.push({
      plyOffset: i + 1,
      moveNumber: applied.move.moveNumber,
      color: applied.move.color,
      san: applied.move.san,
      uci: applied.move.uci,
      from: applied.move.from,
      to: applied.move.to,
      fenBefore: applied.move.fenBefore,
      fenAfter: applied.move.fenAfter,
      comment: typeof stepInput.comment === 'string' ? stepInput.comment.trim() : '',
      whiteIdea:
        typeof stepInput.whiteIdea === 'string' && stepInput.whiteIdea.trim()
          ? stepInput.whiteIdea.trim()
          : undefined,
      blackIdea:
        typeof stepInput.blackIdea === 'string' && stepInput.blackIdea.trim()
          ? stepInput.blackIdea.trim()
          : undefined,
      threat:
        typeof stepInput.threat === 'string' && stepInput.threat.trim()
          ? stepInput.threat.trim()
          : undefined,
      alternatives,
    });

    fen = applied.fenAfter;
  }

  const commonMistakes: StudyCommonMistake[] = [];
  if (Array.isArray(raw.commonMistakes)) {
    for (const m of raw.commonMistakes.slice(0, 6)) {
      if (!m || typeof m.san !== 'string' || typeof m.whyBad !== 'string') continue;
      let validatedFenBefore: string | undefined;
      if (m.fenBefore) {
        try {
          validatedFenBefore = new Chess(m.fenBefore).fen();
        } catch {
          validatedFenBefore = undefined;
        }
      }
      commonMistakes.push({
        san: m.san.trim(),
        moveLabel: m.moveLabel?.trim() || undefined,
        whyBad: m.whyBad.trim(),
        betterSan: m.betterSan?.trim() || undefined,
        fenBefore: validatedFenBefore,
      });
    }
  }

  return {
    id:
      typeof raw.id === 'string' && raw.id.trim().length > 0
        ? raw.id.trim()
        : `study-${Date.now()}`,
    source: raw.source === 'curated' ? 'curated' : 'ai',
    title:
      typeof raw.title === 'string' && raw.title.trim().length > 0
        ? raw.title.trim()
        : typeof raw.topic === 'string' && raw.topic.trim().length > 0
          ? raw.topic.trim()
          : 'Study Lesson',
    topic:
      typeof raw.topic === 'string' && raw.topic.trim().length > 0
        ? raw.topic.trim()
        : typeof raw.title === 'string'
          ? raw.title.trim()
          : 'Chess Study',
    category: raw.category,
    eco: typeof raw.eco === 'string' && raw.eco.trim() ? raw.eco.trim() : undefined,
    perspective:
      raw.perspective === 'w' || raw.perspective === 'b' || raw.perspective === 'both'
        ? raw.perspective
        : 'both',
    startingFen,
    overview: typeof raw.overview === 'string' ? raw.overview.trim() : '',
    whitePlans: asStringArray(raw.whitePlans, 5),
    blackPlans: asStringArray(raw.blackPlans, 5),
    commonMistakes,
    mainLine,
    suggestedQuestions: asStringArray(raw.suggestedQuestions, 5),
    truncatedInvalidCount,
  };
}

export interface StudyPresetEntry {
  id: string;
  category: StudyCategory;
  eco?: string;
  defaultPerspective: StudyPerspective;
  ptBR: RawStudyLessonInput;
  en: RawStudyLessonInput;
}

const RAW_STUDY_PRESETS: readonly StudyPresetEntry[] = [
  {
    id: 'london-system',
    category: 'opening',
    eco: 'D02',
    defaultPerspective: 'w',
    ptBR: {
      id: 'london-system',
      source: 'curated',
      category: 'opening',
      eco: 'D02',
      perspective: 'both',
      title: 'Sistema London',
      topic: 'Sistema London (Brancas e Pretas)',
      overview:
        'Sistema sólido e flexível com pirâmide de peões (d4-e3-c3) e desenvolvimento imediato do bispo para f4. Excelente para aprender planos claros sem decorar dezenas de linhas forçadas.',
      whitePlans: [
        'Montar a pirâmide d4-e3-c3 mantendo o bispo de f4 ativo fora da cadeia.',
        'Instalar o cavalo em e5 apoiado pelo peão de f4 para lançar ataque na ala do rei.',
        'Responder a ...Qb6 com Qb3 (ou ...Bd6 com Bxd6/Bg3) preservando a estrutura.',
      ],
      blackPlans: [
        'Contestar o centro rapidamente com ...c5 e ...Nc6 antes que as Brancas consolidem.',
        'Explorar a saída do bispo de c1 pressionando b2 com ...Qb6.',
        'Buscar a troca do bispo de f4 com ...Bd6 ou preparar a ruptura ...e5.',
      ],
      commonMistakes: [
        {
          san: 'e3',
          moveLabel: '2. e3 antes de Bf4',
          whyBad: 'Tranca o bispo de casas escuras atrás da cadeia de peões, transformando o London num Colle passivo.',
          betterSan: 'Bf4',
        },
        {
          san: 'Bxb2',
          moveLabel: '5...Qxb2 prematuro',
          whyBad: 'Capturar b2 com peças ainda sem desenvolver costuma permitir contrajogo rápido nas colunas abertas.',
          betterSan: 'Nc6',
        },
      ],
      suggestedQuestions: [
        'Como as Pretas devem reagir com ...Qb6 contra o London?',
        'Qual é o momento certo para jogar Ne5 e f4?',
        'Quando vale trocar em d6 após ...Bd6?',
      ],
      mainLine: [
        {
          san: 'd4',
          comment: 'Controla e5 e c5 e abre caminho para o bispo de c1.',
          whiteIdea: 'Ocupar o centro e preparar Bf4 no lance seguinte.',
          blackIdea: 'Impedir e4 imediato com ...d5 ou ...Nf6.',
        },
        {
          san: 'd5',
          comment: 'Resposta clássica firme que trava e4 e garante espaço central.',
          blackIdea: 'Preparar desenvolvimento sólido e futura ruptura ...c5.',
          alternatives: [
            {
              label: '1...Nf6 (Índia)',
              comment: 'Mantém flexibilidade contra o London, podendo seguir com ...g6 ou ...e6/...c5.',
              san: 'Nf6',
              continuationSan: ['Bf4', 'g6', 'e3', 'Bg7', 'Nf3', 'O-O'],
            },
          ],
        },
        {
          san: 'Bf4',
          comment: 'Lance assinatura do Sistema London: desenvolve o bispo fora da futura cadeia e3-d4.',
          whiteIdea: 'Mirar c7 e controlar e5 antes de fechar com e3.',
          blackIdea: 'Considerar ...c5 imediato ou desenvolvimento tranquilo com ...Nf6.',
        },
        {
          san: 'Nf6',
          comment: 'Desenvolve com controle de e4 e prepara o roque curto.',
          alternatives: [
            {
              label: '2...c5 (desafiando o centro)',
              comment: 'Uma das melhores respostas práticas das Pretas, pressionando d4 logo cedo.',
              san: 'c5',
              continuationSan: ['e3', 'Nc6', 'c3', 'Qb6', 'Qb3', 'c4'],
            },
          ],
        },
        {
          san: 'e3',
          comment: 'Reforça d4 e abre a diagonal para o bispo de f1.',
          whiteIdea: 'Concluir a pirâmide sólida com c3 e desenvolver Nf3/Nd2.',
        },
        {
          san: 'c5',
          comment: 'Principal ruptura temática das Pretas contra o London.',
          blackIdea: 'Pressionar d4 e abrir espaço para ...Nc6 e ...Qb6.',
          threat: 'Ameaça ...cxd4 ou ...Qb6 mirando b2.',
          alternatives: [
            {
              label: '3...Bf5 (espelhando)',
              comment: 'Equilibra o centro, mas dá às Brancas chance de atacar b7 com c4 e Qb3.',
              san: 'Bf5',
              continuationSan: ['c4', 'e6', 'Nc3', 'c6', 'Qb3', 'Qb6'],
            },
          ],
        },
        {
          san: 'c3',
          comment: 'Completa o triângulo b2-c3-d4, garantindo retomada de peão em d4.',
          whiteIdea: 'Manter a estrutura firme mesmo após ...cxd4.',
        },
        {
          san: 'Nc6',
          comment: 'Aumenta a pressão em d4 e prepara ...e6 ou ...Qb6.',
          alternatives: [
            {
              label: '4...Qb6 (ataque a b2)',
              comment: 'Testa diretamente a saída precoce do bispo de c1.',
              san: 'Qb6',
              continuationSan: ['Qb3', 'c4', 'Qc2', 'g6', 'Nbd2', 'Bf5'],
            },
          ],
        },
        {
          san: 'Nd2',
          comment: 'Desenvolve apoiando c4 e preparando a entrada de Ngf3-e5.',
          whiteIdea: 'Conectar peças sem bloquear o avanço c4 futuro ou o posto e5.',
        },
        {
          san: 'e6',
          comment: 'Abre caminho para ...Bd6 desafiar o bispo forte de f4.',
        },
        {
          san: 'Ngf3',
          comment: 'Controla e5 e prepara Ne5, Bd3 e roque curto.',
          whiteIdea: 'Plano típico: Bd3, O-O e salto de cavalo para e5.',
        },
        {
          san: 'Bd6',
          comment: 'Desafia diretamente o bispo de f4 e luta pela casa e5.',
          blackIdea: 'Trocar peças e aliviar a pressão central.',
        },
        {
          san: 'Bg3',
          comment: 'Recuo clássico: se Pretas tomarem ...Bxg3, Brancas recapturam hxg3 abrindo a coluna h!',
          whiteIdea: 'Aceitar troca apenas se abrir a coluna h para a torre ou manter controle de e5.',
        },
        {
          san: 'O-O',
          comment: 'Coloca o rei em segurança e deixa a posição pronta para o meio-jogo temático.',
          blackIdea: 'Preparar ...Re8 ou ...Qc7 visando a ruptura libertadora ...e5.',
        },
      ],
    },
    en: {
      id: 'london-system',
      source: 'curated',
      category: 'opening',
      eco: 'D02',
      perspective: 'both',
      title: 'London System',
      topic: 'London System (White & Black)',
      overview:
        'A rock-solid, flexible system featuring the d4-e3-c3 pyramid and early Bf4 development. Ideal for mastering clear strategic plans without heavy memorization.',
      whitePlans: [
        'Build the d4-e3-c3 pyramid while keeping the dark-squared bishop active on f4.',
        'Plant a knight on e5 supported by f4 for a kingside attack.',
        'Meet ...Qb6 calmly with Qb3 and keep structural stability.',
      ],
      blackPlans: [
        'Challenge the center early with ...c5 and ...Nc6.',
        'Target b2 with ...Qb6 after White’s bishop leaves c1.',
        'Challenge the f4 bishop with ...Bd6 and prepare the freeing ...e5 break.',
      ],
      commonMistakes: [
        {
          san: 'e3',
          moveLabel: '2. e3 before Bf4',
          whyBad: 'Locks the dark-squared bishop inside the pawn chain.',
          betterSan: 'Bf4',
        },
        {
          san: 'Qxb2',
          moveLabel: 'Early ...Qxb2',
          whyBad: 'Grabbing b2 while underdeveloped gives White dangerous initiative on open lines.',
          betterSan: 'Nc6',
        },
      ],
      suggestedQuestions: [
        'How should Black answer the London with ...Qb6?',
        'When is the right time for Ne5 and f4?',
        'Should White take on d6 or retreat to g3?',
      ],
      mainLine: [
        { san: 'd4', comment: 'Controls e5 and c5 while opening the c1 bishop diagonal.' },
        {
          san: 'd5',
          comment: 'Classical central reply preventing e4.',
          alternatives: [
            {
              label: '1...Nf6 (Indian)',
              comment: 'Flexible setup leaving ...g6 or ...e6/...c5 open.',
              san: 'Nf6',
              continuationSan: ['Bf4', 'g6', 'e3', 'Bg7', 'Nf3', 'O-O'],
            },
          ],
        },
        { san: 'Bf4', comment: 'Signature London move developing the bishop outside the future chain.' },
        {
          san: 'Nf6',
          comment: 'Controls e4 and prepares quick castling.',
          alternatives: [
            {
              label: '2...c5 (active)',
              comment: 'Immediate strike at White’s d4 pawn.',
              san: 'c5',
              continuationSan: ['e3', 'Nc6', 'c3', 'Qb6', 'Qb3', 'c4'],
            },
          ],
        },
        { san: 'e3', comment: 'Supports d4 and opens the f1 bishop diagonal.' },
        {
          san: 'c5',
          comment: 'The key thematic pawn break against the London.',
          threat: 'Prepares ...Qb6 targeting b2 and pressure on d4.',
        },
        { san: 'c3', comment: 'Completes the solid d4-e3-c3 triangle.' },
        {
          san: 'Nc6',
          comment: 'Increases central pressure and keeps ...Qb6 ready.',
          alternatives: [
            {
              label: '4...Qb6 (b2 pressure)',
              comment: 'Directly tests White’s early Bf4 sortie.',
              san: 'Qb6',
              continuationSan: ['Qb3', 'c4', 'Qc2', 'g6', 'Nbd2', 'Bf5'],
            },
          ],
        },
        { san: 'Nd2', comment: 'Supports e4 and avoids blocking the c-pawn.' },
        { san: 'e6', comment: 'Prepares ...Bd6 to contest the f4 bishop.' },
        { san: 'Ngf3', comment: 'Targets e5 and clears the way for Bd3 and O-O.' },
        { san: 'Bd6', comment: 'Challenges the f4 bishop and contests e5.' },
        { san: 'Bg3', comment: 'Classic retreat: after ...Bxg3, hxg3 opens the h-file for White’s rook!' },
        { san: 'O-O', comment: 'Completes Black’s king safety entering a rich strategic middlegame.' },
      ],
    },
  },
  {
    id: 'italian-game',
    category: 'opening',
    eco: 'C53',
    defaultPerspective: 'w',
    ptBR: {
      id: 'italian-game',
      source: 'curated',
      category: 'opening',
      eco: 'C53',
      perspective: 'both',
      title: 'Abertura Italiana (Giuoco Piano)',
      topic: 'Abertura Italiana (Brancas e Pretas)',
      overview:
        'Uma das aberturas mais instrutivas da história: ensina controle do centro, desenvolvimento rápido, pressão em f7 e manobras estratégicas com c3-d4 ou d3.',
      whitePlans: [
        'Mirar f7 com Bc4 e apoiar a ruptura central d4 com c3.',
        'Garantir o roque rápido e usar a manobra Nbd2-f1-g3.',
      ],
      blackPlans: [
        'Desenvolver o bispo para c5 controlando d4.',
        'Manter e5 sólido com ...d6 e preparar ...a6 ou ...d5.',
      ],
      commonMistakes: [
        {
          san: 'Bxf7+',
          moveLabel: 'Sacrifício prematuro em f7',
          whyBad: 'Sem apoio adicional (como cavalo em g5), entrega o bispo por um peão sem compensação.',
          betterSan: 'O-O',
        },
      ],
      suggestedQuestions: [
        'Qual a diferença entre jogar c3+d4 rápido ou Giuoco Pianissimo com d3?',
        'Como defender a pressão contra f7 com as Pretas?',
      ],
      mainLine: [
        { san: 'e4', comment: 'Controla o centro e abre diagonais para dama e bispo.' },
        { san: 'e5', comment: 'Disputa imediata pelo centro.' },
        { san: 'Nf3', comment: 'Desenvolve atacando e5.' },
        { san: 'Nc6', comment: 'Defende e5 desenvolvendo naturalmente.' },
        { san: 'Bc4', comment: 'Pressiona a casa mais fraca das Pretas: f7.' },
        {
          san: 'Bc5',
          comment: 'Giuoco Piano: contra-ataca f2 e disputa o centro.',
          alternatives: [
            {
              label: '3...Nf6 (Dois Cavalos)',
              comment: 'Luta mais aguda contra e4, convidando Ng5.',
              san: 'Nf6',
              continuationSan: ['d3', 'Bc5', 'c3', 'd6', 'O-O', 'O-O'],
            },
          ],
        },
        { san: 'c3', comment: 'Prepara d4 com ganho de tempo sobre o bispo.' },
        { san: 'Nf6', comment: 'Contra-ataca e4 antes de rocar.' },
        { san: 'd3', comment: 'Giuoco Pianissimo: sólido e cheio de manobras posicional.' },
        { san: 'd6', comment: 'Sustenta e5 e abre caminho para o bispo de c8.' },
      ],
    },
    en: {
      id: 'italian-game',
      source: 'curated',
      category: 'opening',
      eco: 'C53',
      perspective: 'both',
      title: 'Italian Game (Giuoco Piano)',
      topic: 'Italian Game (White & Black)',
      overview:
        'A classic teaching opening emphasizing rapid development, central tension, pressure on f7, and harmonious middlegame maneuvering.',
      whitePlans: [
        'Aim at f7 with Bc4 and prepare c3+d4.',
        'Castle early and consider Nbd2-f1-g3 maneuvering.',
      ],
      blackPlans: [
        'Place the bishop actively on c5 targeting f2 and d4.',
        'Support e5 solidly with ...d6 and prepare ...d5 when ready.',
      ],
      commonMistakes: [
        {
          san: 'Bxf7+',
          moveLabel: 'Premature Bxf7+',
          whyBad: 'Without backup pieces joining the attack, it drops a bishop for a pawn.',
          betterSan: 'O-O',
        },
      ],
      suggestedQuestions: [
        'Should White play d3 (Pianissimo) or rush d4?',
        'How does Black neutralize the Italian bishop?',
      ],
      mainLine: [
        { san: 'e4', comment: 'Claims central space and opens lines.' },
        { san: 'e5', comment: 'Symmetrical fight for the center.' },
        { san: 'Nf3', comment: 'Develops with tempo on e5.' },
        { san: 'Nc6', comment: 'Defends e5 cleanly.' },
        { san: 'Bc4', comment: 'Targets the weak f7 square.' },
        {
          san: 'Bc5',
          comment: 'Giuoco Piano: eyes f2 and controls d4.',
          alternatives: [
            {
              label: '3...Nf6 (Two Knights)',
              comment: 'Sharp counterattack on e4.',
              san: 'Nf6',
              continuationSan: ['d3', 'Bc5', 'c3', 'd6', 'O-O', 'O-O'],
            },
          ],
        },
        { san: 'c3', comment: 'Prepares central expansion with d4.' },
        { san: 'Nf6', comment: 'Attacks e4 while developing.' },
        { san: 'd3', comment: 'Giuoco Pianissimo: flexible positional battle.' },
        { san: 'd6', comment: 'Solidifies e5 and frees the c8 bishop.' },
      ],
    },
  },
  {
    id: 'sicilian-dragon',
    category: 'opening',
    eco: 'B70',
    defaultPerspective: 'b',
    ptBR: {
      id: 'sicilian-dragon',
      source: 'curated',
      category: 'opening',
      eco: 'B70',
      perspective: 'b',
      title: 'Defesa Siciliana (Dragão)',
      topic: 'Defesa Siciliana Dragão',
      overview:
        'Contra-ataque assimétrico onde as Pretas colocam o bispo na grande diagonal h8-a1 e buscam pressão na coluna c enquanto as Brancas geralmente atacam na ala do rei.',
      whitePlans: [
        'Planejar Ataque Iugoslavo (Be3, f3, Qd2, O-O-O) com h4-h5.',
        'Trocar o bispo de casas escuras do fianqueto com Bh6.',
      ],
      blackPlans: [
        'Pressionar a coluna c aberta e a grande diagonal a1-h8.',
        'Responder a O-O-O com ...Rxc3 ou ...d5 quando o centro permitir.',
      ],
      commonMistakes: [
        {
          san: 'Bg7',
          moveLabel: 'Ignorar a corrida de ataque',
          whyBad: 'Em roques opostos, jogar passivo permite às Brancas abrir a coluna h primeiro.',
          betterSan: 'Rc8',
        },
      ],
      suggestedQuestions: [
        'Quando as Pretas podem sacrificar a qualidade em c3?',
        'Como desacelerar o avanço h4-h5 das Brancas?',
      ],
      mainLine: [
        { san: 'e4', comment: 'Busca vantagem de espaço central.' },
        { san: 'c5', comment: 'Siciliana: combate assimétrico por d4 sem espelhar e5.' },
        { san: 'Nf3', comment: 'Prepara a abertura do centro com d4.' },
        { san: 'd6', comment: 'Controla e5 e prepara ...Nf6.' },
        { san: 'd4', comment: 'Abre o centro trocando o peão d pelo peão c das Pretas.' },
        { san: 'cxd4', comment: 'Cria a coluna c semiaberta para as torres pretas.' },
        { san: 'Nxd4', comment: 'Centraliza o cavalo.' },
        { san: 'Nf6', comment: 'Ataca e4 com ganho de tempo.' },
        { san: 'Nc3', comment: 'Defende e4 desenvolvendo.' },
        { san: 'g6', comment: 'Inicia o fianqueto do Dragão na diagonal h8-a1.' },
      ],
    },
    en: {
      id: 'sicilian-dragon',
      source: 'curated',
      category: 'opening',
      eco: 'B70',
      perspective: 'b',
      title: 'Sicilian Defense (Dragon)',
      topic: 'Sicilian Dragon',
      overview:
        'A dynamic, asymmetric battle where Black fianchettoes on g7 and builds counterplay down the c-file while White often targets the kingside.',
      whitePlans: [
        'Launch the Yugoslav Attack (Be3, f3, Qd2, O-O-O) pushing h4-h5.',
        'Aim to trade Black’s strong g7 bishop with Bh6.',
      ],
      blackPlans: [
        'Combine c-file rook pressure with the a1-h8 diagonal.',
        'Seek timely ...Rxc3 exchange sacrifices or central ...d5 breaks.',
      ],
      commonMistakes: [
        {
          san: 'a6',
          moveLabel: 'Playing too slowly',
          whyBad: 'In opposite-side castling races, tempo matters more than routine pawn moves.',
          betterSan: 'Rc8',
        },
      ],
      suggestedQuestions: [
        'When does the ...Rxc3 exchange sacrifice work?',
        'How should Black slow down h4-h5?',
      ],
      mainLine: [
        { san: 'e4', comment: 'Claims central space.' },
        { san: 'c5', comment: 'Asymmetric fight for d4.' },
        { san: 'Nf3', comment: 'Prepares d4.' },
        { san: 'd6', comment: 'Controls e5.' },
        { san: 'd4', comment: 'Opens the center.' },
        { san: 'cxd4', comment: 'Opens the semi-open c-file for Black.' },
        { san: 'Nxd4', comment: 'Centralizes the knight.' },
        { san: 'Nf6', comment: 'Attacks e4 with tempo.' },
        { san: 'Nc3', comment: 'Defends e4.' },
        { san: 'g6', comment: 'Dragon fianchetto preparing ...Bg7.' },
      ],
    },
  },
  {
    id: 'lucena-position',
    category: 'endgame',
    defaultPerspective: 'w',
    ptBR: {
      id: 'lucena-position',
      source: 'curated',
      category: 'endgame',
      perspective: 'w',
      startingFen: '3K4/3P1k2/8/8/8/8/r7/2R5 w - - 0 1',
      title: 'Posição de Lucena (Ponte)',
      topic: 'Final de torres — Posição de Lucena',
      overview:
        'A técnica mais famosa para vencer finais de torre com peão na 7ª fileira: corte o rei rival, traga sua torre para a 4ª fileira e construa a "ponte" para bloquear os xeques traseiros!',
      whitePlans: [
        'Afastar o rei preto com 1. Rf1+ ou subir a torre para a 4ª fileira.',
        'Liberar a casa de promoção d8 e usar a torre em d4 para bloquear os xeques.',
      ],
      blackPlans: [
        'Tentar impedir a saída do rei branco mantendo a torre ativa na coluna do peão.',
      ],
      commonMistakes: [
        {
          san: 'Kc7',
          moveLabel: 'Sair cedo demais sem plano de ponte',
          whyBad: 'Se o rei preto encostar ou der xeques contínuos sem escudo, o ganho pode escapar.',
          betterSan: 'Rf1+',
        },
      ],
      suggestedQuestions: [
        'Por que a torre branca precisa subir exatamente para a 4ª fileira?',
        'E se as Pretas aguardarem na coluna a?',
      ],
      mainLine: [
        {
          san: 'Rf1+',
          comment: 'Primeiro empurra o rei preto ainda mais para longe da coluna d.',
          whiteIdea: 'Manter o rei adversário cortado do peão passado.',
        },
        {
          san: 'Kg7',
          comment: 'O rei preto não consegue se aproximar pela coluna e por causa da torre.',
        },
        {
          san: 'Rf4',
          comment: 'A torre branca sobe para a 4ª fileira — preparando a famosa ponte em d4!',
          whiteIdea: 'Quando o rei branco escapar, Rf4->d4 bloqueará os xeques.',
        },
        {
          san: 'Ra1',
          comment: 'Pretas aguardam prontas para atacar por trás.',
        },
        {
          san: 'Kc7',
          comment: 'Libera a casa d8 para o peão e começa a marcha do rei.',
        },
        {
          san: 'Rc1+',
          comment: 'Tentativa típica de xeque traseiro.',
        },
        {
          san: 'Kd6',
          comment: 'O rei marcha seguro em direção à torre em d4/f4 para fechar a ponte.',
        },
      ],
    },
    en: {
      id: 'lucena-position',
      source: 'curated',
      category: 'endgame',
      perspective: 'w',
      startingFen: '3K4/3P1k2/8/8/8/8/r7/2R5 w - - 0 1',
      title: 'Lucena Position (The Bridge)',
      topic: 'Rook endgame — Lucena position',
      overview:
        'The quintessential winning technique in rook endgames with a pawn on the 7th rank: drive the enemy king away, lift the rook to the 4th rank, and build the shield ("bridge") against checks.',
      whitePlans: [
        'Push the black king back with Rf1+ and prepare the 4th-rank rook bridge.',
        'Escort the white king safely out from in front of the pawn.',
      ],
      blackPlans: [
        'Check tirelessly from behind to prevent the white king from escaping.',
      ],
      commonMistakes: [
        {
          san: 'Kc7',
          moveLabel: 'Stepping out prematurely',
          whyBad: 'Without the rook bridge prepared, checks can drag the position toward a draw.',
          betterSan: 'Rf1+',
        },
      ],
      suggestedQuestions: [
        'Why is the 4th rank the magic square for the rook bridge?',
        'What is the difference between Lucena and Philidor?',
      ],
      mainLine: [
        { san: 'Rf1+', comment: 'Drives the black king further away from the d-file.' },
        { san: 'Kg7', comment: 'Black cannot step closer across the cut-off file.' },
        { san: 'Rf4', comment: 'Lifts the rook to the 4th rank to prepare the bridge!' },
        { san: 'Ra1', comment: 'Black waits along the a-file.' },
        { san: 'Kc7', comment: 'Frees the promotion square d8.' },
        { san: 'Rc1+', comment: 'Typical checking attempt from behind.' },
        { san: 'Kd6', comment: 'Marches toward the rook shelter to complete the bridge.' },
      ],
    },
  },
  {
    id: 'philidor-defense-endgame',
    category: 'endgame',
    defaultPerspective: 'b',
    ptBR: {
      id: 'philidor-defense-endgame',
      source: 'curated',
      category: 'endgame',
      perspective: 'b',
      startingFen: '4k3/6R1/8/4PK2/8/8/r7/8 b - - 0 1',
      title: 'Posição de Philidor (Defesa)',
      topic: 'Final de torres — Defesa de Philidor',
      overview:
        'A técnica defensiva fundamental em finais de torres com peão a menos: coloque a torre na 6ª fileira para impedir a entrada do rei branco; quando o peão avançar para e6, desça para a 1ª fileira e dê xeques traseiros!',
      whitePlans: [
        'Tentar avançar o peão para e6 sem permitir xeques traseiros confortáveis.',
      ],
      blackPlans: [
        'Manter o rei exatamente na frente do peão (e7/e8).',
        'Segurar a 6ª fileira com a torre até o peão avançar — depois descer para a 1ª fileira!',
      ],
      commonMistakes: [
        {
          san: 'Kf8',
          moveLabel: 'Abandonar a frente do peão',
          whyBad: 'Deixar o rei branco invadir a 6ª fileira junto do peão cria posição perdedora de Lucena.',
          betterSan: 'Ra6',
        },
      ],
      suggestedQuestions: [
        'Quando exatamente devo descer a torre para dar xeques por trás?',
        'Como empatar se o peão for na coluna b ou g?',
      ],
      mainLine: [
        { san: 'Ra6', comment: 'Torre na 6ª fileira: corta a entrada do rei branco!' },
        { san: 'e6', comment: 'Brancas avançam o peão tentando quebrar a barreira.' },
        { san: 'Ra1', comment: 'Regra de Philidor: desça imediatamente para a 1ª fileira para dar xeques!' },
        { san: 'Kf6', comment: 'Brancas ameaçam mate ou promoção.' },
        { san: 'Rf1+', comment: 'Xeques traseiros incessantes garantem o empate teórico!' },
      ],
    },
    en: {
      id: 'philidor-defense-endgame',
      source: 'curated',
      category: 'endgame',
      perspective: 'b',
      startingFen: '4k3/6R1/8/4PK2/8/8/r7/8 b - - 0 1',
      title: 'Philidor Position (Defense)',
      topic: 'Rook endgame — Philidor defense',
      overview:
        'The must-know drawing method in rook endgames down a pawn: blockade on the 6th rank until the pawn pushes to e6, then drop behind to check endlessly.',
      whitePlans: ['Advance the pawn and king together without allowing easy checks from behind.'],
      blackPlans: ['Keep the king in front of the pawn and hold the 6th rank with the rook.'],
      commonMistakes: [
        {
          san: 'Kf8',
          moveLabel: 'Leaving the pawn’s file',
          whyBad: 'Lets White’s king invade the 6th rank alongside the pawn.',
          betterSan: 'Ra6',
        },
      ],
      suggestedQuestions: [
        'When should the defending rook drop to the back rank?',
        'How does Philidor prevent Lucena?',
      ],
      mainLine: [
        { san: 'Ra6', comment: 'Locks down the 6th rank preventing White’s king from stepping up.' },
        { san: 'e6', comment: 'White pushes the pawn to break the barrier.' },
        { san: 'Ra1', comment: 'Drop straight to the 1st rank ready to check from behind!' },
        { san: 'Kf6', comment: 'White steps in with the king.' },
        { san: 'Rf1+', comment: 'Relentless back-rank checks secure the draw!' },
      ],
    },
  },
  {
    id: 'pawn-opposition',
    category: 'endgame',
    defaultPerspective: 'w',
    ptBR: {
      id: 'pawn-opposition',
      source: 'curated',
      category: 'endgame',
      perspective: 'w',
      startingFen: '4k3/8/8/4P3/4K3/8/8/8 w - - 0 1',
      title: 'Oposição em Finais de Peões',
      topic: 'Final de peões — Oposição direta',
      overview:
        'Um dos conceitos mais essenciais do xadrez: o rei que toma a oposição (e deixa a vez para o rival) empurra o rei adversário para trás ou para o lado, abrindo caminho para promover o peão!',
      whitePlans: ['Usar o rei à frente do peão para conquistar casas críticas e manter a oposição.'],
      blackPlans: ['Manter o rei diretamente à frente do peão branco e tomar a oposição quando possível.'],
      commonMistakes: [
        {
          san: 'e6',
          moveLabel: 'Avançar o peão antes do rei',
          whyBad: 'Jogar e6 cedo cede a oposição às Pretas e transforma posição ganha em empate.',
          betterSan: 'Kd5',
        },
      ],
      suggestedQuestions: [
        'Por que avançar o peão primeiro estraga a oposição?',
        'O que são casas críticas em finais de peões?',
      ],
      mainLine: [
        { san: 'Kd5', comment: 'Mantém o rei ativo à frente ou ao lado do peão sem entregar a oposição.' },
        { san: 'Kd7', comment: 'Pretas tentam manter o bloqueio.' },
        { san: 'e6+', comment: 'Com o rei avançado, o peão agora força recuo.' },
        { san: 'Ke7', comment: 'Única casa firme para bloquear.' },
        { san: 'Ke5', comment: 'Toma a oposição direta mantendo pressão máxima!' },
        { san: 'Ke8', comment: 'O rei preto é forçado a ceder espaço.' },
        { san: 'Kd6', comment: 'Entra nas casas críticas preparando e7.' },
      ],
    },
    en: {
      id: 'pawn-opposition',
      source: 'curated',
      category: 'endgame',
      perspective: 'w',
      startingFen: '4k3/8/8/4P3/4K3/8/8/8 w - - 0 1',
      title: 'Opposition in Pawn Endgames',
      topic: 'Pawn endgame — Direct opposition',
      overview:
        'Taking direct opposition forces the defending king backward or aside, opening the critical squares required to promote your pawn.',
      whitePlans: ['Lead with your king ahead of the pawn and hold the opposition.'],
      blackPlans: ['Keep the king directly facing the pawn and seize opposition when able.'],
      commonMistakes: [
        {
          san: 'e6',
          moveLabel: 'Pushing the pawn prematurely',
          whyBad: 'Lets Black seize opposition and draw an otherwise winning position.',
          betterSan: 'Kd5',
        },
      ],
      suggestedQuestions: [
        'Why must the king move before the pawn?',
        'What are key squares in king-and-pawn endgames?',
      ],
      mainLine: [
        { san: 'Kd5', comment: 'Keeps the king active without wasting the opposition.' },
        { san: 'Kd7', comment: 'Black tries to hold the front.' },
        { san: 'e6+', comment: 'Forces the black king to give ground.' },
        { san: 'Ke7', comment: 'Blocks right in front of the pawn.' },
        { san: 'Ke5', comment: 'Seizes direct opposition!' },
        { san: 'Ke8', comment: 'Forced to step back.' },
        { san: 'Kd6', comment: 'Invades the critical squares.' },
      ],
    },
  },
];

/**
 * Returns all curated, chess.js-validated study presets localized for `pt-BR` or `en`.
 */
export function getStudyPresets(locale: 'pt-BR' | 'en'): StudyLesson[] {
  return RAW_STUDY_PRESETS.map((entry) =>
    validateStudyLesson(locale === 'pt-BR' ? entry.ptBR : entry.en),
  );
}

/**
 * Finds and returns a single validated curated preset by ID.
 */
export function getStudyPresetById(id: string, locale: 'pt-BR' | 'en'): StudyLesson | null {
  const entry = RAW_STUDY_PRESETS.find((p) => p.id === id);
  if (!entry) return null;
  return validateStudyLesson(locale === 'pt-BR' ? entry.ptBR : entry.en);
}
