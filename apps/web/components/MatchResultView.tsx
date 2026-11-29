'use client';

import { MatchState } from '../lib/types';
import { BoxScoreTable } from './BoxScoreTable';
import { FinalRosters } from './FinalRosters';
import { HighlightsList } from './HighlightsList';
import { NewspaperRecap } from './NewspaperRecap';

/**
 * A finished match: final score, MVP, newspaper recap, both rosters,
 * highlights and box scores. Shared by the draft room (right after the
 * sim) and the recap page opened from a player's past matchups.
 */
export function MatchResultView({ match, onReplay, onMatchUpdate }: { match: MatchState; onReplay: () => void; onMatchUpdate: (m: MatchState) => void }) {
  const gr = match.gameResult;
  if (!gr) return null;
  const teamAName = match.sideA.teamName ?? 'Team A';
  const teamBName = match.sideB.teamName ?? 'Team B';

  return (
    <div className="space-y-6">
      <div className="text-center">
        <p className="text-sm text-gray-500">FINAL{gr.overtimePeriods > 0 ? ` / ${gr.overtimePeriods > 1 ? `${gr.overtimePeriods}OT` : 'OT'}` : ''}</p>
        <h1 className="text-3xl font-bold">
          {teamAName} {gr.scoreA} — {gr.scoreB} {teamBName}
        </h1>
        <p className="mt-1 text-gray-500">🏆 {gr.mvp.playerName} — Game MVP</p>
        <button type="button" onClick={onReplay} className="mt-2 text-xs text-orange-600 underline">
          Replay highlight animation
        </button>
      </div>

      <NewspaperRecap roomCode={match.roomCode} gameResult={gr} onRecapUpdated={(updated) => onMatchUpdate({ ...match, gameResult: updated })} />

      {match.finalRosters && (
        <FinalRosters rosters={match.finalRosters} teamAName={teamAName} teamBName={teamBName} yourSide={match.yourSide} />
      )}

      <section>
        <h2 className="mb-2 text-lg font-semibold">Top 5 Highlights</h2>
        <HighlightsList highlights={gr.highlights} />
      </section>

      <section className="space-y-6">
        <BoxScoreTable teamName={teamAName} lines={gr.boxScore.teamA} mvpPlayerId={gr.mvp.playerId} />
        <BoxScoreTable teamName={teamBName} lines={gr.boxScore.teamB} mvpPlayerId={gr.mvp.playerId} />
      </section>
    </div>
  );
}
