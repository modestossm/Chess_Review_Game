import { useCallback, useEffect, useMemo, useState } from 'react';
import { Bot, Info, KeyRound, RefreshCw, ShieldCheck, Trash2, X } from 'lucide-react';
import { useI18n } from '../i18n/I18nContext';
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

  return (
    <div
      className="fixed inset-0 z-50 bg-black/60 backdrop-blur-[2px] flex items-center justify-center p-3"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        data-testid="ai-config-modal"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md max-h-[calc(100dvh-24px)] overflow-y-auto rounded-2xl border border-stone-300 dark:border-stone-700 bg-white dark:bg-[#1f1d1a] p-4 shadow-2xl space-y-3"
      >
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-base font-bold flex items-center gap-2">
            <Bot className="w-4 h-4 text-emerald-500" />
            {t.review.aiModal.title}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label={t.review.aiModal.close}
            className="p-1.5 rounded-lg text-stone-500 hover:bg-stone-200 dark:hover:bg-stone-800 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex items-start gap-2 rounded-xl bg-emerald-500/10 border border-emerald-500/25 p-2.5 text-xs text-emerald-800 dark:text-emerald-200">
          <ShieldCheck className="w-4 h-4 shrink-0 mt-0.5 text-emerald-600 dark:text-emerald-400" />
          <p>{t.review.aiModal.privacyNote}</p>
        </div>

        <div className="space-y-2.5 text-xs">
          <div>
            <label className="block font-semibold mb-1 text-stone-700 dark:text-stone-300">
              {t.review.aiModal.providerLabel}
            </label>
            <select
              data-testid="ai-provider-select"
              value={provider}
              onChange={(e) => handleProviderChange(e.target.value as AiProvider)}
              className="w-full rounded-lg border border-stone-300 dark:border-stone-700 bg-stone-50 dark:bg-stone-900 px-2.5 py-2"
            >
              {PROVIDERS.map((key) => (
                <option key={key} value={key}>
                  {t.review.aiModal.providers[key]}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block font-semibold mb-1 text-stone-700 dark:text-stone-300">
              {t.review.aiModal.toneLabel}
            </label>
            <div className="grid grid-cols-2 gap-1.5">
              {(['didactic', 'casual'] as const).map((option) => (
                <button
                  key={option}
                  type="button"
                  data-testid={`ai-tone-${option}`}
                  onClick={() => setTone(option)}
                  className={`py-1.5 px-2.5 rounded-lg border font-semibold cursor-pointer ${
                    tone === option
                      ? 'bg-emerald-600 text-white border-emerald-600'
                      : 'border-stone-300 dark:border-stone-700 hover:bg-stone-100 dark:hover:bg-stone-800'
                  }`}
                >
                  {t.review.aiModal.tones[option]}
                </button>
              ))}
            </div>
          </div>

          {provider !== 'none' && (
            <>
              {provider === 'openrouter' && (
                <div className="space-y-1">
                  <button
                    type="button"
                    data-testid="openrouter-pkce-btn"
                    onClick={() => void handleOpenRouterPkce()}
                    className="w-full inline-flex items-center justify-center gap-1.5 py-2 px-3 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white font-semibold cursor-pointer"
                  >
                    <KeyRound className="w-3.5 h-3.5" />
                    {apiKey ? t.review.aiModal.openRouterConnected : t.review.aiModal.openRouterLogin}
                  </button>
                  {pkceError && <p className="text-rose-500 text-[11px]">{pkceError}</p>}
                </div>
              )}

              {provider === 'openai_oauth' && (
                <div className="space-y-1.5">
                  {capabilities?.openaiOAuth.enabled ? (
                    <button
                      type="button"
                      data-testid="openai-oauth-btn"
                      onClick={() => void handleOpenAiOAuth()}
                      className="w-full inline-flex items-center justify-center gap-1.5 py-2 px-3 rounded-lg bg-emerald-700 hover:bg-emerald-600 text-white font-semibold cursor-pointer"
                    >
                      <KeyRound className="w-3.5 h-3.5" />
                      {apiKey
                        ? t.review.aiModal.openAiOAuthConnected
                        : t.review.aiModal.openAiOAuthLogin}
                    </button>
                  ) : (
                    <div className="rounded-lg border border-amber-500/40 bg-amber-500/10 p-2.5 text-[11px] text-amber-700 dark:text-amber-300">
                      {t.review.aiModal.openAiOAuthPendingApproval}
                    </div>
                  )}
                  {pkceError && <p className="text-rose-500 text-[11px]">{pkceError}</p>}
                </div>
              )}

              {provider !== 'openai_oauth' && (
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="font-semibold text-stone-700 dark:text-stone-300">
                      {t.review.aiModal.apiKeyLabel}
                    </label>
                    {apiKey && (
                      <button
                        type="button"
                        onClick={handleClearKey}
                        className="inline-flex items-center gap-1 text-[11px] text-rose-500 hover:underline cursor-pointer"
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
                    className="w-full rounded-lg border border-stone-300 dark:border-stone-700 bg-stone-50 dark:bg-stone-900 px-2.5 py-1.5 font-mono"
                  />
                </div>
              )}

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="font-semibold text-stone-700 dark:text-stone-300">
                    {t.review.aiModal.modelLabel}
                  </label>
                  <button
                    type="button"
                    disabled={loadingModels}
                    onClick={() => void loadModelsForCurrent()}
                    title={t.review.aiModal.refreshModels}
                    className="inline-flex items-center gap-1 text-[11px] text-emerald-600 dark:text-emerald-400 hover:underline disabled:opacity-50 cursor-pointer"
                  >
                    <RefreshCw className={`w-3 h-3 ${loadingModels ? 'animate-spin' : ''}`} />
                  </button>
                </div>
                <select
                  data-testid="ai-model-select"
                  value={model}
                  onChange={(e) => setModel(e.target.value)}
                  className="w-full rounded-lg border border-stone-300 dark:border-stone-700 bg-stone-50 dark:bg-stone-900 px-2.5 py-2 font-mono text-xs"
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
                  <p className="mt-1 text-[11px] text-emerald-600 dark:text-emerald-400">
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
                <label className="block font-semibold mb-1 text-stone-700 dark:text-stone-300">
                  {t.review.aiModal.effortLabel}
                </label>
                <div className="grid grid-cols-4 gap-1.5">
                  {(['auto', 'low', 'medium', 'high'] as const).map((option) => (
                    <button
                      key={option}
                      type="button"
                      data-testid={`ai-effort-${option}`}
                      onClick={() => setReasoningEffort(option)}
                      className={`py-1.5 px-2 rounded-lg border font-semibold cursor-pointer ${
                        reasoningEffort === option
                          ? 'bg-emerald-600 text-white border-emerald-600'
                          : 'border-stone-300 dark:border-stone-700 hover:bg-stone-100 dark:hover:bg-stone-800'
                      }`}
                    >
                      {t.review.aiModal.efforts[option]}
                    </button>
                  ))}
                </div>
              </div>

              {provider === 'custom' && (
                <div>
                  <label className="block font-semibold mb-1 text-stone-700 dark:text-stone-300">
                    {t.review.aiModal.baseUrlLabel}
                  </label>
                  <input
                    type="url"
                    data-testid="ai-base-url-input"
                    value={baseUrl}
                    onChange={(e) => setBaseUrl(e.target.value)}
                    className="w-full rounded-lg border border-stone-300 dark:border-stone-700 bg-stone-50 dark:bg-stone-900 px-2.5 py-1.5 font-mono"
                  />
                </div>
              )}

              {provider !== 'custom' && capabilities?.proxyEnabled && (
                <label className="flex items-start gap-2 rounded-lg border border-stone-300 dark:border-stone-700 bg-stone-50 dark:bg-stone-900/60 p-2.5 cursor-pointer">
                  <input
                    type="checkbox"
                    data-testid="ai-cors-proxy-checkbox"
                    checked={useCorsProxy}
                    onChange={(e) => setUseCorsProxy(e.target.checked)}
                    className="mt-0.5 rounded"
                  />
                  <span className="space-y-0.5">
                    <span className="block font-semibold text-stone-700 dark:text-stone-200">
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

          <div className="flex items-start gap-2 rounded-xl bg-stone-100 dark:bg-stone-900/80 border border-stone-300 dark:border-stone-800 p-2.5 text-[11px] text-stone-600 dark:text-stone-400">
            <Info className="w-3.5 h-3.5 shrink-0 mt-0.5 text-stone-500" />
            <div>
              <p className="font-semibold text-stone-700 dark:text-stone-300">
                {t.review.aiModal.subscriptionLimitTitle}
              </p>
              <p>{t.review.aiModal.subscriptionLimitNote}</p>
            </div>
          </div>
        </div>

        <div className="flex justify-end gap-2 pt-1">
          <button
            type="button"
            onClick={onClose}
            className="px-3 py-1.5 rounded-lg border border-stone-300 dark:border-stone-700 text-xs font-medium cursor-pointer"
          >
            {t.review.aiModal.close}
          </button>
          <button
            type="button"
            data-testid="ai-config-save-btn"
            onClick={handleSave}
            className="px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold cursor-pointer"
          >
            {t.review.aiModal.save}
          </button>
        </div>
      </div>
    </div>
  );
}
