// A player's awards, grouped: "MVP ×3" rather than a long line with a season on every one.
const ORDER = ['MVP', 'Finals MVP', 'Defensive Player', 'Scoring Champ', 'Rookie of the Year', 'Sixth Man', 'Most Improved', 'All-League', 'All-Star', 'Dunk Champion', '3-Point Champion'];

export interface AwardGroup { name: string; count: number; years: number[] }

/** Awards stored as "MVP (Y3)", grouped by name, biggest first. */
export function groupAwards(awards: string[]): AwardGroup[] {
  const by = new Map<string, number[]>();
  for (const a of awards) {
    const m = /^(.*?)\s*\(Y(\d+)\)$/.exec(a);
    const name = m ? m[1] : a, year = m ? Number(m[2]) : 0;
    by.set(name, [...(by.get(name) ?? []), year]);
  }
  const rank = (n: string) => { const i = ORDER.indexOf(n); return i < 0 ? ORDER.length : i; };
  return [...by].map(([name, years]) => ({ name, count: years.length, years: years.filter(Boolean).sort((a, b) => a - b) }))
    .sort((a, b) => rank(a.name) - rank(b.name) || b.count - a.count);
}
/** In a line: "MVP ×3 · All-Star ×5 · Sixth Man". */
export const awardsLine = (awards: string[], max = 99): string => {
  const g = groupAwards(awards);
  const shown = g.slice(0, max).map(x => (x.count > 1 ? `${x.name} ×${x.count}` : x.name)).join(' · ');
  return g.length > max ? `${shown} · +${g.length - max} more` : shown;
};
