import { useCallback, useEffect, useMemo, useState } from 'react';
import { Bot, Info, KeyRound, RefreshCw, ShieldCheck, Trash2 } from 'lucide-react';
import { useI18n } from '../i18n/I18nContext';
import { Banner, Button, Modal, SegmentedControl } from './ui';
import {
  clearAiApiKey,
  CURATED_MODELS,
  DEFAULT_BASE_URLS,
  DEFAULT_MODELS,
  fetchAiCapabilities,
  fetchProviderModels,
  saveAiConfig,
  startOpenAiOAuthPkceLogin,
  startOpenRouterPkceLogin,
  type AiCapabilities,
  type AiCoachConfig,
  type AiProvider,
  type CoachTone,
  type ReasoningEffort,
} from '../services/aiCoach';

interface AIConfigModalProps {
  initialConfig: AiCoachConfig;
  onSave: (next: AiCoachConfig) => void;
  onClose: () => void;
}

const PROVIDERS: readonly AiProvider[] = [
  'none',
  'openai',
  'gemini',
  'anthropic',
  'groq',
  'openrouter',
  'openai_oauth',
  'custom',
];

export function AIConfigModal({ initialConfig, onSave, onClose }: AIConfigModalProps) {
  const { t } = useI18n();
  const [provider, setProvider] = useState<AiProvider>(initialConfig.provider);
  const [apiKey, setApiKey] = useState<string>(initialConfig.apiKey);
  const [model, setModel] = useState<string>(
    initialConfig.model || DEFAULT_MODELS[initialConfig.provider],
  );
  const [baseUrl, setBaseUrl] = useState<string>(
    initialConfig.baseUrl || DEFAULT_BASE_URLS[initialConfig.provider],
  );
  const [tone, setTone] = useState<CoachTone>(initialConfig.tone);
  const [reasoningEffort, setReasoningEffort] = useState<ReasoningEffort>(
    initialConfig.reasoningEffort ?? 'auto',
  );
  const [useCorsProxy, setUseCorsProxy] = useState<boolean>(Boolean(initialConfig.useCorsProxy));
  const [capabilities, setCapabilities] = useState<AiCapabilities | null>(null);
  const [pkceError, setPkceError] = useState<string | null>(null);
  const [fetchedModels, setFetchedModels] = useState<string[] | null>(null);
  const [loadingModels, setLoadingModels] = useState<boolean>(false);
  const [modelsError, setModelsError] = useState<boolean>(false);

  useEffect(() => {
    let active = true;
    fetchAiCapabilities()
      .then((caps) => {
        if (active) setCapabilities(caps);
      })
      .catch(() => {
        if (active) setCapabilities(null);
      });
    return () => {
      active = false;
    };
  }, []);

  const loadModelsForCurrent = useCallback(
    async (signal?: AbortSignal) => {
      if (provider === 'none') {
        setFetchedModels(null);
        setModelsError(false);
        return;
      }
      const trimmedKey = apiKey.trim();
      if (provider !== 'custom' && trimmedKey.length < 8) {
        setFetchedModels(null);
        setModelsError(false);
        return;
      }
      setLoadingModels(true);
      setModelsError(false);
      try {
        const list = await fetchProviderModels(
          { provider, apiKey: trimmedKey, baseUrl, useCorsProxy },
          signal,
        );
        if (signal?.aborted) return;
        setFetchedModels(list);
        setModel((prev) => {
          if (list.includes(prev)) return prev;
          const defaultForProvider = DEFAULT_MODELS[provider];
          if (list.includes(defaultForProvider)) return defaultForProvider;
          return list[0] ?? prev;
        });
      } catch (err) {
        if ((err as Error)?.name === 'AbortError') return;
        setFetchedModels(null);
        setModelsError(true);
      } finally {
        if (!signal?.aborted) {
          setLoadingModels(false);
        }
      }
    },
    [apiKey, baseUrl, provider, useCorsProxy],
  );

  useEffect(() => {
    const controller = new AbortController();
    const timer = setTimeout(() => {
      void loadModelsForCurrent(controller.signal);
    }, 450);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [loadModelsForCurrent]);

  const modelOptions = useMemo(() => {
    const base = fetchedModels ?? CURATED_MODELS[provider];
    if (model && !base.includes(model)) {
      return [model, ...base];
    }
    return base;
  }, [fetchedModels, model, provider]);

  const handleProviderChange = (nextProvider: AiProvider) => {
    setProvider(nextProvider);
    setModel(DEFAULT_MODELS[nextProvider]);
    setBaseUrl(DEFAULT_BASE_URLS[nextProvider]);
    setFetchedModels(null);
    setModelsError(false);
    setPkceError(null);
  };

  const handleSave = () => {
    const next: AiCoachConfig = {
      provider,
      apiKey: apiKey.trim(),
      model: model.trim() || DEFAULT_MODELS[provider],
      baseUrl: baseUrl.trim() || DEFAULT_BASE_URLS[provider],
      tone,
      reasoningEffort,
      useCorsProxy: provider !== 'none' && provider !== 'custom' ? useCorsProxy : false,
    };
    saveAiConfig(next);
    onSave(next);
    onClose();
  };

  const handleClearKey = () => {
    const cleared = clearAiApiKey();
    setApiKey('');
    setProvider('none');
    setUseCorsProxy(false);
    onSave(cleared);
  };

  const handleOpenRouterPkce = async () => {
    setPkceError(null);
    try {
      await startOpenRouterPkceLogin();
    } catch (err) {
      setPkceError((err as Error).message);
    }
  };

  const handleOpenAiOAuth = async () => {
    if (!capabilities?.openaiOAuth) return;
    setPkceError(null);
    try {
      await startOpenAiOAuthPkceLogin(capabilities.openaiOAuth);
    } catch (err) {
      setPkceError((err as Error).message);
    }
  };

  const fieldClass =
    'w-full rounded-lg border border-line-strong bg-surface-subtle px-2.5 py-2 text-xs text-stone-900 dark:text-stone-100';

  return (
    <Modal
      open
      onClose={onClose}
      size="md"
      testId="ai-config-modal"
      closeLabel={t.review.aiModal.close}
      title={
        <span className="inline-flex items-center gap-2">
          <Bot className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
          {t.review.aiModal.title}
        </span>
      }
    >
      <div className="space-y-3">
        <Banner tone="info" className="flex items-start gap-2">
          <ShieldCheck className="w-4 h-4 shrink-0 mt-0.5 text-emerald-600 dark:text-emerald-400" />
          <p>{t.review.aiModal.privacyNote}</p>
        </Banner>

        <div className="space-y-2.5 text-xs">
          <div>
            <label className="block font-medium mb-1 text-stone-700 dark:text-stone-300">
              {t.review.aiModal.providerLabel}
            </label>
            <select
              data-testid="ai-provider-select"
              value={provider}
              onChange={(e) => handleProviderChange(e.target.value as AiProvider)}
              className={fieldClass}
            >
              {PROVIDERS.map((key) => (
                <option key={key} value={key}>
                  {t.review.aiModal.providers[key]}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block font-medium mb-1 text-stone-700 dark:text-stone-300">
              {t.review.aiModal.toneLabel}
            </label>
            <SegmentedControl
              fullWidth
              accent="emerald"
              value={tone}
              onChange={setTone}
              options={(['didactic', 'casual'] as const).map((option) => ({
                value: option,
                label: t.review.aiModal.tones[option],
                testId: `ai-tone-${option}`,
              }))}
            />
          </div>

          {provider !== 'none' && (
            <>
              {provider === 'openrouter' && (
                <div className="space-y-1">
                  <Button
                    variant="primary"
                    size="md"
                    data-testid="openrouter-pkce-btn"
                    onClick={() => void handleOpenRouterPkce()}
                    className="w-full"
                  >
                    <KeyRound className="w-3.5 h-3.5" />
                    {apiKey ? t.review.aiModal.openRouterConnected : t.review.aiModal.openRouterLogin}
                  </Button>
                  {pkceError && <p className="text-rose-500 text-[11px]">{pkceError}</p>}
                </div>
              )}

              {provider === 'openai_oauth' && (
                <div className="space-y-1.5">
                  {capabilities?.openaiOAuth.enabled ? (
                    <Button
                      variant="primary"
                      size="md"
                      data-testid="openai-oauth-btn"
                      onClick={() => void handleOpenAiOAuth()}
                      className="w-full"
                    >
                      <KeyRound className="w-3.5 h-3.5" />
                      {apiKey
                        ? t.review.aiModal.openAiOAuthConnected
                        : t.review.aiModal.openAiOAuthLogin}
                    </Button>
                  ) : (
                    <Banner tone="warning" className="text-[11px]">
                      {t.review.aiModal.openAiOAuthPendingApproval}
                    </Banner>
                  )}
                  {pkceError && <p className="text-rose-500 text-[11px]">{pkceError}</p>}
                </div>
              )}

              {provider !== 'openai_oauth' && (
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="font-medium text-stone-700 dark:text-stone-300">
                      {t.review.aiModal.apiKeyLabel}
                    </label>
                    {apiKey && (
                      <button
                        type="button"
                        onClick={handleClearKey}
                        className="inline-flex items-center gap-1 text-[11px] text-rose-600 dark:text-rose-400 hover:underline cursor-pointer"
                      >
                        <Trash2 className="w-3 h-3" />
                        {t.review.aiModal.clearKey}
                      </button>
                    )}
                  </div>
                  <input
                    type="password"
                    data-testid="ai-api-key-input"
                    value={apiKey}
                    onChange={(e) => setApiKey(e.target.value)}
                    placeholder={t.review.aiModal.apiKeyPlaceholder}
                    className={`${fieldClass} font-mono`}
                  />
                </div>
              )}

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="font-medium text-stone-700 dark:text-stone-300">
                    {t.review.aiModal.modelLabel}
                  </label>
                  <button
                    type="button"
                    disabled={loadingModels}
                    onClick={() => void loadModelsForCurrent()}
                    title={t.review.aiModal.refreshModels}
                    className="inline-flex items-center gap-1 text-[11px] text-emerald-700 dark:text-emerald-400 hover:underline disabled:opacity-50 cursor-pointer"
                  >
                    <RefreshCw className={`w-3 h-3 ${loadingModels ? 'animate-spin' : ''}`} />
                  </button>
                </div>
                <select
                  data-testid="ai-model-select"
                  value={model}
                  onChange={(e) => setModel(e.target.value)}
                  className={`${fieldClass} font-mono`}
                >
                  {modelOptions.map((option) => (
                    <option key={option} value={option}>
                      {option}
                    </option>
                  ))}
                </select>
                {loadingModels && (
                  <p className="mt-1 text-[11px] text-stone-500">
                    {t.review.aiModal.loadingModels}
                  </p>
                )}
                {!loadingModels && fetchedModels && (
                  <p className="mt-1 text-[11px] text-emerald-700 dark:text-emerald-400 tabular-nums">
                    {fetchedModels.length} {t.review.aiModal.modelsLoadedCount}
                  </p>
                )}
                {!loadingModels && modelsError && (
                  <p className="mt-1 text-[11px] text-amber-600 dark:text-amber-400">
                    {t.review.aiModal.modelsFetchError}
                  </p>
                )}
              </div>

              <div>
                <label className="block font-medium mb-1 text-stone-700 dark:text-stone-300">
                  {t.review.aiModal.effortLabel}
                </label>
                <SegmentedControl
                  fullWidth
                  size="xs"
                  accent="emerald"
                  value={reasoningEffort}
                  onChange={setReasoningEffort}
                  options={(['auto', 'low', 'medium', 'high'] as const).map((option) => ({
                    value: option,
                    label: t.review.aiModal.efforts[option],
                    testId: `ai-effort-${option}`,
                  }))}
                />
              </div>

              {provider === 'custom' && (
                <div>
                  <label className="block font-medium mb-1 text-stone-700 dark:text-stone-300">
                    {t.review.aiModal.baseUrlLabel}
                  </label>
                  <input
                    type="url"
                    data-testid="ai-base-url-input"
                    value={baseUrl}
                    onChange={(e) => setBaseUrl(e.target.value)}
                    className={`${fieldClass} font-mono`}
                  />
                </div>
              )}

              {provider !== 'custom' && capabilities?.proxyEnabled && (
                <label className="flex items-start gap-2 rounded-lg border border-line-subtle bg-surface-subtle p-2.5 cursor-pointer">
                  <input
                    type="checkbox"
                    data-testid="ai-cors-proxy-checkbox"
                    checked={useCorsProxy}
                    onChange={(e) => setUseCorsProxy(e.target.checked)}
                    className="mt-0.5 rounded accent-emerald-600"
                  />
                  <span className="space-y-0.5">
                    <span className="block font-medium text-stone-700 dark:text-stone-200">
                      {t.review.aiModal.corsProxyLabel}
                    </span>
                    <span className="block text-[11px] text-stone-500 dark:text-stone-400">
                      {t.review.aiModal.corsProxyNote}
                    </span>
                  </span>
                </label>
              )}
            </>
          )}

          <div className="flex items-start gap-2 rounded-lg bg-surface-subtle border border-line-subtle p-2.5 text-[11px] text-stone-600 dark:text-stone-400">
            <Info className="w-3.5 h-3.5 shrink-0 mt-0.5 text-stone-500" />
            <div>
              <p className="font-medium text-stone-700 dark:text-stone-300">
                {t.review.aiModal.subscriptionLimitTitle}
              </p>
              <p>{t.review.aiModal.subscriptionLimitNote}</p>
            </div>
          </div>
        </div>

        <div className="flex justify-end gap-2 pt-1">
          <Button variant="secondary" onClick={onClose}>
            {t.review.aiModal.close}
          </Button>
          <Button variant="primary" data-testid="ai-config-save-btn" onClick={handleSave}>
            {t.review.aiModal.save}
          </Button>
        </div>
      </div>
    </Modal>
  );
}
