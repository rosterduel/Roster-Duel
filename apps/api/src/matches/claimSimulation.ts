/** The slice of Prisma this needs, so it can be tested without a database. */
export interface MatchClaimStore {
  match: {
    updateMany(args: { where: { id: string; status: string }; data: { status: string } }): Promise<{ count: number }>;
  };
}

/**
 * Moves a match from 'drafting' to 'simulating' in one conditional update and
 * says whether this caller won. When both rosters lock at nearly the same
 * moment (two players, or a player and the draft timer), two callers can each
 * see both sides locked; only the one that wins the claim runs the sim and
 * sends the result-ready emails, so each player gets one email per matchup.
 */
export async function claimSimulation(store: MatchClaimStore, matchId: string): Promise<boolean> {
  const { count } = await store.match.updateMany({ where: { id: matchId, status: 'drafting' }, data: { status: 'simulating' } });
  return count === 1;
}
