// The announcer: a big call for what you just did with one of your moments, and a TV caption under it
// with who did it and how his night is going.

export interface CallInput {
  /** What the play was, as the arcade reports it ('three', 'dunk', 'posterdunk', 'andone', 'ankles', 'oop', 'putback', 'perfect', 'buzzer'). */
  highlights: string[];
  points: number;
  /** The man who scored, and his line so far tonight. */
  scorer?: { name: string; pts: number; tpm: number; tpa: number };
  /** Late and close. */
  clutch: boolean;
  /** Your lead after the play (negative: behind). */
  lead: number;
  /** Picks among the ways of saying it, so it is not the same call every time. */
  seed: number;
}
export interface Call { big: string; color: string; caption: string }

const GOLD = '#ffd23c', FIRE = '#ff5a3c', GOOD = '#5ee07a', WHITE = '#ffffff';
const pick = (seed: number, xs: string[]): string => xs[Math.abs(seed) % xs.length];

/** The call for a play, or null when there is nothing to shout about. */
export function announce(c: CallInput): Call | null {
  if (c.points <= 0) return null;
  const h = (k: string) => c.highlights.includes(k);
  const who = (c.scorer?.name.split(' ').pop() ?? 'HE').toUpperCase();
  const pts = c.scorer?.pts ?? 0;
  // how his night is going, when it is worth saying
  const night = h('three') && (c.scorer?.tpa ?? 0) >= 3 ? `${c.scorer!.tpm} FOR ${c.scorer!.tpa} FROM DEEP TONIGHT`
    : pts >= 20 ? `HE HAS ${pts} TONIGHT` : '';
  // late and close, the score is the story
  const game = c.clutch ? (c.lead === 0 ? 'TIE GAME!' : c.lead > 0 && c.lead <= 3 && c.points >= c.lead ? 'AND THE LEAD!' : '') : '';
  const tail = [game, night].filter(Boolean).join(' ');
  const cap = (s: string) => (tail ? `${s} ${tail}` : s);

  if (h('buzzer')) return { big: 'AT THE BUZZER!!', color: GOLD, caption: cap(`${who} LETS IT GO... GOOD!`) };
  if (h('andone')) return { big: 'AND ONE!', color: GOOD, caption: cap(`${who} SCORES THROUGH THE CONTACT.`) };
  if (h('posterdunk')) return { big: 'PUT HIM ON A POSTER!', color: FIRE, caption: cap(`${who} GOES RIGHT AT HIM. THE PLACE IS SHAKING.`) };
  if (h('ankles')) return { big: 'PUT HIM ON SKATES!', color: FIRE, caption: cap(`${who} SENDS HIS MAN THE WRONG WAY AND SCORES.`) };
  if (h('oop')) return { big: 'ALLEY-OOP!', color: FIRE, caption: cap(`THE LOB... ${who} THROWS IT DOWN!`) };
  if (h('dunk')) return { big: pick(c.seed, ['SLAM!', 'THROWS IT DOWN!', 'RIM-RATTLER!']), color: FIRE, caption: cap(`${who} RISES... AND HAMMERS IT HOME.`) };
  if (h('putback')) return { big: 'PUTBACK!', color: WHITE, caption: cap(`${who} CLEANS UP THE MISS.`) };
  if (h('three')) return { big: h('perfect') ? 'NOTHING BUT NET!' : pick(c.seed, ['FROM DOWNTOWN!', 'BANG!', 'SPLASH!']), color: GOLD, caption: cap(`${who}... FOR THREE... GOT IT!`) };
  if (c.points >= 2) return { big: pick(c.seed, ['COUNT IT!', 'BUCKET!', 'MONEY!']), color: WHITE, caption: cap(`${who} FOR TWO... GOOD!`) };
  return null;
}
