// The summer invite: most summers, someone asks your club to come and play. It pops up once at training camp
// with a picture of where, who would go, and what it pays. Play it or let it pass; it does not come back that summer.
import { useEffect, useRef } from 'preact/hooks';
import { CHARITY_PAY, declineInvite, inviteOpen, streetMine } from '../core/org/street';
import type { Player, Save } from '../core/types';
import { TOP, W, drawBall, drawFence, drawHoop, drawPlayer, makeCourt } from '../game/render';
import { touch } from '../state/store';
import { prog } from '../core/org/progress';
import { Btn, Modal } from './kit';
import { nav } from './router';

const ART_H = 132;

/** The Blacktop, with your three on it. */
function BlacktopArt({ players, kit }: { players: Player[]; kit: { primary: string; secondary: string } }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const court = makeCourt('#3a3a44', '#ffd23c', 0, undefined, {}, { floor: 'asphalt' });
    const g = ref.current!.getContext('2d')!;
    g.imageSmoothingEnabled = false;
    g.drawImage(court, 0, 0);
    g.translate(0, TOP);
    drawFence(g);
    drawHoop(g, 0, 0, 0, 0);
    const spots: [number, number, number][] = [[120, 104, 0], [84, 92, 1], [158, 94, -1]];
    players.slice(0, 3).forEach((p, i) => drawPlayer(g, { x: spots[i][0], y: spots[i][1], player: p, jersey: kit.primary, trim: kit.secondary, run: -1, face: spots[i][2], lift: 0, pose: i === 0 ? 'dribble' : 'stand' }));
    drawBall(g, 127, 104, 4);
  }, []);
  return <canvas ref={ref} width={W} height={ART_H} class="invite-art" />;
}

export function SummerInvite({ save }: { save: Save }) {
  const kind = inviteOpen(save);
  // trophies just won are shown first; the invite waits its turn
  if (kind !== 'street' || prog(save).fresh.length) return null;
  const me = save.teams[save.userTeamId];
  const three = streetMine(save);
  return (
    <Modal>
      <div class="invite">
        <div class="fw-kicker">SUMMER INVITE</div>
        <h2>STREETBALL ON THE BLACKTOP</h2>
        <BlacktopArt players={three} kit={me.colors} />
        <div>The locals want a game for charity: {three.map(p => p.name.split(' ').slice(-1)[0]).join(', ')} against their best three, first to 11.</div>
        <div class="good">Win: +{CHARITY_PAY.win.credits} credits, fans +{CHARITY_PAY.win.fans} · Lose: +{CHARITY_PAY.loss.credits}, fans +{CHARITY_PAY.loss.fans}</div>
        <div class="row">
          <Btn kind="primary" class="grow" onClick={() => nav('street', { charity: true })}>Play it</Btn>
          <Btn class="grow" onClick={() => touch(declineInvite)}>Not this year</Btn>
        </div>
      </div>
    </Modal>
  );
}
