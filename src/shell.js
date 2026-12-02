import {createElement as h, useEffect, useState} from 'react';
import {Box, Text} from 'ink';
import stringWidth from 'string-width';
import {useTheme} from './theme.js';

export function Spinner({label}) {
  const theme = useTheme();
  const [frame, setFrame] = useState(0);
  useEffect(() => {
    const timer = setInterval(() => setFrame(value => (value + 1) % theme.motion.length), 105);
    return () => clearInterval(timer);
  }, []);
  return h(Text, {wrap: 'truncate-end'},
    h(Text, {color: theme.accent}, theme.motion[frame]), h(Text, {color: theme.muted}, ` ${label}`));
}

export function Header({connection, demo, cols}) {
  const theme = useTheme();
  const ready = connection === 'connectionStateReady';
  const offline = connection === 'connectionStateWaitingForNetwork';
  const compact = cols < 35;
  const status = ready ? compact ? 'Online' : 'Connesso' : offline ? 'Offline' : compact ? 'Rete' : 'Connessione';
  return h(Box, {justifyContent: 'space-between', paddingX: 1},
    h(Text, {bold: true, color: theme.accent, wrap: 'truncate-end'}, '❯ termigram'),
    demo ? h(Text, {color: theme.secondary, wrap: 'truncate-end'}, compact ? '◈ Demo' : '◈ Demo locale')
      : ready || offline ? h(Text, {color: ready ? theme.accent : theme.warning, wrap: 'truncate-end'}, `● ${status}`)
        : h(Spinner, {label: status}));
}

export function FolderBar({folders, activeIndex, cols}) {
  const theme = useTheme();
  const slots = Math.min(folders.length, Math.max(1, Math.floor((cols - 6) / 16)));
  const width = Math.min(18, Math.floor((cols - 6) / slots));
  const start = Math.min(Math.max(0, activeIndex - Math.floor(slots / 2)), folders.length - slots);
  return h(Box, {paddingX: 1},
    h(Text, {color: theme.muted}, start ? '‹ ' : '  '),
    ...folders.slice(start, start + slots).map((folder, index) => {
      const active = index + start === activeIndex;
      const color = theme.folderColors[folder.colorId] ?? theme.secondary;
      return h(Box, {key: folder.id, width: width - 1, flexShrink: 0, marginRight: 1},
        h(Text, {color: active ? theme.accent : color, bold: active, backgroundColor: active ? theme.activeFolder : undefined, wrap: 'truncate-end'},
          `${active ? ' ▸ ' : '   '}${folder.title} `));
    }),
    h(Text, {color: theme.muted}, start + slots < folders.length ? '›' : ' '));
}

export function StatusBar({cols, children}) {
  const theme = useTheme();
  const wide = cols >= 34;
  return h(Box, {justifyContent: children ? 'space-between' : 'center', paddingX: 1},
    (!children || cols >= 58) && h(Box, {flexShrink: 0, marginRight: children ? 2 : 0},
      h(Text, {color: theme.muted}, wide ? '[-= ' : '[ ',
        h(Text, {color: theme.accent, bold: true}, wide ? 'T E R M I G R A M' : 'TERMIGRAM'), wide ? ' =-]' : ' ]')),
    children && h(Box, {flexShrink: 1}, children));
}

const shortcuts = {
  chats: [['←→', 'Cartelle'], ['↑↓', 'Chat'], ['↵', 'Apri'], ['s', 'Impost.'], ['refresh', 'Aggiorna'], ['Esc', 'Esci']],
  messages: [['↵', 'Apri'], ['compose', 'Scrivi'], ['Ctrl+E', 'Emoji'], ['Ctrl+V', 'Appunti'], ['attach', 'Allega'], ['s', 'Impost.'], ['⌫', 'Chat'], ['Pg↑↓', 'Scorri']],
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
  if (mode !== 'chats' && mode !== 'emoji') keys.push(['Esc', 'Esci']);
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
  const maxRows = Math.max(1, Math.min(4, rows - 9));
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
