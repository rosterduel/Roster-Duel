import { buildAccountStats, StatsPick, StatsSourceMatch } from './accountStats';

function pick(personKey: string, teamName = 'Chicago', era = 'nineties'): StatsPick {
  return { personKey, name: personKey.replace('_', ' '), teamName, era };
}

let day = 1;
function match(overrides: Partial<StatsSourceMatch>): StatsSourceMatch {
  return {
    roomCode: `R${day}`,
    matchType: 'friend_link',
    createdAt: new Date(Date.UTC(2026, 10, day++)),
    sideAUserId: 'me',
    sideBUserId: 'them',
    sideAName: 'Jeff',
    sideBName: 'Rival',
    scoreA: 110,
    scoreB: 100,
    sideAPicks: [],
    sideBPicks: [],
    ...overrides,
  };
}

describe('buildAccountStats', () => {
  beforeEach(() => {
    day = 1;
  });

  it('is empty but well formed for a player with no finished games', () => {
    const stats = buildAccountStats('me', []);
    expect(stats.allTime).toEqual({ gamesPlayed: 0, wins: 0, losses: 0, winPct: null });
    expect(stats.currentStreak).toBeNull();
    expect(stats.longestWinStreak).toBe(0);
    expect(stats.avgPointsFor).toBeNull();
    expect(stats.biggestWin).toBeNull();
    expect(stats.mostDraftedPlayers).toEqual([]);
    expect(stats.favoriteTeam).toBeNull();
    expect(stats.favoriteEra).toBeNull();
  });

  it('counts friend and ranked games in the all-time record from your side, and skips games you were not in', () => {
    const stats = buildAccountStats('me', [
      match({ scoreA: 110, scoreB: 100 }), // win as A
      match({ sideAUserId: 'them', sideBUserId: 'me', scoreA: 120, scoreB: 99 }), // loss as B
      match({ matchType: 'random_matchmaking', sideAUserId: 'them', sideBUserId: 'me', scoreA: 90, scoreB: 101 }), // ranked win as B
      match({ sideAUserId: 'x', sideBUserId: 'y' }),
    ]);
    expect(stats.allTime).toEqual({ gamesPlayed: 3, wins: 2, losses: 1, winPct: 0.667 });
    expect(stats.friend).toEqual({ gamesPlayed: 2, wins: 1, losses: 1 });
    expect(stats.ranked).toEqual({ gamesPlayed: 1, wins: 1, losses: 0 });
    expect(stats.avgPointsFor).toBe(103.3); // (110 + 99 + 101) / 3
    expect(stats.avgPointsAgainst).toBe(103.3); // (100 + 120 + 90) / 3
  });

  it('leaves games against yourself out of the record but counts both of their rosters as drafts', () => {
    const stats = buildAccountStats('me', [
      match({ sideBUserId: 'me', sideAPicks: [pick('magic_johnson')], sideBPicks: [pick('larry_bird')] }),
      match({ scoreA: 90, scoreB: 100, sideAPicks: [pick('magic_johnson')] }),
    ]);
    expect(stats.selfGames).toBe(1);
    expect(stats.allTime).toMatchObject({ gamesPlayed: 1, wins: 0, losses: 1 });
    expect(stats.rostersDrafted).toBe(3);
    expect(stats.mostDraftedPlayers[0]).toEqual({ name: 'magic johnson', count: 2 });
  });

  it('reads the current streak from the newest game and finds the longest win streak', () => {
    // Oldest to newest: W W W L W W
    const results = [true, true, true, false, true, true];
    const stats = buildAccountStats(
      'me',
      results.map((won) => match({ scoreA: won ? 110 : 90, scoreB: 100 })).reverse(), // input order must not matter
    );
    expect(stats.currentStreak).toEqual({ result: 'win', count: 2 });
    expect(stats.longestWinStreak).toBe(3);

    day = 1;
    const losing = buildAccountStats('me', [match({ scoreA: 110 }), match({ scoreA: 80 }), match({ scoreA: 85 })]);
    expect(losing.currentStreak).toEqual({ result: 'loss', count: 2 });
  });

  it('picks the biggest margin of victory, not the highest score', () => {
    const stats = buildAccountStats('me', [
      match({ roomCode: 'HIGH', scoreA: 140, scoreB: 135 }),
      match({ roomCode: 'ROUT', sideAUserId: 'them', sideBUserId: 'me', sideAName: 'Pal', scoreA: 80, scoreB: 112 }),
      match({ roomCode: 'LOSS', scoreA: 70, scoreB: 130 }),
    ]);
    expect(stats.biggestWin).toMatchObject({ roomCode: 'ROUT', yourScore: 112, opponentScore: 80, opponentName: 'Pal' });
  });

  it('finds most-drafted players, favorite team and favorite era, breaking ties by name', () => {
    const stats = buildAccountStats('me', [
      match({ sideAPicks: [pick('michael_jordan'), pick('scottie_pippen'), pick('karl_malone', 'Utah', 'nineties')] }),
      match({ sideAPicks: [pick('michael_jordan'), pick('john_stockton', 'Utah', 'eighties'), pick('karl_malone', 'Utah', 'eighties')] }),
      match({ sideAPicks: [pick('michael_jordan'), pick('larry_bird', 'Boston', 'eighties')] }),
    ]);
    expect(stats.mostDraftedPlayers).toEqual([
      { name: 'michael jordan', count: 3 },
      { name: 'karl malone', count: 2 },
      { name: 'john stockton', count: 1 },
    ]);
    expect(stats.favoriteTeam).toEqual({ name: 'Chicago', count: 4 });
    expect(stats.favoriteEra).toEqual({ era: 'nineties', count: 5 });
  });
});
