import { INITIAL_FEN } from '@chess/chess-core';
import {
  validateStudyLesson,
  type RawStudyLessonInput,
  type StudyLesson,
  type StudyPerspective,
} from '@chess/review-core';
import {
  asNonEmptyString,
  extractJsonObject,
  extractJsonStringField,
  looksLikeRawJson,
} from './jsonRecovery';
import { buildPedagogicalNotationRule } from './moveNotation';
import { callAiProvider } from './transport';
import type {
  AiCoachConfig,
  AiExplanationResult,
  AiProvider,
  CoachTone,
  GenerateStudyLessonParams,
} from './types';

export function buildStudyLessonPrompt(params: GenerateStudyLessonParams): {
  system: string;
  user: string;
} {
  const {
    topic,
    perspective,
    length,
    startingFen = INITIAL_FEN,
    moveHistorySan,
    gameContextSummary,
    locale,
    tone,
  } = params;
  const maxMainMoves = length === 'deep' ? 12 : 8;
  const minMainMoves = length === 'deep' ? 8 : 6;
  const perspLabel =
    perspective === 'w' ? 'White' : perspective === 'b' ? 'Black' : 'both White and Black';

  const notationRule = buildPedagogicalNotationRule(locale);

  const system =
    locale === 'pt-BR'
      ? `Você é um Mestre e Professor de Xadrez ${tone === 'casual' ? 'didático e descontraído' : 'claro e estruturado'}.
Crie uma LIÇÃO INTERATIVA DE ESTUDO em JSON válido para ser reproduzida em um tabuleiro real de xadrez.
REGRAS CRÍTICAS:
1. TODOS os lances em "san", "continuationSan" e "betterSan" devem estar em notação SAN INGLESA padrão (K, Q, R, B, N, O-O, O-O-O), 100% LEGAIS a partir de "startingFen", sem número de lance.
2. Toda a prosa ("title", "overview", "comment", "whiteIdea", "blackIdea", "threat", "whitePlans", "blackPlans", "commonMistakes[].whyBad", "suggestedQuestions") deve estar em português do Brasil.
3. ${notationRule}
4. Em "mainLine", gere de ${minMainMoves} a ${maxMainMoves} meios-lances (plies) coerentes e reais, incluindo alternativas importantes ("alternatives") quando houver escolhas relevantes para Brancas ou Pretas.
5. Destaque planos e possibilidades para AMBOS os lados com foco especial em ${perspLabel}.
6. Responda APENAS com JSON válido seguindo o esquema:
{
  "title": "título curto",
  "overview": "2 a 3 frases sobre a ideia do tema/abertura",
  "startingFen": "${startingFen}",
  "whitePlans": ["até 3 planos práticos das Brancas"],
  "blackPlans": ["até 3 planos práticos das Pretas"],
  "commonMistakes": [{ "san": "Nf3", "moveLabel": "2. Nf3", "whyBad": "...", "betterSan": "Bf4" }],
  "mainLine": [
    {
      "san": "d4",
      "comment": "explicação clara do lance",
      "whiteIdea": "opcional",
      "blackIdea": "opcional",
      "threat": "opcional",
      "alternatives": [
        { "label": "ex.: 2...c5 (ativa)", "comment": "por que esta alternativa importa", "san": "c5", "continuationSan": ["e3", "Nc6"] }
      ]
    }
  ],
  "suggestedQuestions": ["3 perguntas boas para o aluno continuar estudando"]
}`
      : `You are a ${tone === 'casual' ? 'friendly, didactic' : 'clear, structured'} Chess Master and Coach.
Create an INTERACTIVE STUDY LESSON in valid JSON to be replayed on a live chess board.
CRITICAL RULES:
1. ALL moves in "san", "continuationSan", and "betterSan" must be strictly legal standard English SAN (K, Q, R, B, N, O-O, O-O-O) starting from "startingFen", with no move numbers.
2. Write all explanations in English.
3. ${notationRule}
4. Include ${minMainMoves} to ${maxMainMoves} plies in "mainLine", plus relevant "alternatives" showing key responses for both sides.
5. Cover plans and options for BOTH sides with extra focus on ${perspLabel}.
6. Reply ONLY with valid JSON matching:
{
  "title": "short title",
  "overview": "2-3 sentences summarizing the concept/opening",
  "startingFen": "${startingFen}",
  "whitePlans": ["up to 3 practical plans for White"],
  "blackPlans": ["up to 3 practical plans for Black"],
  "commonMistakes": [{ "san": "e3", "moveLabel": "2. e3", "whyBad": "...", "betterSan": "Bf4" }],
  "mainLine": [
    {
      "san": "d4",
      "comment": "clear explanation",
      "whiteIdea": "optional",
      "blackIdea": "optional",
      "threat": "optional",
      "alternatives": [
        { "label": "e.g. 2...c5 (active)", "comment": "why this branch matters", "san": "c5", "continuationSan": ["e3", "Nc6"] }
      ]
    }
  ],
  "suggestedQuestions": ["3 helpful follow-up questions"]
}`;

  const userLines = [
    `TOPIC: ${topic}`,
    `PERSPECTIVE: ${perspLabel}`,
    `LENGTH: ${length}`,
    `STARTING_FEN: ${startingFen}`,
  ];
  if (moveHistorySan && moveHistorySan.length > 0) {
    userLines.push(`PLAYED_SO_FAR: ${moveHistorySan.join(' ')}`);
  }
  if (gameContextSummary) {
    userLines.push(`GAME_CONTEXT: ${gameContextSummary}`);
  }

  return { system, user: userLines.join('\n') };
}

export async function generateStudyLessonWithAi(
  params: GenerateStudyLessonParams,
  config: AiCoachConfig,
  signal?: AbortSignal,
): Promise<{ lesson: StudyLesson; model: string; provider: AiProvider }> {
  const { system, user } = buildStudyLessonPrompt(params);
  const result = await callAiProvider(
    {
      system,
      user,
      engineEval: '*',
      maxTokens: params.length === 'deep' ? 6144 : 4096,
      temperature: 0.3,
      responseFormat: 'json',
      signal,
    },
    config,
  );

  const parsed = extractJsonObject(result.text);
  const fallbackFen = params.startingFen ?? INITIAL_FEN;
  if (!parsed) {
    if (looksLikeRawJson(result.text)) {
      const recoveredOverview = extractJsonStringField(result.text, 'overview');
      const recoveredTitle = extractJsonStringField(result.text, 'title');
      if (!recoveredOverview) {
        throw new Error(
          params.locale === 'pt-BR'
            ? 'A resposta da IA veio em JSON inválido ou cortado. Tente gerar novamente.'
            : 'AI returned invalid or truncated JSON. Please try generating again.',
        );
      }
      const lesson = validateStudyLesson(
        {
          id: `ai-study-${Date.now()}`,
          source: 'ai',
          title: recoveredTitle ?? params.topic,
          topic: params.topic,
          perspective: params.perspective,
          startingFen: fallbackFen,
          overview: recoveredOverview,
          mainLine: [],
        },
        fallbackFen,
      );
      return { lesson, model: result.model, provider: result.provider };
    }
    const lesson = validateStudyLesson(
      {
        id: `ai-study-${Date.now()}`,
        source: 'ai',
        title: params.topic,
        topic: params.topic,
        perspective: params.perspective,
        startingFen: fallbackFen,
        overview: result.text.trim(),
        mainLine: [],
      },
      fallbackFen,
    );
    return { lesson, model: result.model, provider: result.provider };
  }

  const rawInput: RawStudyLessonInput = {
    id: `ai-study-${Date.now()}`,
    source: 'ai',
    title: asNonEmptyString(parsed.title, params.topic),
    topic: params.topic,
    perspective: params.perspective,
    startingFen: asNonEmptyString(parsed.startingFen, fallbackFen),
    overview: asNonEmptyString(parsed.overview),
    whitePlans: Array.isArray(parsed.whitePlans)
      ? parsed.whitePlans.filter((x): x is string => typeof x === 'string')
      : [],
    blackPlans: Array.isArray(parsed.blackPlans)
      ? parsed.blackPlans.filter((x): x is string => typeof x === 'string')
      : [],
    commonMistakes: Array.isArray(parsed.commonMistakes)
      ? (parsed.commonMistakes as RawStudyLessonInput['commonMistakes'])
      : [],
    mainLine: Array.isArray(parsed.mainLine)
      ? (parsed.mainLine as RawStudyLessonInput['mainLine'])
      : [],
    suggestedQuestions: Array.isArray(parsed.suggestedQuestions)
      ? parsed.suggestedQuestions.filter((x): x is string => typeof x === 'string')
      : [],
  };

  const lesson = validateStudyLesson(rawInput, fallbackFen);
  return { lesson, model: result.model, provider: result.provider };
}

export async function askStudyPositionWithAi(
  params: {
    topic: string;
    fen: string;
    playedMovesSan: string[];
    perspective: StudyPerspective;
    question: string;
    engineLines?: Array<{ evalText: string; pvSan: string[] }>;
    locale: 'pt-BR' | 'en';
    tone: CoachTone;
  },
  config: AiCoachConfig,
  signal?: AbortSignal,
): Promise<AiExplanationResult> {
  const { topic, fen, playedMovesSan, perspective, question, engineLines, locale, tone } = params;
  const notationRule = buildPedagogicalNotationRule(locale);
  const system =
    locale === 'pt-BR'
      ? `Você é um Coach de Xadrez ${tone === 'casual' ? 'didático e descontraído' : 'objetivo e claro'}. Responda à dúvida do aluno com base EXATAMENTE no FEN atual e nas linhas do Stockfish fornecidas. Explique possibilidades concretas para Brancas e Pretas em 2 a 4 frases.\n${notationRule}`
      : `You are a ${tone === 'casual' ? 'friendly, didactic' : 'clear, focused'} Chess Coach. Answer the student's question based EXACTLY on the current FEN and provided Stockfish lines. Explain concrete options for White and Black in 2 to 4 sentences.\n${notationRule}`;

  const lines: string[] = [
    `STUDY_TOPIC: ${topic}`,
    `PERSPECTIVE: ${perspective === 'w' ? 'White' : perspective === 'b' ? 'Black' : 'Both sides'}`,
    `CURRENT_FEN: ${fen}`,
    `MOVES_SO_FAR: ${playedMovesSan.length > 0 ? playedMovesSan.join(' ') : '(starting position)'}`,
  ];
  if (engineLines && engineLines.length > 0) {
    lines.push('STOCKFISH_TOP_LINES:');
    for (const l of engineLines) {
      lines.push(`- (${l.evalText}) ${l.pvSan.join(' ')}`);
    }
  }
  lines.push(`STUDENT_QUESTION: ${question}`);

  return callAiProvider(
    {
      system,
      user: lines.join('\n'),
      engineEval: engineLines?.[0]?.evalText ?? '*',
      maxTokens: 700,
      temperature: 0.3,
      responseFormat: 'text',
      signal,
    },
    config,
  );
}
