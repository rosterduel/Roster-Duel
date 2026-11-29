/** One drafted player, as the stats need it. */
export interface StatsPick {
  personKey: string;
  name: string;
  teamName: string;
  era: string;
}

export interface StatsSourceMatch {
  roomCode: string;
  matchType: 'friend_link' | 'random_matchmaking';
  createdAt: Date;
  sideAUserId: string | null;
  sideBUserId: string | null;
  sideAName: string | null;
  sideBName: string | null;
  scoreA: number;
  scoreB: number;
  sideAPicks: StatsPick[];
  sideBPicks: StatsPick[];
}

export interface WinLoss {
  gamesPlayed: number;
  wins: number;
  losses: number;
}

export interface AccountStats {
  /** Every finished game against someone else, friend and ranked together. */
  allTime: WinLoss & { winPct: number | null };
  ranked: WinLoss;
  friend: WinLoss;
  /** Games where both sides were this player (testing against yourself). Never in a record. */
  selfGames: number;
  /** Current run of wins or losses, newest game first. Null with no decided games. */
  currentStreak: { result: 'win' | 'loss'; count: number } | null;
  longestWinStreak: number;
  avgPointsFor: number | null;
  avgPointsAgainst: number | null;
  biggestWin: { roomCode: string; yourScore: number; opponentScore: number; opponentName: string; playedAt: string } | null;
  /** Every roster this player drafted, both sides of a self game included. */
  rostersDrafted: number;
  mostDraftedPlayers: { name: string; count: number }[];
  favoriteTeam: { name: string; count: number } | null;
  favoriteEra: { era: string; count: number } | null;
}

const TOP_PLAYERS = 3;

/**
 * The account page's record and stats, from every finished match this
 * player was in. Pure, so it's testable without a database: the caller
 * does the Prisma fetch (stats.service.ts#getAccountStats).
 *
 * The ranked record (spec 9a) is still its own number at /stats/me; this
 * all-time record is the plain total across friend and ranked games, so a
 * player has a record to look at before random matchmaking exists.
 */
export function buildAccountStats(userId: string, source: StatsSourceMatch[]): AccountStats {
  const sorted = [...source].sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());

  const ranked: WinLoss = { gamesPlayed: 0, wins: 0, losses: 0 };
  const friend: WinLoss = { gamesPlayed: 0, wins: 0, losses: 0 };
  let selfGames = 0;
  let pointsFor = 0;
  let pointsAgainst = 0;
  const decided: boolean[] = []; // newest first, true = win
  let biggestWin: AccountStats['biggestWin'] = null;
  const rosters: StatsPick[][] = [];

  for (const m of sorted) {
    const isA = m.sideAUserId === userId;
    const isB = m.sideBUserId === userId;
    if (!isA && !isB) continue;

    if (isA && isB) {
      selfGames++;
      rosters.push(m.sideAPicks, m.sideBPicks);
      continue;
    }

    rosters.push(isA ? m.sideAPicks : m.sideBPicks);
    const yourScore = isA ? m.scoreA : m.scoreB;
    const opponentScore = isA ? m.scoreB : m.scoreA;
    const won = yourScore > opponentScore;
    const bucket = m.matchType === 'random_matchmaking' ? ranked : friend;
    bucket.gamesPlayed++;
    if (won) bucket.wins++;
    else bucket.losses++;
    pointsFor += yourScore;
    pointsAgainst += opponentScore;
    decided.push(won);

    const margin = yourScore - opponentScore;
    if (won && (!biggestWin || margin > biggestWin.yourScore - biggestWin.opponentScore)) {
      biggestWin = {
        roomCode: m.roomCode,
        yourScore,
        opponentScore,
        opponentName: (isA ? m.sideBName : m.sideAName) ?? 'Unknown player',
        playedAt: m.createdAt.toISOString(),
      };
    }
  }

  const gamesPlayed = ranked.gamesPlayed + friend.gamesPlayed;
  const wins = ranked.wins + friend.wins;

  return {
    allTime: { gamesPlayed, wins, losses: gamesPlayed - wins, winPct: gamesPlayed > 0 ? round3(wins / gamesPlayed) : null },
    ranked,
    friend,
    selfGames,
    currentStreak: currentStreak(decided),
    longestWinStreak: longestRun(decided),
    avgPointsFor: gamesPlayed > 0 ? round1(pointsFor / gamesPlayed) : null,
    avgPointsAgainst: gamesPlayed > 0 ? round1(pointsAgainst / gamesPlayed) : null,
    biggestWin,
    ...draftTendencies(rosters),
  };
}

function currentStreak(newestFirst: boolean[]): AccountStats['currentStreak'] {
  if (newestFirst.length === 0) return null;
  const first = newestFirst[0];
  let count = 0;
  while (count < newestFirst.length && newestFirst[count] === first) count++;
  return { result: first ? 'win' : 'loss', count };
}

function longestRun(results: boolean[]): number {
  let best = 0;
  let run = 0;
  for (const won of results) {
    run = won ? run + 1 : 0;
    best = Math.max(best, run);
  }
  return best;
}

function draftTendencies(rosters: StatsPick[][]): Pick<AccountStats, 'rostersDrafted' | 'mostDraftedPlayers' | 'favoriteTeam' | 'favoriteEra'> {
  const players = new Map<string, { name: string; count: number }>();
  const teams = new Map<string, number>();
  const eras = new Map<string, number>();
  for (const roster of rosters) {
    for (const pick of roster) {
      const p = players.get(pick.personKey) ?? { name: pick.name, count: 0 };
      p.count++;
      players.set(pick.personKey, p);
      teams.set(pick.teamName, (teams.get(pick.teamName) ?? 0) + 1);
      eras.set(pick.era, (eras.get(pick.era) ?? 0) + 1);
    }
  }

  const byCountThenName = (a: { name: string; count: number }, b: { name: string; count: number }) => b.count - a.count || a.name.localeCompare(b.name);
  const top = (counts: Map<string, number>) => [...counts].map(([name, count]) => ({ name, count })).sort(byCountThenName)[0] ?? null;
  const topEra = top(eras);

  return {
    rostersDrafted: rosters.filter((r) => r.length > 0).length,
    mostDraftedPlayers: [...players.values()].sort(byCountThenName).slice(0, TOP_PLAYERS),
    favoriteTeam: top(teams),
    favoriteEra: topEra ? { era: topEra.name, count: topEra.count } : null,
  };
}

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

function round3(n: number): number {
  return Math.round(n * 1000) / 1000;
}
