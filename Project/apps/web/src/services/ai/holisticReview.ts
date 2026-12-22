import {
  formatHolisticDigestForPrompt,
  formatReferencesForPrompt,
  formatScore,
  type CompactMoveDigest,
  type DecisiveMomentType,
  type GamePhase,
  type HolisticGameDigest,
  type MatchedGameReferences,
  type MoveCategory,
} from '@chess/review-core';
import {
  asNonEmptyString,
  asValidPly,
  extractJsonObject,
  extractJsonStringField,
  looksLikeRawJson,
} from './jsonRecovery';
import { buildPedagogicalNotationRule } from './moveNotation';
import { callAiProvider } from './transport';
import type {
  AiCoachConfig,
  AiExplainPayload,
  AiExplanationResult,
  AiProvider,
  CoachTone,
  HolisticAiReport,
  HolisticCoverageMode,
  HolisticDecisiveMoment,
  HolisticHistoricalGameItem,
  HolisticMoveNote,
  HolisticPhaseReview,
  HolisticPlayerAssessment,
  HolisticProgressEvent,
  HolisticStudyPlanItem,
  HolisticTechniqueItem,
} from './types';

const CATEGORY_TEXT: Record<'pt-BR' | 'en', Record<MoveCategory, string>> = {
  'pt-BR': {
    brilliant: 'Brilhante (!!)',
    great: 'Ótimo (!)',
    best: 'Melhor',
    excellent: 'Excelente',
    good: 'Bom',
    book: 'Teórico',
    inaccuracy: 'Imprecisão (?!) ',
    mistake: 'Erro (?)',
    miss: 'Chance perdida (✕)',
    blunder: 'Capivarada (??)',
  },
  en: {
    brilliant: 'Brilliant (!!)',
    great: 'Great (!)',
    best: 'Best',
    excellent: 'Excellent',
    good: 'Good',
    book: 'Book',
    inaccuracy: 'Inaccuracy (?!) ',
    mistake: 'Mistake (?)',
    miss: 'Miss (✕)',
    blunder: 'Blunder (??)',
  },
};

export function buildAiCoachPrompt(payload: AiExplainPayload): {
  system: string;
  user: string;
  engineEval: string;
} {
  const { move, locale, tone, opening, question, candidateVerification } = payload;
  const evalBefore = formatScore(move.evalBefore);
  const evalAfter = formatScore(move.evalAfter);
  const category: MoveCategory = move.category ?? 'good';
  const catLabel = CATEGORY_TEXT[locale][category];
  const pvText =
    move.pvSan && move.pvSan.length > 0
      ? move.pvSan.join(' ')
      : move.bestMoveSan ?? move.bestMoveUci ?? '—';
  const factsText = (move.tacticalFacts ?? []).join(', ') || 'none';

  const notationRule = buildPedagogicalNotationRule(locale);
  const system =
    locale === 'pt-BR'
      ? `Você é um Coach de Xadrez ${tone === 'casual' ? 'descontraído e encorajador' : 'didático e claro'}. Nunca invente variantes ou altere a classificação já decidida pelo Stockfish. Use APENAS os dados fornecidos e responda em no máximo 2 frases diretas.\n${notationRule}`
      : `You are a ${tone === 'casual' ? 'friendly, casual' : 'clear, didactic'} Chess Coach. Never invent variations or override Stockfish's classification. Use ONLY the provided engine data and reply in at most 2 concise sentences.\n${notationRule}`;

  const lines = [
    `FEN_BEFORE: ${move.fenBefore}`,
    `FEN_AFTER: ${move.fenAfter}`,
    `PLAYED_MOVE: ${move.moveNumber}${move.color === 'w' ? '.' : '...'} ${move.san}`,
    `CLASSIFICATION: ${catLabel}`,
    `BEST_MOVE: ${move.bestMoveSan ?? move.bestMoveUci ?? '—'}`,
    `EVAL_BEFORE: ${evalBefore} | EVAL_AFTER: ${evalAfter} | WIN_LOSS: ${move.winLoss}%`,
    `BEST_LINE_SAN: ${pvText}`,
    `TACTICAL_FACTS: ${factsText}`,
  ];

  if (opening) {
    lines.push(`OPENING: ${opening.eco} ${opening.name}`);
  }
  if (candidateVerification) {
    lines.push(
      `USER_CANDIDATE_VERIFIED_BY_STOCKFISH: ${candidateVerification.candidateSan} -> eval ${candidateVerification.candidateEval}, line: ${candidateVerification.candidateLineSan.join(' ') || '—'}`,
    );
  }
  if (question) {
    lines.push(`USER_QUESTION: ${question}`);
  }

  return {
    system,
    user: lines.join('\n'),
    engineEval: evalAfter,
  };
}

export async function explainMoveWithAi(
  payload: AiExplainPayload,
  config: AiCoachConfig,
  signal?: AbortSignal,
): Promise<AiExplanationResult> {
  const { system, user, engineEval } = buildAiCoachPrompt(payload);
  return callAiProvider(
    {
      system,
      user,
      engineEval,
      maxTokens: 350,
      temperature: 0.3,
      responseFormat: 'text',
      signal,
    },
    config,
  );
}

const VALID_PHASES = new Set<GamePhase>(['opening', 'middlegame', 'endgame']);
const VALID_DECISIVE_TYPES = new Set<DecisiveMomentType>([
  'opening_deviation',
  'turning_point',
  'decisive_blunder',
  'missed_win',
  'brilliant_moment',
  'endgame_collapse',
]);
const VALID_FOCUS_AREAS = new Set<HolisticStudyPlanItem['focusArea']>([
  'opening',
  'middlegame',
  'endgame',
  'tactics',
  'calculation',
]);

export function buildHolisticGamePrompt(
  digest: HolisticGameDigest,
  matchedRefs: MatchedGameReferences,
  options: { locale: 'pt-BR' | 'en'; tone: CoachTone },
): { system: string; user: string } {
  const { locale, tone } = options;
  const toneDesc =
    locale === 'pt-BR'
      ? tone === 'casual'
        ? 'descontraído, encorajador e direto'
        : 'didático, claro e estruturado como um treinador experiente'
      : tone === 'casual'
        ? 'friendly, encouraging, and direct'
        : 'didactic, clear, and structured like an experienced coach';

  const notableMoves = digest.moves
    .filter((m) => m.isNotable)
    .map((m) => `${m.ply}:${m.label}`);

  const notationRule = buildPedagogicalNotationRule(locale);

  const system =
    locale === 'pt-BR'
      ? `Você é um Mestre e Treinador de Xadrez ${toneDesc}.
Sua tarefa é fazer uma REVISÃO HOLÍSTICA DA PARTIDA INTEIRA em português do Brasil, conectando abertura, meio-jogo, final, pontos de virada e referências educativas.
REGRAS RÍGIDAS:
1. Use EXCLUSIVAMENTE as avaliações, melhores lances, categorias e fases fornecidos pelo Stockfish no prompt. Nunca altere uma classificação nem invente lances que não foram fornecidos.
2. Em "moveNotes", comente TODOS os lances listados em NOTABLE_PLIES_TO_COMMENT, explicando cada lance DENTRO do contexto da partida inteira (ex.: relação com erros anteriores, segurança do rei, desvio da abertura ou impacto no final).
3. Em "references.techniques" e "references.historicalGames", priorize usar os itens fornecidos em CURATED_VERIFIED_REFERENCES preservando exatamente seus campos "id". Se quiser adicionar algum conceito ou partida histórica extra, OMITA o campo "id".
4. Não invente anos, torneios ou placares incertos para partidas extras.
5. ${notationRule}
6. Responda APENAS com JSON válido (sem texto antes/depois) seguindo exatamente o esquema abaixo:
{
  "headline": "string curta de impacto",
  "characterTags": ["até 4 tags curtas"],
  "executiveSummary": "2 a 4 frases narrando o arco completo da partida",
  "whiteAssessment": { "summary": "...", "strength": "...", "weakness": "..." },
  "blackAssessment": { "summary": "...", "strength": "...", "weakness": "..." },
  "phases": [{ "phase": "opening|middlegame|endgame", "verdict": "curto", "narrative": "...", "keyLesson": "..." }],
  "decisiveMoments": [{ "ply": 1, "type": "opening_deviation|turning_point|decisive_blunder|missed_win|brilliant_moment|endgame_collapse", "title": "...", "impact": "...", "betterIdea": "..." }],
  "moveNotes": [{ "ply": 1, "contextNote": "análise contextual do lance", "connectionToGame": "como conecta com o restante da partida" }],
  "references": {
    "openingNote": "análise da abertura e desvio ocorrido",
    "techniques": [{ "id": "opcional_se_curado", "name": "...", "explanation": "...", "relatedPlies": [1] }],
    "historicalGames": [{ "id": "opcional_se_curado", "title": "...", "meta": "...", "connection": "...", "takeaway": "..." }]
  },
  "studyPlan": [{ "title": "...", "reason": "...", "focusArea": "opening|middlegame|endgame|tactics|calculation" }]
}`
      : `You are a Chess Master and Coach with a ${toneDesc} tone.
Produce a HOLISTIC FULL-GAME REVIEW in English connecting opening, middlegame, endgame, turning points, and educational references.
STRICT RULES:
1. Rely EXCLUSIVELY on the Stockfish evaluations, best moves, categories, and phase metrics provided. Never override classifications or fabricate engine lines.
2. In "moveNotes", cover ALL plies listed in NOTABLE_PLIES_TO_COMMENT, framing each move inside the arc of the whole game (prior mistakes, king safety, opening deviation, or endgame impact).
3. In "references.techniques" and "references.historicalGames", prioritize items from CURATED_VERIFIED_REFERENCES keeping their exact "id". For any extra suggestion NOT in the curated list, OMIT the "id" field.
4. Never fabricate years, events, or results for unverified historical games.
5. ${notationRule}
6. Reply ONLY with valid JSON matching this schema:
{
  "headline": "short impactful headline",
  "characterTags": ["up to 4 short tags"],
  "executiveSummary": "2-4 sentences summarizing the full game arc",
  "whiteAssessment": { "summary": "...", "strength": "...", "weakness": "..." },
  "blackAssessment": { "summary": "...", "strength": "...", "weakness": "..." },
  "phases": [{ "phase": "opening|middlegame|endgame", "verdict": "short", "narrative": "...", "keyLesson": "..." }],
  "decisiveMoments": [{ "ply": 1, "type": "opening_deviation|turning_point|decisive_blunder|missed_win|brilliant_moment|endgame_collapse", "title": "...", "impact": "...", "betterIdea": "..." }],
  "moveNotes": [{ "ply": 1, "contextNote": "contextual commentary", "connectionToGame": "how it links to the rest of the game" }],
  "references": {
    "openingNote": "how the opening and deviation shaped the game",
    "techniques": [{ "id": "optional_if_curated", "name": "...", "explanation": "...", "relatedPlies": [1] }],
    "historicalGames": [{ "id": "optional_if_curated", "title": "...", "meta": "...", "connection": "...", "takeaway": "..." }]
  },
  "studyPlan": [{ "title": "...", "reason": "...", "focusArea": "opening|middlegame|endgame|tactics|calculation" }]
}`;

  const digestBlock = formatHolisticDigestForPrompt(digest, locale, {
    includeAllMoves: true,
    maxMovesChars: 16000,
  });
  const refsBlock = formatReferencesForPrompt(matchedRefs, locale);

  const user = [
    digestBlock,
    '',
    `NOTABLE_PLIES_TO_COMMENT: ${notableMoves.length > 0 ? notableMoves.join(', ') : 'none'}`,
    '',
    refsBlock,
  ].join('\n');

  return { system, user };
}

function buildFallbackCuratedReferences(
  matchedRefs: MatchedGameReferences,
  locale: 'pt-BR' | 'en',
): HolisticAiReport['references'] {
  return {
    openingNote: matchedRefs.openingPlan
      ? locale === 'pt-BR'
        ? `${matchedRefs.openingPlan.familyNamePt}: ${matchedRefs.openingPlan.whitePlanPt}`
        : `${matchedRefs.openingPlan.familyNameEn}: ${matchedRefs.openingPlan.whitePlanEn}`
      : undefined,
    techniques: matchedRefs.techniques.map((t) => ({
      id: t.ref.id,
      name: locale === 'pt-BR' ? t.ref.namePt : t.ref.nameEn,
      explanation: locale === 'pt-BR' ? t.ref.summaryPt : t.ref.summaryEn,
      relatedPlies: t.relatedPlies,
      source: 'curated' as const,
    })),
    historicalGames: matchedRefs.historicalGames.map((g) => ({
      id: g.id,
      title: `${g.white} vs ${g.black}`,
      meta: `${g.year} · ${g.event} · ${g.eco} ${g.openingName} (${g.result})`,
      connection: locale === 'pt-BR' ? g.connectionPt : g.connectionEn,
      takeaway: locale === 'pt-BR' ? g.lessonPt : g.lessonEn,
      source: 'curated' as const,
    })),
  };
}

export function parseHolisticAiReport(
  rawText: string,
  digest: HolisticGameDigest,
  matchedRefs: MatchedGameReferences,
  locale: 'pt-BR' | 'en',
): HolisticAiReport {
  const curatedFallback = buildFallbackCuratedReferences(matchedRefs, locale);
  const parsed = extractJsonObject(rawText);

  if (!parsed) {
    const safeSummary = looksLikeRawJson(rawText)
      ? (extractJsonStringField(rawText, 'executiveSummary') ??
          (locale === 'pt-BR'
            ? 'A resposta da IA veio em JSON incompleto. Tente regerar (ou reduza o esforço de raciocínio / troque o modelo).'
            : 'The AI response returned incomplete JSON. Try regenerating (or lower reasoning effort / switch models).'))
      : rawText.trim();
    return {
      headline:
        (looksLikeRawJson(rawText) ? extractJsonStringField(rawText, 'headline') : null) ??
        (locale === 'pt-BR' ? 'Resumo holístico da partida' : 'Holistic Game Review'),
      characterTags: [],
      executiveSummary: safeSummary,
      whiteAssessment: {
        summary: `${digest.whiteName}: ${digest.accuracyWhite}%`,
        strength: '',
        weakness: '',
      },
      blackAssessment: {
        summary: `${digest.blackName}: ${digest.accuracyBlack}%`,
        strength: '',
        weakness: '',
      },
      phases: [],
      decisiveMoments: [],
      moveNotes: [],
      references: curatedFallback,
      studyPlan: [],
    };
  }

  const readAssessment = (
    raw: unknown,
    fallbackName: string,
    acc: number,
  ): HolisticPlayerAssessment => {
    const obj = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
    return {
      summary: asNonEmptyString(obj.summary, `${fallbackName}: ${acc}%`),
      strength: asNonEmptyString(obj.strength),
      weakness: asNonEmptyString(obj.weakness),
    };
  };

  const phasesRaw = Array.isArray(parsed.phases) ? parsed.phases : [];
  const presentPhases = new Set(digest.phases.map((p) => p.phase));
  const phases: HolisticPhaseReview[] = [];
  for (const item of phasesRaw) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    const phase = obj.phase as GamePhase;
    if (!VALID_PHASES.has(phase) || !presentPhases.has(phase)) continue;
    if (phases.some((p) => p.phase === phase)) continue;
    phases.push({
      phase,
      verdict: asNonEmptyString(obj.verdict),
      narrative: asNonEmptyString(obj.narrative),
      keyLesson: asNonEmptyString(obj.keyLesson),
    });
  }

  const momentsRaw = Array.isArray(parsed.decisiveMoments) ? parsed.decisiveMoments : [];
  const decisiveMoments: HolisticDecisiveMoment[] = [];
  const seenMomentPlies = new Set<number>();
  for (const item of momentsRaw) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    const ply = asValidPly(obj.ply, digest.totalPlies);
    if (!ply || seenMomentPlies.has(ply)) continue;
    seenMomentPlies.add(ply);
    const typeRaw = obj.type as DecisiveMomentType;
    decisiveMoments.push({
      ply,
      type: VALID_DECISIVE_TYPES.has(typeRaw) ? typeRaw : 'turning_point',
      title: asNonEmptyString(obj.title),
      impact: asNonEmptyString(obj.impact),
      betterIdea: asNonEmptyString(obj.betterIdea) || undefined,
    });
  }
  decisiveMoments.sort((a, b) => a.ply - b.ply);

  const notesRaw = Array.isArray(parsed.moveNotes) ? parsed.moveNotes : [];
  const moveNotes: HolisticMoveNote[] = [];
  const seenNotePlies = new Set<number>();
  for (const item of notesRaw) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    const ply = asValidPly(obj.ply, digest.totalPlies);
    const contextNote = asNonEmptyString(obj.contextNote);
    if (!ply || !contextNote || seenNotePlies.has(ply)) continue;
    seenNotePlies.add(ply);
    moveNotes.push({
      ply,
      contextNote,
      connectionToGame: asNonEmptyString(obj.connectionToGame) || undefined,
    });
  }
  moveNotes.sort((a, b) => a.ply - b.ply);

  const rawRefs = (
    parsed.references && typeof parsed.references === 'object' ? parsed.references : {}
  ) as Record<string, unknown>;
  const curatedTechMap = new Map(matchedRefs.techniques.map((t) => [t.ref.id, t]));
  const curatedGameMap = new Map(matchedRefs.historicalGames.map((g) => [g.id, g]));

  const techniques: HolisticTechniqueItem[] = [];
  const includedTechIds = new Set<string>();
  if (Array.isArray(rawRefs.techniques)) {
    for (const item of rawRefs.techniques) {
      if (!item || typeof item !== 'object') continue;
      const obj = item as Record<string, unknown>;
      const id = asNonEmptyString(obj.id) || undefined;
      const curated = id ? curatedTechMap.get(id) : undefined;
      const relatedPlies = Array.isArray(obj.relatedPlies)
        ? obj.relatedPlies
            .map((p) => asValidPly(p, digest.totalPlies))
            .filter((p): p is number => p !== null)
            .slice(0, 6)
        : (curated?.relatedPlies ?? []);

      if (curated) {
        if (includedTechIds.has(curated.ref.id)) continue;
        includedTechIds.add(curated.ref.id);
        techniques.push({
          id: curated.ref.id,
          name: locale === 'pt-BR' ? curated.ref.namePt : curated.ref.nameEn,
          explanation: asNonEmptyString(
            obj.explanation,
            locale === 'pt-BR' ? curated.ref.summaryPt : curated.ref.summaryEn,
          ),
          relatedPlies: relatedPlies.length > 0 ? relatedPlies : curated.relatedPlies,
          source: 'curated',
        });
      } else {
        const name = asNonEmptyString(obj.name);
        const explanation = asNonEmptyString(obj.explanation);
        if (!name || !explanation) continue;
        techniques.push({
          name,
          explanation,
          relatedPlies,
          source: 'ai',
        });
      }
    }
  }
  for (const fallbackTech of curatedFallback.techniques) {
    if (fallbackTech.id && !includedTechIds.has(fallbackTech.id)) {
      techniques.push(fallbackTech);
    }
  }

  const historicalGames: HolisticHistoricalGameItem[] = [];
  const includedGameIds = new Set<string>();
  if (Array.isArray(rawRefs.historicalGames)) {
    for (const item of rawRefs.historicalGames) {
      if (!item || typeof item !== 'object') continue;
      const obj = item as Record<string, unknown>;
      const id = asNonEmptyString(obj.id) || undefined;
      const curated = id ? curatedGameMap.get(id) : undefined;
      if (curated) {
        if (includedGameIds.has(curated.id)) continue;
        includedGameIds.add(curated.id);
        historicalGames.push({
          id: curated.id,
          title: `${curated.white} vs ${curated.black}`,
          meta: `${curated.year} · ${curated.event} · ${curated.eco} ${curated.openingName} (${curated.result})`,
          connection: asNonEmptyString(
            obj.connection,
            locale === 'pt-BR' ? curated.connectionPt : curated.connectionEn,
          ),
          takeaway: asNonEmptyString(
            obj.takeaway,
            locale === 'pt-BR' ? curated.lessonPt : curated.lessonEn,
          ),
          source: 'curated',
        });
      } else {
        const title = asNonEmptyString(obj.title);
        const connection = asNonEmptyString(obj.connection);
        if (!title || !connection) continue;
        historicalGames.push({
          title,
          meta: asNonEmptyString(obj.meta),
          connection,
          takeaway: asNonEmptyString(obj.takeaway),
          source: 'ai',
        });
      }
    }
  }
  for (const fallbackGame of curatedFallback.historicalGames) {
    if (fallbackGame.id && !includedGameIds.has(fallbackGame.id)) {
      historicalGames.push(fallbackGame);
    }
  }

  const studyPlan: HolisticStudyPlanItem[] = [];
  if (Array.isArray(parsed.studyPlan)) {
    for (const item of parsed.studyPlan.slice(0, 4)) {
      if (!item || typeof item !== 'object') continue;
      const obj = item as Record<string, unknown>;
      const title = asNonEmptyString(obj.title);
      const reason = asNonEmptyString(obj.reason);
      if (!title || !reason) continue;
      const focusRaw = obj.focusArea as HolisticStudyPlanItem['focusArea'];
      studyPlan.push({
        title,
        reason,
        focusArea: VALID_FOCUS_AREAS.has(focusRaw) ? focusRaw : 'tactics',
      });
    }
  }

  const characterTags = Array.isArray(parsed.characterTags)
    ? parsed.characterTags
        .map((t) => asNonEmptyString(t))
        .filter(Boolean)
        .slice(0, 5)
    : [];

  return {
    headline: asNonEmptyString(
      parsed.headline,
      locale === 'pt-BR' ? 'Revisão holística da partida' : 'Holistic Game Review',
    ),
    characterTags,
    executiveSummary: asNonEmptyString(parsed.executiveSummary),
    whiteAssessment: readAssessment(parsed.whiteAssessment, digest.whiteName, digest.accuracyWhite),
    blackAssessment: readAssessment(parsed.blackAssessment, digest.blackName, digest.accuracyBlack),
    phases,
    decisiveMoments,
    moveNotes,
    references: {
      openingNote: asNonEmptyString(rawRefs.openingNote) || curatedFallback.openingNote,
      techniques: techniques.slice(0, 8),
      historicalGames: historicalGames.slice(0, 5),
    },
    studyPlan,
  };
}

export async function generateHolisticGameReview(
  digest: HolisticGameDigest,
  matchedRefs: MatchedGameReferences,
  config: AiCoachConfig,
  options: {
    locale: 'pt-BR' | 'en';
    coverageMode: HolisticCoverageMode;
    onProgress?: (progress: HolisticProgressEvent) => void;
    signal?: AbortSignal;
  },
): Promise<{ report: HolisticAiReport; model: string; provider: AiProvider }> {
  const { locale, coverageMode, onProgress, signal } = options;
  const { system, user } = buildHolisticGamePrompt(digest, matchedRefs, {
    locale,
    tone: config.tone,
  });

  onProgress?.({ stage: 'main', done: 0, total: 1 });
  const mainResult = await callAiProvider(
    {
      system,
      user,
      engineEval: digest.result,
      maxTokens: 4096,
      temperature: 0.3,
      responseFormat: 'json',
      signal,
    },
    config,
  );

  const report = parseHolisticAiReport(mainResult.text, digest, matchedRefs, locale);
  onProgress?.({ stage: 'main', done: 1, total: 1 });

  if (coverageMode === 'full' && !signal?.aborted) {
    const existingPlies = new Set(report.moveNotes.map((n) => n.ply));
    const missingMoves = digest.moves.filter((m) => !existingPlies.has(m.ply));
    const batchSize = 20;
    const totalBatches = Math.ceil(missingMoves.length / batchSize);

    for (let i = 0; i < totalBatches; i += 1) {
      if (signal?.aborted) break;
      const chunk = missingMoves.slice(i * batchSize, (i + 1) * batchSize);
      onProgress?.({ stage: 'batch', done: i, total: totalBatches });

      const batchNotationRule = buildPedagogicalNotationRule(locale);
      const batchSystem =
        locale === 'pt-BR'
          ? `Você é um Coach de Xadrez. Com base no resumo geral da partida, escreva uma nota curta e contextual (1 frase) para cada lance solicitado, conectando-o à fase e ao plano do jogo. ${batchNotationRule} Responda APENAS em JSON: { "moveNotes": [{ "ply": 1, "contextNote": "...", "connectionToGame": "..." }] }`
          : `You are a Chess Coach. Using the game summary, write a short contextual note (1 sentence) for each requested move connecting it to the phase and game plan. ${batchNotationRule} Reply ONLY in JSON: { "moveNotes": [{ "ply": 1, "contextNote": "...", "connectionToGame": "..." }] }`;

      const chunkLines = chunk
        .map(
          (m) =>
            `p${m.ply} ${m.label} [${m.phase}/${m.category}] ${m.evalBefore}->${m.evalAfter}${m.bestMoveSan ? ` best=${m.bestMoveSan}` : ''}`,
        )
        .join('\n');

      const batchUser = [
        `HEADLINE: ${report.headline}`,
        `SUMMARY: ${report.executiveSummary}`,
        digest.opening ? `OPENING: ${digest.opening.eco} ${digest.opening.name}` : '',
        `ENDGAME_TYPE: ${digest.endgameType}`,
        '',
        'MOVES_TO_COMMENT:',
        chunkLines,
      ]
        .filter(Boolean)
        .join('\n');

      const batchRes = await callAiProvider(
        {
          system: batchSystem,
          user: batchUser,
          engineEval: digest.result,
          maxTokens: 2048,
          temperature: 0.25,
          responseFormat: 'json',
          signal,
        },
        config,
      );

      const batchJson = extractJsonObject(batchRes.text);
      const batchNotes = Array.isArray(batchJson?.moveNotes) ? batchJson.moveNotes : [];
      for (const item of batchNotes) {
        if (!item || typeof item !== 'object') continue;
        const obj = item as Record<string, unknown>;
        const ply = asValidPly(obj.ply, digest.totalPlies);
        const contextNote = asNonEmptyString(obj.contextNote);
        if (!ply || !contextNote || existingPlies.has(ply)) continue;
        existingPlies.add(ply);
        report.moveNotes.push({
          ply,
          contextNote,
          connectionToGame: asNonEmptyString(obj.connectionToGame) || undefined,
        });
      }
      onProgress?.({ stage: 'batch', done: i + 1, total: totalBatches });
    }

    report.moveNotes.sort((a, b) => a.ply - b.ply);
  }

  return {
    report,
    model: mainResult.model,
    provider: mainResult.provider,
  };
}

export async function explainMoveInGameContext(
  params: {
    digest: HolisticGameDigest;
    targetMove?: CompactMoveDigest | null;
    reportSummary?: string;
    locale: 'pt-BR' | 'en';
    tone: CoachTone;
    question?: string;
    candidateVerification?: {
      candidateSan: string;
      candidateEval: string;
      candidateLineSan: string[];
    };
  },
  config: AiCoachConfig,
  signal?: AbortSignal,
): Promise<AiExplanationResult> {
  const { digest, targetMove, reportSummary, locale, tone, question, candidateVerification } =
    params;

  const notationRule = buildPedagogicalNotationRule(locale);
  const system =
    locale === 'pt-BR'
      ? `Você é um Coach de Xadrez ${tone === 'casual' ? 'descontraído e claro' : 'didático e objetivo'}. Responda considerando TODO o contexto da partida (abertura, meio-jogo, final e pontos decisivos). Use apenas os dados do Stockfish fornecidos e nunca invente variantes. Responda em 2 a 4 frases diretas.\n${notationRule}`
      : `You are a ${tone === 'casual' ? 'friendly, clear' : 'didactic, concise'} Chess Coach. Answer using the ENTIRE game context (opening, middlegame, endgame, and decisive moments). Rely only on the provided Stockfish data and never fabricate lines. Reply in 2 to 4 concise sentences.\n${notationRule}`;

  const lines: string[] = [
    formatHolisticDigestForPrompt(digest, locale, { includeAllMoves: true, maxMovesChars: 9000 }),
  ];

  if (reportSummary) {
    lines.push('', `HOLISTIC_SUMMARY: ${reportSummary}`);
  }
  if (targetMove) {
    lines.push(
      '',
      `FOCUS_MOVE: ply=${targetMove.ply} ${targetMove.label} [${targetMove.phase}/${targetMove.category}] eval ${targetMove.evalBefore}->${targetMove.evalAfter} (winLoss=${targetMove.winLoss}%) best=${targetMove.bestMoveSan ?? '—'} pv=${targetMove.pvSan.join(' ') || '—'} facts=${targetMove.tacticalFacts.join(',') || 'none'}`,
    );
  }
  if (candidateVerification) {
    lines.push(
      `USER_CANDIDATE_VERIFIED_BY_STOCKFISH: ${candidateVerification.candidateSan} -> eval ${candidateVerification.candidateEval}, line: ${candidateVerification.candidateLineSan.join(' ') || '—'}`,
    );
  }
  if (question) {
    lines.push(`USER_QUESTION: ${question}`);
  }

  return callAiProvider(
    {
      system,
      user: lines.join('\n'),
      engineEval: targetMove?.evalAfter ?? digest.result,
      maxTokens: 700,
      temperature: 0.3,
      responseFormat: 'text',
      signal,
    },
    config,
  );
}

export function formatHolisticReportAsMarkdown(
  report: HolisticAiReport,
  digest: HolisticGameDigest,
  locale: 'pt-BR' | 'en',
): string {
  const isPt = locale === 'pt-BR';
  const lines: string[] = [
    `# ${report.headline}`,
    `**${digest.whiteName} vs ${digest.blackName}** · ${digest.result} · Stockfish D${digest.depth}`,
    '',
    report.executiveSummary,
  ];

  if (report.phases.length > 0) {
    lines.push('', isPt ? '## Diagnóstico por Fase' : '## Phase Breakdown');
    for (const p of report.phases) {
      lines.push(`### ${p.phase.toUpperCase()} — ${p.verdict}`, p.narrative);
      if (p.keyLesson) lines.push(`- *${p.keyLesson}*`);
    }
  }

  if (report.decisiveMoments.length > 0) {
    lines.push('', isPt ? '## Momentos Decisivos' : '## Decisive Moments');
    for (const dm of report.decisiveMoments) {
      const m = digest.moves.find((entry) => entry.ply === dm.ply);
      lines.push(`- **${m?.label ?? `Ply ${dm.ply}`}** — ${dm.title}: ${dm.impact}`);
    }
  }

  if (report.references.historicalGames.length > 0) {
    lines.push('', isPt ? '## Partidas Históricas de Referência' : '## Historical Reference Games');
    for (const g of report.references.historicalGames) {
      const tag = g.source === 'curated' ? (isPt ? 'Verificada' : 'Verified') : 'AI';
      lines.push(`- **${g.title}** (${g.meta}) [${tag}] — ${g.connection}`);
    }
  }

  if (report.studyPlan.length > 0) {
    lines.push('', isPt ? '## Plano de Estudo' : '## Study Plan');
    for (const s of report.studyPlan) {
      lines.push(`- **${s.title}**: ${s.reason}`);
    }
  }

  return lines.join('\n');
}
