import { describe, expect, it } from 'vitest';
import { Chess } from 'chess.js';
import {
  INITIAL_FEN,
  CHESS_PIECE_VALUES,
  ChessParseError,
  applyMove,
  applyUciMove,
  detectGameOver,
  exportPgn,
  getBoardPosition,
  getCapturedPiecesFromMoves,
  getLegalMovesForSquare,
  isPromotionMove,
  parsePgnOrFen,
} from '../game.js';
import {
  fetchChessComUserGames,
  fetchLichessGamePgn,
  fetchLichessUserGames,
  parseExternalReference,
} from '../importers.js';

describe('chess-core rules and end-of-game states', () => {
  it('supports kingside and queenside castling and rejects castling through check', () => {
    const castleFen = 'r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1';
    const shortCastle = applyMove(castleFen, { from: 'e1', to: 'g1' });
    expect(shortCastle).not.toBeNull();
    expect(shortCastle?.move.san).toBe('O-O');
    expect(shortCastle?.fenAfter).toContain('R4RK1');

    const longCastle = applyMove(castleFen, { from: 'e1', to: 'c1' });
    expect(longCastle).not.toBeNull();
    expect(longCastle?.move.san).toBe('O-O-O');
    expect(longCastle?.fenAfter).toContain('2KR3R');

    const blockedByCheckFen = 'k3r3/8/8/8/8/8/8/R3K2R w KQ - 0 1';
    expect(applyMove(blockedByCheckFen, { from: 'e1', to: 'g1' })).toBeNull();
    const throughCheckFen = 'k4r2/8/8/8/8/8/8/R3K2R w KQ - 0 1';
    expect(applyMove(throughCheckFen, { from: 'e1', to: 'g1' })).toBeNull();
  });

  it('supports en passant immediately and rejects it on later turns', () => {
    const fen = 'rnbqkbnr/ppp1pppp/8/3pP3/8/8/PPPP1PPP/RNBQKBNR w KQkq d6 0 3';
    const ep = applyMove(fen, { from: 'e5', to: 'd6' });
    expect(ep).not.toBeNull();
    expect(ep?.move.san).toBe('exd6');
    expect(ep?.move.flags).toContain('e');

    const expiredFen = 'rnbqkbnr/ppp1pppp/8/3pP3/8/8/PPPP1PPP/RNBQKBNR w KQkq - 0 4';
    expect(applyMove(expiredFen, { from: 'e5', to: 'd6' })).toBeNull();
  });

  it('detects and executes pawn promotion across all 4 piece choices', () => {
    const fen = '8/4P3/8/8/8/8/6k1/4K3 w - - 0 1';
    expect(isPromotionMove(fen, 'e7', 'e8')).toBe(true);
    expect(isPromotionMove(fen, 'e1', 'd1')).toBe(false);

    for (const piece of ['q', 'r', 'b', 'n'] as const) {
      const res = applyMove(fen, { from: 'e7', to: 'e8', promotion: piece });
      expect(res?.move.promotion).toBe(piece);
      expect(res?.move.uci).toBe(`e7e8${piece}`);
    }
  });

  it('detects checkmate, stalemate, insufficient material, threefold repetition, and 50-move rule', () => {
    // Checkmate (Fool's mate)
    const mateFen = 'rnb1kbnr/pppp1ppp/8/4p3/6Pq/5P2/PPPPP2P/RNBQKBNR w KQkq - 1 3';
    expect(detectGameOver(new Chess(mateFen))).toEqual({
      isOver: true,
      result: '0-1',
      reason: 'checkmate',
      winner: 'b',
    });

    // Stalemate (black king trapped on h8)
    const stalemateFen = '7k/5Q2/6K1/8/8/8/8/8 b - - 0 1';
    expect(detectGameOver(new Chess(stalemateFen))).toEqual({
      isOver: true,
      result: '1/2-1/2',
      reason: 'stalemate',
      winner: null,
    });

    // Insufficient material (K+B vs K, K+N vs K, K vs K)
    expect(detectGameOver(new Chess('8/8/8/8/8/8/4KB2/7k w - - 0 1')).reason).toBe(
      'insufficient_material',
    );
    expect(detectGameOver(new Chess('8/8/8/8/8/8/4KN2/7k w - - 0 1')).reason).toBe(
      'insufficient_material',
    );
    expect(detectGameOver(new Chess('8/8/8/8/8/8/4K3/7k w - - 0 1')).reason).toBe(
      'insufficient_material',
    );

    // Threefold repetition
    const rep = new Chess();
    for (let i = 0; i < 2; i += 1) {
      rep.move('Nf3');
      rep.move('Nf6');
      rep.move('Ng1');
      rep.move('Ng8');
    }
    expect(detectGameOver(rep).reason).toBe('threefold_repetition');

    // 50-move rule (halfmove clock = 100)
    const fiftyFen = '8/8/8/8/8/2R5/4K3/7k w - - 100 80';
    expect(detectGameOver(new Chess(fiftyFen)).reason).toBe('fifty_move_rule');
  });

  it('exports and imports PGN and FEN cleanly and throws typed errors on invalid inputs', () => {
    const pgn = `
[Event "Casual"]
[White "Alice"]
[Black "Bob"]

1. e4 e5 2. Qh5 Nc6 3. Bc4 Nf6 4. Qxf7# 1-0
`;
    const parsed = parsePgnOrFen(pgn);
    expect(parsed.kind).toBe('pgn');
    expect(parsed.moves).toHaveLength(7);
    expect(parsed.moves[6]?.san).toBe('Qxf7#');
    expect(parsed.gameOver.reason).toBe('checkmate');
    expect(parsed.gameOver.winner).toBe('w');

    const exported = exportPgn({
      moves: parsed.moves,
      headers: { White: 'Alice', Black: 'Bob' },
      result: '1-0',
    });
    expect(exported).toContain('Qxf7#');

    const parsedFen = parsePgnOrFen(INITIAL_FEN);
    expect(parsedFen.kind).toBe('fen');
    expect(parsedFen.moves).toHaveLength(0);

    expect(() => parsePgnOrFen('   ')).toThrowError(ChessParseError);
    expect(() => parsePgnOrFen('8/8/8/8/8/8/8/8 invalid fen')).toThrowError(ChessParseError);
    expect(() => parsePgnOrFen('1. e4 e5 2. Zz9')).toThrowError(ChessParseError);
  });

  it('computes board position metadata and UCI move application', () => {
    const res = applyUciMove(INITIAL_FEN, 'e2e4', 1);
    expect(res?.move.san).toBe('e4');
    const legal = getLegalMovesForSquare(INITIAL_FEN, 'g1');
    expect(legal.map((m) => m.san).sort()).toEqual(['Nf3', 'Nh3']);

    const pos = getBoardPosition('rnb1kbnr/pppp1ppp/8/4p3/6Pq/5P2/PPPPP2P/RNBQKBNR w KQkq - 1 3');
    expect(pos.isCheck).toBe(true);
    expect(pos.checkedKingSquare).toBe('e1');
  });

  it('tracks standard chess piece values, material advantage, and move-accurate captures', () => {
    expect(CHESS_PIECE_VALUES).toEqual({ p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 });

    // Capture a pawn (+1), then a knight (+4 total), then Black captures a pawn (net +3)
    const capSeq = parsePgnOrFen('1. e4 d5 2. exd5 Nc6 3. dxc6 bxc6');
    expect(getBoardPosition(capSeq.moves[2]!.fenAfter).materialDiffWhite).toBe(1);
    expect(getBoardPosition(capSeq.moves[4]!.fenAfter).materialDiffWhite).toBe(4);
    expect(getBoardPosition(capSeq.finalFen).materialDiffWhite).toBe(3);
    expect(getCapturedPiecesFromMoves(capSeq.moves)).toEqual({
      capturedByWhite: ['n', 'p'],
      capturedByBlack: ['p'],
    });

    // Equal exchange returns net 0, promotion to queen nets +8
    const promoAndTrade = parsePgnOrFen('1. e4 d5 2. exd5 Qxd5');
    expect(getBoardPosition(promoAndTrade.finalFen).materialDiffWhite).toBe(0);
    const promo = applyMove('8/4P3/8/8/8/8/6k1/4K3 w - - 0 1', {
      from: 'e7',
      to: 'e8',
      promotion: 'q',
    });
    expect(getBoardPosition(promo!.fenAfter).materialDiffWhite).toBe(9);
  });
});

describe('external game importers', () => {
  it('parses Lichess URLs, Chess.com URLs, and usernames', () => {
    expect(parseExternalReference('https://lichess.org/AbCdEfGh1234')).toEqual({
      kind: 'lichess-game',
      gameId: 'AbCdEfGh',
    });
    expect(parseExternalReference('https://www.chess.com/game/live/123456789')).toEqual({
      kind: 'chesscom-game',
      gameId: '123456789',
    });
    expect(parseExternalReference('MagnusCarlsen')).toEqual({
      kind: 'username',
      username: 'MagnusCarlsen',
    });
  });

  it('fetches Lichess and Chess.com games via injected fetch', async () => {
    const samplePgn = '1. e4 e5 2. Nf3 Nc6 1-0';
    const mockFetch: typeof fetch = async (input) => {
      const url = String(input);
      if (url.includes('lichess.org/game/export/')) {
        return new Response(samplePgn, { status: 200 });
      }
      if (url.includes('lichess.org/api/games/user/')) {
        const ndjson = JSON.stringify({
          id: 'game1234',
          variant: 'standard',
          speed: 'blitz',
          winner: 'white',
          pgn: samplePgn,
          players: {
            white: { user: { name: 'Alice' }, rating: 1500 },
            black: { user: { name: 'Bob' }, rating: 1480 },
          },
        });
        return new Response(`${ndjson}\n`, { status: 200 });
      }
      if (url.endsWith('/games/archives')) {
        return new Response(
          JSON.stringify({ archives: ['https://api.chess.com/pub/player/alice/games/2026/12'] }),
          { status: 200 },
        );
      }
      return new Response(
        JSON.stringify({
          games: [
            {
              url: 'https://www.chess.com/game/live/999',
              rules: 'chess',
              time_class: 'rapid',
              end_time: 1796600000,
              pgn: samplePgn,
              white: { username: 'alice', rating: 1200, result: 'win' },
              black: { username: 'bob', rating: 1180, result: 'resigned' },
            },
          ],
        }),
        { status: 200 },
      );
    };

    const single = await fetchLichessGamePgn('game1234', mockFetch);
    expect(single).toBe(samplePgn);

    const lichessGames = await fetchLichessUserGames('alice', 5, mockFetch);
    expect(lichessGames).toHaveLength(1);
    expect(lichessGames[0]?.result).toBe('1-0');

    const chessComGames = await fetchChessComUserGames('Alice', 5, mockFetch);
    expect(chessComGames).toHaveLength(1);
    expect(chessComGames[0]?.id).toBe('999');
  });
});
