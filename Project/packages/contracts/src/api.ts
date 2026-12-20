import type { Color, GameResult, MoveRecord, PieceType } from '@chess/chess-core';
import type { BasicGameReview } from '@chess/review-core';
import { z } from 'zod';
import type { SharedAiReportPayload } from './reviewSchema.js';
import type {
  RankedCategory,
  RankedTimeControlKey,
  TimeControlCategory,
  TimeControlKey,
} from './timeControls.js';

export const roomCodeSchema = z.string().trim().min(4).max(16);

export type StoredGameMode = 'bot' | 'pass-and-play' | 'imported' | 'online';
export type StoredGameSource = 'local' | 'lichess' | 'chesscom' | 'online';

export interface PublicUser {
  id: string;
  email: string;
  displayName: string;
  emailVerifiedAt: string | null;
  createdAt: string;
}

export interface GameRecordDto {
  id: string;
  clientId: string | null;
  userId: string;
  opponentUserId: string | null;
  matchId: string | null;
  white: string;
  black: string;
  result: GameResult;
  pgn: string;
  startingFen: string;
  finalFen: string;
  mode: string;
  source: string;
  humanColor: string | null;
  botElo: number | null;
  reviewStatus: 'pending' | 'completed';
  isFavorite?: boolean;
  playedAt: string;
  createdAt: string;
}

export interface CreateGameInputDto {
  clientId?: string;
  white: string;
  black: string;
  result: GameResult;
  pgn: string;
  startingFen: string;
  finalFen: string;
  mode: string;
  source: StoredGameSource;
  humanColor?: Color | null;
  botElo?: number | null;
  isFavorite?: boolean;
  playedAt?: string;
}

export interface ToggleGameFavoriteResponseDto {
  gameId: string;
  isFavorite: boolean;
}

export interface GameStatsDto {
  totalGames: number;
  reviewedGames: number;
  wins: number;
  losses: number;
  draws: number;
  byMode?: Record<string, number>;
}

export interface StoredReviewRecordDto {
  id: string;
  gameId: string;
  shareId: string | null;
  isPublic: boolean;
  accuracyWhite: number | null;
  accuracyBlack: number | null;
  data: BasicGameReview;
  sharedAiReport?: SharedAiReportPayload | null;
  createdAt: string;
  updatedAt: string;
}

export interface SharedReviewResponseDto {
  game: Pick<
    GameRecordDto,
    | 'id'
    | 'white'
    | 'black'
    | 'result'
    | 'pgn'
    | 'startingFen'
    | 'finalFen'
    | 'mode'
    | 'source'
    | 'humanColor'
    | 'botElo'
    | 'playedAt'
  >;
  review: StoredReviewRecordDto;
}

export interface RatingSnapshotDto {
  category: RankedCategory;
  elo: number;
  gamesPlayed: number;
  wins: number;
  losses: number;
  draws: number;
  updatedAt?: string;
}

export interface RatingHistoryEntryDto {
  id: string;
  matchId: string;
  category: string;
  color?: Color | null;
  eloBefore: number;
  eloAfter: number;
  delta: number;
  createdAt: string;
}

export interface LeaderboardEntryDto {
  userId: string;
  displayName: string;
  category: RankedCategory;
  elo: number;
  gamesPlayed: number;
  wins: number;
  losses: number;
  draws: number;
}

export interface UserRankingsResponseDto {
  ratings: Record<RankedCategory, RatingSnapshotDto>;
  history: RatingHistoryEntryDto[];
}

export interface GuestSessionDto {
  guestId: string;
  displayName: string;
  token: string;
}

export type MatchStatus = 'waiting' | 'in_progress' | 'finished' | 'abandoned' | 'aborted';

export interface MatchSeatInfoDto {
  key: string;
  name: string;
  isGuest: boolean;
  elo?: number;
  connected: boolean;
}

export interface MatchRatingChangeDto {
  white?: { before: number; after: number; delta: number };
  black?: { before: number; after: number; delta: number };
}

export interface MatchStateSnapshotDto {
  id: string;
  roomCode: string;
  kind: 'private' | 'ranked';
  timeControlKey: TimeControlKey;
  category: TimeControlCategory;
  initialTimeMs: number | null;
  incrementMs: number;
  status: MatchStatus;
  result: string;
  terminationReason: string | null;
  white: MatchSeatInfoDto;
  black: MatchSeatInfoDto | null;
  startingFen: string;
  currentFen: string;
  pgn: string;
  moves: MoveRecord[];
  turn: Color;
  whiteTimeMs: number | null;
  blackTimeMs: number | null;
  drawOfferFrom: Color | null;
  rematchOfferFrom: Color | null;
  rematchRoomCode: string | null;
  savedGameId: string | null;
  ratingChanges: MatchRatingChangeDto | null;
  serverNow: number;
}

export type ClientWsMessage =
  | { type: 'ping' }
  | { type: 'room:join'; roomCode: string }
  | { type: 'room:leave'; roomCode?: string }
  | { type: 'queue:join'; timeControlKey: RankedTimeControlKey }
  | { type: 'queue:leave' }
  | {
      type: 'move';
      roomCode: string;
      from: string;
      to: string;
      promotion?: PieceType;
    }
  | { type: 'resign'; roomCode: string }
  | { type: 'draw:offer'; roomCode: string }
  | { type: 'draw:accept'; roomCode: string }
  | { type: 'draw:decline'; roomCode: string }
  | { type: 'rematch:offer'; roomCode: string }
  | { type: 'rematch:accept'; roomCode: string };

export type ServerWsMessage =
  | {
      type: 'connected';
      participant: { kind: 'user' | 'guest'; id: string; displayName: string };
    }
  | { type: 'pong'; serverNow: number }
  | { type: 'queue:waiting'; timeControlKey: TimeControlKey; elo: number; queueSize?: number }
  | { type: 'queue:left' }
  | { type: 'queue:matched'; match: MatchStateSnapshotDto }
  | { type: 'match:state'; match: MatchStateSnapshotDto }
  | { type: 'player:disconnected'; roomCode: string; playerKey: string; graceMs: number }
  | { type: 'player:reconnected'; roomCode: string; playerKey: string }
  | { type: 'rematch:created'; roomCode: string; match?: MatchStateSnapshotDto }
  | { type: 'error'; code: string; message: string };
