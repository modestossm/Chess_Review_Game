export {
  CURATED_MODELS,
  DEFAULT_BASE_URLS,
  DEFAULT_MODELS,
  clearAiApiKey,
  getDefaultAiConfig,
  isAiConfigured,
  loadAiConfig,
  saveAiConfig,
} from './ai/config';
export {
  buildAiCoachPrompt,
  buildHolisticGamePrompt,
  explainMoveInGameContext,
  explainMoveWithAi,
  formatHolisticReportAsMarkdown,
  generateHolisticGameReview,
  parseHolisticAiReport,
} from './ai/holisticReview';
export {
  buildPedagogicalNotationRule,
  describeSanMove,
  extractMovePrefix,
} from './ai/moveNotation';
export {
  completeOpenAiOAuthCallback,
  completeOpenRouterPkceCallback,
  hasPendingOpenAiOAuthPkce,
  hasPendingOpenRouterPkce,
  startOpenAiOAuthPkceLogin,
  startOpenRouterPkceLogin,
} from './ai/pkce';
export { extractCandidateMoveFromQuestion } from './ai/sanExtractor';
export {
  askStudyPositionWithAi,
  buildStudyLessonPrompt,
  generateStudyLessonWithAi,
} from './ai/studyLab';
export { fetchAiCapabilities, fetchProviderModels } from './ai/transport';
export type {
  AiCapabilities,
  AiCoachConfig,
  AiExplainPayload,
  AiExplanationResult,
  AiProvider,
  AllowedProxyProvider,
  CandidateMoveMatch,
  CoachTone,
  GenerateStudyLessonParams,
  HolisticAiReport,
  HolisticCoverageMode,
  HolisticDecisiveMoment,
  HolisticFollowUpItem,
  HolisticHistoricalGameItem,
  HolisticMoveNote,
  HolisticPhaseReview,
  HolisticPlayerAssessment,
  HolisticProgressEvent,
  HolisticStudyPlanItem,
  HolisticTechniqueItem,
  OpenAiOAuthCapabilities,
  ReasoningEffort,
  SharedHolisticAiReport,
} from './ai/types';
