import {createElement as h, useEffect, useState} from 'react';
import {Box, Text} from 'ink';
import {theme} from './theme.js';

export function Spinner({label}) {
  const [frame, setFrame] = useState(0);
  useEffect(() => {
    const timer = setInterval(() => setFrame(value => (value + 1) % theme.motion.length), 105);
    return () => clearInterval(timer);
  }, []);
  return h(Text, {wrap: 'truncate-end'},
    h(Text, {color: theme.accent}, theme.motion[frame]), h(Text, {color: theme.muted}, ` ${label}`));
}

export function Header({connection, demo}) {
  const ready = connection === 'connectionStateReady';
  const offline = connection === 'connectionStateWaitingForNetwork';
  const status = ready ? 'Connesso' : offline ? 'Offline' : 'Connessione';
  return h(Box, {justifyContent: 'space-between', paddingX: 1},
    h(Text, {bold: true, color: theme.accent}, '❯ termigram'),
    demo ? h(Text, {color: theme.secondary}, '◈ Demo locale')
      : ready || offline ? h(Text, {color: ready ? theme.accent : theme.warning}, `● ${status}`)
        : h(Spinner, {label: status}));
}

export function FolderBar({folders, activeIndex, cols}) {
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

const shortcuts = {
  chats: [['←→', 'Cartelle'], ['↑↓', 'Chat'], ['↵', 'Apri'], ['r', 'Aggiorna'], ['Esc', 'Esci']],
  messages: [['↵', 'Apri'], ['i', 'Scrivi'], ['Ctrl+V', 'Appunti'], ['a', 'Allega'], ['Esc', 'Chat']],
  compose: [['↵', 'Invia'], ['Ctrl+V', 'Appunti'], ['Esc', 'Indietro']],
  attach: [['↵', 'Verifica file'], ['Ctrl+V', 'Appunti'], ['Esc', 'Indietro']],
  confirm: [['↵', 'Invia immagine'], ['Esc', 'Indietro']],
  clipboard: [['↵', 'Invia screenshot'], ['o', 'Originale'], ['Esc', 'Annulla']],
  image: [['o', 'Originale'], ['Esc', 'Messaggi']],
  detail: [['↑↓', 'Scorri'], ['Esc', 'Messaggi']],
};

export function Footer({mode, more, cols}) {
  const keys = [...shortcuts[mode]];
  if (mode === 'chats' && more) keys.splice(3, 0, ['+', 'Altre']);
  if (cols < 42 && mode === 'chats') keys.splice(-2, 1);
  return h(Box, {paddingX: 1}, h(Text, {wrap: 'truncate-end'},
    ...keys.map(([key, label], index) => h(Text, {key},
      index ? '   ' : '', h(Text, {color: theme.secondary, bold: true}, key), h(Text, {color: theme.muted}, ` ${label}`)))));
}
