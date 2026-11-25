import {createElement as h, useRef, useState} from 'react';
import {Box, Text, useInput} from 'ink';
import {bindShortcut, defaults, layouts, palettes, shortcutLabels, viewers} from './preferences.js';
import {themeFor} from './theme.js';

const choices = [
  {id: 'palette', label: 'Palette', options: palettes},
  {id: 'layout', label: 'Layout', options: layouts},
  {id: 'viewer', label: 'Visualizzatore', options: viewers},
  {id: 'sound', label: 'Suono notifiche'},
];
const shortcuts = Object.entries(shortcutLabels).map(([id, label]) => ({id, label, shortcut: true}));
const entries = [...choices, ...shortcuts, {id: 'reset', label: 'Ripristina predefiniti'}, {id: 'save', label: 'Salva impostazioni'}];

export function SettingsView({preferences, rows, cols, save, close}) {
  const [draft, setDraft] = useState(preferences);
  const [cursor, setCursor] = useState(0);
  const [binding, setBinding] = useState(false);
  const [notice, setNotice] = useState('');
  const saving = useRef(false);
  const theme = themeFor(draft.palette);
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
    if (key.escape) {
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
    } else if (entry.id === 'sound') setDraft({...draft, sound: !draft.sound});
    else if (key.return && entry.shortcut) setBinding(true);
    else if (key.return && entry.id === 'reset') setDraft(defaults);
    else if (key.return && entry.id === 'save') void commit();
  });

  return h(Box, {flexDirection: 'column', width: Math.min(78, cols)},
    h(Box, {paddingX: 1}, h(Text, {color: theme.accent, bold: true}, '❯ termigram / impostazioni')),
    h(Box, {borderStyle: 'round', borderColor: theme.accent, paddingX: 1, flexDirection: 'column'},
      entries.slice(start, start + page).map((item, index) => {
        const active = index + start === cursor;
        const value = item.options ? item.options[draft[item.id]] : item.shortcut ? draft.keys[item.id]
          : item.id === 'sound' ? draft.sound ? 'Attivo' : 'Silenzioso' : '';
        return h(Box, {key: item.shortcut ? `key-${item.id}` : item.id, backgroundColor: active ? theme.selection : undefined},
          h(Box, {width: '55%'}, h(Text, {wrap: 'truncate-end', color: active ? theme.accent : theme.text, bold: active}, `${active ? '›' : ' '} ${item.label}`)),
          h(Box, {width: '45%'}, h(Text, {wrap: 'truncate-end', color: theme.secondary}, active && binding ? 'Premi un tasto…' : value)));
      })),
    h(Box, {paddingX: 1}, h(Text, {color: notice ? theme.warning : theme.muted, wrap: 'truncate-end'},
      notice || (binding ? 'Una lettera minuscola   Esc Annulla' : '↑↓ Seleziona   ←→ Cambia   ↵ Modifica   Ctrl+S Salva   Esc Annulla'))));
}
