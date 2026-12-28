import './styles.css';
import { Game } from './game/Game';
import { setupStage } from './ui/stage';

setupStage();

const fail = (message: string) => { document.body.dataset.mode = 'error'; document.getElementById('error')!.textContent = message; };
const canvas = document.getElementById('view') as HTMLCanvasElement;

if (!document.createElement('canvas').getContext('webgl2')) fail('Game ini membutuhkan WebGL2. Aktifkan akselerasi hardware atau gunakan Chrome, Edge, atau Firefox versi terbaru.');
else {
  try {
    const game = new Game(canvas);
    if (new URLSearchParams(location.search).has('debug')) Object.assign(window, { __jade: game });
    game.load().catch((e: unknown) => { console.error(e); fail(`Gagal memuat dunia: ${e instanceof Error ? e.message : String(e)}`); });
  } catch (e) { console.error(e); fail(`Renderer gagal dibuat: ${e instanceof Error ? e.message : String(e)}`); }
}
