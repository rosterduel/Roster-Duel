/**
 * Builds prisma/seedData/nflTackleModel.json: the self-calibrated model
 * estimatePreTrackingTackles.ts uses for NFL seasons before 1994.
 *
 * Run from apps/api/:
 *   npx ts-node --transpile-only scripts/buildNflTackleModel.ts --nflverse <path to player_stats_def.csv>
 *
 * Source today: nflverse's weekly defensive player stats
 * (github.com/nflverse/nflverse-data, release "player_stats", file
 * player_stats_def.csv), 1999 on. nflverse states no license of its own for
 * the data ("NFL data accessed by this package belong to their respective
 * owners"), so treat it like the pre-2010 NBA source: fine to build with,
 * review before monetizing. The raw file is NOT checked in (34 MB); only
 * the fitted constants are.
 *
 * Interim: nflverse tackles come from play-by-play and run lower than
 * NFL.com's gamebook totals (e.g. Ray Lewis 2003: 136 here). Once the
 * older-player source (NFL.com-derived Kaggle file) is in, refit on ITS OWN
 * 1994+ seasons so the estimate matches the scale of the real numbers it
 * sits next to.
 *
 * Also prints a holdout check: fit on 1999-2015, score 2016+ against real
 * tackles, compared with "everyone gets their position average."
 */
import { readFileSync, writeFileSync } from 'fs';
import { join } from 'path';
import {
  DefSeasonLine,
  estimateTacklesPerGame,
  fitTackleModel,
  toDefPositionGroup,
} from '../src/ratings/estimatePreTrackingTackles';

/** Minimal quote-aware CSV parser (no dependency). */
export function parseCsv(text: string): Record<string, string>[] {
  const rows: string[][] = [];
  let field = '';
  let row: string[] = [];
  let inQuotes = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (inQuotes) {
      if (c === '"' && text[i + 1] === '"') {
        field += '"';
        i++;
      } else if (c === '"') inQuotes = false;
      else field += c;
    } else if (c === '"') inQuotes = true;
    else if (c === ',') {
      row.push(field);
      field = '';
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else field += c;
  }
  if (field !== '' || row.length) {
    row.push(field);
    rows.push(row);
  }
  const [header, ...body] = rows;
  return body.filter((r) => r.length === header.length).map((r) => Object.fromEntries(header.map((h, i) => [h, r[i]])));
}

interface NamedSeason extends DefSeasonLine {
  name: string;
}

/** Aggregates nflverse weekly regular-season rows into player-season lines (games = weeks with a defensive row). */
export function nflverseSeasons(rows: Record<string, string>[]): NamedSeason[] {
  const num = (v: string | undefined) => (v ? Number(v) || 0 : 0);
  const agg = new Map<string, { name: string; season: number; games: number; tackles: number; sacks: number; ints: number; pos: Map<string, number> }>();
  for (const r of rows) {
    if (r.season_type !== 'REG' || !r.player_id || r.player_id === '0') continue;
    const key = `${r.player_id}|${r.season}`;
    let a = agg.get(key);
    if (!a) {
      a = { name: r.player_display_name, season: Number(r.season), games: 0, tackles: 0, sacks: 0, ints: 0, pos: new Map() };
      agg.set(key, a);
    }
    a.games += 1;
    a.tackles += num(r.def_tackles_solo) + num(r.def_tackle_assists);
    a.sacks += num(r.def_sacks);
    a.ints += num(r.def_interceptions);
    a.pos.set(r.position, (a.pos.get(r.position) ?? 0) + 1);
  }
  const out: NamedSeason[] = [];
  for (const a of agg.values()) {
    const position = [...a.pos.entries()].sort((x, y) => y[1] - x[1])[0][0];
    if (!toDefPositionGroup(position)) continue;
    out.push({ name: a.name, position, season: a.season, games: a.games, tackles: a.tackles, sacks: a.sacks, interceptions: a.ints });
  }
  return out;
}

function holdoutReport(seasons: NamedSeason[]): void {
  const train = seasons.filter((s) => s.season <= 2015);
  const test = seasons.filter((s) => s.season > 2015 && s.games >= 8);
  const model = fitTackleModel(train, { source: 'holdout' });
  let errModel = 0;
  let errBase = 0;
  let n = 0;
  for (const s of test) {
    const est = estimateTacklesPerGame(model, s);
    const group = toDefPositionGroup(s.position)!;
    const base = model.groups[group]?.baseTacklesPerGame;
    if (est == null || base == null) continue;
    const real = s.tackles! / s.games;
    errModel += Math.abs(est - real);
    errBase += Math.abs(base - real);
    n++;
  }
  console.log(`Holdout (fit 1999-2015, test 2016+, ${n} seasons): avg miss ${(errModel / n).toFixed(2)} tackles/game vs ${(errBase / n).toFixed(2)} for position average alone.`);
}

function main(): void {
  const i = process.argv.indexOf('--nflverse');
  if (i < 0 || !process.argv[i + 1]) {
    console.error('Usage: buildNflTackleModel.ts --nflverse <player_stats_def.csv>');
    process.exit(1);
  }
  const seasons = nflverseSeasons(parseCsv(readFileSync(process.argv[i + 1], 'utf8')));
  console.log(`${seasons.length} defensive player-seasons read.`);
  holdoutReport(seasons);
  const model = fitTackleModel(seasons, { source: 'nflverse player_stats_def (play-by-play tackles), interim' });
  for (const [group, g] of Object.entries(model.groups)) {
    console.log(
      `${group.padEnd(3)} n=${String(g!.n).padStart(4)} base ${g!.baseTacklesPerGame.toFixed(2)}/g, +${g!.sackWeight.toFixed(2)} per sack/g, +${g!.intWeight.toFixed(2)} per int/g`,
    );
  }
  const out = join(__dirname, '..', 'prisma', 'seedData', 'nflTackleModel.json');
  writeFileSync(out, JSON.stringify(model, null, 2) + '\n');
  console.log(`Wrote ${out}`);
}

if (require.main === module) main();
