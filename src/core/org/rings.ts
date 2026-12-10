// Ring night: the season after a title, the first home game starts with the rings and the banner going up.
// Played or simmed, the night happens (fans, morale, a little money); played, you see it.
import type { ScheduledGame, Save } from '../types';
import { pushNews } from './economy';
import { bumpFans } from './people';

export const RING_CREDITS = 3, RING_FANS = 5, RING_MORALE = 4;

export function ringNightDue(save: Save, g: ScheduledGame): boolean {
  const me = save.teams[save.userTeamId];
  return !g.playoff && g.homeId === me.id && me.titles.includes(save.year - 1) && save.ringNight !== save.year;
}
/** Who gets a ring: everyone still here from the title team. */
export function ringWinners(save: Save): string[] {
  const me = save.teams[save.userTeamId];
  return me.roster.map(id => save.players[id]).filter(p => p && p.seasons.some(s => s.year === save.year - 1 && s.teamId === me.id)).map(p => p.name);
}
export function applyRingNight(save: Save): string {
  const me = save.teams[save.userTeamId];
  save.ringNight = save.year;
  bumpFans(save, RING_FANS);
  for (const id of me.roster) { const p = save.players[id]; if (p) p.morale = Math.min(100, p.morale + RING_MORALE); }
  const line = `Ring night: the ${me.name} raise the Season ${save.year - 1} banner and hand out the rings. Fans +${RING_FANS}, morale +${RING_MORALE}.`;
  pushNews(save, 'team', line, true, true);
  return line;
}
