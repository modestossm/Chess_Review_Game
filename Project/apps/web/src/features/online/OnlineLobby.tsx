import { useState } from 'react';
import {
  TIME_CONTROLS,
  TIME_CONTROL_LIST,
  type TimeControlCategory,
  type TimeControlKey,
  type TimeControlSpec,
} from '@chess/contracts';
import {
  ChevronRight,
  Clock,
  Flame,
  Globe,
  Infinity as InfinityIcon,
  Link2,
  RefreshCw,
  Swords,
  Timer,
  Trash2,
  Trophy,
  Users,
  Zap,
} from 'lucide-react';
import { Banner, Button, Card, Modal, PageHeader } from '../../components/ui';
import { useI18n } from '../../i18n/I18nContext';
import type {
  LeaderboardEntry,
  OnlineMatchState,
  RatingHistoryItem,
  UserRankingsResponse,
} from '../../services/realtimeClient';

interface OnlineLobbyProps {
  isAuthenticated: boolean;
  selectedTc: TimeControlKey;
  onSelectTc: (tc: TimeControlKey) => void;
  guestName: string;
  onGuestNameChange: (name: string) => void;
  joinCodeInput: string;
  onJoinCodeChange: (code: string) => void;
  rankings: UserRankingsResponse['ratings'] | null;
  ratingHistory: RatingHistoryItem[];
  leaderboard: LeaderboardEntry[];
  searchingTc: TimeControlKey | null;
  searchSeconds: number;
  myOpenRooms: OnlineMatchState[];
  errorMsg: string | null;
  busy: boolean;
  onJoinRankedQueue: () => void;
  onLeaveQueue: () => void;
  onCreatePrivateRoom: () => void;
  onJoinPrivateRoom: (explicitCode?: string) => void;
  onCancelOpenRoom: (roomCode: string) => void;
}

const GROUP_ICONS: Record<TimeControlCategory, typeof Zap> = {
  bullet: Zap,
  blitz: Flame,
  rapid: Timer,
  casual: InfinityIcon,
};

const RANKED_CATEGORY_ORDER: readonly TimeControlCategory[] = ['bullet', 'blitz', 'rapid'];

function formatTimeControlDisplay(tc: TimeControlSpec): string {
  if (tc.initialTimeMs === null) return tc.label;
  const mins = Math.round(tc.initialTimeMs / 60_000);
  const incSec = Math.round(tc.incrementMs / 1_000);
  return incSec === 0 ? `${mins} min` : `${mins} + ${incSec}`;
}

export function OnlineLobby({
  isAuthenticated,
  selectedTc,
  onSelectTc,
  guestName,
  onGuestNameChange,
  joinCodeInput,
  onJoinCodeChange,
  rankings,
  ratingHistory,
  leaderboard,
  searchingTc,
  searchSeconds,
  myOpenRooms,
  errorMsg,
  busy,
  onJoinRankedQueue,
  onLeaveQueue,
  onCreatePrivateRoom,
  onJoinPrivateRoom,
  onCancelOpenRoom,
}: OnlineLobbyProps) {
  const { t } = useI18n();
  const [tcModalOpen, setTcModalOpen] = useState(false);

  const selectedSpec = TIME_CONTROLS[selectedTc];
  const activeElo =
    isAuthenticated && rankings && selectedSpec.category !== 'casual'
      ? rankings[selectedSpec.category].elo
      : null;

  const timeControlGroups = RANKED_CATEGORY_ORDER.map((category) => ({
    category,
    icon: GROUP_ICONS[category],
    options: TIME_CONTROL_LIST.filter((tc) => tc.category === category),
  }));
  const unlimitedSpec = TIME_CONTROLS.unlimited;

  return (
    <div
      data-testid="online-lobby"
      className="h-full min-h-0 max-w-4xl w-full mx-auto px-2 sm:px-0 flex flex-col gap-2 overflow-y-auto py-1 md:block md:py-2 md:space-y-4"
    >
      <PageHeader
        title={t.online.title}
        subtitle={<span className="hidden md:inline">{t.online.subtitle}</span>}
        icon={<Globe className="w-4 h-4 md:w-5 md:h-5 text-emerald-600 dark:text-emerald-400 shrink-0" />}
        className="shrink-0"
      />

      {errorMsg && (
        <Banner tone="error" className="shrink-0">
          {errorMsg}
        </Banner>
      )}

      {myOpenRooms.length > 0 && (
        <div
          data-testid="my-open-rooms"
          className="shrink-0 rounded-xl border border-emerald-600/30 bg-emerald-500/6 px-3 py-2 space-y-1.5"
        >
          <p className="text-[11px] font-semibold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
            {t.online.myOpenRooms}
          </p>
          <div className="space-y-1">
            {myOpenRooms.map((room) => (
              <div
                key={room.roomCode}
                className="flex items-center justify-between gap-2 rounded-md bg-surface-card border border-line-subtle px-2.5 py-1.5"
              >
                <div className="flex items-center gap-2 min-w-0 text-xs">
                  <span className="font-mono font-semibold text-stone-900 dark:text-stone-100">
                    {room.roomCode}
                  </span>
                  <span className="font-mono text-[11px] text-stone-500">
                    {room.timeControlKey}
                  </span>
                  <span className="px-1.5 py-0.5 rounded-md text-[10px] font-medium bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 truncate">
                    {t.online.status[room.status]}
                  </span>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <Button
                    variant="primary"
                    size="xs"
                    disabled={busy}
                    onClick={() => onJoinPrivateRoom(room.roomCode)}
                  >
                    {t.online.rejoinRoom}
                  </Button>
                  {room.status === 'waiting' && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => onCancelOpenRoom(room.roomCode)}
                      title={t.online.closeRoom}
                      className="p-1 rounded-md border border-line-strong text-stone-500 hover:bg-rose-500/10 hover:border-rose-500/35 hover:text-rose-600 dark:hover:text-rose-400 disabled:opacity-50 transition-colors cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Mobile compact time control trigger -> opens categorized modal */}
      <button
        type="button"
        data-testid="mobile-tc-trigger"
        onClick={() => setTcModalOpen(true)}
        className="md:hidden shrink-0 w-full flex items-center justify-between gap-2 rounded-xl border border-line-subtle bg-surface-card px-3 py-2 text-left cursor-pointer hover:border-line-strong transition-colors"
      >
        <div className="flex items-center gap-2 min-w-0">
          <Clock className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
          <span className="text-xs font-semibold uppercase tracking-wider text-stone-500 dark:text-stone-400 truncate">
            {t.online.timeControlLabel}
          </span>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md border border-emerald-600/35 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 text-xs font-semibold">
            <span className="font-mono tabular-nums">{formatTimeControlDisplay(selectedSpec)}</span>
            <span className="font-medium text-[11px]">
              {t.online.categories[selectedSpec.category]}
            </span>
          </span>
          {activeElo !== null && (
            <span className="text-[11px] font-mono tabular-nums font-semibold text-stone-500 dark:text-stone-400">
              {activeElo}
            </span>
          )}
          <ChevronRight className="w-4 h-4 text-stone-400 shrink-0" />
        </div>
      </button>

      {/* Desktop grouped time control selector */}
      <Card className="hidden md:block p-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-semibold uppercase tracking-wider text-stone-500 flex items-center gap-1.5">
            <Clock className="w-3.5 h-3.5" />
            {t.online.timeControlLabel}
          </span>
          {activeElo !== null && (
            <span className="text-xs font-semibold text-emerald-700 dark:text-emerald-400">
              {t.online.yourEloLabel} ({t.online.categories[selectedSpec.category]}):{' '}
              <span className="font-mono tabular-nums">{activeElo}</span>
            </span>
          )}
        </div>

        <div className="space-y-3">
          {timeControlGroups.map((group) => {
            const GroupIcon = group.icon;
            return (
              <div key={group.category} className="space-y-1.5">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-stone-700 dark:text-stone-200">
                  <GroupIcon
                    className={`w-3.5 h-3.5 shrink-0 ${
                      group.category === 'bullet'
                        ? 'text-amber-500 dark:text-amber-400'
                        : group.category === 'blitz'
                          ? 'text-yellow-500 dark:text-yellow-400'
                          : 'text-emerald-600 dark:text-emerald-400'
                    }`}
                  />
                  <span>{t.online.categories[group.category]}</span>
                </div>
                <div className="grid grid-cols-3 gap-2">
                  {group.options.map((tc) => {
                    const active = selectedTc === tc.key;
                    return (
                      <button
                        key={tc.key}
                        type="button"
                        data-testid={`tc-${tc.key}`}
                        onClick={() => onSelectTc(tc.key)}
                        className={`h-10 rounded-lg border px-3 text-sm font-semibold tabular-nums transition-colors cursor-pointer ${
                          active
                            ? 'border-emerald-500 bg-emerald-500/12 text-emerald-800 dark:text-emerald-200'
                            : 'border-line-subtle bg-surface-subtle hover:bg-surface-inset text-stone-800 dark:text-stone-200'
                        }`}
                      >
                        {formatTimeControlDisplay(tc)}
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })}

          <div className="pt-2 border-t border-line-subtle flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-stone-500 dark:text-stone-400">
              <InfinityIcon className="w-3.5 h-3.5 shrink-0" />
              <span>{t.online.categories.casual}</span>
            </div>
            <button
              type="button"
              data-testid={`tc-${unlimitedSpec.key}`}
              onClick={() => onSelectTc(unlimitedSpec.key)}
              className={`h-8 px-4 rounded-lg border text-xs font-semibold transition-colors cursor-pointer ${
                selectedTc === unlimitedSpec.key
                  ? 'border-emerald-500 bg-emerald-500/12 text-emerald-800 dark:text-emerald-200'
                  : 'border-line-subtle bg-surface-subtle hover:bg-surface-inset text-stone-700 dark:text-stone-300'
              }`}
            >
              {unlimitedSpec.label}
            </button>
          </div>
        </div>
      </Card>

      <div className="shrink-0 grid grid-cols-1 md:grid-cols-2 gap-2 md:gap-4">
        <Card className="p-3 md:p-4 flex flex-col justify-between gap-2.5 md:gap-4">
          <div className="space-y-1">
            <h2 className="text-sm md:text-base font-semibold flex items-center gap-1.5 md:gap-2">
              <Trophy className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
              {t.online.rankedTitle}
            </h2>
            <p className="hidden md:block text-xs text-stone-600 dark:text-stone-400">
              {t.online.rankedDesc}
            </p>
          </div>

          {searchingTc ? (
            <div className="space-y-1.5 md:space-y-2">
              <div className="flex items-center justify-center gap-2 py-1.5 md:py-2 px-2 rounded-lg border border-emerald-600/30 bg-emerald-500/8 text-emerald-700 dark:text-emerald-300 text-xs font-semibold tabular-nums">
                <RefreshCw className="w-3.5 h-3.5 animate-spin shrink-0" />
                <span>
                  {t.online.rankedSearching} ({searchingTc}) · {Math.floor(searchSeconds / 60)}:
                  {String(searchSeconds % 60).padStart(2, '0')}
                </span>
              </div>
              <p className="text-[11px] text-center text-stone-500 dark:text-stone-400">
                {t.online.searchingWaitingHint}
              </p>
              <Button variant="secondary" onClick={onLeaveQueue} className="w-full">
                {t.online.rankedCancelBtn}
              </Button>
            </div>
          ) : (
            <Button
              variant="primary"
              size="md"
              data-testid="ranked-join-btn"
              disabled={selectedTc === 'unlimited'}
              onClick={onJoinRankedQueue}
              className="w-full"
            >
              <Swords className="w-4 h-4 shrink-0" />
              <span>{isAuthenticated ? t.online.rankedJoinBtn : t.online.rankedLoginPrompt}</span>
            </Button>
          )}
        </Card>

        <Card className="p-3 md:p-4 space-y-2 md:space-y-3">
          <div className="space-y-0.5 md:space-y-1">
            <h2 className="text-sm md:text-base font-semibold flex items-center gap-1.5 md:gap-2">
              <Users className="w-4 h-4 text-stone-500 dark:text-stone-400 shrink-0" />
              {t.online.privateTitle}
            </h2>
            <p className="hidden md:block text-xs text-stone-600 dark:text-stone-400">
              {t.online.privateDesc}
            </p>
          </div>

          {!isAuthenticated && (
            <div>
              <label className="hidden md:block text-xs font-medium text-stone-600 dark:text-stone-300 mb-1">
                {t.online.guestNameLabel}
              </label>
              <input
                type="text"
                maxLength={40}
                value={guestName}
                onChange={(e) => onGuestNameChange(e.target.value)}
                placeholder={t.online.guestNamePlaceholder}
                className="w-full rounded-lg border border-line-strong bg-surface-subtle px-2.5 py-1.5 text-xs md:text-sm"
              />
            </div>
          )}

          <button
            type="button"
            data-testid="create-private-room-btn"
            disabled={busy}
            onClick={onCreatePrivateRoom}
            className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 rounded-lg bg-stone-900 hover:bg-stone-800 dark:bg-stone-100 dark:hover:bg-stone-200 text-white dark:text-stone-900 disabled:opacity-50 text-xs md:text-sm font-medium text-center leading-tight transition-colors cursor-pointer"
          >
            <Link2 className="w-4 h-4 shrink-0" />
            <span>{t.online.createRoomBtn}</span>
          </button>

          <div className="flex gap-2">
            <input
              type="text"
              value={joinCodeInput}
              onChange={(e) => onJoinCodeChange(e.target.value.toUpperCase())}
              placeholder={t.online.roomCodePlaceholder}
              className="flex-1 min-w-0 rounded-lg border border-line-strong bg-surface-subtle px-2.5 py-1.5 text-xs md:text-sm font-mono uppercase"
            />
            <Button
              variant="secondary"
              data-testid="join-private-room-btn"
              disabled={busy || !joinCodeInput.trim()}
              onClick={() => onJoinPrivateRoom()}
              className="shrink-0"
            >
              {t.online.joinRoomBtn}
            </Button>
          </div>
        </Card>
      </div>

      {/* Rankings & Leaderboard */}
      <div className="flex-1 min-h-[140px] flex flex-col gap-2 md:grid md:grid-cols-2 md:gap-4">
        {isAuthenticated && rankings && (
          <Card className="shrink-0 p-2.5 md:p-4 space-y-2 md:space-y-3">
            <h2 className="text-xs md:text-sm font-semibold flex items-center gap-1.5 md:gap-2">
              <Trophy className="w-3.5 h-3.5 md:w-4 md:h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
              {t.online.allRatingsTitle}
            </h2>
            <div className="grid grid-cols-3 gap-1.5 md:gap-2 text-center">
              {(['bullet', 'blitz', 'rapid'] as const).map((cat) => (
                <div
                  key={cat}
                  className="rounded-md border border-line-subtle bg-surface-subtle p-1.5 md:p-2.5"
                >
                  <div className="text-[10px] md:text-[11px] text-stone-500 dark:text-stone-400">
                    {t.online.categories[cat]}
                  </div>
                  <div className="text-sm md:text-base font-bold font-mono tabular-nums">
                    {rankings[cat].elo}
                  </div>
                  <div className="hidden md:block text-[10px] text-stone-500 tabular-nums">
                    {rankings[cat].wins}W / {rankings[cat].draws}D / {rankings[cat].losses}L
                  </div>
                </div>
              ))}
            </div>
            {ratingHistory.length > 0 && (
              <div className="hidden md:block space-y-1">
                <p className="text-[11px] font-semibold text-stone-500 uppercase tracking-wider">
                  {t.online.eloHistoryTitle}
                </p>
                <div className="space-y-1 max-h-24 overflow-y-auto pr-1">
                  {ratingHistory.slice(0, 5).map((item) => (
                    <div
                      key={item.id}
                      className="flex items-center justify-between text-xs px-2 py-1 rounded-md bg-surface-subtle"
                    >
                      <span className="capitalize">{item.category}</span>
                      <span className="font-mono tabular-nums">
                        {item.eloAfter}{' '}
                        <span
                          className={
                            item.delta >= 0
                              ? 'text-emerald-700 dark:text-emerald-400'
                              : 'text-rose-600 dark:text-rose-400'
                          }
                        >
                          ({item.delta >= 0 ? `+${item.delta}` : item.delta})
                        </span>
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </Card>
        )}

        <Card
          className={`flex-1 min-h-[110px] flex flex-col p-2.5 md:p-4 space-y-1.5 md:space-y-2.5 overflow-hidden ${
            !(isAuthenticated && rankings) ? 'md:col-span-2' : ''
          }`}
        >
          <h2 className="shrink-0 text-xs md:text-sm font-semibold flex items-center gap-1.5 md:gap-2">
            <Trophy className="w-3.5 h-3.5 md:w-4 md:h-4 text-stone-500 dark:text-stone-400 shrink-0" />
            {t.online.leaderboardTitle} (
            {t.online.categories[selectedSpec.category !== 'casual' ? selectedSpec.category : 'blitz']})
          </h2>
          {leaderboard.length === 0 ? (
            <p className="text-xs text-stone-500 dark:text-stone-400">{t.online.noRankingYet}</p>
          ) : (
            <div className="flex-1 min-h-0 overflow-y-auto space-y-1 pr-0.5">
              {leaderboard.map((entry, idx) => (
                <div
                  key={entry.userId}
                  className="flex items-center justify-between text-xs px-2 py-1 md:px-2.5 md:py-1.5 rounded-md bg-surface-subtle"
                >
                  <span className="font-medium truncate">
                    #{idx + 1} {entry.displayName}
                  </span>
                  <span className="font-mono font-semibold tabular-nums shrink-0">
                    {entry.elo}{' '}
                    <span className="text-[10px] font-normal text-stone-500">
                      ({entry.gamesPlayed})
                    </span>
                  </span>
                </div>
              ))}
            </div>
          )}
        </Card>
      </div>

      {/* Mobile categorized Time Control Modal */}
      <Modal
        open={tcModalOpen}
        onClose={() => setTcModalOpen(false)}
        size="sm"
        testId="mobile-tc-modal"
        closeLabel={t.account.close}
        title={
          <span className="inline-flex items-center gap-1.5">
            <Clock className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
            {t.online.timeControlLabel}
          </span>
        }
      >
        <div className="space-y-3">
          {timeControlGroups.map((group) => {
            const GroupIcon = group.icon;
            return (
              <div key={group.category} className="space-y-1.5">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-stone-700 dark:text-stone-200">
                  <GroupIcon
                    className={`w-3.5 h-3.5 shrink-0 ${
                      group.category === 'bullet'
                        ? 'text-amber-500 dark:text-amber-400'
                        : group.category === 'blitz'
                          ? 'text-yellow-500 dark:text-yellow-400'
                          : 'text-emerald-600 dark:text-emerald-400'
                    }`}
                  />
                  <span>{t.online.categories[group.category]}</span>
                </div>
                <div className="grid grid-cols-3 gap-2">
                  {group.options.map((tc) => {
                    const active = selectedTc === tc.key;
                    return (
                      <button
                        key={tc.key}
                        type="button"
                        data-testid={`modal-tc-${tc.key}`}
                        onClick={() => {
                          onSelectTc(tc.key);
                          setTcModalOpen(false);
                        }}
                        className={`h-10 rounded-lg border px-2 text-xs sm:text-sm font-semibold tabular-nums transition-colors cursor-pointer ${
                          active
                            ? 'border-emerald-500 bg-emerald-500/12 text-emerald-800 dark:text-emerald-200'
                            : 'border-line-subtle bg-surface-subtle hover:bg-surface-inset text-stone-800 dark:text-stone-200'
                        }`}
                      >
                        {formatTimeControlDisplay(tc)}
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })}

          <div className="pt-2 border-t border-line-subtle flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-stone-500 dark:text-stone-400">
              <InfinityIcon className="w-3.5 h-3.5 shrink-0" />
              <span>{t.online.categories.casual}</span>
            </div>
            <button
              type="button"
              data-testid={`modal-tc-${unlimitedSpec.key}`}
              onClick={() => {
                onSelectTc(unlimitedSpec.key);
                setTcModalOpen(false);
              }}
              className={`h-8 px-4 rounded-lg border text-xs font-semibold transition-colors cursor-pointer ${
                selectedTc === unlimitedSpec.key
                  ? 'border-emerald-500 bg-emerald-500/12 text-emerald-800 dark:text-emerald-200'
                  : 'border-line-subtle bg-surface-subtle hover:bg-surface-inset text-stone-700 dark:text-stone-300'
              }`}
            >
              {unlimitedSpec.label}
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
