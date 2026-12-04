import {createElement as h, useRef, useState} from 'react';
import {Box, Text, useInput} from 'ink';
import {bindShortcut, defaults, fontSizes, layouts, outgoingColors, palettes, shortcutLabels, viewers} from './preferences.js';
import {outgoingStyle, themeFor} from './theme.js';

const choices = [
  {id: 'palette', label: 'Palette', options: palettes},
  {id: 'layout', label: 'Layout', options: layouts},
  {id: 'viewer', label: 'Visualizzatore', options: viewers},
  {id: 'sound', label: 'Suoni', toggle: true},
  {id: 'showSeconds', label: 'Mostra secondi', toggle: true},
  {id: 'showLegend', label: 'Legenda tasti', toggle: true},
  {id: 'outgoingColor', label: 'Colore inviati', options: Object.fromEntries(Object.entries(outgoingColors).map(([id, style]) => [id, style.label]))},
];
if (process.platform === 'win32') choices.splice(5, 0, {
  id: 'fontSize', label: 'Font Terminal', options: fontSizes, hint: 'Applica con termigram --terminal',
});
const shortcuts = Object.entries(shortcutLabels).map(([id, label]) => ({id, label, shortcut: true}));
const entries = [...choices, ...shortcuts, {id: 'reset', label: 'Ripristina predefiniti'}, {id: 'save', label: 'Salva impostazioni'}];

export function SettingsView({preferences, rows, cols, save, close}) {
  const [draft, setDraft] = useState(preferences);
  const [cursor, setCursor] = useState(0);
  const [binding, setBinding] = useState(false);
  const [notice, setNotice] = useState('');
  const saving = useRef(false);
  const theme = themeFor(draft.palette);
  const outgoing = outgoingStyle(theme, draft.outgoingColor);
  const entry = entries[cursor];
  const page = Math.max(1, rows - 7);
  const start = Math.max(0, cursor - page + 1);

  async function commit() {
    if (saving.current) return;
    saving.current = true;
    setNotice('Salvataggio…');
    try {
      await save(draft);
      close();
    } catch {
      setNotice('Salvataggio non riuscito. Premi Invio su Salva impostazioni per riprovare.');
    } finally { saving.current = false; }
  }

  useInput((input, key) => {
    if (saving.current) return;
    if (key.backspace || key.escape) {
      if (binding) { setBinding(false); setNotice(''); }
      else close();
      return;
    }
    if (binding) {
      if (!input || key.ctrl || key.meta) return;
      try {
        setDraft(bindShortcut(draft, entry.id, input));
        setBinding(false);
        setNotice('');
      } catch (error) { setNotice(error.message); }
      return;
    }
    if (key.ctrl && input === 's') { void commit(); return; }
    if (key.upArrow || key.downArrow) {
      setNotice('');
      setCursor(value => Math.max(0, Math.min(entries.length - 1, value + (key.upArrow ? -1 : 1))));
      return;
    }
    if (!(key.return || key.leftArrow || key.rightArrow)) return;
    if (entry.options) {
      const keys = Object.keys(entry.options);
      const index = keys.indexOf(draft[entry.id]);
      const value = keys[(index + (key.leftArrow ? -1 : 1) + keys.length) % keys.length];
      setDraft({...draft, [entry.id]: value});
    } else if (entry.toggle) setDraft({...draft, [entry.id]: !draft[entry.id]});
    else if (key.return && entry.shortcut) setBinding(true);
    else if (key.return && entry.id === 'reset') setDraft({...defaults, pinnedChatIds: draft.pinnedChatIds});
    else if (key.return && entry.id === 'save') void commit();
  });

  return h(Box, {flexDirection: 'column', width: Math.min(78, cols), backgroundColor: theme.background},
    h(Box, {paddingX: 1}, h(Text, {color: theme.accent, bold: true, wrap: 'truncate-end'},
      cols < 30 ? '❯ Impostazioni' : '❯ termigram / impostazioni')),
    h(Box, {borderStyle: 'round', borderColor: theme.accent, paddingX: 1, flexDirection: 'column'},
      entries.slice(start, start + page).map((item, index) => {
        const active = index + start === cursor;
        const value = item.options ? item.options[draft[item.id]] : item.shortcut ? draft.keys[item.id]
          : item.toggle ? draft[item.id] ? 'Attivo' : 'Disattivato' : '';
        const colorChoice = item.id === 'outgoingColor';
        return h(Box, {key: item.shortcut ? `key-${item.id}` : item.id, backgroundColor: active ? theme.selection : undefined},
          h(Box, {width: '55%'}, h(Text, {wrap: 'truncate-end', color: active ? theme.accent : theme.text, bold: active}, `${active ? '›' : ' '} ${item.label}`)),
          h(Box, {width: '45%'}, h(Text, {wrap: 'truncate-end', color: colorChoice ? outgoing.color : theme.secondary,
            backgroundColor: colorChoice ? outgoing.backgroundColor : undefined},
          active && binding ? 'Premi un tasto…' : colorChoice ? `→ ${value ?? outgoingColors.theme.label}` : value)));
      })),
    h(Box, {paddingX: 1}, h(Text, {color: notice ? theme.warning : theme.muted, wrap: 'truncate-end'},
      notice || (binding ? 'Una lettera minuscola' : '↑↓ Seleziona   ←→ Cambia   ↵ Modifica   Ctrl+S Salva'))),
    h(Box, {paddingX: 1}, h(Text, {color: theme.muted, wrap: 'truncate-end'}, '⌫ / Esc Indietro')),
    entry.hint && h(Box, {paddingX: 1}, h(Text, {color: theme.secondary, wrap: 'truncate-end'}, entry.hint)));
}
