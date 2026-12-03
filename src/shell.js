import {createElement as h} from 'react';
import {Box, Text, useAnimation} from 'ink';
import stringWidth from 'string-width';
import {useTheme} from './theme.js';

export function Spinner({label}) {
  const theme = useTheme();
  const {frame} = useAnimation({interval: 105});
  return h(Text, {wrap: 'truncate-end'},
    h(Text, {color: theme.accent}, theme.motion[frame % theme.motion.length]), h(Text, {color: theme.muted}, ` ${label}`));
}

export function FolderBar({folders, activeIndex, cols}) {
  const theme = useTheme();
  const widths = folders.map(folder => Math.min(cols - 6, 24, stringWidth(folder.title) + 3));
  let first = activeIndex;
  let last = activeIndex;
  let remaining = cols - 6 - widths[activeIndex];
  while (remaining > 0) {
    const before = widths[first - 1] + 1;
    const after = widths[last + 1] + 1;
    if (before <= remaining) { first--; remaining -= before; }
    else if (after <= remaining) { last++; remaining -= after; }
    else break;
  }
  return h(Box, {paddingX: 1, height: 1, backgroundColor: theme.ribbon},
    h(Text, {color: theme.muted}, first ? '‹ ' : '  '),
    ...folders.slice(first, last + 1).map((folder, index) => {
      const active = index + first === activeIndex;
      const color = theme.folderColors[folder.colorId] ?? theme.secondary;
      return h(Box, {key: folder.id, width: widths[index + first], flexShrink: 0, marginLeft: index ? 1 : 0,
        backgroundColor: active ? theme.activeFolder : undefined},
      h(Text, {color: active ? theme.accent : color, bold: active, wrap: 'truncate-end'},
        `${active ? '▸ ' : '  '}${folder.title} `));
    }),
    h(Text, {color: theme.muted}, last < folders.length - 1 ? ' ›' : '  '));
}

export function StatusBar({cols, connection, demo}) {
  const theme = useTheme();
  const wide = cols >= 30;
  const ready = connection === 'connectionStateReady';
  const offline = connection === 'connectionStateWaitingForNetwork';
  return h(Box, {flexDirection: 'column', alignItems: 'center', height: 2},
    h(Text, {color: theme.muted}, wide ? '[-= ' : '[ ',
      h(Text, {color: theme.accent, bold: true}, wide ? 'T E R M I G R A M' : 'TERMIGRAM'), wide ? ' =-]' : ' ]'),
    demo ? h(Text, {color: theme.secondary}, '◈ Demo locale')
      : ready || offline ? h(Text, {color: ready ? theme.accent : theme.warning}, ready ? '● Connesso' : '○ Offline')
        : h(Spinner, {label: connection === 'connectionStateUpdating' ? 'Sincronizzo…' : 'Connessione…'}));
}

const shortcuts = {
  chats: [['←→', 'Cartelle'], ['↑↓', 'Chat'], ['↵', 'Apri'], ['s', 'Impost.'], ['refresh', 'Aggiorna'], ['Esc', 'Esci']],
  messages: [['↵', 'Apri'], ['↑↓', 'Messaggio'], ['compose', 'Scrivi'], ['Ctrl+E', 'Emoji'], ['Ctrl+V', 'Appunti'], ['attach', 'Allega'], ['s', 'Impost.'], ['Pg↑↓', 'Scorri']],
  compose: [['↵', 'Invia'], ['Ctrl+E', 'Emoji'], ['Ctrl+V', 'Appunti'], ['⌫', 'Indietro']],
  emoji: [['↑↓←→', 'Scegli'], ['↵', 'Aggiungi'], ['Esc', 'Chiudi']],
  attach: [['↵', 'Verifica file'], ['Ctrl+V', 'Appunti'], ['⌫', 'Indietro']],
  confirm: [['↵', 'Invia immagine'], ['⌫', 'Indietro']],
  clipboard: [['↵', 'Invia screenshot'], ['original', 'Originale'], ['⌫', 'Annulla']],
  image: [['original', 'Originale'], ['⌫', 'Messaggi']],
  detail: [['↑↓', 'Scorri'], ['⌫', 'Messaggi']],
  links: [['↑↓', 'Seleziona'], ['↵', 'Apri nel browser'], ['⌫', 'Indietro']],
};

export function footerRows({mode, more, cols, rows, preferences, hasLinks, demo, audioAction, stickerPreview}) {
  if (rows <= 11 && cols < 40 && mode === 'chats') return [[
    {action: 'tabs', key: 'Tab', label: 'Cartelle'}, {action: 'open', key: '↵', label: ''}, {action: 'exit', key: 'Esc', label: ''},
  ]];
  const keys = mode === 'emoji' && cols < 38 ? [['↑↓←→', ''], ['↵', 'OK'], ['Esc', '']] : [...shortcuts[mode]];
  if (mode === 'messages') keys.splice(3, 0, ['Esc', 'Indietro']);
  if (mode === 'messages' && audioAction) keys[0] = ['↵', audioAction];
  if (mode === 'image' && stickerPreview) keys[0] = ['original', 'Finestra'];
  if (mode === 'chats' && more) keys.splice(4, 0, ['+', 'Altre']);
  if (mode === 'messages' && hasLinks) keys.splice(1, 0, ['links', 'Link']);
  if (mode === 'detail' && hasLinks) {
    keys.splice(1, 0, ['links', 'Link']);
    if (process.platform === 'win32') keys.splice(2, 0, ['Ctrl+clic', 'Apri']);
  }
  if (mode === 'links' && process.platform === 'win32') keys.splice(2, 0, ['Ctrl+clic', 'Apri link']);
  if (mode === 'chats' || mode === 'messages') {
    keys.push(['sound', preferences.sound ? 'Silenzia' : 'Attiva suono']);
    if (demo) keys.push(['N', 'Simula']);
  }
  const result = [[]];
  let used = 0;
  const maxRows = Math.max(0, Math.min(2, rows - 9));
  if (!maxRows) return [];
  for (const [action, label] of keys) {
    const key = preferences.keys[action] ?? action;
    const length = stringWidth(label ? `${key} ${label}` : key);
    if (used && used + 3 + length > cols - 2) {
      if (result.length === maxRows) break;
      result.push([]);
      used = 0;
    }
    result.at(-1).push({action, label, key});
    used += length + (used ? 3 : 0);
  }
  return result;
}

export function Footer({lines}) {
  const theme = useTheme();
  return h(Box, {paddingX: 1, flexDirection: 'column'},
    ...lines.map((items, row) => h(Text, {key: row, wrap: 'truncate-end'},
      ...items.map(({action, label, key}, index) => h(Text, {key: action},
        index ? '   ' : '', h(Text, {color: theme.secondary, bold: true}, key), label && h(Text, {color: theme.muted}, ` ${label}`))))));
}
