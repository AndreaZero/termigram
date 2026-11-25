import {createElement as h, useEffect, useState} from 'react';
import {Box, Text} from 'ink';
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

export function Header({connection, demo}) {
  const theme = useTheme();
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

const shortcuts = {
  chats: [['←→', 'Cartelle'], ['↑↓', 'Chat'], ['↵', 'Apri'], ['s', 'Impost.'], ['refresh', 'Aggiorna'], ['Esc', 'Esci']],
  messages: [['↵', 'Apri'], ['compose', 'Scrivi'], ['Ctrl+V', 'Appunti'], ['attach', 'Allega'], ['s', 'Impost.'], ['Esc', 'Chat']],
  compose: [['↵', 'Invia'], ['Ctrl+V', 'Appunti'], ['Esc', 'Indietro']],
  attach: [['↵', 'Verifica file'], ['Ctrl+V', 'Appunti'], ['Esc', 'Indietro']],
  confirm: [['↵', 'Invia immagine'], ['Esc', 'Indietro']],
  clipboard: [['↵', 'Invia screenshot'], ['original', 'Originale'], ['Esc', 'Annulla']],
  image: [['original', 'Originale'], ['Esc', 'Messaggi']],
  detail: [['↑↓', 'Scorri'], ['Esc', 'Messaggi']],
  links: [['↑↓', 'Seleziona'], ['↵', 'Apri nel browser'], ['Ctrl+clic', 'Apri link'], ['Esc', 'Indietro']],
};

export function Footer({mode, more, cols, preferences, hasLinks, demo}) {
  const theme = useTheme();
  const keys = [...shortcuts[mode]];
  if (mode === 'chats' && more) keys.splice(4, 0, ['+', 'Altre']);
  if (mode === 'chats' && cols < 60) keys.splice(keys.findIndex(([key]) => key === 'refresh'), 1);
  if (mode === 'messages' && hasLinks) keys.splice(1, 0, ['links', 'Link']);
  if (mode === 'detail' && hasLinks) keys.splice(1, 0, ['links', 'Link'], ['Ctrl+clic', 'Apri']);
  if (mode === 'chats' || mode === 'messages') {
    keys.push(['sound', preferences.sound ? 'Silenzia' : 'Attiva suono']);
    if (demo) keys.push(['N', 'Simula']);
  }
  return h(Box, {paddingX: 1}, h(Text, {wrap: 'truncate-end'},
    ...keys.map(([key, label], index) => h(Text, {key},
      index ? '   ' : '', h(Text, {color: theme.secondary, bold: true}, preferences.keys[key] ?? key), h(Text, {color: theme.muted}, ` ${label}`)))));
}
