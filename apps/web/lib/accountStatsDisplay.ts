import { AccountStats, ERA_LABELS, Era, MatchState } from './types';

/** ".667" style, the way a sports page prints win percentage. Null when no games. */
export function formatWinPct(winPct: number | null): string | null {
  if (winPct === null) return null;
  if (winPct >= 1) return '1.000';
  return winPct.toFixed(3).replace(/^0/, '');
}

/** "W3" / "L2", or null with no decided games. */
export function formatStreak(streak: AccountStats['currentStreak']): string | null {
  if (!streak) return null;
  return `${streak.result === 'win' ? 'W' : 'L'}${streak.count}`;
}

export function eraLabel(era: string): string {
  return ERA_LABELS[era as Era] ?? era;
}

/** The recap page's line for your result, or null if you didn't play in it. */
export function yourResult(match: Pick<MatchState, 'yourSide' | 'gameResult' | 'sideA' | 'sideB'>): 'Win' | 'Loss' | 'Self' | null {
  const gr = match.gameResult;
  if (!gr || !match.yourSide) return null;
  // Display names are unique, so the same team name on both sides means you played yourself.
  if (match.sideA.teamName && match.sideA.teamName === match.sideB.teamName) return 'Self';
  const yours = match.yourSide === 'A' ? gr.scoreA : gr.scoreB;
  const theirs = match.yourSide === 'A' ? gr.scoreB : gr.scoreA;
  return yours > theirs ? 'Win' : 'Loss';
}
