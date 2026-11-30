import {
  DefSeasonLine,
  TACKLE_TRACKING_START_SEASON,
  TackleModel,
  estimateSeasonTackles,
  estimateTacklesPerGame,
  fitTackleModel,
  needsTackleEstimate,
  toDefPositionGroup,
} from './estimatePreTrackingTackles';

/** Builds a deterministic synthetic pool where tackles/game = base + 2*sacks/g + 5*ints/g plus small noise. */
function syntheticPool(position: string, base: number, count = 60): DefSeasonLine[] {
  const lines: DefSeasonLine[] = [];
  for (let k = 0; k < count; k++) {
    const games = 16;
    const sacks = k % 7;
    const interceptions = k % 5;
    const noise = ((k * 37) % 11) / 100 - 0.05;
    const perGame = base + 2 * (sacks / games) + 5 * (interceptions / games) + noise;
    lines.push({ position, season: 2000 + (k % 20), games, tackles: perGame * games, sacks, interceptions });
  }
  return lines;
}

describe('toDefPositionGroup', () => {
  it('groups source labels into defensive groups and ignores offense', () => {
    expect(toDefPositionGroup('MLB')).toBe('ILB');
    expect(toDefPositionGroup('nt')).toBe('DT');
    expect(toDefPositionGroup('SS')).toBe('S');
    expect(toDefPositionGroup('WR')).toBeNull();
  });
});

describe('needsTackleEstimate', () => {
  it('estimates only seasons before 1994', () => {
    expect(TACKLE_TRACKING_START_SEASON).toBe(1994);
    expect(needsTackleEstimate(1993)).toBe(true);
    expect(needsTackleEstimate(1994)).toBe(false);
  });
});

describe('fitTackleModel', () => {
  it('recovers the base rate and the sack/interception weights from real seasons', () => {
    const model = fitTackleModel(syntheticPool('ILB', 5), { source: 'test' });
    const ilb = model.groups.ILB!;
    expect(ilb.sackWeight).toBeCloseTo(2, 0);
    expect(ilb.intWeight).toBeCloseTo(5, 0);
    expect(ilb.n).toBe(60);
  });

  it('ignores pre-1994 seasons, short seasons, missing tackles and offensive players', () => {
    const good = syntheticPool('CB', 3.5);
    const junk: DefSeasonLine[] = [
      { position: 'CB', season: 1985, games: 16, tackles: 300, sacks: 0, interceptions: 0 },
      { position: 'CB', season: 2005, games: 3, tackles: 90, sacks: 0, interceptions: 0 },
      { position: 'CB', season: 2005, games: 16, tackles: null, sacks: 0, interceptions: 0 },
      { position: 'WR', season: 2005, games: 16, tackles: 200, sacks: 0, interceptions: 0 },
    ];
    const clean = fitTackleModel(good, { source: 'test' }).groups.CB!;
    const withJunk = fitTackleModel([...good, ...junk], { source: 'test' }).groups.CB!;
    expect(withJunk).toEqual(clean);
  });

  it('skips groups too thin to fit and throws when nothing can be fitted', () => {
    const model = fitTackleModel([...syntheticPool('S', 4), ...syntheticPool('DE', 2, 5)], { source: 'test' });
    expect(model.groups.S).toBeDefined();
    expect(model.groups.DE).toBeUndefined();
    expect(() => fitTackleModel(syntheticPool('DE', 2, 5), { source: 'test' })).toThrow();
  });
});

describe('estimateTacklesPerGame', () => {
  const model: TackleModel = fitTackleModel(
    [...syntheticPool('ILB', 5), ...syntheticPool('S', 4), ...syntheticPool('DE', 2)],
    { source: 'test' },
  );

  it('gives a typical old defender the position average', () => {
    const ilb = model.groups.ILB!;
    const typical: DefSeasonLine = {
      position: 'MLB',
      season: 1975,
      games: 16,
      sacks: ilb.meanSacksPerGame * 16,
      interceptions: ilb.meanIntPerGame * 16,
    };
    expect(estimateTacklesPerGame(model, typical)).toBeCloseTo(ilb.baseTacklesPerGame, 1);
  });

  it('nudges a big interception season up', () => {
    const quiet = estimateTacklesPerGame(model, { position: 'FS', season: 1980, games: 16, sacks: 0, interceptions: 0 })!;
    const ballhawk = estimateTacklesPerGame(model, { position: 'FS', season: 1980, games: 16, sacks: 0, interceptions: 8 })!;
    expect(ballhawk).toBeGreaterThan(quiet);
  });

  it('treats missing pre-1982 sacks as average instead of zero', () => {
    const de = model.groups.DE!;
    const missing = estimateTacklesPerGame(model, { position: 'DE', season: 1970, games: 14, sacks: null, interceptions: 0 });
    const average = estimateTacklesPerGame(model, {
      position: 'DE',
      season: 1970,
      games: 14,
      sacks: de.meanSacksPerGame * 14,
      interceptions: 0,
    });
    expect(missing).toBe(average);
  });

  it('clamps extreme inputs to a plausible range', () => {
    const ilb = model.groups.ILB!;
    const wild = estimateTacklesPerGame(model, { position: 'ILB', season: 1970, games: 1, sacks: 0, interceptions: 5 })!;
    expect(wild).toBeLessThanOrEqual(ilb.baseTacklesPerGame + 2 * ilb.sdTacklesPerGame + 0.01);
  });

  it('falls back to a related group and returns null for offense or zero games', () => {
    expect(estimateTacklesPerGame(model, { position: 'LB', season: 1970, games: 14, interceptions: 1 })).not.toBeNull();
    expect(estimateTacklesPerGame(model, { position: 'QB', season: 1970, games: 14, interceptions: 0 })).toBeNull();
    expect(estimateTacklesPerGame(model, { position: 'S', season: 1970, games: 0, interceptions: 0 })).toBeNull();
  });

  it('scales to a whole-season total', () => {
    const line: DefSeasonLine = { position: 'SS', season: 1988, games: 15, sacks: 1, interceptions: 3 };
    expect(estimateSeasonTackles(model, line)).toBe(Math.round(estimateTacklesPerGame(model, line)! * 15));
  });
});
