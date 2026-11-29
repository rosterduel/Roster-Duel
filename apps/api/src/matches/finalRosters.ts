import { NBA_POSITIONS } from '../sim/toTeamInput';
import { FinalRosterPlayerDto, FinalRostersDto } from './dto';

/** The stint fields a finished-match roster line needs. */
export interface FinalRosterStint {
  id: string;
  name: string;
  era: string;
  stintStartYear: number;
  stintEndYear: number;
  team: { name: string; colorHex: string };
}

/**
 * Both locked rosters of a finished match, in slot order (PG, SG, SF, PF,
 * C, 6MAN), each player with the team and era they were drafted from. Pure,
 * so the recap's roster view is testable without a database: the caller
 * fetches the stints (matches.service.ts#getMatchState).
 */
export function buildFinalRosters(
  slotsA: Record<string, string> | null | undefined,
  slotsB: Record<string, string> | null | undefined,
  stintById: Map<string, FinalRosterStint>,
): FinalRostersDto {
  return { A: rosterLines(slotsA ?? {}, stintById), B: rosterLines(slotsB ?? {}, stintById) };
}

function rosterLines(slots: Record<string, string>, stintById: Map<string, FinalRosterStint>): FinalRosterPlayerDto[] {
  const lines: FinalRosterPlayerDto[] = [];
  for (const position of NBA_POSITIONS) {
    const stint = slots[position] ? stintById.get(slots[position]) : undefined;
    if (!stint) continue;
    lines.push({
      position,
      id: stint.id,
      name: stint.name,
      teamName: stint.team.name,
      teamColorHex: stint.team.colorHex,
      era: stint.era,
      stintStartYear: stint.stintStartYear,
      stintEndYear: stint.stintEndYear,
    });
  }
  return lines;
}
