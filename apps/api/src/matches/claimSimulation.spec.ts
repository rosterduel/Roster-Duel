import { claimSimulation, MatchClaimStore } from './claimSimulation';

function store(initial: string): MatchClaimStore & { status: string } {
  const s = {
    status: initial,
    match: {
      updateMany: async ({ where, data }: { where: { id: string; status: string }; data: { status: string } }) => {
        if (where.id !== 'm1' || s.status !== where.status) return { count: 0 };
        s.status = data.status;
        return { count: 1 };
      },
    },
  };
  return s;
}

describe('claimSimulation', () => {
  it('lets the first caller run the sim and moves the match to simulating', async () => {
    const s = store('drafting');
    expect(await claimSimulation(s, 'm1')).toBe(true);
    expect(s.status).toBe('simulating');
  });

  it('gives exactly one winner when both rosters lock at once', async () => {
    const s = store('drafting');
    const results = await Promise.all([claimSimulation(s, 'm1'), claimSimulation(s, 'm1')]);
    expect(results.filter(Boolean)).toHaveLength(1);
  });

  it('refuses a match that is already simulating or complete', async () => {
    expect(await claimSimulation(store('simulating'), 'm1')).toBe(false);
    expect(await claimSimulation(store('complete'), 'm1')).toBe(false);
  });
});
