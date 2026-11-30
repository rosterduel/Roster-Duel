/**
 * NFL tackle estimate for seasons before tackles were reliably recorded.
 *
 * Individual tackles were never an official NFL stat. Pro Football
 * Reference has complete, gamebook-sourced solo/assisted/combined tackles
 * from 1994 on; before that, teams kept their own counts (some solo only,
 * some crediting several players per tackle, some none at all), and PFR
 * calls the pre-1994 numbers "for amusement only." So any season before
 * TACKLE_TRACKING_START_SEASON gets an estimate instead of its reported
 * figure, tagged `pre_tracking_era` the same way the NBA's pre-1974
 * steals/blocks are (see KNOWN-ISSUES.md).
 *
 * The estimate is SELF-CALIBRATING rather than hand-tuned: `fitTackleModel`
 * learns, per defensive position group, a baseline tackles-per-game plus
 * small adjustments for the two defensive signals that exist in every era
 * (interceptions, and sacks once they were tracked), from real seasons
 * where tackles WERE recorded. `estimateTacklesPerGame` then applies that
 * model to an old season. The constants live in a generated JSON file
 * (prisma/seedData/nflTackleModel.json, built by
 * scripts/buildNflTackleModel.ts), never typed in by hand, so the stored
 * estimate and the data it came from can't drift apart.
 *
 * Honest limit, measured on 1999+ data: interceptions and sacks explain
 * only a small share of who makes tackles (R^2 roughly 0.02 to 0.2 by
 * position). Tackles mostly follow position and playing time, so for most
 * old defenders the estimate lands near their position's average, nudged a
 * little by a big interception or sack season. That is the same trade the
 * NBA pre-1974 estimate makes: fair and explainable, flatter than reality.
 */

export const TACKLE_TRACKING_START_SEASON = 1994;

export type DefPositionGroup = 'DE' | 'DT' | 'ILB' | 'OLB' | 'LB' | 'CB' | 'S' | 'DB';

const POSITION_GROUPS: Record<string, DefPositionGroup> = {
  DE: 'DE',
  DL: 'DE',
  DT: 'DT',
  NT: 'DT',
  ILB: 'ILB',
  MLB: 'ILB',
  OLB: 'OLB',
  LB: 'LB',
  CB: 'CB',
  S: 'S',
  FS: 'S',
  SS: 'S',
  SAF: 'S',
  DB: 'DB',
};

/** Maps a source position label to its defensive group, or null for non-defenders. */
export function toDefPositionGroup(position: string): DefPositionGroup | null {
  return POSITION_GROUPS[position.trim().toUpperCase()] ?? null;
}

/** One player's regular season with one team, as any source reports it. */
export interface DefSeasonLine {
  position: string;
  season: number;
  games: number;
  /** Combined tackles (solo + assisted). Null/undefined when not reported. */
  tackles?: number | null;
  /** Null/undefined when not reported (sacks weren't official before 1982). */
  sacks?: number | null;
  interceptions: number;
}

export interface GroupTackleModel {
  /** Tackles per game for a player with exactly the group's average sacks and interceptions per game. */
  baseTacklesPerGame: number;
  /** Extra tackles per game for each sack per game above the group average. */
  sackWeight: number;
  /** Extra tackles per game for each interception per game above the group average. */
  intWeight: number;
  meanSacksPerGame: number;
  meanIntPerGame: number;
  /** Spread of real tackles per game in the group, used for the upper clamp. */
  sdTacklesPerGame: number;
  /** Player-seasons the group was fitted on. */
  n: number;
}

export interface TackleModel {
  source: string;
  firstSeason: number;
  lastSeason: number;
  minGames: number;
  groups: Partial<Record<DefPositionGroup, GroupTackleModel>>;
}

/** Fallbacks for a group too thin to fit on its own (generic labels some sources use). */
const GROUP_FALLBACKS: Record<DefPositionGroup, DefPositionGroup[]> = {
  DE: ['DT'],
  DT: ['DE'],
  ILB: ['LB'],
  OLB: ['LB'],
  LB: ['OLB', 'ILB'],
  CB: ['DB'],
  S: ['DB'],
  DB: ['CB', 'S'],
};

const MIN_FIT_ROWS = 30;
/** Never estimate below this share of the group's base rate: someone who played a game made some tackles. */
const MIN_SHARE_OF_BASE = 0.3;
/** Never estimate above base + this many standard deviations, so one big interception year can't invent a tackle machine. */
const MAX_SD_ABOVE_BASE = 2;

function round(value: number, decimals: number): number {
  const factor = 10 ** decimals;
  return Math.round(value * factor) / factor;
}

/**
 * Least squares fit of tackles/game on CENTERED sacks/game and ints/game,
 * so the intercept reads directly as "a typical player at this position."
 */
function fitGroup(rows: { t: number; s: number; i: number }[]): GroupTackleModel {
  const n = rows.length;
  const meanT = rows.reduce((a, r) => a + r.t, 0) / n;
  const meanS = rows.reduce((a, r) => a + r.s, 0) / n;
  const meanI = rows.reduce((a, r) => a + r.i, 0) / n;
  let sss = 0;
  let sii = 0;
  let ssi = 0;
  let sst = 0;
  let sit = 0;
  let stt = 0;
  for (const r of rows) {
    const ds = r.s - meanS;
    const di = r.i - meanI;
    const dt = r.t - meanT;
    sss += ds * ds;
    sii += di * di;
    ssi += ds * di;
    sst += ds * dt;
    sit += di * dt;
    stt += dt * dt;
  }
  const det = sss * sii - ssi * ssi;
  let sackWeight = 0;
  let intWeight = 0;
  if (Math.abs(det) > 1e-12) {
    sackWeight = (sst * sii - sit * ssi) / det;
    intWeight = (sit * sss - sst * ssi) / det;
  } else if (sii > 1e-12) {
    intWeight = sit / sii;
  } else if (sss > 1e-12) {
    sackWeight = sst / sss;
  }
  return {
    baseTacklesPerGame: round(meanT, 4),
    sackWeight: round(sackWeight, 4),
    intWeight: round(intWeight, 4),
    meanSacksPerGame: round(meanS, 4),
    meanIntPerGame: round(meanI, 4),
    sdTacklesPerGame: round(Math.sqrt(stt / n), 4),
    n,
  };
}

/**
 * Learns the per-group model from seasons with real tackle counts. Only
 * seasons from TACKLE_TRACKING_START_SEASON on, with tackles and sacks both
 * reported and at least `minGames` games, are used.
 */
export function fitTackleModel(lines: DefSeasonLine[], options: { source: string; minGames?: number }): TackleModel {
  const minGames = options.minGames ?? 8;
  const byGroup = new Map<DefPositionGroup, { t: number; s: number; i: number }[]>();
  let firstSeason = Infinity;
  let lastSeason = -Infinity;
  for (const line of lines) {
    if (line.season < TACKLE_TRACKING_START_SEASON) continue;
    if (line.tackles == null || line.sacks == null) continue;
    if (line.games < minGames) continue;
    const group = toDefPositionGroup(line.position);
    if (!group) continue;
    const rows = byGroup.get(group) ?? [];
    rows.push({ t: line.tackles / line.games, s: line.sacks / line.games, i: line.interceptions / line.games });
    byGroup.set(group, rows);
    firstSeason = Math.min(firstSeason, line.season);
    lastSeason = Math.max(lastSeason, line.season);
  }
  const groups: Partial<Record<DefPositionGroup, GroupTackleModel>> = {};
  for (const [group, rows] of byGroup) {
    if (rows.length >= MIN_FIT_ROWS) groups[group] = fitGroup(rows);
  }
  if (Object.keys(groups).length === 0) {
    throw new Error('fitTackleModel: no position group had enough real tackle seasons to fit.');
  }
  return { source: options.source, firstSeason, lastSeason, minGames, groups };
}

function groupModelFor(model: TackleModel, group: DefPositionGroup): GroupTackleModel | null {
  const own = model.groups[group];
  if (own) return own;
  for (const fallback of GROUP_FALLBACKS[group]) {
    const fb = model.groups[fallback];
    if (fb) return fb;
  }
  return null;
}

/** True when a season's reported tackles shouldn't be trusted and the estimate is used instead. */
export function needsTackleEstimate(season: number): boolean {
  return season < TACKLE_TRACKING_START_SEASON;
}

/**
 * Estimated combined tackles per game for one old season. Returns null for
 * a non-defensive position or zero games. Missing sacks (pre-1982) count as
 * exactly the group average, so they neither help nor hurt.
 */
export function estimateTacklesPerGame(model: TackleModel, line: DefSeasonLine): number | null {
  const group = toDefPositionGroup(line.position);
  if (!group || line.games <= 0) return null;
  const g = groupModelFor(model, group);
  if (!g) return null;
  const sacksPg = line.sacks == null ? g.meanSacksPerGame : line.sacks / line.games;
  const intPg = line.interceptions / line.games;
  const raw =
    g.baseTacklesPerGame + g.sackWeight * (sacksPg - g.meanSacksPerGame) + g.intWeight * (intPg - g.meanIntPerGame);
  const min = g.baseTacklesPerGame * MIN_SHARE_OF_BASE;
  const max = g.baseTacklesPerGame + MAX_SD_ABOVE_BASE * g.sdTacklesPerGame;
  return round(Math.max(min, Math.min(max, raw)), 2);
}

/** Estimated combined tackles for the whole season, rounded to a whole tackle. */
export function estimateSeasonTackles(model: TackleModel, line: DefSeasonLine): number | null {
  const perGame = estimateTacklesPerGame(model, line);
  return perGame == null ? null : Math.round(perGame * line.games);
}
