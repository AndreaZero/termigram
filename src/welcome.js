import {createElement as h} from 'react';
import {Box, Text} from 'ink';
import {Spinner} from './shell.js';

const logo = [
  '##### ####  ####  #   # ###  ###  ####   ###  #   #',
  '  #   #     #   # ## ##  #  #     #   # #   # ## ##',
  '  #   ###   ####  # # #  #  # ### ####  ##### # # #',
  '  #   #     #  #  #   #  #  #   # #  #  #   # #   #',
  '  #   ####  #   # #   # ###  ###  #   # #   # #   #',
];

export function welcomeLines(cols, rows = 24) {
  return cols >= 53 && rows >= 12 ? [...logo, '', 'Termigram CLI'] : ['[ Termigram CLI ]'];
}

export function Welcome({cols, rows, theme}) {
  return h(Box, {width: cols, height: rows - 1, flexDirection: 'column', alignItems: 'center', justifyContent: 'center', backgroundColor: theme.background},
    ...welcomeLines(cols, rows).map((row, index) => h(Text, {key: index, bold: true, color: theme.accent, wrap: 'truncate-end'}, row || ' ')),
    h(Spinner, {label: 'Carico le chat…'}));
}
