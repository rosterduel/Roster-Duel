import { eraLabel } from '../lib/accountStatsDisplay';
import { FinalRosterPlayer } from '../lib/types';

function RosterColumn({ teamName, players, highlight }: { teamName: string; players: FinalRosterPlayer[]; highlight: boolean }) {
  return (
    <div className={`rounded-lg border bg-white p-3 ${highlight ? 'border-orange-300' : 'border-gray-200'}`}>
      <h3 className="mb-2 text-sm font-semibold">
        {teamName}
        {highlight && <span className="ml-2 text-xs font-normal text-orange-600">You</span>}
      </h3>
      <ul className="divide-y divide-gray-100 text-sm">
        {players.map((p) => (
          <li key={p.id} className="flex items-center gap-2 py-1.5">
            <span className="w-10 shrink-0 text-xs font-semibold text-gray-500">{p.position}</span>
            <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: p.teamColorHex }} aria-hidden />
            <span className="min-w-0 flex-1">
              <span className="block truncate">{p.name}</span>
              <span className="block text-xs text-gray-400">
                {p.teamName} · {eraLabel(p.era)}
              </span>
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Both finished rosters side by side, each player with the team and era they were drafted from. */
export function FinalRosters({
  rosters,
  teamAName,
  teamBName,
  yourSide,
}: {
  rosters: { A: FinalRosterPlayer[]; B: FinalRosterPlayer[] };
  teamAName: string;
  teamBName: string;
  yourSide: 'A' | 'B' | null;
}) {
  return (
    <section>
      <h2 className="mb-2 text-lg font-semibold">Rosters</h2>
      <div className="grid gap-3 sm:grid-cols-2">
        <RosterColumn teamName={teamAName} players={rosters.A} highlight={yourSide === 'A'} />
        <RosterColumn teamName={teamBName} players={rosters.B} highlight={yourSide === 'B'} />
      </div>
    </section>
  );
}
