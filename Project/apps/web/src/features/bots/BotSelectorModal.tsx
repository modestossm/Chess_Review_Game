import { useEffect, useMemo, useState } from 'react';
import { Check, Crown, Flame, ShieldAlert, Swords } from 'lucide-react';
import type { BotProfile } from '@chess/engine-adapter';
import { Button, Modal } from '../../components/ui';
import { useI18n } from '../../i18n/I18nContext';
import {
  BOT_CATALOG,
  getBotVisualById,
  matchesBotFilter,
  type BotFilterGroup,
  type BotVisualSpec,
} from './botCatalog';
import { useBotVictories } from './botVictories';
import { BotVictoryBadge } from './BotVictoryBadge';
import { BotThreeStage } from './three/BotThreeStage';

interface BotSelectorModalProps {
  open: boolean;
  selectedBotId: string;
  onSelect: (botId: string) => void;
  onClose: () => void;
}

const FILTER_KEYS: BotFilterGroup[] = ['all', 'beginner', 'club', 'advanced', 'boss'];

export default function BotSelectorModal({
  open,
  selectedBotId,
  onSelect,
  onClose,
}: BotSelectorModalProps) {
  const { t } = useI18n();
  const { victoriesByElo, defeatedCount, totalBots } = useBotVictories();
  const [filter, setFilter] = useState<BotFilterGroup>('all');
  const [focusedId, setFocusedId] = useState<string>(selectedBotId);
  const [hoveredId, setHoveredId] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setFocusedId(selectedBotId);
      setHoveredId(null);
      setFilter('all');
    }
  }, [open, selectedBotId]);

  const stageSpec = useMemo(
    () => getBotVisualById(hoveredId ?? focusedId),
    [focusedId, hoveredId],
  );
  const committedSpec = useMemo(() => getBotVisualById(focusedId), [focusedId]);
  const visibleBots = useMemo(
    () => BOT_CATALOG.filter((spec) => matchesBotFilter(spec, filter)),
    [filter],
  );

  const tierLabel = (tierKey: BotProfile['tierKey']) => {
    switch (tierKey) {
      case 'beginner':
        return t.play.botTierBeginner;
      case 'casual':
        return t.play.botTierCasual;
      case 'club':
        return t.play.botTierClub;
      case 'advanced':
        return t.play.botTierAdvanced;
      case 'master':
        return t.play.botTierMaster;
      case 'grandmaster':
        return t.play.botTierGrandmaster;
    }
  };

  const getBotCopy = (spec: BotVisualSpec) => {
    const botsMap = t.play.botSelector.bots as Record<string, { name: string; tagline: string }>;
    return botsMap[spec.id] ?? { name: spec.code, tagline: '' };
  };

  const stageCopy = getBotCopy(stageSpec);
  const committedCopy = getBotCopy(committedSpec);

  const handleConfirm = (botId = focusedId) => {
    onSelect(botId);
    onClose();
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      size="full"
      testId="bot-selector-modal"
      closeTestId="bot-selector-close-btn"
      closeLabel={t.play.closeModal}
      title={
        <div className="flex flex-col min-w-0">
          <span className="truncate">{t.play.botSelector.title}</span>
          <span className="text-[11px] font-normal text-stone-500 dark:text-stone-400 truncate">
            {t.play.botSelector.subtitle}
          </span>
        </div>
      }
      bodyClassName="p-0 flex flex-col min-h-0 overflow-hidden"
    >
      {/* Compact tier filter strip + defeated progress */}
      <div className="shrink-0 flex items-center justify-between gap-2 px-3 sm:px-4 py-2 border-b border-line-subtle bg-surface-subtle/70">
        <div className="flex items-center gap-1.5 min-w-0 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          {FILTER_KEYS.map((key) => {
            const active = filter === key;
            return (
              <button
                key={key}
                type="button"
                data-testid={`bot-filter-${key}`}
                onClick={() => setFilter(key)}
                className={`px-2.5 py-1 rounded-md text-xs font-medium whitespace-nowrap transition-colors cursor-pointer ${
                  active
                    ? 'bg-emerald-700 dark:bg-emerald-600 text-white'
                    : 'bg-surface-card border border-line-subtle text-stone-600 dark:text-stone-300 hover:bg-surface-inset'
                }`}
              >
                {t.play.botSelector.filters[key]}
              </button>
            );
          })}
        </div>

        <div
          data-testid="bot-defeated-progress"
          title={t.play.botSelector.defeatedProgressTitle
            .replace('{done}', String(defeatedCount))
            .replace('{total}', String(totalBots))}
          className="shrink-0 flex items-center gap-2 pl-2 border-l border-line-subtle"
        >
          <span className="inline-flex items-center justify-center gap-1 font-mono text-xs font-semibold tabular-nums leading-none text-stone-700 dark:text-stone-200">
            <Crown className="w-3.5 h-3.5 shrink-0 block text-amber-500 dark:text-amber-400" strokeWidth={2.2} />
            <span className="leading-none">
              {defeatedCount}/{totalBots}
            </span>
          </span>
          <div className="hidden sm:block w-16 h-1.5 rounded-full bg-surface-inset overflow-hidden">
            <div
              className="h-full rounded-full bg-amber-400/90 transition-all duration-300"
              style={{ width: `${Math.round((defeatedCount / Math.max(1, totalBots)) * 100)}%` }}
            />
          </div>
        </div>
      </div>

      {/* Main split body: Left/Top Live 3D Three.js Stage + Right/Bottom 14-Bot Roster Grid */}
      <div className="flex-1 min-h-0 flex flex-col lg:grid lg:grid-cols-[minmax(310px,370px)_minmax(0,1fr)] overflow-hidden">
        {/* Live 3D Showcase Column */}
        <div className="shrink-0 lg:shrink lg:h-full flex flex-col gap-1.5 [@media(min-height:701px)]:gap-2 lg:gap-2.5 p-2 [@media(min-height:701px)]:p-2.5 sm:p-3 lg:p-4 border-b lg:border-b-0 lg:border-r border-line-subtle bg-surface-subtle/40">
          <BotThreeStage
            spec={stageSpec}
            className="h-[104px] [@media(min-height:701px)]:h-[156px] sm:h-[195px] lg:h-auto lg:flex-1 lg:min-h-[260px]"
          />

          {/* Focused bot metadata + Threat Level bar */}
          <div className="shrink-0 rounded-xl border border-line-subtle bg-surface-card px-2 py-1.5 [@media(min-height:701px)]:px-2.5 [@media(min-height:701px)]:py-2 lg:p-3 space-y-1 [@media(min-height:701px)]:space-y-1.5 lg:space-y-2">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="flex items-center gap-1.5 flex-wrap">
                  <span
                    className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[9px] lg:text-[10px] font-semibold uppercase tracking-wide border ${stageSpec.badgeClass}`}
                  >
                    {stageSpec.isFinalBoss && <Flame className="w-2.5 h-2.5" />}
                    {tierLabel(stageSpec.tierKey)}
                    {stageSpec.isFinalBoss ? ` · ${t.play.botSelector.finalBossBadge}` : ''}
                  </span>
                  {(victoriesByElo[stageSpec.elo] ?? 0) > 0 && (
                    <BotVictoryBadge
                      wins={victoriesByElo[stageSpec.elo]!}
                      variant="inline"
                      testId="bot-stage-victory-badge"
                      title={t.play.botSelector.defeatedTooltip.replace(
                        '{count}',
                        String(victoriesByElo[stageSpec.elo]!),
                      )}
                    />
                  )}
                </div>
                <h3
                  data-testid="bot-stage-name"
                  className="text-xs sm:text-sm lg:text-base font-bold text-stone-900 dark:text-stone-100 leading-tight mt-1 truncate"
                >
                  {stageCopy.name}{' '}
                  <span className="font-mono font-semibold text-[11px] sm:text-xs lg:text-sm text-stone-500 dark:text-stone-400">
                    · {stageSpec.elo} Elo
                  </span>
                </h3>
              </div>
              {stageSpec.threatLevel >= 8 && (
                <ShieldAlert
                  className="w-4 h-4 shrink-0 mt-0.5"
                  style={{ color: stageSpec.glowHex }}
                />
              )}
            </div>

            <p className="hidden lg:line-clamp-2 text-xs text-stone-600 dark:text-stone-300 leading-snug">
              {stageCopy.tagline}
            </p>

            {/* Threat progression meter */}
            <div className="space-y-1 pt-0.5">
              <div className="flex items-center justify-between text-[11px]">
                <span className="font-medium text-stone-500 dark:text-stone-400">
                  {t.play.botSelector.threatLabel}
                </span>
                <span className="font-mono font-semibold tabular-nums text-stone-700 dark:text-stone-200">
                  {stageSpec.threatLevel.toFixed(1)}/10
                </span>
              </div>
              <div className="h-1.5 w-full rounded-full bg-surface-inset overflow-hidden">
                <div
                  className={`h-full rounded-full transition-all duration-300 ${stageSpec.threatBarClass}`}
                  style={{ width: `${Math.min(100, Math.round(stageSpec.threatLevel * 10))}%` }}
                />
              </div>
            </div>
          </div>
        </div>

        {/* Scrollable 14-Bot Roster Grid */}
        <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
          <div className="flex-1 min-h-0 overflow-y-auto p-3 sm:p-4">
            <div
              data-testid="bot-roster-grid"
              className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-4 gap-2 sm:gap-2.5"
            >
              {visibleBots.map((spec) => {
                const copy = getBotCopy(spec);
                const isSelected = spec.id === focusedId;
                const isBossCard = spec.isBoss;
                const wins = victoriesByElo[spec.elo] ?? 0;
                const defeated = wins > 0;

                return (
                  <button
                    key={spec.id}
                    type="button"
                    data-testid={`bot-card-${spec.id}`}
                    aria-pressed={isSelected}
                    onMouseEnter={() => setHoveredId(spec.id)}
                    onMouseLeave={() => setHoveredId((cur) => (cur === spec.id ? null : cur))}
                    onFocus={() => setFocusedId(spec.id)}
                    onClick={() => setFocusedId(spec.id)}
                    onDoubleClick={() => handleConfirm(spec.id)}
                    className={`group relative overflow-hidden rounded-xl border text-left transition-all duration-150 cursor-pointer bg-[#141312] ${
                      isBossCard ? 'col-span-2 aspect-[2/1.02]' : 'aspect-[1/1.06]'
                    } ${
                      isSelected
                        ? 'ring-2 ring-emerald-500 border-emerald-500/80 shadow-lg'
                        : defeated
                          ? 'border-amber-400/50 hover:border-amber-300/80 shadow-[0_0_0_1px_rgba(251,191,36,0.14)]'
                          : spec.cardBorderClass
                    }`}
                  >
                    <img
                      src={spec.avatarUrl}
                      alt={`${copy.name} (${spec.elo} Elo)`}
                      loading="lazy"
                      className="absolute inset-0 w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.04]"
                    />

                    {/* Top vignette + Bot Name, Elo & Tier Pill */}
                    <div className="absolute inset-x-0 top-0 p-2 bg-gradient-to-b from-black/85 via-black/45 to-transparent flex items-start justify-between gap-1.5">
                      <div className="min-w-0 leading-tight">
                        <p className="text-xs sm:text-[13px] font-bold text-white tracking-tight truncate">
                          {copy.name}
                        </p>
                        <p className="font-mono text-[10px] text-stone-300/90 tabular-nums">
                          {spec.elo} Elo
                        </p>
                      </div>
                      <span
                        className={`shrink-0 inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded text-[9px] font-bold uppercase tracking-wider border backdrop-blur-xs ${spec.badgeClass}`}
                      >
                        {spec.isFinalBoss ? t.play.botSelector.finalBossBadge : tierLabel(spec.tierKey)}
                      </span>
                    </div>

                    {/* Bottom overlay: translucent gold crown pill when defeated, boss tagline, selected check */}
                    {(defeated || isBossCard || isSelected) && (
                      <div
                        className={`absolute inset-x-0 bottom-0 p-2 flex items-end justify-between gap-1.5 ${
                          isBossCard
                            ? 'bg-gradient-to-t from-black/80 via-black/35 to-transparent'
                            : ''
                        }`}
                      >
                        <div className="min-w-0 flex items-center gap-1.5">
                          {defeated && (
                            <BotVictoryBadge
                              wins={wins}
                              variant="overlay"
                              testId={`bot-defeated-badge-${spec.id}`}
                              title={t.play.botSelector.defeatedTooltip.replace(
                                '{count}',
                                String(wins),
                              )}
                            />
                          )}
                          {isBossCard && (
                            <p className="text-[10px] sm:text-[11px] text-stone-200/95 truncate">
                              {copy.tagline}
                            </p>
                          )}
                        </div>
                        {isSelected && (
                          <span className="shrink-0 w-5 h-5 rounded-full bg-emerald-600 text-white flex items-center justify-center shadow">
                            <Check className="w-3 h-3" />
                          </span>
                        )}
                      </div>
                    )}

                    {defeated && (
                      <div
                        aria-hidden="true"
                        className="pointer-events-none absolute inset-x-0 bottom-0 h-[2px] bg-amber-400/55"
                      />
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Single unified confirmation footer (works cleanly on both Mobile & Desktop) */}
          <div className="shrink-0 flex items-center justify-between gap-2 sm:gap-3 px-2.5 sm:px-4 py-2 sm:py-2.5 border-t border-line-subtle bg-surface-card">
            <div className="min-w-0 flex items-center gap-2">
              <div className="w-8 h-8 rounded-lg overflow-hidden border border-line-strong bg-[#151412] shrink-0">
                <img
                  src={committedSpec.avatarUrl}
                  alt={committedCopy.name}
                  className="w-full h-full object-cover"
                />
              </div>
              <div className="min-w-0 leading-tight">
                <p className="text-xs sm:text-sm font-semibold text-stone-900 dark:text-stone-100 truncate">
                  {committedCopy.name}{' '}
                  <span className="font-mono text-xs text-stone-500 dark:text-stone-400">
                    ({committedSpec.elo} Elo)
                  </span>
                </p>
                <p className="text-[11px] text-stone-500 dark:text-stone-400 truncate">
                  {tierLabel(committedSpec.tierKey)} · {t.play.botSelector.threatLabel}{' '}
                  {committedSpec.threatLevel.toFixed(1)}/10
                </p>
              </div>
            </div>

            <Button
              variant="primary"
              size="md"
              data-testid="confirm-bot-btn"
              onClick={() => handleConfirm(focusedId)}
              className="shrink-0 px-3 sm:px-4 text-xs sm:text-sm"
            >
              <Swords className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
              <span>{t.play.botSelector.confirmBtn.replace('{name}', committedCopy.name)}</span>
            </Button>
          </div>
        </div>
      </div>
    </Modal>
  );
}
