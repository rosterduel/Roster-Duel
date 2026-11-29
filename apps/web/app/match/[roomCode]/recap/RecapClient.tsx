'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { GameCastPlayback } from '../../../../components/GameCastPlayback';
import { MatchResultView } from '../../../../components/MatchResultView';
import { yourResult } from '../../../../lib/accountStatsDisplay';
import { ApiError, api } from '../../../../lib/api';
import type { MatchState } from '../../../../lib/types';

/**
 * A past matchup's recap, opened from the profile's Past matchups list.
 * Read-only: it only fetches the match, never joins it, so looking back at
 * an old game can't change anything.
 */
export function RecapClient({ roomCode }: { roomCode: string }) {
  const [match, setMatch] = useState<MatchState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [showGameCast, setShowGameCast] = useState(false);

  useEffect(() => {
    api
      .getMatchState(roomCode)
      .then(setMatch)
      .catch((err) => setError(err instanceof ApiError ? err.message : 'Failed to load this matchup.'));
  }, [roomCode]);

  if (error) {
    return (
      <main className="mx-auto max-w-md p-6 text-center">
        <p className="text-red-600">{error}</p>
        <Link href="/profile" className="mt-4 inline-block text-orange-600 underline">
          Back to profile
        </Link>
      </main>
    );
  }

  if (!match) {
    return (
      <main className="mx-auto max-w-md p-6 text-center text-gray-500">
        <p>Loading recap…</p>
      </main>
    );
  }

  if (match.status !== 'complete' || !match.gameResult) {
    return (
      <main className="mx-auto max-w-md p-6 text-center">
        <p className="text-gray-600">This matchup hasn&apos;t finished yet.</p>
        <Link href={`/match/${roomCode}`} className="mt-4 inline-block text-orange-600 underline">
          Go to the matchup
        </Link>
      </main>
    );
  }

  if (showGameCast) {
    return (
      <main className="mx-auto max-w-2xl p-6">
        <GameCastPlayback
          highlights={match.gameResult.highlights}
          teamAName={match.sideA.teamName ?? 'Team A'}
          teamBName={match.sideB.teamName ?? 'Team B'}
          playerJerseyColors={match.gameResult.playerJerseyColors}
          onDone={() => setShowGameCast(false)}
        />
      </main>
    );
  }

  const result = yourResult(match);

  return (
    <main className="mx-auto max-w-3xl space-y-4 p-6">
      <div className="flex items-center justify-between text-sm">
        <Link href="/profile" className="text-orange-600 underline">
          ← Past matchups
        </Link>
        {result && (
          <span
            className={`rounded px-2 py-0.5 text-xs font-bold ${
              result === 'Win' ? 'bg-green-100 text-green-700' : result === 'Loss' ? 'bg-red-100 text-red-700' : 'bg-gray-100 text-gray-600'
            }`}
          >
            {result === 'Win' ? 'You won' : result === 'Loss' ? 'You lost' : 'You vs. yourself'}
          </span>
        )}
      </div>
      <MatchResultView match={match} onReplay={() => setShowGameCast(true)} onMatchUpdate={setMatch} />
    </main>
  );
}
