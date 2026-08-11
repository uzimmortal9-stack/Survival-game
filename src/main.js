import './style.css';
import { AfterlightEngine } from './engine/AfterlightEngine.js';
import { SurvivalGame } from './game/SurvivalGame.js';

const container = document.getElementById('game');
const loading = document.getElementById('loading-screen');
const loadBar = document.getElementById('load-bar');
const loadLabel = document.getElementById('load-label');
const startButton = document.getElementById('start-btn');
const hud = document.getElementById('hud');

const engine = new AfterlightEngine(container);
const game = new SurvivalGame(engine);

const setProgress = (value, label) => {
  loadBar.style.width = `${Math.round(value * 100)}%`;
  loadLabel.textContent = `${label} // ${String(Math.round(value * 100)).padStart(3, '0')}%`;
};

try {
  await game.init(setProgress);
  startButton.disabled = false;
  startButton.classList.add('ready');
  loadLabel.textContent = 'ASHWOOD COUNTY LOADED // SURVIVOR LINK STABLE';
} catch (error) {
  console.error(error);
  loadLabel.textContent = 'ENGINE FAULT // RELOAD TO TRY AGAIN';
  loadBar.style.background = '#d84c3f';
}

startButton.addEventListener('click', () => {
  if (startButton.disabled) return;
  loading.style.transition = 'opacity .7s';
  loading.style.opacity = '0';
  hud.classList.remove('hidden');
  setTimeout(() => loading.remove(), 750);
  game.start();
}, { once: true });

window.__AFTERLIGHT__ = { engine, game };
