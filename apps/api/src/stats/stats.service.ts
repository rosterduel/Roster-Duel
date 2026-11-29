import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { buildLeaderboard, computeRecord, LeaderboardEntry, RecordEntry, UserRecord } from './recordStats';
import { buildMatchHistory, HistorySourceMatch, MatchHistory } from './matchHistory';
import { AccountStats, buildAccountStats, StatsPick, StatsSourceMatch } from './accountStats';

const DEFAULT_LEADERBOARD_LIMIT = 20;
// Spec 9a: minimum games to qualify for ranking, and how far back the
// leaderboard looks — both explicit, tunable constants, not hard
// requirements. A player below the games threshold still sees their own
// stats via getUserRecord(); they just don't appear on the public board.
// The window is what makes a stale hot streak age off naturally instead
// of squatting at the top forever, without a decay job — just a date
// filter on the query below.
const LEADERBOARD_MIN_GAMES = 20;
const LEADERBOARD_WINDOW_DAYS = 60;

/**
 * Spec section 9a: only random-matchmaking games count toward a user's
 * record or the leaderboard — friend-link matches are trivially
 * self-matchable (send the link to yourself/an alt) and would make any
 * ranking untrustworthy. Both queries below filter on
 * matchType: 'random_matchmaking'. Since that queue isn't built yet
 * (deferred scope — see README), these are correctly empty until it lands;
 * callers must handle zero results gracefully, not treat it as an error.
 */
@Injectable()
export class StatsService {
  constructor(private readonly prisma: PrismaService) {}

  async getUserRecord(userId: string): Promise<UserRecord> {
    const matches = await this.prisma.match.findMany({
      where: {
        status: 'complete',
        matchType: 'random_matchmaking',
        OR: [{ rosterA: { userId } }, { rosterB: { userId } }],
      },
      select: {
        createdAt: true,
        rosterA: { select: { userId: true } },
        rosterB: { select: { userId: true } },
        gameResults: { select: { scoreA: true, scoreB: true }, orderBy: { gameNumber: 'desc' }, take: 1 },
      },
    });

    const entries: RecordEntry[] = [];
    for (const match of matches) {
      if (!match.rosterA || !match.rosterB || match.gameResults.length === 0) continue;
      const [result] = match.gameResults;
      const isSideA = match.rosterA.userId === userId;
      const won = isSideA ? result.scoreA > result.scoreB : result.scoreB > result.scoreA;
      entries.push({ createdAt: match.createdAt, won });
    }

    return computeRecord(entries);
  }

  /** Every finished match this player was in (friend and ranked), newest first, plus their friend-game record. */
  async getMatchHistory(userId: string): Promise<MatchHistory> {
    const side = { select: { userId: true, user: { select: { displayName: true } } } };
    const matches = await this.prisma.match.findMany({
      where: { status: 'complete', OR: [{ rosterA: { userId } }, { rosterB: { userId } }] },
      orderBy: { createdAt: 'desc' },
      select: {
        roomCode: true,
        matchType: true,
        createdAt: true,
        rosterA: side,
        rosterB: side,
        gameResults: { select: { scoreA: true, scoreB: true, recapHeadline: true }, orderBy: { gameNumber: 'desc' }, take: 1 },
      },
    });

    const source: HistorySourceMatch[] = [];
    for (const m of matches) {
      const [result] = m.gameResults;
      if (!result) continue;
      source.push({
        roomCode: m.roomCode,
        matchType: m.matchType,
        createdAt: m.createdAt,
        sideAUserId: m.rosterA?.userId ?? null,
        sideBUserId: m.rosterB?.userId ?? null,
        sideAName: m.rosterA?.user.displayName ?? null,
        sideBName: m.rosterB?.user.displayName ?? null,
        scoreA: result.scoreA,
        scoreB: result.scoreB,
        headline: result.recapHeadline,
      });
    }
    return buildMatchHistory(userId, source);
  }

  /** All-time record and account stats across every finished match (friend and ranked). */
  async getAccountStats(userId: string): Promise<AccountStats> {
    const side = { select: { userId: true, slots: true, user: { select: { displayName: true } } } };
    const matches = await this.prisma.match.findMany({
      where: { status: 'complete', OR: [{ rosterA: { userId } }, { rosterB: { userId } }] },
      select: {
        roomCode: true,
        matchType: true,
        createdAt: true,
        rosterA: side,
        rosterB: side,
        gameResults: { select: { scoreA: true, scoreB: true }, orderBy: { gameNumber: 'desc' }, take: 1 },
      },
    });

    const slotIds = (slots: unknown) => Object.values((slots as Record<string, string> | null) ?? {}).filter(Boolean);
    const stintIds = [...new Set(matches.flatMap((m) => [...slotIds(m.rosterA?.slots), ...slotIds(m.rosterB?.slots)]))];
    const stints =
      stintIds.length === 0
        ? []
        : await this.prisma.playerStint.findMany({
            where: { id: { in: stintIds } },
            select: { id: true, personKey: true, name: true, era: true, team: { select: { name: true } } },
          });
    const pickById = new Map<string, StatsPick>(stints.map((s) => [s.id, { personKey: s.personKey, name: s.name, teamName: s.team.name, era: s.era }]));
    const picks = (slots: unknown) => slotIds(slots).flatMap((id) => pickById.get(id) ?? []);

    const source: StatsSourceMatch[] = [];
    for (const m of matches) {
      const [result] = m.gameResults;
      if (!result) continue;
      source.push({
        roomCode: m.roomCode,
        matchType: m.matchType,
        createdAt: m.createdAt,
        sideAUserId: m.rosterA?.userId ?? null,
        sideBUserId: m.rosterB?.userId ?? null,
        sideAName: m.rosterA?.user.displayName ?? null,
        sideBName: m.rosterB?.user.displayName ?? null,
        scoreA: result.scoreA,
        scoreB: result.scoreB,
        sideAPicks: picks(m.rosterA?.slots),
        sideBPicks: picks(m.rosterB?.slots),
      });
    }
    return buildAccountStats(userId, source);
  }

  async getLeaderboard(limit = DEFAULT_LEADERBOARD_LIMIT): Promise<LeaderboardEntry[]> {
    const windowStart = new Date(Date.now() - LEADERBOARD_WINDOW_DAYS * 24 * 60 * 60 * 1000);
    const matches = await this.prisma.match.findMany({
      where: { status: 'complete', matchType: 'random_matchmaking', createdAt: { gte: windowStart } },
      select: {
        rosterA: { select: { userId: true } },
        rosterB: { select: { userId: true } },
        gameResults: { select: { scoreA: true, scoreB: true }, orderBy: { gameNumber: 'desc' }, take: 1 },
      },
    });

    const results: { userId: string; won: boolean }[] = [];
    for (const match of matches) {
      if (!match.rosterA || !match.rosterB || match.gameResults.length === 0) continue;
      const [result] = match.gameResults;
      const aWon = result.scoreA > result.scoreB;
      results.push({ userId: match.rosterA.userId, won: aWon });
      results.push({ userId: match.rosterB.userId, won: !aWon });
    }

    const userIds = [...new Set(results.map((r) => r.userId))];
    const users = await this.prisma.user.findMany({ where: { id: { in: userIds } }, select: { id: true, displayName: true } });
    const displayNameById = new Map(users.map((u) => [u.id, u.displayName]));

    return buildLeaderboard(results, displayNameById, { limit, minGames: LEADERBOARD_MIN_GAMES });
  }
}
