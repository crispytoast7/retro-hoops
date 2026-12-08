// Keeps coach names clean. The word lists are ROT13 so the source does not read like a list of insults;
// names are letters only (so no "5h1t"), matched with accents, spaces, dots and repeated letters squeezed out, and the short words only count as whole words so Hancock, Dickens and Titus are fine.
const rot13 = (s: string): string => s.replace(/[a-z]/g, c => String.fromCharCode(((c.charCodeAt(0) - 97 + 13) % 26) + 97));
const INSIDE = ['shpx', 'fuvg', 'phag', 'avttre', 'avttn', 'snttbg', 'sntbg', 'ovgpu', 'juber', 'fyhg', 'nffubyr', 'gjng', 'wvmm', 'cbea', 'cravf', 'intvan', 'uvgyre', 'xxx', 'ergneq', 'genaal', 'encvfg', 'zbyrfg', 'crqb', 'cnrqb', 'pbpxfhpx', 'zbgures', 'qvyqb', 'pyvg', 'obbo', 'oybjwbo', 'unaqwbo', 'betnfz', 'travgny', 'grfgvpyr', 'fpebghz', 'obyybpx', 'onfgneq', 'fxnax', 'vaprfg', 'greebevfg', 'fhvpvqr', 'xvyylbhefrys'].map(rot13);
const WHOLE = new Set(['snt', 'sntf', 'encr', 'encrq', 'pbpx', 'qvpx', 'nff', 'nefr', 'gvg', 'gvgf', 'phz', 'frk', 'frkl', 'xvxr', 'fcvp', 'puvax', 'tbbx', 'pbba', 'cnxv', 'qlxr', 'arteb', 'jbc', 'wnc', 'xenhg', 'tlc', 'gneq', 'fcnm', 'pevccyr', 'zvqtrg', 'cvff', 'cevpx', 'chffl', 'ubr', 'ubrf', 'gubg', 'anmv', 'anmvf', 'urvy', 'nany', 'nahf', 'frzra', 'ubeal', 'fchax', 'jnax', 'jnaxre', 'xlf', 'wvunq', 'fcrez', 'ahqr', 'ahqrf', 'anxrq', 'pbpnvar', 'urebva', 'zrgu'].map(rot13));

export const NAME_MAX = 18;

function plain(name: string): string {
  return name.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
}
const squeeze = (s: string): string => s.replace(/(.)\1+/g, '$1');

/** Why a coach name cannot be used, or null if it is fine. */
export function nameProblem(name: string): string | null {
  const n = name.trim();
  if (!n) return null; // blank becomes "Coach"
  if (n.length > NAME_MAX) return `Keep it to ${NAME_MAX} letters.`;
  if (!/^[\p{L}][\p{L} .'-]*$/u.test(n)) return 'Letters only, please (spaces, dots, dashes and apostrophes are fine).';
  const p = plain(n);
  const joined = p.replace(/[^a-z]/g, ''), words = p.split(/[^a-z]+/).filter(Boolean);
  const bad = INSIDE.some(w => joined.includes(w) || (squeeze(w).length >= 4 && squeeze(joined).includes(squeeze(w))))
    || words.some(w => WHOLE.has(w) || WHOLE.has(squeeze(w)))
    || WHOLE.has(joined) || WHOLE.has(squeeze(joined));
  return bad ? 'Pick a different name.' : null;
}
