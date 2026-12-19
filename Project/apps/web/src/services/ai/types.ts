import type {
  AiProvider,
  AllowedProxyProvider,
  CoachTone,
  ReasoningEffort,
} from '@chess/contracts';
import type {
  DecisiveMomentType,
  GamePhase,
  OpeningInfo,
  ReviewedMove,
  StudyLength,
  StudyPerspective,
} from '@chess/review-core';

export type { AiProvider, AllowedProxyProvider, CoachTone, ReasoningEffort };

export interface AiCoachConfig {
  provider: AiProvider;
  apiKey: string;
  model: string;
  baseUrl: string;
  tone: CoachTone;
  reasoningEffort?: ReasoningEffort;
  useCorsProxy?: boolean;
}

export interface OpenAiOAuthCapabilities {
  enabled: boolean;
  clientId: string | null;
  authorizeUrl: string;
  tokenUrl: string;
  scopes: string;
}

export interface AiCapabilities {
  proxyEnabled: boolean;
  allowedProxyProviders: AllowedProxyProvider[];
  openaiOAuth: OpenAiOAuthCapabilities;
}

export interface CandidateMoveMatch {
  san: string;
  uci: string;
  fenAfter: string;
}

export interface AiExplainPayload {
  move: ReviewedMove;
  locale: 'pt-BR' | 'en';
  tone: CoachTone;
  opening?: OpeningInfo | null;
  question?: string;
  candidateVerification?: {
    candidateSan: string;
    candidateEval: string;
    candidateLineSan: string[];
  };
}

export interface AiExplanationResult {
  text: string;
  model: string;
  provider: AiProvider;
  engineEval: string;
  generatedByAi: true;
}

export type HolisticCoverageMode = 'hybrid' | 'full';

export interface HolisticPlayerAssessment {
  summary: string;
  strength: string;
  weakness: string;
}

export interface HolisticPhaseReview {
  phase: GamePhase;
  verdict: string;
  narrative: string;
  keyLesson: string;
}

export interface HolisticDecisiveMoment {
  ply: number;
  type: DecisiveMomentType;
  title: string;
  impact: string;
  betterIdea?: string;
}

export interface HolisticMoveNote {
  ply: number;
  contextNote: string;
  connectionToGame?: string;
}

export interface HolisticTechniqueItem {
  id?: string;
  name: string;
  explanation: string;
  relatedPlies: number[];
  source: 'curated' | 'ai';
}

export interface HolisticHistoricalGameItem {
  id?: string;
  title: string;
  meta: string;
  connection: string;
  takeaway: string;
  source: 'curated' | 'ai';
}

export interface HolisticStudyPlanItem {
  title: string;
  reason: string;
  focusArea: 'opening' | 'middlegame' | 'endgame' | 'tactics' | 'calculation';
}

export interface HolisticAiReport {
  headline: string;
  characterTags: string[];
  executiveSummary: string;
  whiteAssessment: HolisticPlayerAssessment;
  blackAssessment: HolisticPlayerAssessment;
  phases: HolisticPhaseReview[];
  decisiveMoments: HolisticDecisiveMoment[];
  moveNotes: HolisticMoveNote[];
  references: {
    openingNote?: string;
    techniques: HolisticTechniqueItem[];
    historicalGames: HolisticHistoricalGameItem[];
  };
  studyPlan: HolisticStudyPlanItem[];
}

export interface SharedHolisticAiReport extends HolisticAiReport {
  meta: {
    model: string;
    provider: string;
    tone: CoachTone;
    coverageMode: HolisticCoverageMode;
    locale: 'pt-BR' | 'en';
    reviewDepth: number;
    createdAt: string;
  };
}

export interface HolisticFollowUpItem {
  id: string;
  question: string;
  ply?: number;
  moveLabel?: string;
  verifiedCandidate?: {
    san: string;
    evalText: string;
    lineSan: string[];
  };
  aiText: string;
  aiModel: string;
  createdAt: string;
}

export interface HolisticProgressEvent {
  stage: 'main' | 'batch';
  done: number;
  total: number;
}

export interface GenerateStudyLessonParams {
  topic: string;
  perspective: StudyPerspective;
  length: StudyLength;
  startingFen?: string;
  moveHistorySan?: string[];
  gameContextSummary?: string;
  locale: 'pt-BR' | 'en';
  tone: CoachTone;
}
