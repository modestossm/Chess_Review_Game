import {
  CURATED_AI_MODELS,
  DEFAULT_AI_BASE_URLS,
  DEFAULT_AI_MODELS,
} from '@chess/contracts';
import { readJsonStorage, writeJsonStorage } from '../clientStorage';
import type { AiCoachConfig, AiProvider, ReasoningEffort } from './types';

export const DEFAULT_MODELS: Record<AiProvider, string> = { ...DEFAULT_AI_MODELS };

export const CURATED_MODELS: Record<AiProvider, string[]> = {
  none: [...CURATED_AI_MODELS.none],
  openai: [...CURATED_AI_MODELS.openai],
  gemini: [...CURATED_AI_MODELS.gemini],
  anthropic: [...CURATED_AI_MODELS.anthropic],
  groq: [...CURATED_AI_MODELS.groq],
  openrouter: [...CURATED_AI_MODELS.openrouter],
  openai_oauth: [...CURATED_AI_MODELS.openai_oauth],
  custom: [...CURATED_AI_MODELS.custom],
};

export const DEFAULT_BASE_URLS: Record<AiProvider, string> = { ...DEFAULT_AI_BASE_URLS };

const AI_CONFIG_STORAGE_KEY = 'chess-review-ai-config';

export function getDefaultAiConfig(): AiCoachConfig {
  return {
    provider: 'none',
    apiKey: '',
    model: '',
    baseUrl: '',
    tone: 'didactic',
    reasoningEffort: 'auto',
    useCorsProxy: false,
  };
}

export function loadAiConfig(): AiCoachConfig {
  const parsed = readJsonStorage<Partial<AiCoachConfig>>(AI_CONFIG_STORAGE_KEY);
  if (!parsed) {
    return getDefaultAiConfig();
  }
  const provider: AiProvider = parsed.provider ?? 'none';
  const effort: ReasoningEffort =
    parsed.reasoningEffort === 'low' ||
    parsed.reasoningEffort === 'medium' ||
    parsed.reasoningEffort === 'high'
      ? parsed.reasoningEffort
      : 'auto';
  return {
    provider,
    apiKey: parsed.apiKey ?? '',
    model: parsed.model ?? DEFAULT_MODELS[provider],
    baseUrl: parsed.baseUrl ?? DEFAULT_BASE_URLS[provider],
    tone: parsed.tone === 'casual' ? 'casual' : 'didactic',
    reasoningEffort: effort,
    useCorsProxy: Boolean(parsed.useCorsProxy),
  };
}

export function saveAiConfig(config: AiCoachConfig): void {
  writeJsonStorage(AI_CONFIG_STORAGE_KEY, config);
}

export function clearAiApiKey(): AiCoachConfig {
  const current = loadAiConfig();
  const next: AiCoachConfig = { ...current, apiKey: '', provider: 'none' };
  saveAiConfig(next);
  return next;
}

export function isAiConfigured(config: AiCoachConfig): boolean {
  if (config.provider === 'none') {
    return false;
  }
  if (config.provider === 'custom') {
    return Boolean(config.baseUrl.trim());
  }
  return Boolean(config.apiKey.trim());
}
