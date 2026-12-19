import { useCallback, useEffect, useRef, useState } from 'react';
import {
  convertUciPvToSan,
  formatScore,
  type BasicGameReview,
  type CompactMoveDigest,
  type HolisticGameDigest,
  type MatchedGameReferences,
  type ReviewedMove,
} from '@chess/review-core';
import { useClipboardFeedback } from '../../hooks/useClipboardFeedback';
import {
  explainMoveInGameContext,
  extractCandidateMoveFromQuestion,
  formatHolisticReportAsMarkdown,
  generateHolisticGameReview,
  isAiConfigured,
  loadAiConfig,
  type AiCoachConfig,
  type HolisticAiReport,
  type HolisticCoverageMode,
  type HolisticFollowUpItem,
  type HolisticProgressEvent,
} from '../../services/aiCoach';
import { analyzeSinglePosition } from '../../services/engineService';
import {
  getLatestHolisticReportForGame,
  saveCachedHolisticReport,
  type CachedHolisticAiReport,
  type StoredGame,
} from '../../services/storage';
import { formatAiError } from '../../utils/chessDisplay';

function buildHolisticReportKey(
  gameId: string,
  review: BasicGameReview,
  config: AiCoachConfig,
  locale: 'pt-BR' | 'en',
  coverageMode: HolisticCoverageMode,
): string {
  return `${gameId}:${review.analyzedAt}:D${review.depth}:${config.provider}:${config.model}:${config.tone}:${config.reasoningEffort ?? 'auto'}:${locale}:${coverageMode}`;
}

export function useReviewAi(params: {
  game: StoredGame;
  review: BasicGameReview | undefined;
  holisticDigest: HolisticGameDigest | null;
  matchedReferences: MatchedGameReferences | null;
  displayedMoveForCard: ReviewedMove | null;
  analysisDepth: number;
  locale: 'pt-BR' | 'en';
  aiErrorLabel: string;
  readOnlyShared: boolean;
  onNeedAiConfig: () => void;
}) {
  const {
    game,
    review,
    holisticDigest,
    matchedReferences,
    displayedMoveForCard,
    analysisDepth,
    locale,
    aiErrorLabel,
    readOnlyShared,
    onNeedAiConfig,
  } = params;

  const [aiConfig, setAiConfig] = useState<AiCoachConfig>(() => loadAiConfig());
  const [coverageMode, setCoverageMode] = useState<HolisticCoverageMode>('hybrid');
  const [cachedReportEntry, setCachedReportEntry] = useState<CachedHolisticAiReport | null>(null);
  const [aiGenerating, setAiGenerating] = useState(false);
  const [aiProgress, setAiProgress] = useState<HolisticProgressEvent | null>(null);
  const [aiError, setAiError] = useState<string | null>(null);
  const [explainingPly, setExplainingPly] = useState<number | null>(null);
  const [questionBusy, setQuestionBusy] = useState(false);
  const { copied: markdownCopied, copy: copyMarkdownText } = useClipboardFeedback();
  const aiAbortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    aiAbortRef.current?.abort();
    setAiError(null);
    setAiGenerating(false);
    setAiProgress(null);
    setExplainingPly(null);
    setQuestionBusy(false);
    return () => {
      aiAbortRef.current?.abort();
    };
  }, [game.id, game.moves.length, game.review]);

  useEffect(() => {
    let cancelled = false;
    if (readOnlyShared) {
      setCachedReportEntry(null);
      return;
    }
    void getLatestHolisticReportForGame(game.id)
      .then((entry) => {
        if (!cancelled) {
          setCachedReportEntry(entry ?? null);
          if (entry) setCoverageMode(entry.coverageMode);
        }
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [game.id, readOnlyShared]);

  const activeSharedAiReport = readOnlyShared ? (game.sharedAiReport ?? null) : null;
  const displayedAiReport: HolisticAiReport | null = activeSharedAiReport
    ? activeSharedAiReport
    : (cachedReportEntry?.report ?? null);
  const displayedAiMeta = activeSharedAiReport
    ? {
        model: activeSharedAiReport.meta.model,
        provider: activeSharedAiReport.meta.provider,
        coverageMode: activeSharedAiReport.meta.coverageMode,
        reviewDepth: activeSharedAiReport.meta.reviewDepth,
        createdAt: activeSharedAiReport.meta.createdAt,
        isShared: true,
      }
    : cachedReportEntry
      ? {
          model: cachedReportEntry.model,
          provider: cachedReportEntry.provider,
          coverageMode: cachedReportEntry.coverageMode,
          reviewDepth: cachedReportEntry.reviewDepth,
          createdAt: cachedReportEntry.createdAt,
          isShared: false,
        }
      : null;

  const hasRealHolisticReport = Boolean(
    displayedAiReport &&
      (displayedAiReport.executiveSummary.trim().length > 0 ||
        displayedAiReport.phases.length > 0 ||
        displayedAiReport.decisiveMoments.length > 0),
  );

  const generateReport = useCallback(
    async (mode: HolisticCoverageMode) => {
      if (!review || !holisticDigest || !matchedReferences) return;
      if (!isAiConfigured(aiConfig)) {
        onNeedAiConfig();
        return;
      }
      aiAbortRef.current?.abort();
      const controller = new AbortController();
      aiAbortRef.current = controller;

      setAiGenerating(true);
      setAiProgress({ stage: 'main', done: 0, total: 1 });
      setAiError(null);
      setCoverageMode(mode);

      try {
        const { report, model, provider } = await generateHolisticGameReview(
          holisticDigest,
          matchedReferences,
          aiConfig,
          {
            locale,
            coverageMode: mode,
            onProgress: (evt) => setAiProgress(evt),
            signal: controller.signal,
          },
        );
        if (controller.signal.aborted) return;

        const entry: CachedHolisticAiReport = {
          key: buildHolisticReportKey(game.id, review, aiConfig, locale, mode),
          gameId: game.id,
          reviewDepth: review.depth,
          reviewAnalyzedAt: review.analyzedAt,
          report,
          followUps: cachedReportEntry?.gameId === game.id ? cachedReportEntry.followUps : [],
          model,
          provider,
          tone: aiConfig.tone,
          coverageMode: mode,
          locale,
          createdAt: new Date().toISOString(),
        };
        await saveCachedHolisticReport(entry);
        setCachedReportEntry(entry);
      } catch (err) {
        if ((err as Error)?.name === 'AbortError') return;
        setAiError(formatAiError(err, aiErrorLabel));
      } finally {
        if (!controller.signal.aborted) {
          setAiGenerating(false);
          setAiProgress(null);
        }
      }
    },
    [
      aiConfig,
      aiErrorLabel,
      cachedReportEntry,
      game.id,
      holisticDigest,
      locale,
      matchedReferences,
      onNeedAiConfig,
      review,
    ],
  );

  const cancelGenerate = useCallback(() => {
    aiAbortRef.current?.abort();
    setAiGenerating(false);
    setAiProgress(null);
  }, []);

  const explainRoutineMove = useCallback(
    async (targetMove: CompactMoveDigest) => {
      if (!holisticDigest || !cachedReportEntry) return;
      if (!isAiConfigured(aiConfig)) {
        onNeedAiConfig();
        return;
      }
      setExplainingPly(targetMove.ply);
      setAiError(null);
      try {
        const res = await explainMoveInGameContext(
          {
            digest: holisticDigest,
            targetMove,
            reportSummary: `${cachedReportEntry.report.headline}: ${cachedReportEntry.report.executiveSummary}`,
            locale,
            tone: aiConfig.tone,
          },
          aiConfig,
        );
        const nextNotes = [
          ...cachedReportEntry.report.moveNotes.filter((n) => n.ply !== targetMove.ply),
          { ply: targetMove.ply, contextNote: res.text },
        ].sort((a, b) => a.ply - b.ply);
        const updatedEntry: CachedHolisticAiReport = {
          ...cachedReportEntry,
          report: {
            ...cachedReportEntry.report,
            moveNotes: nextNotes,
          },
        };
        await saveCachedHolisticReport(updatedEntry);
        setCachedReportEntry(updatedEntry);
      } catch (err) {
        setAiError(formatAiError(err, aiErrorLabel));
      } finally {
        setExplainingPly(null);
      }
    },
    [aiConfig, aiErrorLabel, cachedReportEntry, holisticDigest, locale, onNeedAiConfig],
  );

  const askQuestion = useCallback(
    async (question: string) => {
      if (!holisticDigest || !review || questionBusy) return;
      if (!isAiConfigured(aiConfig)) {
        onNeedAiConfig();
        return;
      }

      setQuestionBusy(true);
      setAiError(null);

      try {
        const focusReviewMove = displayedMoveForCard ?? null;
        const focusCompactMove = focusReviewMove
          ? (holisticDigest.moves.find((m) => m.ply === focusReviewMove.ply) ?? null)
          : null;

        let verifiedCandidate: HolisticFollowUpItem['verifiedCandidate'];
        if (focusReviewMove) {
          const candidate = extractCandidateMoveFromQuestion(focusReviewMove.fenBefore, question);
          if (candidate) {
            const analysis = await analyzeSinglePosition(candidate.fenAfter, {
              depth: Math.min(analysisDepth, 10),
              multiPv: 1,
            });
            const topLine = analysis.lines[0];
            const evalText = topLine ? formatScore(topLine.score) : '0.0';
            const pvSan = topLine?.pv ? convertUciPvToSan(candidate.fenAfter, topLine.pv, 5) : [];
            verifiedCandidate = {
              san: candidate.san,
              evalText,
              lineSan: [candidate.san, ...pvSan],
            };
          }
        }

        const summaryContext = displayedAiReport
          ? `${displayedAiReport.headline}: ${displayedAiReport.executiveSummary}`
          : undefined;

        const res = await explainMoveInGameContext(
          {
            digest: holisticDigest,
            targetMove: focusCompactMove,
            reportSummary: summaryContext,
            locale,
            tone: aiConfig.tone,
            question,
            candidateVerification: verifiedCandidate
              ? {
                  candidateSan: verifiedCandidate.san,
                  candidateEval: verifiedCandidate.evalText,
                  candidateLineSan: verifiedCandidate.lineSan,
                }
              : undefined,
          },
          aiConfig,
        );

        const newFollowUp: HolisticFollowUpItem = {
          id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          question,
          ply: focusCompactMove?.ply,
          moveLabel: focusCompactMove?.label,
          verifiedCandidate,
          aiText: res.text,
          aiModel: res.model,
          createdAt: new Date().toISOString(),
        };

        if (cachedReportEntry) {
          const updatedEntry: CachedHolisticAiReport = {
            ...cachedReportEntry,
            followUps: [...cachedReportEntry.followUps, newFollowUp],
          };
          await saveCachedHolisticReport(updatedEntry);
          setCachedReportEntry(updatedEntry);
        } else {
          const placeholderEntry: CachedHolisticAiReport = {
            key: buildHolisticReportKey(game.id, review, aiConfig, locale, coverageMode),
            gameId: game.id,
            reviewDepth: review.depth,
            reviewAnalyzedAt: review.analyzedAt,
            report: {
              headline: locale === 'pt-BR' ? 'Consulta com IA' : 'AI Q&A',
              characterTags: [],
              executiveSummary: '',
              whiteAssessment: {
                summary: `${game.whiteName}: ${review.accuracyWhite}%`,
                strength: '',
                weakness: '',
              },
              blackAssessment: {
                summary: `${game.blackName}: ${review.accuracyBlack}%`,
                strength: '',
                weakness: '',
              },
              phases: [],
              decisiveMoments: [],
              moveNotes: [],
              references: { techniques: [], historicalGames: [] },
              studyPlan: [],
            },
            followUps: [newFollowUp],
            model: res.model,
            provider: res.provider,
            tone: aiConfig.tone,
            coverageMode,
            locale,
            createdAt: new Date().toISOString(),
          };
          await saveCachedHolisticReport(placeholderEntry);
          setCachedReportEntry(placeholderEntry);
        }
      } catch (err) {
        setAiError(formatAiError(err, aiErrorLabel));
      } finally {
        setQuestionBusy(false);
      }
    },
    [
      aiConfig,
      aiErrorLabel,
      analysisDepth,
      cachedReportEntry,
      coverageMode,
      displayedAiReport,
      displayedMoveForCard,
      game.blackName,
      game.id,
      game.whiteName,
      holisticDigest,
      locale,
      onNeedAiConfig,
      questionBusy,
      review,
    ],
  );

  const copyMarkdown = useCallback(() => {
    if (!displayedAiReport || !holisticDigest) return;
    const md = formatHolisticReportAsMarkdown(displayedAiReport, holisticDigest, locale);
    void copyMarkdownText(md);
  }, [copyMarkdownText, displayedAiReport, holisticDigest, locale]);

  return {
    aiConfig,
    setAiConfig,
    coverageMode,
    setCoverageMode,
    cachedReportEntry,
    displayedAiReport,
    displayedAiMeta,
    hasRealHolisticReport,
    aiGenerating,
    aiProgress,
    aiError,
    explainingPly,
    questionBusy,
    markdownCopied,
    generateReport,
    cancelGenerate,
    explainRoutineMove,
    askQuestion,
    copyMarkdown,
  };
}
