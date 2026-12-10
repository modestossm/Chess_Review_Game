export type RankedCategory = 'bullet' | 'blitz' | 'rapid';

export const INITIAL_ELO = 1200;
export const MIN_ELO = 100;

export interface EloCalculationInput {
  whiteElo: number;
  blackElo: number;
  whiteGamesPlayed: number;
  blackGamesPlayed: number;
  result: '1-0' | '0-1' | '1/2-1/2';
}

export interface EloCalculationOutput {
  whiteAfter: number;
  whiteDelta: number;
  blackAfter: number;
  blackDelta: number;
}

function getKFactor(gamesPlayed: number): number {
  return gamesPlayed < 30 ? 32 : 24;
}

export function calculateEloUpdate(input: EloCalculationInput): EloCalculationOutput {
  const expectedWhite = 1 / (1 + Math.pow(10, (input.blackElo - input.whiteElo) / 400));
  const expectedBlack = 1 - expectedWhite;

  const actualWhite = input.result === '1-0' ? 1 : input.result === '1/2-1/2' ? 0.5 : 0;
  const actualBlack = 1 - actualWhite;

  const kWhite = getKFactor(input.whiteGamesPlayed);
  const kBlack = getKFactor(input.blackGamesPlayed);

  const rawWhiteAfter = Math.round(input.whiteElo + kWhite * (actualWhite - expectedWhite));
  const rawBlackAfter = Math.round(input.blackElo + kBlack * (actualBlack - expectedBlack));

  const whiteAfter = Math.max(MIN_ELO, rawWhiteAfter);
  const blackAfter = Math.max(MIN_ELO, rawBlackAfter);

  return {
    whiteAfter,
    whiteDelta: whiteAfter - input.whiteElo,
    blackAfter,
    blackDelta: blackAfter - input.blackElo,
  };
}
