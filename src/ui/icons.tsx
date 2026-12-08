// Pixel icons for the team page and the credits, drawn from 12x12 grids in the game's own palette.
// '.' is clear, 'p' is the club's colour; the rest are fixed: k ink, w white, y gold, o orange, r red,
// b blue, g green, d grey, n wood.

export const ICONS = {
  roster: [
    '..kkk..kkk..',
    '.kpppkkpppk.',
    'kppppkkppppk',
    'kppppppppppk',
    '.kppppppppk.',
    '.kppppwpppk.',
    '.kpppwwpppk.',
    '.kppppwpppk.',
    '.kppppwpppk.',
    '.kpppwwwppk.',
    '.kppppppppk.',
    '..kkkkkkkk..'
  ],
  lineup: [
    '....kkkk....',
    '..kkddddkk..',
    '.knnddddnnk.',
    '.knwwwwwwnk.',
    '.knwbwwrwnk.',
    '.knwwwrwwnk.',
    '.knwwwwrwnk.',
    '.knwbwwwwnk.',
    '.knwwwbwwnk.',
    '.knwwwwwwnk.',
    '.knnnnnnnnk.',
    '..kkkkkkkk..'
  ],
  practice: [
    '....k.kk....',
    '...kokook...',
    '..kookoyok..',
    '.kkookooykk.',
    'kookokookook',
    '.kkkkkkkkkk.',
    'kookokookook',
    'kokookoookok',
    '.kkookoookk.',
    '.koookooook.',
    '..kkokookk..',
    '....k.kk....'
  ],
  club: [
    '......kkk...',
    '.....kdrrk..',
    '...kkkdrk...',
    '..kppppppk..',
    '.kppppppppk.',
    'kddddddddddk',
    'kddyddddyddk',
    'kddddnnddddk',
    'kddydnndyddk',
    'kddddnnddddk',
    'kddddnnddddk',
    '.kkkkkkkkkk.'
  ],
  trades: [
    '............',
    '........k...',
    '..kkkkkkgkk.',
    '.kgggggggggk',
    '.kgggggggggk',
    '..kkkkkkgkk.',
    '.kkykkkkkk..',
    'kyyyyyyyyyk.',
    'kyyyyyyyyyk.',
    '.kkykkkkkk..',
    '...k........',
    '............'
  ],
  scouting: [
    '...kkkk.....',
    '..kddddk....',
    '.kddbbddk...',
    'kddwwbbddk..',
    'kdbwbbbbdk..',
    'kdbbbbbbdk..',
    'kddbbbbddk..',
    '.kddbbdnnk..',
    '..kddddnnnk.',
    '...kkkkknnnk',
    '........knnk',
    '.........kk.'
  ],
  league: [
    '...kkkkkk...',
    '..kyyyyyyk..',
    '.kyywyyyyyk.',
    'kykywyyyykyk',
    '.kyyyyyyyyk.',
    '..kyyyyyyk..',
    '...kyyyyk...',
    '....kyyk....',
    '...kkyykk...',
    '..knnnnnnk..',
    '..knnnnnnk..',
    '...kkkkkk...'
  ],
  coin: [
    '.....kk.....',
    '...kkyykk...',
    '..kyyyyyyk..',
    '.kyywooyyyk.',
    '.kywyooyyyk.',
    'kyyyyooyyyyk',
    'kyyyyooyyyyk',
    '.kyyyooyyyk.',
    '.kyyyooyyyk.',
    '..kyyyyyyk..',
    '...kkyykk...',
    '.....kk.....'
  ],
  street: [
    'kwwwwwwwwwwk',
    'kwwwwwwwwwwk',
    'kwwwdwwdwwwk',
    'kwwwdwwdwwwk',
    'kwwwddddwwwk',
    '.kkooooookk.',
    '...kwkwkw...',
    '...w.w.w....',
    '....w.w.....',
    '.....wkw....',
    '....kook....',
    '....kook....'
  ],
} as const;
export type IconName = keyof typeof ICONS;

const PAL: Record<string, string> = { k: '#0e0c18', w: '#f4f4f4', y: '#ffd23c', o: '#ff8a3c', r: '#e04a4a', b: '#4dc3ff', g: '#5ee07a', d: '#9a97b4', n: '#b97f47' };
const cache = new Map<string, string>();
/** The icon as an image URL, made once per icon and club colour. */
export function iconUrl(name: IconName, team = '#c03030'): string {
  const key = `${name}:${team}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const c = document.createElement('canvas');
  c.width = 12; c.height = 12;
  const g = c.getContext('2d')!;
  ICONS[name].forEach((row, y) => [...row].forEach((ch, x) => {
    if (ch === '.') return;
    g.fillStyle = ch === 'p' ? team : PAL[ch];
    g.fillRect(x, y, 1, 1);
  }));
  const url = c.toDataURL();
  cache.set(key, url);
  return url;
}

/** A pixel icon at a crisp whole-pixel size. */
export function PixelIcon({ name, team, size = 30, class: cls }: { name: IconName; team?: string; size?: number; class?: string }) {
  return <img class={`pxi ${cls ?? ''}`} src={iconUrl(name, team)} width={size} height={size} alt="" draggable={false} />;
}
