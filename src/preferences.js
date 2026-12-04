import {randomUUID} from 'node:crypto';
import {readFile, rename, unlink, writeFile} from 'node:fs/promises';
import {join} from 'node:path';

export const palettes = {mint: 'Menta', matrix: 'Matrix', violet: 'Viola', azure: 'Azzurro', amber: 'Ambra'};
export const layouts = {auto: 'Adattivo', single: 'Colonna singola'};
export const viewers = {auto: 'Automatico', window: process.platform === 'darwin' ? 'Anteprima rapida' : 'Finestra Windows', ansi: 'Blocchi ANSI'};
export const fontSizes = {9: '9 pt', 10: '10 pt', 11: '11 pt', 12: '12 pt', 14: '14 pt', 16: '16 pt', 18: '18 pt', 20: '20 pt', 24: '24 pt'};
export const outgoingColors = {
  theme: {label: 'Dal tema'},
  green: {label: 'Verde', color: '#78f5a2', backgroundColor: '#11291b'},
  cyan: {label: 'Azzurro', color: '#85e0ff', backgroundColor: '#102631'},
  violet: {label: 'Viola', color: '#d6b7ff', backgroundColor: '#241d36'},
  amber: {label: 'Ambra', color: '#ffd18c', backgroundColor: '#302414'},
  rose: {label: 'Rosa', color: '#ffaec6', backgroundColor: '#321d27'},
};

export const shortcutLabels = {
  compose: 'Scrivi', attach: 'Allega', links: 'Mostra link', original: 'Apri foto originale', refresh: 'Aggiorna', sound: 'Cambia suono',
};

export const maxPinnedChats = 5;

export const defaults = Object.freeze({
  palette: 'mint', outgoingColor: 'theme', layout: 'auto', viewer: 'auto', sound: true, showSeconds: false, fontSize: '12', showLegend: true,
  agentBroChatId: null, pinnedChatIds: Object.freeze([]),
  keys: Object.freeze({compose: 'i', attach: 'a', links: 'l', original: 'o', refresh: 'r', sound: 'n'}),
});

const selectableKey = /^[a-oq-rt-z]$/;
const listed = (options, value) => typeof value === 'string' && Object.hasOwn(options, value);
const validChatId = id => Number.isSafeInteger(id) && id !== 0;

export function resolvePreferences(value) {
  const agentBroChatId = validChatId(value?.agentBroChatId) ? value.agentBroChatId : null;
  const pins = Array.isArray(value?.pinnedChatIds) ? value.pinnedChatIds : [];
  const keys = Object.fromEntries(Object.entries(defaults.keys).map(([action, fallback]) => {
    const key = value?.keys?.[action];
    return [action, typeof key === 'string' && selectableKey.test(key) ? key : fallback];
  }));
  return {
    palette: listed(palettes, value?.palette) ? value.palette : defaults.palette,
    outgoingColor: listed(outgoingColors, value?.outgoingColor) ? value.outgoingColor : defaults.outgoingColor,
    layout: listed(layouts, value?.layout) ? value.layout : defaults.layout,
    viewer: listed(viewers, value?.viewer) ? value.viewer : defaults.viewer,
    sound: typeof value?.sound === 'boolean' ? value.sound : defaults.sound,
    showSeconds: typeof value?.showSeconds === 'boolean' ? value.showSeconds : defaults.showSeconds,
    fontSize: listed(fontSizes, value?.fontSize) ? value.fontSize : defaults.fontSize,
    showLegend: typeof value?.showLegend === 'boolean' ? value.showLegend : defaults.showLegend,
    agentBroChatId,
    pinnedChatIds: [...new Set(pins.filter(id => validChatId(id) && id !== agentBroChatId))].slice(0, maxPinnedChats),
    keys: new Set(Object.values(keys)).size === Object.keys(keys).length ? keys : {...defaults.keys},
  };
}

export function bindShortcut(preferences, action, key) {
  if (!selectableKey.test(key)) throw new Error('Usa una lettera minuscola. La s apre le impostazioni e la p fissa i pannelli.');
  const used = Object.keys(preferences.keys).find(other => other !== action && preferences.keys[other] === key);
  if (used) throw new Error(`La lettera ${key} è già assegnata a ${shortcutLabels[used]}.`);
  return {...preferences, keys: {...preferences.keys, [action]: key}};
}

export async function readPreferences(directory) {
  try {
    return resolvePreferences(JSON.parse(await readFile(join(directory, 'preferences.json'), 'utf8')));
  } catch (error) {
    if (error.code === 'ENOENT' || error instanceof SyntaxError) return resolvePreferences();
    throw error;
  }
}

export async function writePreferences(directory, preferences) {
  const target = join(directory, 'preferences.json');
  const temp = join(directory, `preferences-${randomUUID()}.tmp`);
  try {
    await writeFile(temp, `${JSON.stringify(resolvePreferences(preferences), null, 2)}\n`, {flag: 'wx'});
    await rename(temp, target);
  } finally { await unlink(temp).catch(() => {}); }
}
