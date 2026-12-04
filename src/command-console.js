import {createElement as h} from 'react';
import {Box, Text} from 'ink';
import stringWidth from 'string-width';
import {wrapMessageText} from './chat-display.js';
import {safeText} from './links.js';
import {useTheme} from './theme.js';

const commands = [
  ['inbox', 'inbox [tutte]', 'Chat non lette o tutte le chat, archivio incluso.'],
  ['leggi', 'leggi [cartella|tutti]', 'Segna come letta la chat, la cartella o tutte le cartelle.'],
  ['cartella', 'cartella [nome]', 'Scegli una cartella Telegram.'],
  ['archivio', 'archivio', 'Vai all’archivio.'],
  ['chat', 'chat <nome>', 'Cerca e apri una chat già conosciuta.'],
  ['bro', 'bro [qui|auto]', 'Apri Agent Bro, assegna la chat corrente o torna al rilevamento automatico.'],
  ['ultimo', 'ultimo', 'Vai al messaggio più recente.'],
  ['aggiorna', 'aggiorna', 'Ricarica la vista corrente.'],
  ['impostazioni', 'impostazioni', 'Apri le impostazioni.'],
  ['help', 'help', 'Apri questa legenda.'],
  ['q', 'q', 'Esci da Termigram.'],
];
const aliases = {h: 'help', aiuto: 'help', nonletti: 'inbox', ai: 'bro', refresh: 'aggiorna', esci: 'q'};
const argumentsByCommand = {inbox: ['tutte'], leggi: ['chat', 'cartella', 'tutti'], bro: ['qui', 'auto']};
const graphemes = new Intl.Segmenter('it', {granularity: 'grapheme'});
const commandLimit = 200;

export function parseCommand(value) {
  const [word = '', ...rest] = value.trim().replace(/^:/u, '').trim().split(/\s+/u);
  const verb = word.toLowerCase();
  if (!verb) return;
  if (verb === 'readall' && !rest.length) return {name: 'leggi', argument: 'tutti'};
  const name = Object.hasOwn(aliases, verb) ? aliases[verb] : verb;
  const definition = commands.find(([command]) => command === name);
  if (!definition) throw new Error('Comando sconosciuto. Usa :help.');
  const argument = rest.join(' ');
  const option = argument.toLowerCase();
  if (name === 'cartella' || name === 'chat' && argument) return {name, argument};
  if ((argumentsByCommand[name]?.includes(option)) || !argument && name !== 'chat') return {name, argument: option};
  throw new Error(`Usa :${definition[1]}`);
}

export function completeCommand(value, folders) {
  const match = /^(\S+)\s+(.*)$/u.exec(value);
  if (!match) {
    const matches = commands.map(([key]) => key).filter(key => key.startsWith(value.toLowerCase()));
    return matches.length === 1 ? `${matches[0]} ` : value;
  }
  const [, verb, prefix] = match;
  const options = verb === 'cartella' ? folders.map(folder => safeText(folder.title)) : argumentsByCommand[verb] ?? [];
  const matches = options.filter(option => option.toLowerCase().startsWith(prefix.toLowerCase()));
  return matches.length === 1 ? `${verb} ${matches[0]}` : value;
}

export function editCommand({value, cursor}, input, key) {
  const start = graphemes.segment(value).containing(cursor - 1)?.index ?? 0;
  const right = graphemes.segment(value).containing(cursor);
  const end = right ? right.index + right.segment.length : value.length;
  if (key.leftArrow) return {value, cursor: start};
  if (key.rightArrow) return {value, cursor: end};
  if (key.home || key.ctrl && input === 'a') return {value, cursor: 0};
  if (key.end || key.ctrl && input === 'e') return {value, cursor: value.length};
  if (key.ctrl && input === 'u') return {value: value.slice(cursor), cursor: 0};
  if (key.backspace) return {value: value.slice(0, start) + value.slice(cursor), cursor: start};
  if (key.delete) return {value: value.slice(0, cursor) + value.slice(end), cursor};
  if (key.ctrl || key.meta || !input) return {value, cursor};
  const printable = safeText(input);
  const room = commandLimit - value.length;
  const addition = printable.length <= room ? printable : printable.slice(0, graphemes.segment(printable).containing(room)?.index ?? 0);
  return {value: value.slice(0, cursor) + addition + value.slice(cursor), cursor: cursor + addition.length};
}

export function legendRows(width, preferences) {
  const {keys} = preferences;
  const entries = [
    [':', 'Apri la console. Tab completa, ↑↓ richiama i comandi, Esc chiude.'],
    ['p', 'Fissa o rimuovi il pannello della chat. Fino a 5 oltre ad Agent Bro.'],
    ['Ctrl+B', 'Passa dalla vista principale ad Agent Bro, ai pannelli fissati e poi di nuovo alla vista principale.'],
    ['▣ / 📌', 'Pannello di Termigram / chat fissata su Telegram. Il numero indica i messaggi non letti.'],
    ['←→ / Tab · ↑↓', 'Cambia cartella o spostati fra chat e messaggi.'],
    ['↵ · Spazio', 'Apri un elemento. Su un audio, ascolta o ferma.'],
    [`${keys.compose} · ${keys.attach} · Ctrl+E`, 'Scrivi, allega un’immagine o scegli un’emoji.'],
    [`${keys.links} · ${keys.original} · Ctrl+V`, 'Link, immagine originale, appunti.'],
    [`${keys.refresh} · ${keys.sound} · s`, 'Aggiorna, cambia il suono, apri le impostazioni.'],
    ['Esc / ⌫', 'Torna indietro. Esc nella lista chiude Termigram.'],
    ...commands.map(([, usage, description]) => [`:${usage}`, description]),
  ];
  return entries.flatMap(([label, description]) => {
    const layoutWide = width >= 60;
    const indent = layoutWide ? 28 : 2;
    const lines = wrapMessageText(description, width - indent).map(({text}) => text);
    return [
      {label, text: layoutWide ? lines.shift() : '', indent},
      ...lines.map(text => ({text, indent})),
    ];
  });
}

export function CommandHelp({lines, offset, page}) {
  const theme = useTheme();
  return lines.slice(offset, offset + page).map(({label, text, indent}, index) => h(Box, {key: index},
    h(Box, {width: text ? indent : undefined, flexShrink: 0}, h(Text, {color: theme.accent, bold: true, wrap: 'truncate-end'}, label ?? '')),
    text && h(Text, {color: theme.text, wrap: 'truncate-end'}, text)));
}

function promptWindow(value, cursor, width) {
  const characters = Array.from(graphemes.segment(value), item => item.segment);
  let index = 0;
  let offset = 0;
  while (offset < cursor && index < characters.length) offset += characters[index++].length;
  const current = characters[index] ?? ' ';
  let remaining = width - stringWidth(current);
  let start = index;
  while (start > 0 && stringWidth(characters[start - 1]) <= remaining) remaining -= stringWidth(characters[--start]);
  let end = index + 1;
  while (end < characters.length && stringWidth(characters[end]) <= remaining) remaining -= stringWidth(characters[end++]);
  return [characters.slice(start, index).join(''), current, characters.slice(index + 1, end).join('')];
}

export function CommandBar({consolePanel, cols, status, canPin, pinned, nextPaneLabel}) {
  const theme = useTheme();
  const kind = consolePanel?.kind;
  const wide = cols >= 62;
  let content = status;
  if (kind === 'input') {
    const hint = 'Tab Completa   ↑↓ Cronologia   Esc Chiudi';
    const [before, caret, after] = promptWindow(consolePanel.value, consolePanel.cursor, cols - 4 - (wide ? stringWidth(hint) + 2 : 0));
    content = [h(Text, {key: 'value', wrap: 'truncate-end'}, h(Text, {color: theme.accent, bold: true}, ': '),
      h(Text, {color: theme.text}, before), h(Text, {color: theme.onAccent, backgroundColor: theme.accent}, caret),
      h(Text, {color: theme.text}, after)), wide && h(Text, {key: 'hint', color: theme.muted}, hint)];
  } else if (kind === 'confirm') {
    content = h(Text, {color: theme.warning, wrap: 'truncate-end'}, '↵ Conferma  Esc Annulla');
  } else if (kind === 'help' || kind === 'results') {
    content = h(Text, {color: theme.muted, wrap: 'truncate-end'}, kind === 'help' ? '↑↓ Scorri   Esc Chiudi' : '↑↓ Scegli   ↵ Apri   Esc Annulla');
  } else {
    const hints = h(Text, {color: theme.muted, wrap: 'truncate-end'},
      h(Text, {color: theme.accent, bold: true}, ':'), cols >= 45 ? ' Comandi   ' : '   ',
      h(Text, {color: theme.secondary, bold: true}, '?'), cols >= 45 ? ' Legenda' : '',
      canPin && h(Text, null, '   ', h(Text, {color: theme.secondary, bold: true}, 'p'), pinned ? ' Rimuovi' : ' Fissa'));
    content = [h(Box, {key: 'command', flexGrow: 1, flexShrink: 1}, content ?? hints),
      nextPaneLabel && h(Box, {key: 'pane', flexShrink: 0, marginLeft: 1, maxWidth: Math.floor(cols * 0.48)},
        h(Text, {color: theme.muted, wrap: 'truncate-end'},
          h(Text, {color: theme.secondary, bold: true}, 'Ctrl+B'), ` ${nextPaneLabel}`))];
  }
  return h(Box, {paddingX: 1, height: 1, justifyContent: 'space-between', backgroundColor: kind === 'input' ? theme.selection : undefined}, content);
}
