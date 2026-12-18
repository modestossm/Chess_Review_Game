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
import {
  ChevronRight,
  Clock,
  Copy,
  Flag,
  Flame,
  Globe,
  Handshake,
  Infinity as InfinityIcon,
  Link2,
  ListOrdered,
  RefreshCw,
  RotateCcw,
  Sparkles,
  Swords,
  Timer,
  Trash2,
  Trophy,
  Users,
  WifiOff,
  X,
  Zap,
} from 'lucide-react';
import { ChessBoard, type BoardArrow } from '../components/ChessBoard';
import { MoveList } from '../components/MoveList';
import { PlayerBar } from '../components/PlayerBar';
import { useAuth } from '../contexts/AuthContext';
import { usePlayerProfile } from '../contexts/PlayerAvatarContext';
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
  type TimeControlKey,
  type UserRankingsResponse,
} from '../services/realtimeClient';
import { soundService } from '../services/sound';
import { saveGame, type StoredGame } from '../services/storage';

interface OnlineViewProps {
  initialRoomCode?: string | null;
  onConsumeInitialRoomCode?: () => void;
  onOpenReview: (game: StoredGame) => void;
  onOpenAccountModal: () => void;
  onMatchActiveChange?: (active: boolean) => void;
  exitSignal?: number;
}

const TIME_CONTROL_OPTIONS: Array<{
  key: TimeControlKey;
  label: string;
  category: 'bullet' | 'blitz' | 'rapid' | 'casual';
}> = [
  { key: '1+0', label: '1+0', category: 'bullet' },
  { key: '2+1', label: '2+1', category: 'bullet' },
  { key: '3+2', label: '3+2', category: 'blitz' },
  { key: '5+0', label: '5+0', category: 'blitz' },
  { key: '10+0', label: '10+0', category: 'rapid' },
  { key: '15+10', label: '15+10', category: 'rapid' },
  { key: 'unlimited', label: '∞', category: 'casual' },
];

function formatClock(ms: number | null): string {
  if (ms === null) {
    return '∞';
  }
  const clamped = Math.max(0, ms);
  const totalSeconds = Math.ceil(clamped / 1000);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  if (clamped < 10_000 && clamped > 0) {
    const tenths = Math.floor((clamped % 1000) / 100);
    return `${minutes}:${String(seconds).padStart(2, '0')}.${tenths}`;
  }
  return `${minutes}:${String(seconds).padStart(2, '0')}`;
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

  const [selectedTc, setSelectedTc] = useState<TimeControlKey>('3+2');
  const [tcModalOpen, setTcModalOpen] = useState<boolean>(false);
  const [guestName, setGuestName] = useState<string>(
    () => profile.displayName.trim() || loadSavedGuestSession()?.displayName || '',
  );
  const [joinCodeInput, setJoinCodeInput] = useState<string>('');
  const [rankings, setRankings] = useState<UserRankingsResponse['ratings'] | null>(null);
  const [ratingHistory, setRatingHistory] = useState<RatingHistoryItem[]>([]);
  const [leaderboard, setLeaderboard] = useState<LeaderboardEntry[]>([]);

  const [wsConnected, setWsConnected] = useState<boolean>(false);
  const [participantKey, setParticipantKey] = useState<string | null>(() => {
    if (user?.id) return `user:${user.id}`;
    const savedGuest = loadSavedGuestSession();
    return savedGuest ? `guest:${savedGuest.guestId}` : null;
  });
  const [searchingTc, setSearchingTc] = useState<TimeControlKey | null>(null);
  const [searchSeconds, setSearchSeconds] = useState<number>(0);
  const [myOpenRooms, setMyOpenRooms] = useState<OnlineMatchState[]>([]);
  const [movesModalOpen, setMovesModalOpen] = useState<boolean>(false);
  const [match, setMatch] = useState<OnlineMatchState | null>(null);
  const matchRoomCodeRef = useRef<string | null>(null);
  matchRoomCodeRef.current = match?.roomCode ?? null;
  const [inspectPly, setInspectPly] = useState<number | null>(null);
  const [flippedOverride, setFlippedOverride] = useState<boolean | null>(null);
  const [premove, setPremove] = useState<BoardArrow | null>(null);
  const [inviteCopied, setInviteCopied] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState<boolean>(false);
  const [disconnectGraceSec, setDisconnectGraceSec] = useState<number | null>(null);

  const [displayClocks, setDisplayClocks] = useState<{
    white: number | null;
    black: number | null;
  }>({ white: null, black: null });

  const matchActive = Boolean(match);
  useEffect(() => {
    onMatchActiveChange?.(matchActive);
    return () => {
      onMatchActiveChange?.(false);
    };
  }, [matchActive, onMatchActiveChange]);

  const lastExitSignalRef = useRef<number>(exitSignal);
  useEffect(() => {
    if (exitSignal !== lastExitSignalRef.current) {
      lastExitSignalRef.current = exitSignal;
      if (matchRoomCodeRef.current) {
        socketRef.current?.send({ type: 'room:leave', roomCode: matchRoomCodeRef.current });
      }
      saveActiveOnlineRoomCode(null);
      setPremove(null);
      setDisconnectGraceSec(null);
      setMatch(null);
    }
  }, [exitSignal]);

  const socketRef = useRef<RealtimeSocket | null>(null);
  const tokenRef = useRef<string | null>(null);
  const prevMovesLenRef = useRef<number>(0);
  const prevStatusRef = useRef<string | null>(null);

  // Load rankings when signed in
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

  // Load compact leaderboard for active ranked category
  useEffect(() => {
    if (match) return;
    const spec = TIME_CONTROL_OPTIONS.find((tc) => tc.key === selectedTc);
    const cat = spec && spec.category !== 'casual' ? spec.category : 'blitz';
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

  const connectSocket = useCallback(async (ensureGuestIfNeeded: boolean): Promise<RealtimeSocket> => {
    if (!user && ensureGuestIfNeeded) {
      const guest = await ensureGuestSession(guestName);
      tokenRef.current = guest.token;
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
          if (activeCode && msg.match.roomCode !== activeCode) {
            return;
          }
          if (!activeCode && msg.match.status === 'aborted') {
            return;
          }
          setMatch(msg.match);
          setInspectPly(null);
          setErrorMsg(null);
          if (msg.match.white.connected && msg.match.black?.connected) {
            setDisconnectGraceSec(null);
          }
          return;
        }
        if (msg.type === 'player:disconnected') {
          if (matchRoomCodeRef.current && msg.roomCode !== matchRoomCodeRef.current) {
            return;
          }
          setDisconnectGraceSec(Math.max(1, Math.ceil(msg.graceMs / 1000)));
          return;
        }
        if (msg.type === 'player:reconnected') {
          if (matchRoomCodeRef.current && msg.roomCode !== matchRoomCodeRef.current) {
            return;
          }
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
      (connected) => {
        setWsConnected(connected);
      },
    );

    socketRef.current = sock;
    sock.connect();
    return sock;
  }, [guestName, user]);

  // Reconnect socket cleanly when auth user changes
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

  // Load user's own open/active rooms when in lobby so they can rejoin or close them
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

  // Elapsed timer while searching in ranked queue
  useEffect(() => {
    if (!searchingTc) {
      setSearchSeconds(0);
      return;
    }
    setSearchSeconds(0);
    const timer = setInterval(() => {
      setSearchSeconds((s) => s + 1);
    }, 1000);
    return () => clearInterval(timer);
  }, [searchingTc]);

  // Re-join ranked queue automatically if WS reconnects while searching
  useEffect(() => {
    if (wsConnected && searchingTc && searchingTc !== 'unlimited' && !match) {
      socketRef.current?.send({ type: 'queue:join', timeControlKey: searchingTc });
    }
  }, [wsConnected, searchingTc, match]);

  // Persist active roomCode in sessionStorage and re-join room whenever WS reconnects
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

  // Countdown disconnect grace period every second
  useEffect(() => {
    if (disconnectGraceSec === null || disconnectGraceSec <= 0) {
      return;
    }
    const timer = setInterval(() => {
      setDisconnectGraceSec((prev) => (prev !== null && prev > 0 ? prev - 1 : prev));
    }, 1000);
    return () => clearInterval(timer);
  }, [disconnectGraceSec]);

  // Auto-join initial ?room=CODE or restore active match after reload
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
        let guestToken: string | undefined;
        if (!user) {
          const guest = await ensureGuestSession(guestName);
          guestToken = guest.token;
          tokenRef.current = guest.token;
          setParticipantKey(`guest:${guest.guestId}`);
        }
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

  // Play standard chess sounds only (NEVER !! or ?? sounds during online games)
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
      const pos = getBoardPosition(last.fenAfter);
      if (pos.isCheck) {
        soundService.playCheck();
      } else if (last.flags.includes('k') || last.flags.includes('q')) {
        soundService.playCastle();
      } else if (last.flags.includes('c') || last.flags.includes('e')) {
        soundService.playCapture();
      } else {
        soundService.playMove();
      }
    }
  }, [match]);

  // Smooth client-side clock countdown synced to authoritative server clock snapshots
  useEffect(() => {
    if (!match) {
      setDisplayClocks({ white: null, black: null });
      return;
    }
    setDisplayClocks({ white: match.whiteTimeMs, black: match.blackTimeMs });

    if (
      match.status !== 'in_progress' ||
      match.initialTimeMs === null ||
      match.moves.length === 0
    ) {
      return;
    }

    const syncedAt = Date.now();
    const baseWhite = match.whiteTimeMs ?? 0;
    const baseBlack = match.blackTimeMs ?? 0;
    const activeTurn = match.turn;

    const timer = setInterval(() => {
      const elapsed = Math.max(0, Date.now() - syncedAt);
      setDisplayClocks({
        white: activeTurn === 'w' ? Math.max(0, baseWhite - elapsed) : baseWhite,
        black: activeTurn === 'b' ? Math.max(0, baseBlack - elapsed) : baseBlack,
      });
    }, 100);

    return () => clearInterval(timer);
  }, [match]);

  const myColor: Color | null = useMemo(() => {
    if (!match || !participantKey) return null;
    if (match.white.key === participantKey) return 'w';
    if (match.black?.key === participantKey) return 'b';
    return null;
  }, [match, participantKey]);

  // Execute queued premove automatically when turn becomes myColor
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
    if (!legalCheck) {
      return;
    }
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
      let guestToken: string | undefined;
      if (!user) {
        const guest = await ensureGuestSession(guestName);
        guestToken = guest.token;
        tokenRef.current = guest.token;
        setParticipantKey(`guest:${guest.guestId}`);
      }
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
      let guestToken: string | undefined;
      if (!user) {
        const guest = await ensureGuestSession(guestName);
        guestToken = guest.token;
        tokenRef.current = guest.token;
        setParticipantKey(`guest:${guest.guestId}`);
      }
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
    if (selectedTc === 'unlimited') {
      return;
    }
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
    if (!match || match.status !== 'in_progress' || !myColor || match.turn !== myColor) {
      return false;
    }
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
    await navigator.clipboard.writeText(link).catch(() => undefined);
    setInviteCopied(true);
    setTimeout(() => setInviteCopied(false), 2000);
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

  // Lobby view when not in a match
  if (!match) {
    const selectedSpec = TIME_CONTROL_OPTIONS.find((tc) => tc.key === selectedTc)!;
    const activeElo =
      user && rankings && selectedSpec.category !== 'casual'
        ? rankings[selectedSpec.category].elo
        : null;

    const timeControlGroups: Array<{
      category: 'bullet' | 'blitz' | 'rapid' | 'casual';
      icon: typeof Zap;
      accentClass: string;
      options: typeof TIME_CONTROL_OPTIONS;
    }> = [
      {
        category: 'bullet',
        icon: Zap,
        accentClass: 'text-amber-500',
        options: TIME_CONTROL_OPTIONS.filter((tc) => tc.category === 'bullet'),
      },
      {
        category: 'blitz',
        icon: Flame,
        accentClass: 'text-orange-500',
        options: TIME_CONTROL_OPTIONS.filter((tc) => tc.category === 'blitz'),
      },
      {
        category: 'rapid',
        icon: Timer,
        accentClass: 'text-emerald-500',
        options: TIME_CONTROL_OPTIONS.filter((tc) => tc.category === 'rapid'),
      },
      {
        category: 'casual',
        icon: InfinityIcon,
        accentClass: 'text-sky-500',
        options: TIME_CONTROL_OPTIONS.filter((tc) => tc.category === 'casual'),
      },
    ];

    return (
      <div
        data-testid="online-lobby"
        className="h-full min-h-0 max-w-4xl w-full mx-auto px-2 sm:px-0 flex flex-col gap-2 overflow-hidden py-1 md:block md:overflow-y-auto md:py-2 md:space-y-4"
      >
        <div className="shrink-0">
          <h1 className="text-base sm:text-xl md:text-2xl font-bold flex items-center gap-2">
            <Globe className="w-4 h-4 md:w-5 md:h-5 text-emerald-500 shrink-0" />
            {t.online.title}
          </h1>
          <p className="hidden md:block text-sm text-stone-600 dark:text-stone-400 mt-0.5">
            {t.online.subtitle}
          </p>
        </div>

        {errorMsg && (
          <div className="shrink-0 rounded-xl border border-red-500/40 bg-red-500/10 px-3 py-1.5 md:px-4 md:py-2.5 text-xs text-red-600 dark:text-red-400">
            {errorMsg}
          </div>
        )}

        {myOpenRooms.length > 0 && (
          <div
            data-testid="my-open-rooms"
            className="shrink-0 rounded-xl border border-sky-500/40 bg-sky-500/10 px-3 py-2 space-y-1.5"
          >
            <p className="text-[11px] font-bold uppercase tracking-wider text-sky-700 dark:text-sky-300">
              {t.online.myOpenRooms}
            </p>
            <div className="space-y-1">
              {myOpenRooms.map((room) => (
                <div
                  key={room.roomCode}
                  className="flex items-center justify-between gap-2 rounded-lg bg-white/80 dark:bg-[#22201d]/90 border border-stone-300/70 dark:border-stone-700/80 px-2.5 py-1.5"
                >
                  <div className="flex items-center gap-2 min-w-0 text-xs">
                    <span className="font-mono font-bold text-stone-900 dark:text-stone-100">
                      {room.roomCode}
                    </span>
                    <span className="font-mono text-[11px] text-stone-500">
                      {room.timeControlKey}
                    </span>
                    <span className="px-1.5 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 truncate">
                      {t.online.status[room.status]}
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleJoinPrivateRoom(room.roomCode)}
                      className="px-2.5 py-1 rounded-lg bg-sky-600 hover:bg-sky-500 disabled:opacity-50 text-white text-[11px] font-semibold cursor-pointer"
                    >
                      {t.online.rejoinRoom}
                    </button>
                    {room.status === 'waiting' && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleCancelOpenRoom(room.roomCode)}
                        title={t.online.closeRoom}
                        className="p-1 rounded-lg border border-stone-300 dark:border-stone-700 hover:bg-red-500/15 hover:text-red-500 disabled:opacity-50 cursor-pointer"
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
          className="md:hidden shrink-0 w-full flex items-center justify-between gap-2 rounded-xl border border-stone-300 dark:border-stone-800 bg-white dark:bg-[#22201d] px-3 py-2 text-left cursor-pointer hover:border-emerald-500/50 transition"
        >
          <div className="flex items-center gap-2 min-w-0">
            <Clock className="w-4 h-4 text-emerald-500 shrink-0" />
            <span className="text-xs font-semibold uppercase tracking-wider text-stone-500 dark:text-stone-400 truncate">
              {t.online.timeControlLabel}
            </span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-lg border border-emerald-500/50 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 text-xs font-bold">
              <span className="font-mono">{selectedSpec.label}</span>
              <span className="font-medium text-[11px]">
                {t.online.categories[selectedSpec.category]}
              </span>
            </span>
            {activeElo !== null && (
              <span className="text-[11px] font-mono font-semibold text-stone-500 dark:text-stone-400">
                {activeElo}
              </span>
            )}
            <ChevronRight className="w-4 h-4 text-stone-400 shrink-0" />
          </div>
        </button>

        {/* Desktop inline time control selector */}
        <div className="hidden md:block rounded-xl border border-stone-300 dark:border-stone-800 bg-white dark:bg-[#22201d] p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold uppercase tracking-wider text-stone-500 flex items-center gap-1.5">
              <Clock className="w-3.5 h-3.5" />
              {t.online.timeControlLabel}
            </span>
            {activeElo !== null && (
              <span className="text-xs font-semibold text-emerald-600 dark:text-emerald-400">
                {t.online.yourEloLabel} ({t.online.categories[selectedSpec.category]}):{' '}
                <span className="font-mono">{activeElo}</span>
              </span>
            )}
          </div>

          <div className="grid grid-cols-7 gap-2">
            {TIME_CONTROL_OPTIONS.map((tc) => {
              const active = selectedTc === tc.key;
              return (
                <button
                  key={tc.key}
                  type="button"
                  data-testid={`tc-${tc.key}`}
                  onClick={() => setSelectedTc(tc.key)}
                  className={`flex flex-col items-center justify-center rounded-xl border px-2 py-2.5 transition cursor-pointer ${
                    active
                      ? 'border-emerald-500 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                      : 'border-stone-300 dark:border-stone-700 hover:bg-stone-100 dark:hover:bg-stone-800'
                  }`}
                >
                  <span className="text-sm font-bold font-mono">{tc.label}</span>
                  <span className="text-[10px] text-stone-500">
                    {t.online.categories[tc.category]}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="shrink-0 grid grid-cols-1 md:grid-cols-2 gap-2 md:gap-4">
          {/* Ranked Quick Match */}
          <div className="rounded-xl border border-stone-300 dark:border-stone-800 bg-white dark:bg-[#22201d] p-2.5 md:p-4 flex flex-col justify-between gap-2 md:gap-4">
            <div className="space-y-1">
              <h2 className="text-sm md:text-base font-bold flex items-center gap-1.5 md:gap-2">
                <Trophy className="w-4 h-4 text-amber-500 shrink-0" />
                {t.online.rankedTitle}
              </h2>
              <p className="hidden md:block text-xs text-stone-600 dark:text-stone-400">
                {t.online.rankedDesc}
              </p>
            </div>

            {searchingTc ? (
              <div className="space-y-1.5 md:space-y-2">
                <div className="flex items-center justify-center gap-2 py-1.5 md:py-2 px-2 rounded-lg bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 text-xs font-semibold">
                  <RefreshCw className="w-3.5 h-3.5 animate-spin shrink-0" />
                  <span>
                    {t.online.rankedSearching} ({searchingTc}) ·{' '}
                    {Math.floor(searchSeconds / 60)}:
                    {String(searchSeconds % 60).padStart(2, '0')}
                  </span>
                </div>
                <p className="text-[11px] text-center text-stone-500 dark:text-stone-400">
                  {t.online.searchingWaitingHint}
                </p>
                <button
                  type="button"
                  onClick={handleLeaveQueue}
                  className="w-full py-1.5 md:py-2 rounded-lg border border-stone-300 dark:border-stone-700 hover:bg-stone-100 dark:hover:bg-stone-800 text-xs font-semibold cursor-pointer"
                >
                  {t.online.rankedCancelBtn}
                </button>
              </div>
            ) : (
              <button
                type="button"
                data-testid="ranked-join-btn"
                disabled={selectedTc === 'unlimited'}
                onClick={() => void handleJoinRankedQueue()}
                className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 md:py-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-white text-xs md:text-sm font-semibold text-center leading-tight cursor-pointer"
              >
                <Swords className="w-4 h-4 shrink-0" />
                <span>{user ? t.online.rankedJoinBtn : t.online.rankedLoginPrompt}</span>
              </button>
            )}
          </div>

          {/* Private Room */}
          <div className="rounded-xl border border-stone-300 dark:border-stone-800 bg-white dark:bg-[#22201d] p-2.5 md:p-4 space-y-2 md:space-y-3">
            <div className="space-y-0.5 md:space-y-1">
              <h2 className="text-sm md:text-base font-bold flex items-center gap-1.5 md:gap-2">
                <Users className="w-4 h-4 text-sky-500 shrink-0" />
                {t.online.privateTitle}
              </h2>
              <p className="hidden md:block text-xs text-stone-600 dark:text-stone-400">
                {t.online.privateDesc}
              </p>
            </div>

            {!user && (
              <div>
                <label className="hidden md:block text-xs font-medium mb-1">
                  {t.online.guestNameLabel}
                </label>
                <input
                  type="text"
                  maxLength={40}
                  value={guestName}
                  onChange={(e) => setGuestName(e.target.value)}
                  placeholder={t.online.guestNamePlaceholder}
                  className="w-full rounded-lg border border-stone-300 dark:border-stone-700 bg-stone-50 dark:bg-stone-900 px-2.5 py-1.5 text-xs md:text-sm"
                />
              </div>
            )}

            <button
              type="button"
              data-testid="create-private-room-btn"
              disabled={busy}
              onClick={() => void handleCreatePrivateRoom()}
              className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 rounded-lg bg-sky-600 hover:bg-sky-500 disabled:opacity-50 text-white text-xs md:text-sm font-semibold text-center leading-tight cursor-pointer"
            >
              <Link2 className="w-4 h-4 shrink-0" />
              <span>{t.online.createRoomBtn}</span>
            </button>

            <div className="flex gap-2">
              <input
                type="text"
                value={joinCodeInput}
                onChange={(e) => setJoinCodeInput(e.target.value.toUpperCase())}
                placeholder={t.online.roomCodePlaceholder}
                className="flex-1 min-w-0 rounded-lg border border-stone-300 dark:border-stone-700 bg-stone-50 dark:bg-stone-900 px-2.5 py-1.5 text-xs md:text-sm font-mono uppercase"
              />
              <button
                type="button"
                data-testid="join-private-room-btn"
                disabled={busy || !joinCodeInput.trim()}
                onClick={() => void handleJoinPrivateRoom()}
                className="px-3 py-1.5 rounded-lg border border-stone-300 dark:border-stone-700 hover:bg-stone-100 dark:hover:bg-stone-800 disabled:opacity-40 text-xs font-semibold shrink-0 cursor-pointer"
              >
                {t.online.joinRoomBtn}
              </button>
            </div>
          </div>
        </div>

        {/* Rankings & Leaderboard (fills remaining vertical space cleanly on mobile without page scroll) */}
        <div className="flex-1 min-h-0 flex flex-col gap-2 overflow-hidden md:grid md:grid-cols-2 md:gap-4 md:overflow-visible">
          {user && rankings && (
            <div className="shrink-0 rounded-xl border border-stone-300 dark:border-stone-800 bg-white dark:bg-[#22201d] p-2.5 md:p-4 space-y-2 md:space-y-3">
              <h2 className="text-xs md:text-sm font-bold flex items-center gap-1.5 md:gap-2">
                <Trophy className="w-3.5 h-3.5 md:w-4 md:h-4 text-emerald-500 shrink-0" />
                {t.online.allRatingsTitle}
              </h2>
              <div className="grid grid-cols-3 gap-1.5 md:gap-2 text-center">
                {(['bullet', 'blitz', 'rapid'] as const).map((cat) => (
                  <div key={cat} className="rounded-lg bg-stone-100 dark:bg-stone-900 p-1.5 md:p-2.5">
                    <div className="text-[10px] md:text-[11px] text-stone-500">
                      {t.online.categories[cat]}
                    </div>
                    <div className="text-sm md:text-base font-bold font-mono">
                      {rankings[cat].elo}
                    </div>
                    <div className="hidden md:block text-[10px] text-stone-500">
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
                        className="flex items-center justify-between text-xs px-2 py-1 rounded bg-stone-100/70 dark:bg-stone-900/70"
                      >
                        <span className="capitalize">{item.category}</span>
                        <span className="font-mono">
                          {item.eloAfter}{' '}
                          <span
                            className={
                              item.delta >= 0
                                ? 'text-emerald-600 dark:text-emerald-400'
                                : 'text-red-500'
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
            </div>
          )}

          <div
            className={`flex-1 min-h-0 flex flex-col rounded-xl border border-stone-300 dark:border-stone-800 bg-white dark:bg-[#22201d] p-2.5 md:p-4 space-y-1.5 md:space-y-2.5 overflow-hidden ${
              !(user && rankings) ? 'md:col-span-2' : ''
            }`}
          >
            <h2 className="shrink-0 text-xs md:text-sm font-bold flex items-center gap-1.5 md:gap-2">
              <Trophy className="w-3.5 h-3.5 md:w-4 md:h-4 text-amber-500 shrink-0" />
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
                    className="flex items-center justify-between text-xs px-2 py-1 md:px-2.5 md:py-1.5 rounded-lg bg-stone-100/70 dark:bg-stone-900/70"
                  >
                    <span className="font-medium truncate">
                      #{idx + 1} {entry.displayName}
                    </span>
                    <span className="font-mono font-bold shrink-0">
                      {entry.elo}{' '}
                      <span className="text-[10px] font-normal text-stone-500">
                        ({entry.gamesPlayed})
                      </span>
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Mobile categorized Time Control Modal */}
        {tcModalOpen && (
          <div
            className="fixed inset-0 z-50 bg-black/60 backdrop-blur-[2px] flex items-center justify-center p-3 md:hidden"
            onClick={() => setTcModalOpen(false)}
          >
            <div
              role="dialog"
              aria-modal="true"
              data-testid="mobile-tc-modal"
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-sm rounded-2xl border border-stone-300 dark:border-stone-700 bg-white dark:bg-[#1f1d1a] p-4 shadow-2xl space-y-3.5"
            >
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-sm font-bold flex items-center gap-1.5">
                  <Clock className="w-4 h-4 text-emerald-500" />
                  {t.online.timeControlLabel}
                </h2>
                <button
                  type="button"
                  onClick={() => setTcModalOpen(false)}
                  aria-label={t.account.close}
                  className="p-1 rounded-lg hover:bg-stone-200 dark:hover:bg-stone-800 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="space-y-3">
                {timeControlGroups.map((group) => {
                  const GroupIcon = group.icon;
                  return (
                    <div key={group.category} className="space-y-1.5">
                      <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-stone-500 dark:text-stone-400">
                        <GroupIcon className={`w-3.5 h-3.5 ${group.accentClass}`} />
                        {t.online.categories[group.category]}
                      </div>
                      <div
                        className={`grid gap-2 ${
                          group.options.length > 1 ? 'grid-cols-2' : 'grid-cols-1'
                        }`}
                      >
                        {group.options.map((tc) => {
                          const active = selectedTc === tc.key;
                          return (
                            <button
                              key={tc.key}
                              type="button"
                              data-testid={`modal-tc-${tc.key}`}
                              onClick={() => {
                                setSelectedTc(tc.key);
                                setTcModalOpen(false);
                              }}
                              className={`flex items-center justify-center gap-2 rounded-xl border px-3 py-2.5 transition cursor-pointer ${
                                active
                                  ? 'border-emerald-500 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                                  : 'border-stone-300 dark:border-stone-700 hover:bg-stone-100 dark:hover:bg-stone-800'
                              }`}
                            >
                              <span className="text-sm font-bold font-mono">{tc.label}</span>
                              <span className="text-xs text-stone-500 dark:text-stone-400">
                                {t.online.categories[tc.category]}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  // Active or finished match view (NO eval bar, NO !! / ?? sounds)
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
    <div className="h-full min-h-0 flex flex-col lg:grid lg:grid-cols-[minmax(0,min(880px,calc(100dvh-180px)))_minmax(320px,380px)] lg:grid-rows-[minmax(0,auto)] lg:content-center gap-2 lg:gap-4 items-center lg:items-stretch justify-start lg:justify-center overflow-hidden">
      {/* Board column */}
      <div className="w-full max-w-[calc(100dvh-230px)] lg:max-w-none flex flex-col gap-1.5 shrink-0">
        <div className="px-2 sm:px-0 flex items-center justify-between gap-2">
          <div className="flex-1 min-w-0">
            <PlayerBar
              name={topSeat ? `${topSeat.name}${topSeat.elo ? ` (${topSeat.elo})` : ''}` : '...'}
              color={topColor}
              capturedPieces={
                topColor === 'w' ? captures.capturedByWhite : captures.capturedByBlack
              }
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
            className={`px-3 py-2 rounded-lg font-mono text-base font-bold border shrink-0 ${
              match.status === 'in_progress' && match.turn === topColor
                ? 'bg-emerald-600 text-white border-emerald-500'
                : 'bg-stone-200 dark:bg-stone-900 border-stone-300 dark:border-stone-800'
            }`}
          >
            {formatClock(topClock)}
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

        <div className="px-2 sm:px-0 flex items-center justify-between gap-2">
          <div className="flex-1 min-w-0">
            <PlayerBar
              name={
                bottomSeat ? `${bottomSeat.name}${bottomSeat.elo ? ` (${bottomSeat.elo})` : ''}` : '...'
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
            className={`px-3 py-2 rounded-lg font-mono text-base font-bold border shrink-0 ${
              match.status === 'in_progress' && match.turn === bottomColor
                ? 'bg-emerald-600 text-white border-emerald-500'
                : 'bg-stone-200 dark:bg-stone-900 border-stone-300 dark:border-stone-800'
            }`}
          >
            {formatClock(bottomClock)}
          </div>
        </div>
      </div>

      {/* Match sidebar */}
      <div className="w-full px-2 sm:px-0 flex-1 min-h-0 flex flex-col gap-1.5 lg:gap-2 overflow-y-auto lg:overflow-hidden">
        <div className="rounded-xl border border-stone-300 dark:border-stone-800 bg-white dark:bg-[#22201d] p-2 lg:p-3 space-y-1.5 lg:space-y-2 shrink-0">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 min-w-0">
              <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 shrink-0">
                {t.online.status[match.status]}
              </span>
              <span className="text-xs font-mono text-stone-500 truncate">
                {match.timeControlKey} · {match.roomCode}
              </span>
            </div>
            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={() => setMovesModalOpen(true)}
                title={t.online.movesBtn}
                className="lg:hidden inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-stone-300 dark:border-stone-700 hover:bg-stone-100 dark:hover:bg-stone-800 text-xs font-medium cursor-pointer"
              >
                <ListOrdered className="w-3.5 h-3.5" />
                <span>({match.moves.length})</span>
              </button>
              <button
                type="button"
                onClick={() => setFlippedOverride((prev) => !(prev ?? myColor === 'b'))}
                title={t.play.flipBoard}
                className="p-1.5 rounded-lg border border-stone-300 dark:border-stone-700 hover:bg-stone-100 dark:hover:bg-stone-800 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => {
                  socketRef.current?.send({ type: 'room:leave', roomCode: match.roomCode });
                  saveActiveOnlineRoomCode(null);
                  setPremove(null);
                  setDisconnectGraceSec(null);
                  setMatch(null);
                }}
                className="px-2 py-1 rounded-lg border border-stone-300 dark:border-stone-700 hover:bg-stone-100 dark:hover:bg-stone-800 text-xs font-medium whitespace-nowrap cursor-pointer"
              >
                {t.online.backToLobby}
              </button>
            </div>
          </div>

          {!wsConnected && (
            <div className="flex items-center gap-1.5 rounded-lg bg-amber-500/15 px-2.5 py-1.5 text-xs text-amber-600 dark:text-amber-400">
              <WifiOff className="w-3.5 h-3.5 shrink-0" />
              {t.online.connectionLost}
            </div>
          )}

          {disconnectGraceSec !== null && match.status === 'in_progress' && (
            <div className="rounded-lg bg-amber-500/15 px-2.5 py-1.5 text-xs text-amber-600 dark:text-amber-400">
              {t.online.opponentDisconnected} ({disconnectGraceSec}s)
            </div>
          )}

          {errorMsg && (
            <div className="rounded-lg bg-red-500/10 px-2.5 py-1.5 text-xs text-red-600 dark:text-red-400">
              {errorMsg}
            </div>
          )}

          {match.status === 'waiting' && (
            <div className="rounded-lg border border-sky-500/30 bg-sky-500/10 px-2.5 py-2 space-y-1.5">
              <p className="text-xs font-medium">{t.online.waitingOpponent}</p>
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <span className="text-xs">
                  {t.online.roomCodeLabel}:{' '}
                  <strong className="font-mono">{match.roomCode}</strong>
                </span>
                <button
                  type="button"
                  onClick={() => void handleCopyInviteLink()}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-sky-600 hover:bg-sky-500 text-white text-xs font-semibold shrink-0 cursor-pointer"
                >
                  <Copy className="w-3 h-3" />
                  {inviteCopied ? t.online.inviteCopied : t.online.copyInviteBtn}
                </button>
              </div>
            </div>
          )}

          {match.status === 'in_progress' && (
            <p className="hidden lg:block text-[11px] text-stone-500 dark:text-stone-400">
              {premove ? t.online.premoveHint : t.online.evalDisabledHint}
            </p>
          )}
        </div>

        {/* Move list (desktop inline; mobile uses modal) */}
        <div className="hidden lg:block flex-1 min-h-0 rounded-xl border border-stone-300 dark:border-stone-800 bg-white dark:bg-[#22201d] p-2 overflow-y-auto">
          <MoveList
            moves={match.moves}
            activePly={displayedMoveIndex}
            onSelectPly={(ply) => setInspectPly(ply)}
            emptyText={t.play.noMovesYet}
          />
        </div>

        {/* Controls / Post-match actions */}
        {(match.status === 'in_progress' || isGameEnded) && (
          <div className="rounded-xl border border-stone-300 dark:border-stone-800 bg-white dark:bg-[#22201d] p-2 lg:p-3 space-y-2 shrink-0">
          {match.status === 'in_progress' && myColor && (
            <>
              {match.drawOfferFrom && match.drawOfferFrom !== myColor && (
                <div className="flex items-center justify-between gap-2 rounded-lg bg-amber-500/15 px-3 py-2 text-xs">
                  <span>{t.online.drawOfferReceived}</span>
                  <div className="flex gap-1.5">
                    <button
                      type="button"
                      onClick={() =>
                        socketRef.current?.send({ type: 'draw:accept', roomCode: match.roomCode })
                      }
                      className="px-2 py-1 rounded bg-emerald-600 text-white font-semibold cursor-pointer"
                    >
                      {t.online.acceptDraw}
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        socketRef.current?.send({ type: 'draw:decline', roomCode: match.roomCode })
                      }
                      className="px-2 py-1 rounded border border-stone-300 dark:border-stone-700 cursor-pointer"
                    >
                      {t.online.declineDraw}
                    </button>
                  </div>
                </div>
              )}

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  disabled={match.drawOfferFrom === myColor}
                  onClick={() =>
                    socketRef.current?.send({ type: 'draw:offer', roomCode: match.roomCode })
                  }
                  className="inline-flex items-center justify-center gap-1.5 py-2 rounded-lg border border-stone-300 dark:border-stone-700 hover:bg-stone-100 dark:hover:bg-stone-800 disabled:opacity-50 text-xs font-semibold cursor-pointer"
                >
                  <Handshake className="w-3.5 h-3.5" />
                  {match.drawOfferFrom === myColor ? t.online.drawOfferedSent : t.online.offerDraw}
                </button>
                <button
                  type="button"
                  onClick={() =>
                    socketRef.current?.send({ type: 'resign', roomCode: match.roomCode })
                  }
                  className="inline-flex items-center justify-center gap-1.5 py-2 rounded-lg border border-red-500/40 text-red-600 dark:text-red-400 hover:bg-red-500/10 text-xs font-semibold cursor-pointer"
                >
                  <Flag className="w-3.5 h-3.5" />
                  {t.online.resign}
                </button>
              </div>
            </>
          )}

          {isGameEnded && (
            <div className="space-y-2">
              <div className="rounded-lg bg-stone-100 dark:bg-stone-900 px-3 py-2 text-xs space-y-1">
                <div className="flex items-center justify-between font-bold">
                  <span>{match.result}</span>
                  <span>{terminationLabel}</span>
                </div>
                {match.ratingChanges && (
                  <div className="flex items-center justify-between text-[11px] text-stone-500">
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
                  <button
                    type="button"
                    onClick={() =>
                      socketRef.current?.send({ type: 'rematch:accept', roomCode: match.roomCode })
                    }
                    className="inline-flex items-center justify-center gap-1.5 py-2 rounded-lg bg-sky-600 hover:bg-sky-500 text-white text-xs font-semibold cursor-pointer"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    {t.online.rematchAccept}
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={!myColor || match.rematchOfferFrom === myColor}
                    onClick={() =>
                      socketRef.current?.send({ type: 'rematch:offer', roomCode: match.roomCode })
                    }
                    className="inline-flex items-center justify-center gap-1.5 py-2 rounded-lg border border-stone-300 dark:border-stone-700 hover:bg-stone-100 dark:hover:bg-stone-800 disabled:opacity-50 text-xs font-semibold cursor-pointer"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    {match.rematchOfferFrom === myColor
                      ? t.online.rematchSent
                      : t.online.rematchOffer}
                  </button>
                )}

                <button
                  type="button"
                  disabled={match.moves.length === 0}
                  onClick={() => void handleOpenPostMatchReview()}
                  className="inline-flex items-center justify-center gap-1.5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-white text-xs font-semibold cursor-pointer"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  {t.online.startReview}
                </button>
              </div>
            </div>
          )}
          </div>
        )}
      </div>

      {/* Mobile Moves Modal */}
      {movesModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-[2px] flex items-center justify-center p-3 lg:hidden"
          onClick={() => setMovesModalOpen(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm max-h-[75dvh] rounded-2xl border border-stone-300 dark:border-stone-700 bg-white dark:bg-[#1f1d1a] p-4 shadow-2xl flex flex-col gap-3"
          >
            <div className="flex items-center justify-between gap-2 shrink-0">
              <h2 className="text-sm font-bold flex items-center gap-1.5">
                <ListOrdered className="w-4 h-4 text-emerald-500" />
                {t.online.movesBtn} ({match.moves.length})
              </h2>
              <button
                type="button"
                onClick={() => setMovesModalOpen(false)}
                aria-label={t.account.close}
                className="p-1 rounded-lg hover:bg-stone-200 dark:hover:bg-stone-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="flex-1 min-h-0 overflow-y-auto">
              <MoveList
                moves={match.moves}
                activePly={displayedMoveIndex}
                onSelectPly={(ply) => {
                  setInspectPly(ply);
                  setMovesModalOpen(false);
                }}
                emptyText={t.play.noMovesYet}
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
