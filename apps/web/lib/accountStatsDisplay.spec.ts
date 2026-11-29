import { eraLabel, formatStreak, formatWinPct, yourResult } from './accountStatsDisplay';
import { GameResult, SideStatus } from './types';

const side = (teamName: string): SideStatus => ({ joined: true, isLocked: true, draftDeadline: null, teamName });
const sides = { sideA: side("Jeff's Team"), sideB: side("Rival's Team") };

describe('formatWinPct', () => {
  it('prints win percentage like a standings table', () => {
    expect(formatWinPct(0.667)).toBe('.667');
    expect(formatWinPct(0.5)).toBe('.500');
    expect(formatWinPct(0)).toBe('.000');
    expect(formatWinPct(1)).toBe('1.000');
    expect(formatWinPct(null)).toBeNull();
  });
});

describe('formatStreak', () => {
  it('shows W or L with the count', () => {
    expect(formatStreak({ result: 'win', count: 3 })).toBe('W3');
    expect(formatStreak({ result: 'loss', count: 1 })).toBe('L1');
    expect(formatStreak(null)).toBeNull();
  });
});

describe('eraLabel', () => {
  it('turns an era key into a decade, and leaves an unknown key alone', () => {
    expect(eraLabel('nineties')).toBe('1990s');
    expect(eraLabel('twenty_twenties')).toBe('2020s');
    expect(eraLabel('future')).toBe('future');
  });
});

describe('yourResult', () => {
  const gr = { scoreA: 110, scoreB: 102 } as GameResult;
  it('reads the result from your side of the score', () => {
    expect(yourResult({ ...sides, yourSide: 'A', gameResult: gr })).toBe('Win');
    expect(yourResult({ ...sides, yourSide: 'B', gameResult: gr })).toBe('Loss');
  });
  it('calls a game against yourself neither a win nor a loss', () => {
    expect(yourResult({ sideA: side("Jeff's Team"), sideB: side("Jeff's Team"), yourSide: 'A', gameResult: gr })).toBe('Self');
  });
  it('is null for a spectator or an unfinished match', () => {
    expect(yourResult({ ...sides, yourSide: null, gameResult: gr })).toBeNull();
    expect(yourResult({ ...sides, yourSide: 'A', gameResult: null })).toBeNull();
  });
});
