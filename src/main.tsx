import { render } from 'preact';
import '@fontsource/press-start-2p';
import '@fontsource/vt323';
import './style.css';
import { initPwa } from './state/pwa';
import { boot } from './state/store';
import { checkOldSite } from './state/moved';
import { syncBoard } from './state/board';
import { initSupport } from './state/support';
import { getSave, hasSave } from './state/store';
import { App } from './ui/App';

const root = document.getElementById('app')!;
try { if (localStorage.getItem('retro-hoops-text') === 'large') document.documentElement.dataset.text = 'large'; } catch { /* default size */ }
if (import.meta.env.DEV && location.search.includes('arcade')) {
  void import('./dev/arcadeTest').then(m => m.runArcadeTest(root));
} else {
  initPwa();
  initSupport();
  void boot().then(has => {
    if (checkOldSite(has)) return;
    render(<App />, root);
    // the leaderboard, when online: never in the way of starting the game
    setTimeout(() => void syncBoard(hasSave() ? getSave() : null), 300);
  }, () => render(<App />, root));
}
