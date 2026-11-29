import { buildFinalRosters, FinalRosterStint } from './finalRosters';

function stint(id: string, name: string, team = 'Chicago', era = 'nineties'): FinalRosterStint {
  return { id, name, era, stintStartYear: 1991, stintEndYear: 1998, team: { name: team, colorHex: '#CE1141' } };
}

describe('buildFinalRosters', () => {
  const stints = new Map(
    [
      stint('s1', 'Point A'),
      stint('s2', 'Wing A', 'Utah', 'eighties'),
      stint('s3', 'Center A'),
      stint('t1', 'Point B', 'Boston', 'sixties'),
      stint('t6', 'Bench B', 'Miami', 'twenty_tens'),
    ].map((s) => [s.id, s]),
  );

  it('lists each side in slot order with team and era, whatever order the slots JSON is in', () => {
    const rosters = buildFinalRosters({ C: 's3', PG: 's1', SF: 's2' }, { '6MAN': 't6', PG: 't1' }, stints);
    expect(rosters.A.map((p) => p.position)).toEqual(['PG', 'SF', 'C']);
    expect(rosters.A[1]).toEqual({
      position: 'SF',
      id: 's2',
      name: 'Wing A',
      teamName: 'Utah',
      teamColorHex: '#CE1141',
      era: 'eighties',
      stintStartYear: 1991,
      stintEndYear: 1998,
    });
    expect(rosters.B.map((p) => [p.position, p.name])).toEqual([
      ['PG', 'Point B'],
      ['6MAN', 'Bench B'],
    ]);
  });

  it('skips a slot whose player no longer exists and copes with a missing side', () => {
    const rosters = buildFinalRosters({ PG: 'gone', SG: 's1' }, null, stints);
    expect(rosters.A.map((p) => p.name)).toEqual(['Point A']);
    expect(rosters.B).toEqual([]);
  });
});
