import { useEffect, useState } from 'preact/hooks';
import { touch, useSave } from '../state/store';
import { Btn, Panel, Screen } from './kit';
import { nav } from './router';
import { newsLink } from './newslink';

export function NewsScreen(_p: { params: Record<string, any> }) {
  const save = useSave();
  const [mine, setMine] = useState(false);
  // what was new when the page opened stays marked while you read; the page counts as read once opened
  const [readAt] = useState(() => save.newsRead ?? 0);
  useEffect(() => { touch(s => { s.newsRead = s.newsSerial ?? 0; }); }, []);
  const items = save.news.filter(n => !mine || n.mine).slice(0, 80);
  const groups: { key: string; head: string; items: typeof items }[] = [];
  for (const n of items) {
    const key = `${n.year}:${n.week}`;
    let g = groups[groups.length - 1];
    if (!g || g.key !== key) { g = { key, head: `Season ${n.year}, Week ${n.week}`, items: [] }; groups.push(g); }
    g.items.push(n);
  }
  return (
    <Screen title="News" section="league">
      <div class="row">
        <Btn class={`grow ${!mine ? 'primary' : ''}`} onClick={() => setMine(false)}>All</Btn>
        <Btn class={`grow ${mine ? 'primary' : ''}`} onClick={() => setMine(true)}>My team</Btn>
      </div>
      {groups.length === 0 && <Panel><div class="dim">Nothing to report yet.</div></Panel>}
      {groups.map(g => (
        <Panel title={g.head.toUpperCase()}>
          <div class="list">
            {g.items.map(n => { const l = n.list ? null : newsLink(save, n); return (
              <div class={`item ${l ? 'tap' : ''}`} style={{ alignItems: 'flex-start' }} onClick={l ? () => nav(l.to, l.params) : undefined}>
                <span class={`tag ${n.mine ? 'gold' : ''}`}>{n.kind.toUpperCase()}</span>
                <div class="grow">
                  <div class={n.mine || n.list ? '' : 'dim'}>{(n.n ?? 0) > readAt && <span class="tag gold" style={{ marginRight: '4px' }}>NEW</span>}{n.text}</div>
                  {n.list && <Btn kind="small" class="goat-open" onClick={() => nav('rankings', { list: n.list })}>See the list</Btn>}
                </div>
                {l && <span class="dim">›</span>}
              </div>
            ); })}
          </div>
        </Panel>
      ))}
    </Screen>
  );
}
