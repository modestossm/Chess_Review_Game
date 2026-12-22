import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  applyMove,
  getBoardPosition,
  getCapturedPiecesFromMoves,
  isPromotionMove,
  type Color,
  type GameOverReason,
  type PieceType,
  type Square,
} from '@chess/chess-core';
import { TIME_CONTROLS, formatClockMs, getTimeControl, type TimeControlKey } from '@chess/contracts';
import {
  Copy,
  Flag,
  Handshake,
  ListOrdered,
  RefreshCw,
  Sparkles,
  WifiOff,
} from 'lucide-react';
import { ChessBoard, type BoardArrow } from '../components/ChessBoard';
import { MoveList } from '../components/MoveList';
import { PlayerBar } from '../components/PlayerBar';
import { Banner, Button, Card, Modal } from '../components/ui';
import { useAuth } from '../contexts/AuthContext';
import { usePlayerProfile } from '../contexts/PlayerAvatarContext';
import { OnlineLobby } from '../features/online/OnlineLobby';
import { useMatchClock } from '../features/online/useMatchClock';
import { useClipboardFeedback } from '../hooks/useClipboardFeedback';
import { useMoveSound } from '../hooks/useMoveSound';
import { useI18n } from '../i18n/I18nContext';
import {
  RealtimeSocket,
  cancelPrivateRoomApi,
  createPrivateRoomApi,
  ensureGuestSession,
  getLeaderboardApi,
  getMyRankingsApi,
  joinPrivateRoomApi,
  listMyRoomsApi,
  loadActiveOnlineRoomCode,
  loadSavedGuestSession,
  saveActiveOnlineRoomCode,
  type LeaderboardEntry,
  type OnlineMatchState,
  type RatingHistoryItem,
  type UserRankingsResponse,
} from '../services/realtimeClient';
import { readJsonStorage, writeJsonStorage } from '../services/clientStorage';
import { soundService } from '../services/sound';
import { saveGame, type StoredGame } from '../services/storage';

const DEFAULT_ONLINE_TC: TimeControlKey = '10+0';
const ONLINE_TC_STORAGE_KEY = 'chess-review-online-tc-v1';

function readStoredOnlineTc(): TimeControlKey {
  const saved = readJsonStorage<unknown>(ONLINE_TC_STORAGE_KEY);
  if (typeof saved === 'string' && getTimeControl(saved)) {
    return saved as TimeControlKey;
  }
  return DEFAULT_ONLINE_TC;
}

interface OnlineViewProps {
  initialRoomCode?: string | null;
  onConsumeInitialRoomCode?: () => void;
  onOpenReview: (game: StoredGame) => void;
  onOpenAccountModal: () => void;
  onMatchActiveChange?: (active: boolean) => void;
  exitSignal?: number;
}

export function OnlineView({
  initialRoomCode,
  onConsumeInitialRoomCode,
  onOpenReview,
  onOpenAccountModal,
  onMatchActiveChange,
  exitSignal = 0,
}: OnlineViewProps) {
  const { t } = useI18n();
  const { user } = useAuth();
  const { profile } = usePlayerProfile();
  const { copied: inviteCopied, copy: copyInvite } = useClipboardFeedback();
  const playMoveSound = useMoveSound();

  const [selectedTc, setSelectedTc] = useState<TimeControlKey>(() => readStoredOnlineTc());
  const handleSelectTc = useCallback((tc: TimeControlKey) => {
    setSelectedTc(tc);
    writeJsonStorage(ONLINE_TC_STORAGE_KEY, tc);
  }, []);
  const [guestName, setGuestName] = useState(
    () => profile.displayName.trim() || loadSavedGuestSession()?.displayName || '',
  );
  const [joinCodeInput, setJoinCodeInput] = useState('');
  const [rankings, setRankings] = useState<UserRankingsResponse['ratings'] | null>(null);
  const [ratingHistory, setRatingHistory] = useState<RatingHistoryItem[]>([]);
  const [leaderboard, setLeaderboard] = useState<LeaderboardEntry[]>([]);

  const [wsConnected, setWsConnected] = useState(false);
  const [participantKey, setParticipantKey] = useState<string | null>(() => {
    if (user?.id) return `user:${user.id}`;
    const savedGuest = loadSavedGuestSession();
    return savedGuest ? `guest:${savedGuest.guestId}` : null;
  });
  const [searchingTc, setSearchingTc] = useState<TimeControlKey | null>(null);
  const [searchSeconds, setSearchSeconds] = useState(0);
  const [myOpenRooms, setMyOpenRooms] = useState<OnlineMatchState[]>([]);
  const [movesModalOpen, setMovesModalOpen] = useState(false);
  const [leaveLobbyConfirmOpen, setLeaveLobbyConfirmOpen] = useState(false);
  const [match, setMatch] = useState<OnlineMatchState | null>(null);
  const matchRoomCodeRef = useRef<string | null>(null);
  matchRoomCodeRef.current = match?.roomCode ?? null;
  const [inspectPly, setInspectPly] = useState<number | null>(null);
  const [flippedOverride, setFlippedOverride] = useState<boolean | null>(null);
  const [premove, setPremove] = useState<BoardArrow | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [disconnectGraceSec, setDisconnectGraceSec] = useState<number | null>(null);

  const displayClocks = useMatchClock(match);
  const socketRef = useRef<RealtimeSocket | null>(null);
  const tokenRef = useRef<string | null>(null);
  const prevMovesLenRef = useRef(0);
  const prevStatusRef = useRef<string | null>(null);

  const leaveMatchToLobby = useCallback(() => {
    if (matchRoomCodeRef.current) {
      socketRef.current?.send({ type: 'room:leave', roomCode: matchRoomCodeRef.current });
    }
    saveActiveOnlineRoomCode(null);
    setPremove(null);
    setDisconnectGraceSec(null);
    setMatch(null);
  }, []);

  const matchActive = Boolean(match);
  useEffect(() => {
    onMatchActiveChange?.(matchActive);
    return () => {
      onMatchActiveChange?.(false);
    };
  }, [matchActive, onMatchActiveChange]);

  const lastExitSignalRef = useRef(exitSignal);
  useEffect(() => {
    if (exitSignal !== lastExitSignalRef.current) {
      lastExitSignalRef.current = exitSignal;
      leaveMatchToLobby();
    }
  }, [exitSignal, leaveMatchToLobby]);

  useEffect(() => {
    if (!user) {
      setRankings(null);
      setRatingHistory([]);
      return;
    }
    let active = true;
    getMyRankingsApi()
      .then((res) => {
        if (active) {
          setRankings(res.ratings);
          setRatingHistory(res.history ?? []);
        }
      })
      .catch(() => {
        if (active) {
          setRankings(null);
          setRatingHistory([]);
        }
      });
    return () => {
      active = false;
    };
  }, [user, match?.status]);

  useEffect(() => {
    if (match) return;
    const spec = TIME_CONTROLS[selectedTc];
    const cat = spec.category !== 'casual' ? spec.category : 'blitz';
    let active = true;
    getLeaderboardApi(cat, 5)
      .then((res) => {
        if (active) setLeaderboard(res.entries);
      })
      .catch(() => {
        if (active) setLeaderboard([]);
      });
    return () => {
      active = false;
    };
  }, [selectedTc, match]);

  const ensureActiveGuest = useCallback(async (): Promise<string | undefined> => {
    if (user) return undefined;
    const guest = await ensureGuestSession(guestName);
    tokenRef.current = guest.token;
    setParticipantKey(`guest:${guest.guestId}`);
    return guest.token;
  }, [guestName, user]);

  const connectSocket = useCallback(
    async (ensureGuestIfNeeded: boolean): Promise<RealtimeSocket> => {
      if (!user && ensureGuestIfNeeded) {
        await ensureActiveGuest();
      } else if (user) {
        tokenRef.current = null;
      }

      if (socketRef.current) {
        return socketRef.current;
      }

      const sock = new RealtimeSocket(
        () => tokenRef.current,
        (msg) => {
          if (msg.type === 'connected') {
            setParticipantKey(`${msg.participant.kind}:${msg.participant.id}`);
            return;
          }
          if (msg.type === 'queue:waiting') {
            setSearchingTc(msg.timeControlKey);
            setErrorMsg(null);
            return;
          }
          if (msg.type === 'queue:left') {
            setSearchingTc(null);
            return;
          }
          if (msg.type === 'queue:matched') {
            setSearchingTc(null);
            setMatch(msg.match);
            setInspectPly(null);
            setFlippedOverride(null);
            setPremove(null);
            setDisconnectGraceSec(null);
            setErrorMsg(null);
            return;
          }
          if (msg.type === 'match:state') {
            const activeCode = matchRoomCodeRef.current;
            if (activeCode && msg.match.roomCode !== activeCode) return;
            if (!activeCode && msg.match.status === 'aborted') return;
            setMatch(msg.match);
            setInspectPly(null);
            setErrorMsg(null);
            if (msg.match.white.connected && msg.match.black?.connected) {
              setDisconnectGraceSec(null);
            }
            return;
          }
          if (msg.type === 'player:disconnected') {
            if (matchRoomCodeRef.current && msg.roomCode !== matchRoomCodeRef.current) return;
            setDisconnectGraceSec(Math.max(1, Math.ceil(msg.graceMs / 1000)));
            return;
          }
          if (msg.type === 'player:reconnected') {
            if (matchRoomCodeRef.current && msg.roomCode !== matchRoomCodeRef.current) return;
            setDisconnectGraceSec(null);
            return;
          }
          if (msg.type === 'rematch:created') {
            matchRoomCodeRef.current = msg.roomCode;
            setDisconnectGraceSec(null);
            setFlippedOverride(null);
            setInspectPly(null);
            setPremove(null);
            if (msg.match) {
              setMatch(msg.match);
            } else {
              socketRef.current?.send({ type: 'room:join', roomCode: msg.roomCode });
            }
            return;
          }
          if (msg.type === 'error') {
            setErrorMsg(msg.message);
          }
        },
        (connected) => setWsConnected(connected),
      );

      socketRef.current = sock;
      sock.connect();
      return sock;
    },
    [ensureActiveGuest, user],
  );

  useEffect(() => {
    if (user?.id) {
      setParticipantKey(`user:${user.id}`);
    } else {
      const savedGuest = loadSavedGuestSession();
      setParticipantKey(savedGuest ? `guest:${savedGuest.guestId}` : null);
    }
    if (socketRef.current) {
      socketRef.current.close();
      socketRef.current = null;
    }
    if (user) {
      void connectSocket(false);
    }
    return () => {
      socketRef.current?.close();
      socketRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id]);

  const refreshMyOpenRooms = useCallback(async () => {
    try {
      const guestToken = !user ? loadSavedGuestSession()?.token : undefined;
      if (!user && !guestToken) {
        setMyOpenRooms([]);
        return;
      }
      const rooms = await listMyRoomsApi(guestToken);
      setMyOpenRooms(rooms);
    } catch {
      setMyOpenRooms([]);
    }
  }, [user]);

  useEffect(() => {
    if (!match) {
      void refreshMyOpenRooms();
    }
  }, [match, refreshMyOpenRooms]);

  useEffect(() => {
    if (!searchingTc) {
      setSearchSeconds(0);
      return;
    }
    setSearchSeconds(0);
    const timer = setInterval(() => setSearchSeconds((s) => s + 1), 1000);
    return () => clearInterval(timer);
  }, [searchingTc]);

  useEffect(() => {
    if (wsConnected && searchingTc && searchingTc !== 'unlimited' && !match) {
      socketRef.current?.send({ type: 'queue:join', timeControlKey: searchingTc });
    }
  }, [wsConnected, searchingTc, match]);

  useEffect(() => {
    if (match && (match.status === 'waiting' || match.status === 'in_progress')) {
      saveActiveOnlineRoomCode(match.roomCode);
    } else {
      saveActiveOnlineRoomCode(null);
    }
  }, [match]);

  useEffect(() => {
    if (wsConnected && match && (match.status === 'waiting' || match.status === 'in_progress')) {
      socketRef.current?.send({ type: 'room:join', roomCode: match.roomCode });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wsConnected, match?.roomCode]);

  useEffect(() => {
    if (disconnectGraceSec === null || disconnectGraceSec <= 0) return;
    const timer = setInterval(() => {
      setDisconnectGraceSec((prev) => (prev !== null && prev > 0 ? prev - 1 : prev));
    }, 1000);
    return () => clearInterval(timer);
  }, [disconnectGraceSec]);

  useEffect(() => {
    const targetCode = initialRoomCode?.trim().toUpperCase() || loadActiveOnlineRoomCode();
    if (initialRoomCode) {
      onConsumeInitialRoomCode?.();
    }
    if (!targetCode) return;

    void (async () => {
      setBusy(true);
      setErrorMsg(null);
      try {
        const guestToken = await ensureActiveGuest();
        const joined = await joinPrivateRoomApi(targetCode, guestToken);
        if (joined.status === 'waiting' || joined.status === 'in_progress' || initialRoomCode) {
          setMatch(joined);
          const sock = await connectSocket(!user);
          sock.send({ type: 'room:join', roomCode: joined.roomCode });
        } else {
          saveActiveOnlineRoomCode(null);
        }
      } catch (err) {
        if (initialRoomCode) {
          setErrorMsg((err as Error)?.message ?? 'Failed to join room');
        } else {
          saveActiveOnlineRoomCode(null);
        }
      } finally {
        setBusy(false);
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialRoomCode]);

  useEffect(() => {
    if (!match) {
      prevMovesLenRef.current = 0;
      prevStatusRef.current = null;
      return;
    }

    const prevLen = prevMovesLenRef.current;
    const prevStatus = prevStatusRef.current;
    prevMovesLenRef.current = match.moves.length;
    prevStatusRef.current = match.status;

    if (
      prevStatus === 'in_progress' &&
      (match.status === 'finished' || match.status === 'abandoned' || match.status === 'aborted')
    ) {
      soundService.playGameEnd();
      return;
    }

    if (match.moves.length > prevLen && match.moves.length > 0) {
      const last = match.moves[match.moves.length - 1]!;
      playMoveSound(last, false);
    }
  }, [match, playMoveSound]);

  const myColor: Color | null = useMemo(() => {
    if (!match || !participantKey) return null;
    if (match.white.key === participantKey) return 'w';
    if (match.black?.key === participantKey) return 'b';
    return null;
  }, [match, participantKey]);

  useEffect(() => {
    if (!premove || !match || match.status !== 'in_progress' || !myColor || match.turn !== myColor) {
      return;
    }
    const promotion = isPromotionMove(match.currentFen, premove.from, premove.to) ? 'q' : undefined;
    const legalCheck = applyMove(match.currentFen, {
      from: premove.from,
      to: premove.to,
      promotion,
    });
    setPremove(null);
    if (!legalCheck) return;
    socketRef.current?.send({
      type: 'move',
      roomCode: match.roomCode,
      from: premove.from,
      to: premove.to,
      promotion,
    });
  }, [match, myColor, premove]);

  const flipped = flippedOverride ?? myColor === 'b';
  const displayedMoveIndex =
    inspectPly !== null && match ? Math.min(inspectPly, match.moves.length) : (match?.moves.length ?? 0);
  const displayedFen = useMemo(() => {
    if (!match) return '';
    if (displayedMoveIndex === 0) return match.startingFen;
    return match.moves[displayedMoveIndex - 1]?.fenAfter ?? match.currentFen;
  }, [displayedMoveIndex, match]);

  const displayedMoves = useMemo(
    () => (match ? match.moves.slice(0, displayedMoveIndex) : []),
    [displayedMoveIndex, match],
  );
  const boardPosition = useMemo(
    () => (displayedFen ? getBoardPosition(displayedFen) : null),
    [displayedFen],
  );
  const captures = useMemo(() => getCapturedPiecesFromMoves(displayedMoves), [displayedMoves]);

  const handleCreatePrivateRoom = async () => {
    setBusy(true);
    setErrorMsg(null);
    try {
      const guestToken = await ensureActiveGuest();
      const created = await createPrivateRoomApi(selectedTc, guestToken);
      setMatch(created);
      const sock = await connectSocket(!user);
      sock.send({ type: 'room:join', roomCode: created.roomCode });
    } catch (err) {
      setErrorMsg((err as Error)?.message ?? 'Failed to create room');
    } finally {
      setBusy(false);
    }
  };

  const handleJoinPrivateRoom = async (explicitCode?: string) => {
    const code = (explicitCode ?? joinCodeInput).trim().toUpperCase();
    if (!code) return;
    setBusy(true);
    setErrorMsg(null);
    try {
      const guestToken = await ensureActiveGuest();
      const joined = await joinPrivateRoomApi(code, guestToken);
      setMatch(joined);
      setJoinCodeInput('');
      const sock = await connectSocket(!user);
      sock.send({ type: 'room:join', roomCode: joined.roomCode });
    } catch (err) {
      setErrorMsg((err as Error)?.message ?? 'Failed to join room');
    } finally {
      setBusy(false);
    }
  };

  const handleCancelOpenRoom = async (roomCode: string) => {
    setBusy(true);
    setErrorMsg(null);
    try {
      const guestToken = !user ? loadSavedGuestSession()?.token : undefined;
      await cancelPrivateRoomApi(roomCode, guestToken);
      setMyOpenRooms((prev) => prev.filter((r) => r.roomCode !== roomCode));
    } catch (err) {
      setErrorMsg((err as Error)?.message ?? 'Failed to close room');
    } finally {
      setBusy(false);
    }
  };

  const handleJoinRankedQueue = async () => {
    if (!user) {
      onOpenAccountModal();
      return;
    }
    if (selectedTc === 'unlimited') return;
    setErrorMsg(null);
    setSearchingTc(selectedTc);
    const sock = await connectSocket(false);
    sock.send({ type: 'queue:join', timeControlKey: selectedTc });
  };

  const handleLeaveQueue = () => {
    socketRef.current?.send({ type: 'queue:leave' });
    setSearchingTc(null);
  };

  const handleMove = (move: { from: Square; to: Square; promotion?: PieceType }) => {
    if (!match || match.status !== 'in_progress' || !myColor || match.turn !== myColor) return false;
    if (displayedMoveIndex !== match.moves.length) {
      setInspectPly(null);
      return false;
    }
    return (
      socketRef.current?.send({
        type: 'move',
        roomCode: match.roomCode,
        from: move.from,
        to: move.to,
        promotion: move.promotion,
      }) ?? false
    );
  };

  const handleCopyInviteLink = async () => {
    if (!match || typeof window === 'undefined') return;
    const link = `${window.location.origin}/?room=${encodeURIComponent(match.roomCode)}`;
    await copyInvite(link);
  };

  const handleOpenPostMatchReview = async () => {
    if (!match) return;
    const lastMove = match.moves[match.moves.length - 1];
    const reasonMap: Record<string, GameOverReason | null> = {
      checkmate: 'checkmate',
      stalemate: 'stalemate',
      threefold_repetition: 'threefold_repetition',
      fifty_move_rule: 'fifty_move_rule',
      insufficient_material: 'insufficient_material',
      draw_other: 'draw_other',
      resignation: null,
      draw_agreement: 'draw_other',
      timeout: null,
      abandoned: null,
    };
    const stored: StoredGame = {
      id: match.savedGameId ?? match.id,
      remoteId: match.savedGameId ?? undefined,
      createdAt: new Date().toISOString(),
      mode: 'online',
      source: 'online',
      whiteName: match.white.name,
      blackName: match.black?.name ?? 'Opponent',
      humanColor: myColor ?? undefined,
      startingFen: match.startingFen,
      finalFen: lastMove?.fenAfter ?? match.currentFen,
      pgn: match.pgn,
      moves: match.moves,
      reviewStatus: 'pending',
      gameOver: {
        isOver: match.result !== '*',
        result: (match.result as '1-0' | '0-1' | '1/2-1/2' | '*') || '*',
        reason: match.terminationReason ? (reasonMap[match.terminationReason] ?? null) : null,
        winner: match.result === '1-0' ? 'w' : match.result === '0-1' ? 'b' : null,
      },
    };
    await saveGame(stored);
    onOpenReview(stored);
  };

  if (!match) {
    return (
      <OnlineLobby
        isAuthenticated={Boolean(user)}
        selectedTc={selectedTc}
        onSelectTc={handleSelectTc}
        guestName={guestName}
        onGuestNameChange={setGuestName}
        joinCodeInput={joinCodeInput}
        onJoinCodeChange={setJoinCodeInput}
        rankings={rankings}
        ratingHistory={ratingHistory}
        leaderboard={leaderboard}
        searchingTc={searchingTc}
        searchSeconds={searchSeconds}
        myOpenRooms={myOpenRooms}
        errorMsg={errorMsg}
        busy={busy}
        onJoinRankedQueue={() => void handleJoinRankedQueue()}
        onLeaveQueue={handleLeaveQueue}
        onCreatePrivateRoom={() => void handleCreatePrivateRoom()}
        onJoinPrivateRoom={(code) => void handleJoinPrivateRoom(code)}
        onCancelOpenRoom={(code) => void handleCancelOpenRoom(code)}
      />
    );
  }

  const topColor: Color = flipped ? 'w' : 'b';
  const bottomColor: Color = flipped ? 'b' : 'w';
  const topSeat = topColor === 'w' ? match.white : match.black;
  const bottomSeat = bottomColor === 'w' ? match.white : match.black;
  const topClock = topColor === 'w' ? displayClocks.white : displayClocks.black;
  const bottomClock = bottomColor === 'w' ? displayClocks.white : displayClocks.black;

  const isGameEnded =
    match.status === 'finished' || match.status === 'abandoned' || match.status === 'aborted';
  const lastMove = displayedMoves[displayedMoves.length - 1];
  const canMoveOnBoard =
    match.status === 'in_progress' && myColor !== null && match.turn === myColor;

  const terminationLabel = match.terminationReason
    ? (t.online.termination[match.terminationReason as keyof typeof t.online.termination] ??
      match.terminationReason)
    : '';

  return (
    <div className="h-full min-h-0 flex flex-col lg:grid lg:grid-cols-[minmax(0,min(920px,calc(100dvh-180px)))_minmax(320px,380px)] lg:grid-rows-[minmax(0,auto)] lg:content-center gap-1.5 [@media(min-height:720px)]:gap-2 lg:gap-4 items-center lg:items-stretch justify-start lg:justify-center overflow-hidden">
      <div className="w-full max-w-[min(100vw,calc(100dvh-254px))] max-lg:[@media(min-height:720px)]:max-w-[calc(100dvh-230px)] lg:max-w-none flex flex-col gap-1 [@media(min-height:720px)]:gap-1.5 shrink-0">
        <div className="px-2 sm:px-0 flex items-center justify-between gap-1.5 sm:gap-2">
          <div className="flex-1 min-w-0">
            <PlayerBar
              name={topSeat ? `${topSeat.name}${topSeat.elo ? ` (${topSeat.elo})` : ''}` : '...'}
              color={topColor}
              capturedPieces={topColor === 'w' ? captures.capturedByWhite : captures.capturedByBlack}
              materialAdvantage={
                topColor === 'w'
                  ? Math.max(0, boardPosition?.materialDiffWhite ?? 0)
                  : Math.max(0, -(boardPosition?.materialDiffWhite ?? 0))
              }
              isActiveTurn={match.status === 'in_progress' && match.turn === topColor}
              avatarKind="guest"
            />
          </div>
          <div
            className={`h-9 [@media(min-height:720px)]:h-11 sm:h-12 min-w-[64px] sm:min-w-[74px] px-2 sm:px-3 rounded-lg font-mono text-sm sm:text-base font-semibold tabular-nums border shrink-0 flex items-center justify-center ${
              match.status === 'in_progress' && match.turn === topColor
                ? 'bg-emerald-700 dark:bg-emerald-600 text-white border-emerald-600'
                : 'bg-surface-subtle border-line-subtle text-stone-700 dark:text-stone-300'
            }`}
          >
            {formatClockMs(topClock)}
          </div>
        </div>

        <ChessBoard
          fen={displayedFen}
          flipped={flipped}
          interactive={canMoveOnBoard}
          allowedColor={myColor ?? 'both'}
          canPremove={match.status === 'in_progress' && myColor !== null && match.turn !== myColor}
          allowDrawing
          lastMove={lastMove ? { from: lastMove.from, to: lastMove.to } : null}
          premove={premove}
          onPremoveChange={setPremove}
          onMove={handleMove}
          promotionPromptLabel={t.play.choosePromotion}
        />

        <div className="px-2 sm:px-0 flex items-center justify-between gap-1.5 sm:gap-2">
          <div className="flex-1 min-w-0">
            <PlayerBar
              name={
                bottomSeat
                  ? `${bottomSeat.name}${bottomSeat.elo ? ` (${bottomSeat.elo})` : ''}`
                  : '...'
              }
              color={bottomColor}
              capturedPieces={
                bottomColor === 'w' ? captures.capturedByWhite : captures.capturedByBlack
              }
              materialAdvantage={
                bottomColor === 'w'
                  ? Math.max(0, boardPosition?.materialDiffWhite ?? 0)
                  : Math.max(0, -(boardPosition?.materialDiffWhite ?? 0))
              }
              isActiveTurn={match.status === 'in_progress' && match.turn === bottomColor}
              avatarKind="human"
            />
          </div>
          <div
            className={`h-9 [@media(min-height:720px)]:h-11 sm:h-12 min-w-[64px] sm:min-w-[74px] px-2 sm:px-3 rounded-lg font-mono text-sm sm:text-base font-semibold tabular-nums border shrink-0 flex items-center justify-center ${
              match.status === 'in_progress' && match.turn === bottomColor
                ? 'bg-emerald-700 dark:bg-emerald-600 text-white border-emerald-600'
                : 'bg-surface-subtle border-line-subtle text-stone-700 dark:text-stone-300'
            }`}
          >
            {formatClockMs(bottomClock)}
          </div>
        </div>
      </div>

      {/* Match sidebar */}
      <div className="w-full px-2 sm:px-0 flex-1 min-h-0 flex flex-col gap-1.5 lg:gap-2 overflow-y-auto lg:overflow-hidden">
        <Card className="p-2 lg:p-3 space-y-1.5 lg:space-y-2 shrink-0">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 min-w-0">
              <span className="px-2 py-0.5 rounded-md text-[11px] font-medium bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 shrink-0">
                {t.online.status[match.status]}
              </span>
              <span className="text-xs font-mono text-stone-500 truncate">
                {match.timeControlKey} · {match.roomCode}
              </span>
            </div>
            <div className="flex items-center gap-1 shrink-0">
              <Button
                variant="secondary"
                size="xs"
                onClick={() => setMovesModalOpen(true)}
                title={t.online.movesBtn}
                className="lg:hidden"
              >
                <ListOrdered className="w-3.5 h-3.5" />
                <span className="tabular-nums">({match.moves.length})</span>
              </Button>
              <button
                type="button"
                onClick={() => setFlippedOverride((prev) => !(prev ?? myColor === 'b'))}
                title={t.play.flipBoard}
                className="p-1.5 rounded-md border border-line-strong bg-surface-subtle hover:bg-surface-inset transition-colors cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" />
              </button>
              <Button
                variant="secondary"
                size="xs"
                onClick={() => {
                  if (match.status === 'in_progress') {
                    setLeaveLobbyConfirmOpen(true);
                    return;
                  }
                  leaveMatchToLobby();
                }}
                className="whitespace-nowrap"
              >
                {t.online.backToLobby}
              </Button>
            </div>
          </div>

          {!wsConnected && (
            <Banner tone="warning" className="flex items-center gap-1.5 py-1.5">
              <WifiOff className="w-3.5 h-3.5 shrink-0" />
              {t.online.connectionLost}
            </Banner>
          )}

          {disconnectGraceSec !== null && match.status === 'in_progress' && (
            <Banner tone="warning" className="py-1.5 tabular-nums">
              {t.online.opponentDisconnected} ({disconnectGraceSec}s)
            </Banner>
          )}

          {errorMsg && (
            <Banner tone="error" className="py-1.5">
              {errorMsg}
            </Banner>
          )}

          {match.status === 'waiting' && (
            <div className="rounded-lg border border-line-strong bg-surface-subtle px-2.5 py-2 space-y-1.5">
              <p className="text-xs font-medium text-stone-700 dark:text-stone-200">
                {t.online.waitingOpponent}
              </p>
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <span className="text-xs text-stone-600 dark:text-stone-400">
                  {t.online.roomCodeLabel}:{' '}
                  <strong className="font-mono text-stone-900 dark:text-stone-100">
                    {match.roomCode}
                  </strong>
                </span>
                <Button
                  variant="primary"
                  size="xs"
                  onClick={() => void handleCopyInviteLink()}
                  className="shrink-0"
                >
                  <Copy className="w-3 h-3" />
                  {inviteCopied ? t.online.inviteCopied : t.online.copyInviteBtn}
                </Button>
              </div>
            </div>
          )}

          {match.status === 'in_progress' && (
            <p className="hidden lg:block text-[11px] text-stone-500 dark:text-stone-400">
              {premove ? t.online.premoveHint : t.online.evalDisabledHint}
            </p>
          )}
        </Card>

        <Card className="hidden lg:block flex-1 min-h-0 p-2 overflow-y-auto">
          <MoveList
            moves={match.moves}
            activePly={displayedMoveIndex}
            onSelectPly={(ply) => setInspectPly(ply)}
            emptyText={t.play.noMovesYet}
          />
        </Card>

        {(match.status === 'in_progress' || isGameEnded) && (
          <Card className="p-2 lg:p-3 space-y-1.5 lg:space-y-2 shrink-0">
            {match.status === 'in_progress' && myColor && (
              <>
                {match.drawOfferFrom && match.drawOfferFrom !== myColor && (
                  <Banner tone="warning" className="flex items-center justify-between gap-2 py-2">
                    <span>{t.online.drawOfferReceived}</span>
                    <div className="flex gap-1.5">
                      <Button
                        variant="primary"
                        size="xs"
                        onClick={() =>
                          socketRef.current?.send({ type: 'draw:accept', roomCode: match.roomCode })
                        }
                      >
                        {t.online.acceptDraw}
                      </Button>
                      <Button
                        variant="secondary"
                        size="xs"
                        onClick={() =>
                          socketRef.current?.send({
                            type: 'draw:decline',
                            roomCode: match.roomCode,
                          })
                        }
                      >
                        {t.online.declineDraw}
                      </Button>
                    </div>
                  </Banner>
                )}

                <div className="grid grid-cols-2 gap-2">
                  <Button
                    variant="secondary"
                    disabled={match.drawOfferFrom === myColor}
                    onClick={() =>
                      socketRef.current?.send({ type: 'draw:offer', roomCode: match.roomCode })
                    }
                    className="w-full"
                  >
                    <Handshake className="w-3.5 h-3.5" />
                    {match.drawOfferFrom === myColor ? t.online.drawOfferedSent : t.online.offerDraw}
                  </Button>
                  <Button
                    variant="secondary"
                    onClick={() =>
                      socketRef.current?.send({ type: 'resign', roomCode: match.roomCode })
                    }
                    className="w-full border-rose-500/35 text-rose-600 dark:text-rose-400 hover:bg-rose-500/10"
                  >
                    <Flag className="w-3.5 h-3.5" />
                    {t.online.resign}
                  </Button>
                </div>
              </>
            )}

            {isGameEnded && (
              <div className="space-y-2">
                <div className="rounded-md border border-line-subtle bg-surface-subtle px-3 py-2 text-xs space-y-1">
                  <div className="flex items-center justify-between font-semibold">
                    <span className="font-mono">{match.result}</span>
                    <span>{terminationLabel}</span>
                  </div>
                  {match.ratingChanges && (
                    <div className="flex items-center justify-between text-[11px] font-mono tabular-nums text-stone-500">
                      <span>
                        {match.white.name}: {match.ratingChanges.white?.after}{' '}
                        ({(match.ratingChanges.white?.delta ?? 0) >= 0 ? '+' : ''}
                        {match.ratingChanges.white?.delta})
                      </span>
                      <span>
                        {match.black?.name}: {match.ratingChanges.black?.after}{' '}
                        ({(match.ratingChanges.black?.delta ?? 0) >= 0 ? '+' : ''}
                        {match.ratingChanges.black?.delta})
                      </span>
                    </div>
                  )}
                </div>

                <div className="grid grid-cols-2 gap-2">
                  {match.rematchOfferFrom && myColor && match.rematchOfferFrom !== myColor ? (
                    <Button
                      variant="primary"
                      onClick={() =>
                        socketRef.current?.send({
                          type: 'rematch:accept',
                          roomCode: match.roomCode,
                        })
                      }
                      className="w-full"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                      {t.online.rematchAccept}
                    </Button>
                  ) : (
                    <Button
                      variant="secondary"
                      disabled={!myColor || match.rematchOfferFrom === myColor}
                      onClick={() =>
                        socketRef.current?.send({
                          type: 'rematch:offer',
                          roomCode: match.roomCode,
                        })
                      }
                      className="w-full"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                      {match.rematchOfferFrom === myColor
                        ? t.online.rematchSent
                        : t.online.rematchOffer}
                    </Button>
                  )}

                  <Button
                    variant="primary"
                    disabled={match.moves.length === 0}
                    onClick={() => void handleOpenPostMatchReview()}
                    className="w-full"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    {t.online.startReview}
                  </Button>
                </div>
              </div>
            )}
          </Card>
        )}
      </div>

      <Modal
        open={movesModalOpen}
        onClose={() => setMovesModalOpen(false)}
        size="sm"
        closeLabel={t.account.close}
        title={
          <span className="inline-flex items-center gap-1.5">
            <ListOrdered className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
            {t.online.movesBtn} ({match.moves.length})
          </span>
        }
      >
        <MoveList
          moves={match.moves}
          activePly={displayedMoveIndex}
          onSelectPly={(ply) => {
            setInspectPly(ply);
            setMovesModalOpen(false);
          }}
          emptyText={t.play.noMovesYet}
        />
      </Modal>

      <Modal
        open={leaveLobbyConfirmOpen}
        onClose={() => setLeaveLobbyConfirmOpen(false)}
        size="sm"
        title={t.nav.leaveGameTitle}
        closeLabel={t.nav.stayInGame}
      >
        <div className="space-y-4">
          <p className="text-sm text-stone-600 dark:text-stone-400">{t.nav.leaveGameBody}</p>
          <div className="flex items-center justify-end gap-2">
            <Button variant="secondary" onClick={() => setLeaveLobbyConfirmOpen(false)}>
              {t.nav.stayInGame}
            </Button>
            <Button
              variant="danger"
              onClick={() => {
                setLeaveLobbyConfirmOpen(false);
                leaveMatchToLobby();
              }}
            >
              {t.nav.leaveGameConfirm}
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
