import { INITIAL_FEN, type MoveRecord } from '@chess/chess-core';

export interface OpeningBookEntry {
  eco: string;
  name: string;
  uci: readonly string[];
}

export interface OpeningInfo {
  eco: string;
  name: string;
  movesCount: number;
  uciMoves: string[];
}

/**
 * Curated offline ECO opening book (A00–E99) using standard public-domain ECO codes and UCI sequences.
 */
export const OPENING_BOOK: readonly OpeningBookEntry[] = [
  // A00–A39: Flank openings & English
  { eco: 'A00', name: 'Polish Opening', uci: ['b2b4'] },
  { eco: 'A00', name: 'Grob Opening', uci: ['g2g4'] },
  { eco: 'A00', name: 'Barnes Opening', uci: ['f2f3'] },
  { eco: 'A01', name: 'Nimzowitsch-Larsen Attack', uci: ['b2b3'] },
  { eco: 'A02', name: "Bird's Opening", uci: ['f2f4'] },
  { eco: 'A03', name: "Bird's Opening: Dutch Variation", uci: ['f2f4', 'd7d5'] },
  { eco: 'A04', name: 'Réti Opening', uci: ['g1f3'] },
  { eco: 'A05', name: 'Réti Opening: King\'s Indian Attack', uci: ['g1f3', 'g8f6'] },
  { eco: 'A06', name: 'Réti Opening: Nimzo-Larsen Attack', uci: ['g1f3', 'd7d5'] },
  { eco: 'A09', name: 'Réti Opening: Advance Variation', uci: ['g1f3', 'd7d5', 'c2c4'] },
  { eco: 'A10', name: 'English Opening', uci: ['c2c4'] },
  { eco: 'A13', name: 'English Opening: Agincourt Defense', uci: ['c2c4', 'e7e6'] },
  { eco: 'A15', name: 'English Opening: Anglo-Indian Defense', uci: ['c2c4', 'g8f6'] },
  { eco: 'A16', name: 'English Opening: Anglo-Grünfeld', uci: ['c2c4', 'g8f6', 'b1c3', 'd7d5'] },
  { eco: 'A20', name: 'English Opening: Reversed Sicilian', uci: ['c2c4', 'e7e5'] },
  { eco: 'A22', name: 'English Opening: Bremen System', uci: ['c2c4', 'e7e5', 'b1c3', 'g8f6'] },
  { eco: 'A30', name: 'English Opening: Symmetrical Variation', uci: ['c2c4', 'c7c5'] },

  // A40–A99: Queen's Pawn, Benoni, Dutch
  { eco: 'A40', name: "Queen's Pawn Game", uci: ['d2d4'] },
  { eco: 'A41', name: "Queen's Pawn: Modern Defense", uci: ['d2d4', 'd7d6'] },
  { eco: 'A43', name: 'Old Benoni Defense', uci: ['d2d4', 'c7c5'] },
  { eco: 'A45', name: 'Trompowsky Attack', uci: ['d2d4', 'g8f6', 'c1g5'] },
  { eco: 'A46', name: 'Torre Attack', uci: ['d2d4', 'g8f6', 'g1f3', 'e7e6', 'c1g5'] },
  { eco: 'A48', name: 'London System (East Indian)', uci: ['d2d4', 'g8f6', 'g1f3', 'g7g6', 'c1f4'] },
  { eco: 'A51', name: 'Budapest Gambit', uci: ['d2d4', 'g8f6', 'c2c4', 'e7e5'] },
  { eco: 'A53', name: 'Old Indian Defense', uci: ['d2d4', 'g8f6', 'c2c4', 'd7d6'] },
  { eco: 'A56', name: 'Benoni Defense', uci: ['d2d4', 'g8f6', 'c2c4', 'c7c5'] },
  { eco: 'A57', name: 'Benko Gambit', uci: ['d2d4', 'g8f6', 'c2c4', 'c7c5', 'd4d5', 'b7b5'] },
  { eco: 'A60', name: 'Modern Benoni', uci: ['d2d4', 'g8f6', 'c2c4', 'c7c5', 'd4d5', 'e7e6'] },
  { eco: 'A80', name: 'Dutch Defense', uci: ['d2d4', 'f7f5'] },
  { eco: 'A84', name: 'Dutch Defense: Classical', uci: ['d2d4', 'f7f5', 'c2c4', 'e7e6'] },
  { eco: 'A87', name: 'Dutch Defense: Leningrad Variation', uci: ['d2d4', 'f7f5', 'c2c4', 'g8f6', 'g2g3', 'g7g6'] },

  // B00–B99: Semi-open games (Scandinavian, Alekhine, Pirc, Caro-Kann, Sicilian)
  { eco: 'B00', name: "King's Pawn Game", uci: ['e2e4'] },
  { eco: 'B00', name: 'Nimzowitsch Defense', uci: ['e2e4', 'b8c6'] },
  { eco: 'B01', name: 'Scandinavian Defense', uci: ['e2e4', 'd7d5'] },
  { eco: 'B01', name: 'Scandinavian Defense: Main Line', uci: ['e2e4', 'd7d5', 'e4d5', 'd8d5', 'b1c3', 'd5a5'] },
  { eco: 'B01', name: 'Scandinavian Defense: Modern Variation', uci: ['e2e4', 'd7d5', 'e4d5', 'g8f6'] },
  { eco: 'B02', name: "Alekhine's Defense", uci: ['e2e4', 'g8f6'] },
  { eco: 'B03', name: "Alekhine's Defense: Four Pawns Attack", uci: ['e2e4', 'g8f6', 'e4e5', 'f6d5', 'd2d4', 'd7d6', 'c2c4', 'd5b6', 'f2f4'] },
  { eco: 'B06', name: 'Modern Defense', uci: ['e2e4', 'g7g6'] },
  { eco: 'B07', name: 'Pirc Defense', uci: ['e2e4', 'd7d6', 'd2d4', 'g8f6', 'b1c3', 'g7g6'] },
  { eco: 'B09', name: 'Pirc Defense: Austrian Attack', uci: ['e2e4', 'd7d6', 'd2d4', 'g8f6', 'b1c3', 'g7g6', 'f2f4'] },
  { eco: 'B10', name: 'Caro-Kann Defense', uci: ['e2e4', 'c7c6'] },
  { eco: 'B12', name: 'Caro-Kann Defense: Advance Variation', uci: ['e2e4', 'c7c6', 'd2d4', 'd7d5', 'e4e5'] },
  { eco: 'B13', name: 'Caro-Kann Defense: Exchange Variation', uci: ['e2e4', 'c7c6', 'd2d4', 'd7d5', 'e4d5', 'c6d5'] },
  { eco: 'B14', name: 'Caro-Kann Defense: Panov Attack', uci: ['e2e4', 'c7c6', 'd2d4', 'd7d5', 'e4d5', 'c6d5', 'c2c4'] },
  { eco: 'B18', name: 'Caro-Kann Defense: Classical Variation', uci: ['e2e4', 'c7c6', 'd2d4', 'd7d5', 'b1c3', 'd5e4', 'c3e4', 'c8f5'] },
  { eco: 'B20', name: 'Sicilian Defense', uci: ['e2e4', 'c7c5'] },
  { eco: 'B21', name: 'Sicilian Defense: Smith-Morra Gambit', uci: ['e2e4', 'c7c5', 'd2d4', 'c5d4', 'c2c3'] },
  { eco: 'B22', name: 'Sicilian Defense: Alapin Variation', uci: ['e2e4', 'c7c5', 'c2c3'] },
  { eco: 'B23', name: 'Sicilian Defense: Closed', uci: ['e2e4', 'c7c5', 'b1c3'] },
  { eco: 'B27', name: 'Sicilian Defense: Hyperaccelerated Dragon', uci: ['e2e4', 'c7c5', 'g1f3', 'g7g6'] },
  { eco: 'B30', name: 'Sicilian Defense: Rossolimo Variation', uci: ['e2e4', 'c7c5', 'g1f3', 'b8c6', 'f1b5'] },
  { eco: 'B32', name: 'Sicilian Defense: Open', uci: ['e2e4', 'c7c5', 'g1f3', 'b8c6', 'd2d4', 'c5d4', 'f3d4'] },
  { eco: 'B33', name: 'Sicilian Defense: Sveshnikov Variation', uci: ['e2e4', 'c7c5', 'g1f3', 'b8c6', 'd2d4', 'c5d4', 'f3d4', 'g8f6', 'b1c3', 'e7e5'] },
  { eco: 'B40', name: 'Sicilian Defense: French Variation', uci: ['e2e4', 'c7c5', 'g1f3', 'e7e6'] },
  { eco: 'B42', name: 'Sicilian Defense: Kan Variation', uci: ['e2e4', 'c7c5', 'g1f3', 'e7e6', 'd2d4', 'c5d4', 'f3d4', 'a7a6'] },
  { eco: 'B45', name: 'Sicilian Defense: Taimanov Variation', uci: ['e2e4', 'c7c5', 'g1f3', 'e7e6', 'd2d4', 'c5d4', 'f3d4', 'b8c6'] },
  { eco: 'B50', name: 'Sicilian Defense: Modern Variations', uci: ['e2e4', 'c7c5', 'g1f3', 'd7d6'] },
  { eco: 'B54', name: 'Sicilian Defense: Open (2...d6)', uci: ['e2e4', 'c7c5', 'g1f3', 'd7d6', 'd2d4', 'c5d4', 'f3d4', 'g8f6', 'b1c3'] },
  { eco: 'B60', name: 'Sicilian Defense: Richter-Rauzer', uci: ['e2e4', 'c7c5', 'g1f3', 'd7d6', 'd2d4', 'c5d4', 'f3d4', 'g8f6', 'b1c3', 'b8c6', 'c1g5'] },
  { eco: 'B70', name: 'Sicilian Defense: Dragon Variation', uci: ['e2e4', 'c7c5', 'g1f3', 'd7d6', 'd2d4', 'c5d4', 'f3d4', 'g8f6', 'b1c3', 'g7g6'] },
  { eco: 'B76', name: 'Sicilian Defense: Dragon, Yugoslav Attack', uci: ['e2e4', 'c7c5', 'g1f3', 'd7d6', 'd2d4', 'c5d4', 'f3d4', 'g8f6', 'b1c3', 'g7g6', 'c1e3', 'f8g7', 'f2f3'] },
  { eco: 'B80', name: 'Sicilian Defense: Scheveningen', uci: ['e2e4', 'c7c5', 'g1f3', 'd7d6', 'd2d4', 'c5d4', 'f3d4', 'g8f6', 'b1c3', 'e7e6'] },
  { eco: 'B90', name: 'Sicilian Defense: Najdorf Variation', uci: ['e2e4', 'c7c5', 'g1f3', 'd7d6', 'd2d4', 'c5d4', 'f3d4', 'g8f6', 'b1c3', 'a7a6'] },
  { eco: 'B96', name: 'Sicilian Defense: Najdorf, English Attack', uci: ['e2e4', 'c7c5', 'g1f3', 'd7d6', 'd2d4', 'c5d4', 'f3d4', 'g8f6', 'b1c3', 'a7a6', 'c1e3'] },

  // C00–C99: French & Open Games (1.e4 e5)
  { eco: 'C00', name: 'French Defense', uci: ['e2e4', 'e7e6'] },
  { eco: 'C01', name: 'French Defense: Exchange Variation', uci: ['e2e4', 'e7e6', 'd2d4', 'd7d5', 'e4d5', 'e6d5'] },
  { eco: 'C02', name: 'French Defense: Advance Variation', uci: ['e2e4', 'e7e6', 'd2d4', 'd7d5', 'e4e5'] },
  { eco: 'C03', name: 'French Defense: Tarrasch Variation', uci: ['e2e4', 'e7e6', 'd2d4', 'd7d5', 'b1d2'] },
  { eco: 'C11', name: 'French Defense: Classical Variation', uci: ['e2e4', 'e7e6', 'd2d4', 'd7d5', 'b1c3', 'g8f6'] },
  { eco: 'C15', name: 'French Defense: Winawer Variation', uci: ['e2e4', 'e7e6', 'd2d4', 'd7d5', 'b1c3', 'f8b4'] },
  { eco: 'C20', name: "King's Pawn Game: Open", uci: ['e2e4', 'e7e5'] },
  { eco: 'C20', name: 'Wayward Queen Attack', uci: ['e2e4', 'e7e5', 'd1h5'] },
  { eco: 'C21', name: 'Center Game', uci: ['e2e4', 'e7e5', 'd2d4', 'e5d4'] },
  { eco: 'C23', name: "Bishop's Opening", uci: ['e2e4', 'e7e5', 'f1c4'] },
  { eco: 'C25', name: 'Vienna Game', uci: ['e2e4', 'e7e5', 'b1c3'] },
  { eco: 'C29', name: 'Vienna Gambit', uci: ['e2e4', 'e7e5', 'b1c3', 'g8f6', 'f2f4'] },
  { eco: 'C30', name: "King's Gambit", uci: ['e2e4', 'e7e5', 'f2f4'] },
  { eco: 'C33', name: "King's Gambit Accepted", uci: ['e2e4', 'e7e5', 'f2f4', 'e5f4'] },
  { eco: 'C40', name: "King's Knight Opening", uci: ['e2e4', 'e7e5', 'g1f3'] },
  { eco: 'C41', name: 'Philidor Defense', uci: ['e2e4', 'e7e5', 'g1f3', 'd7d6'] },
  { eco: 'C42', name: "Petrov's Defense", uci: ['e2e4', 'e7e5', 'g1f3', 'g8f6'] },
  { eco: 'C44', name: 'Scotch Game', uci: ['e2e4', 'e7e5', 'g1f3', 'b8c6', 'd2d4'] },
  { eco: 'C45', name: 'Scotch Game: Main Line', uci: ['e2e4', 'e7e5', 'g1f3', 'b8c6', 'd2d4', 'e5d4', 'f3d4'] },
  { eco: 'C46', name: 'Three Knights Opening', uci: ['e2e4', 'e7e5', 'g1f3', 'b8c6', 'b1c3'] },
  { eco: 'C47', name: 'Four Knights Game', uci: ['e2e4', 'e7e5', 'g1f3', 'b8c6', 'b1c3', 'g8f6'] },
  { eco: 'C50', name: 'Italian Game', uci: ['e2e4', 'e7e5', 'g1f3', 'b8c6', 'f1c4'] },
  { eco: 'C50', name: 'Italian Game: Giuoco Piano', uci: ['e2e4', 'e7e5', 'g1f3', 'b8c6', 'f1c4', 'f8c5'] },
  { eco: 'C53', name: 'Italian Game: Classical Giuoco Piano', uci: ['e2e4', 'e7e5', 'g1f3', 'b8c6', 'f1c4', 'f8c5', 'c2c3'] },
  { eco: 'C54', name: 'Italian Game: Giuoco Pianissimo', uci: ['e2e4', 'e7e5', 'g1f3', 'b8c6', 'f1c4', 'f8c5', 'd2d3', 'g8f6', 'c2c3'] },
  { eco: 'C55', name: 'Italian Game: Two Knights Defense', uci: ['e2e4', 'e7e5', 'g1f3', 'b8c6', 'f1c4', 'g8f6'] },
  { eco: 'C57', name: 'Italian Game: Fried Liver Attack', uci: ['e2e4', 'e7e5', 'g1f3', 'b8c6', 'f1c4', 'g8f6', 'f3g5', 'd7d5', 'e4d5', 'f6d5', 'g5f7'] },
  { eco: 'C60', name: 'Ruy Lopez', uci: ['e2e4', 'e7e5', 'g1f3', 'b8c6', 'f1b5'] },
  { eco: 'C65', name: 'Ruy Lopez: Berlin Defense', uci: ['e2e4', 'e7e5', 'g1f3', 'b8c6', 'f1b5', 'g8f6'] },
  { eco: 'C68', name: 'Ruy Lopez: Exchange Variation', uci: ['e2e4', 'e7e5', 'g1f3', 'b8c6', 'f1b5', 'a7a6', 'b5c6'] },
  { eco: 'C70', name: 'Ruy Lopez: Morphy Defense', uci: ['e2e4', 'e7e5', 'g1f3', 'b8c6', 'f1b5', 'a7a6', 'b5a4'] },
  { eco: 'C78', name: 'Ruy Lopez: Arkhangelsk / Closed', uci: ['e2e4', 'e7e5', 'g1f3', 'b8c6', 'f1b5', 'a7a6', 'b5a4', 'g8f6', 'e1g1'] },
  { eco: 'C84', name: 'Ruy Lopez: Closed', uci: ['e2e4', 'e7e5', 'g1f3', 'b8c6', 'f1b5', 'a7a6', 'b5a4', 'g8f6', 'e1g1', 'f8e7'] },

  // D00–D99: Closed Games & Grünfeld
  { eco: 'D00', name: "Queen's Pawn Game: Symmetrical", uci: ['d2d4', 'd7d5'] },
  { eco: 'D02', name: 'London System', uci: ['d2d4', 'd7d5', 'g1f3', 'g8f6', 'c1f4'] },
  { eco: 'D02', name: 'London System (2.Bf4)', uci: ['d2d4', 'd7d5', 'c1f4'] },
  { eco: 'D05', name: 'Colle System', uci: ['d2d4', 'd7d5', 'g1f3', 'g8f6', 'e2e3'] },
  { eco: 'D06', name: "Queen's Gambit", uci: ['d2d4', 'd7d5', 'c2c4'] },
  { eco: 'D10', name: 'Slav Defense', uci: ['d2d4', 'd7d5', 'c2c4', 'c7c6'] },
  { eco: 'D15', name: 'Slav Defense: Three Knights', uci: ['d2d4', 'd7d5', 'c2c4', 'c7c6', 'g1f3', 'g8f6', 'b1c3'] },
  { eco: 'D20', name: "Queen's Gambit Accepted", uci: ['d2d4', 'd7d5', 'c2c4', 'd5c4'] },
  { eco: 'D30', name: "Queen's Gambit Declined", uci: ['d2d4', 'd7d5', 'c2c4', 'e7e6'] },
  { eco: 'D35', name: "Queen's Gambit Declined: Exchange", uci: ['d2d4', 'd7d5', 'c2c4', 'e7e6', 'b1c3', 'g8f6', 'c4d5', 'e6d5'] },
  { eco: 'D37', name: "Queen's Gambit Declined: Classical", uci: ['d2d4', 'd7d5', 'c2c4', 'e7e6', 'b1c3', 'g8f6', 'g1f3'] },
  { eco: 'D43', name: 'Semi-Slav Defense', uci: ['d2d4', 'd7d5', 'c2c4', 'e7e6', 'b1c3', 'g8f6', 'g1f3', 'c7c6'] },
  { eco: 'D50', name: "Queen's Gambit Declined: 4.Bg5", uci: ['d2d4', 'd7d5', 'c2c4', 'e7e6', 'b1c3', 'g8f6', 'c1g5'] },
  { eco: 'D70', name: 'Neo-Grünfeld Defense', uci: ['d2d4', 'g8f6', 'c2c4', 'g7g6', 'g2g3', 'd7d5'] },
  { eco: 'D80', name: 'Grünfeld Defense', uci: ['d2d4', 'g8f6', 'c2c4', 'g7g6', 'b1c3', 'd7d5'] },
  { eco: 'D85', name: 'Grünfeld Defense: Exchange Variation', uci: ['d2d4', 'g8f6', 'c2c4', 'g7g6', 'b1c3', 'd7d5', 'c4d5', 'f6d5', 'e2e4'] },

  // E00–E99: Indian Defenses & Catalan
  { eco: 'E00', name: 'Indian Defense', uci: ['d2d4', 'g8f6', 'c2c4', 'e7e6'] },
  { eco: 'E01', name: 'Catalan Opening', uci: ['d2d4', 'g8f6', 'c2c4', 'e7e6', 'g2g3', 'd7d5', 'f1g2'] },
  { eco: 'E11', name: 'Bogo-Indian Defense', uci: ['d2d4', 'g8f6', 'c2c4', 'e7e6', 'g1f3', 'f8b4'] },
  { eco: 'E12', name: "Queen's Indian Defense", uci: ['d2d4', 'g8f6', 'c2c4', 'e7e6', 'g1f3', 'b7b6'] },
  { eco: 'E20', name: 'Nimzo-Indian Defense', uci: ['d2d4', 'g8f6', 'c2c4', 'e7e6', 'b1c3', 'f8b4'] },
  { eco: 'E32', name: 'Nimzo-Indian Defense: Classical', uci: ['d2d4', 'g8f6', 'c2c4', 'e7e6', 'b1c3', 'f8b4', 'd1c2'] },
  { eco: 'E46', name: 'Nimzo-Indian Defense: Rubinstein', uci: ['d2d4', 'g8f6', 'c2c4', 'e7e6', 'b1c3', 'f8b4', 'e2e3'] },
  { eco: 'E60', name: "King's Indian Defense", uci: ['d2d4', 'g8f6', 'c2c4', 'g7g6'] },
  { eco: 'E70', name: "King's Indian Defense: Normal Variation", uci: ['d2d4', 'g8f6', 'c2c4', 'g7g6', 'b1c3', 'f8g7', 'e2e4', 'd7d6'] },
  { eco: 'E80', name: "King's Indian Defense: Sämisch Variation", uci: ['d2d4', 'g8f6', 'c2c4', 'g7g6', 'b1c3', 'f8g7', 'e2e4', 'd7d6', 'f2f3'] },
  { eco: 'E90', name: "King's Indian Defense: Classical", uci: ['d2d4', 'g8f6', 'c2c4', 'g7g6', 'b1c3', 'f8g7', 'e2e4', 'd7d6', 'g1f3', 'e8g8', 'f1e2'] },
];

/**
 * Matches played moves from the starting position against the offline ECO opening book.
 * Marks plies sequentially as `book` while the game stays within known theory lines.
 */
export function detectOpening(
  moves: readonly Pick<MoveRecord, 'uci'>[],
  startingFen: string = INITIAL_FEN,
): { opening: OpeningInfo | null; bookPlies: Set<number> } {
  const bookPlies = new Set<number>();
  if (startingFen !== INITIAL_FEN || moves.length === 0) {
    return { opening: null, bookPlies };
  }

  let activeCandidates = [...OPENING_BOOK];
  let deepestExact: OpeningBookEntry | null = null;
  let deepestMatchedLen = 0;

  for (let i = 0; i < moves.length; i += 1) {
    const moveUci = moves[i]!.uci;
    activeCandidates = activeCandidates.filter(
      (entry) => entry.uci.length > i && entry.uci[i] === moveUci,
    );

    if (activeCandidates.length === 0) {
      break;
    }

    const ply = i + 1;
    deepestMatchedLen = ply;
    bookPlies.add(ply);

    const exact = activeCandidates.find((entry) => entry.uci.length === ply);
    if (exact) {
      deepestExact = exact;
    }
  }

  if (deepestMatchedLen === 0) {
    return { opening: null, bookPlies };
  }

  if (deepestExact) {
    return {
      opening: {
        eco: deepestExact.eco,
        name: deepestExact.name,
        movesCount: deepestExact.uci.length,
        uciMoves: [...deepestExact.uci],
      },
      bookPlies,
    };
  }

  const fallback = activeCandidates[0]!;
  return {
    opening: {
      eco: fallback.eco,
      name: fallback.name,
      movesCount: deepestMatchedLen,
      uciMoves: fallback.uci.slice(0, deepestMatchedLen),
    },
    bookPlies,
  };
}
