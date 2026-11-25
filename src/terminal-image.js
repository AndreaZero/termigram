import sixel from 'sixel';
import {sixelPixels} from './images.js';

const csi = '\x1b[';
const position = (row, col) => `${csi}${row};${col}H`;

function readCapabilities(stdin, stdout) {
  return new Promise(resolve => {
    let response = '';
    let attributes;
    let cell;
    const finish = () => {
      clearTimeout(timer);
      stdin.off('data', read);
      resolve({sixel: attributes?.[1].split(';').includes('4'), cellWidth: Number(cell?.[2]) || 6, cellHeight: Number(cell?.[1]) || 12});
    };
    const read = chunk => {
      response = (response + chunk).slice(-256);
      attributes ??= /\x1b\[\?([\d;]+)c/.exec(response);
      cell ??= /\x1b\[6;(\d+);(\d+)t/.exec(response);
      if (attributes && cell) finish();
    };
    const timer = setTimeout(finish, 280);
    stdin.on('data', read);
    stdout.write(`${csi}c${csi}16t`);
  });
}

export async function terminalImage(input, {stdin, stdout, originalKey = 'o', accent = '#56e6bb'}) {
  if (!stdin.isTTY || !stdout.isTTY || !stdin.setRawMode) return 'unsupported';
  stdin.setRawMode(true);
  let screen = false;
  try {
    const metrics = await readCapabilities(stdin, stdout);
    if (!metrics.sixel) return 'unsupported';
    stdout.write(`${csi}?1049h${csi}?25l${csi}2J${csi}HCarico l’immagine…`);
    screen = true;
    return await new Promise((resolve, reject) => {
      let revision = 0;
      let done = false;
      let resizeTimer;
      const finish = (result, error) => {
        if (done) return;
        done = true;
        clearTimeout(resizeTimer);
        stdout.off('resize', resize);
        stdin.off('data', key);
        if (error) reject(error);
        else resolve(result);
      };
      const key = data => {
        const value = data.toString();
        if (value.toLowerCase() === originalKey) finish('window');
        else if (value === '\x1b' || value === '\x03' || value === '\r' || value === 'q') finish('closed');
      };
      const draw = async () => {
        const frame = ++revision;
        const cols = stdout.columns || 80;
        const rows = stdout.rows || 24;
        const {data, info} = await sixelPixels(input,
          Math.min(1000, Math.max(1, cols - 4) * metrics.cellWidth),
          Math.min(750, Math.max(1, rows - 5) * metrics.cellHeight));
        if (done || frame !== revision) return;
        const col = Math.max(2, Math.floor((cols - info.width / metrics.cellWidth) / 2));
        const image = sixel.image2sixel(data, info.width, info.height);
        const rgb = accent.slice(1).match(/../g).map(component => parseInt(component, 16)).join(';');
        stdout.write(`${csi}2J${position(1, 2)}${csi}1;38;2;${rgb}m❯ termigram${csi}0m  /  foto${position(3, col)}${image}`
          + `${position(Math.max(4, rows - 1), 2)}${originalKey} Originale 100%   Esc Messaggi`);
      };
      const repaint = () => { void draw().catch(error => finish(undefined, error)); };
      const resize = () => { clearTimeout(resizeTimer); resizeTimer = setTimeout(repaint, 70); };
      stdin.on('data', key);
      stdout.on('resize', resize);
      repaint();
    });
  } finally {
    if (screen) stdout.write(`${csi}?1049l${csi}?25h`);
    stdin.pause();
    stdin.setRawMode(false);
  }
}
