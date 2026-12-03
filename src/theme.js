import {createContext, useContext} from 'react';
import {outgoingColors} from './preferences.js';

const base = {
  accent: '#56e6bb',
  onAccent: '#13151b',
  secondary: '#b7a5ff',
  text: '#dce4f0',
  muted: '#8e9cb7',
  border: '#465470',
  selection: '#25314a',
  incomingBackground: '#1a2232',
  outgoingBackground: '#132520',
  activeFolder: '#213f3c',
  ribbon: '#141c29',
  warning: '#ffd087',
  error: '#ff899d',
  folderColors: ['#ff899d', '#ffb980', '#e1d77a', '#76db9a', '#71ddeb', '#94b7ff', '#c7a8ff'],
  motion: ['◐', '◓', '◑', '◒'],
  splitAt: 78,
};

const colors = {
  mint: {},
  matrix: {
    background: '#090f0b', accent: '#65ff91', onAccent: '#0a140d', secondary: '#9cdbb0', text: '#dfefe3', muted: '#89a392',
    border: '#365b45', selection: '#274735', activeFolder: '#193c28', ribbon: '#101b14', incomingBackground: '#142019', outgoingBackground: '#10291a',
    warning: '#edcc86', error: '#ff9a9b',
    folderColors: ['#a2d398', '#bed57b', '#d5d38b', '#65ff91', '#83d8b5', '#a0d8c2', '#becaba'],
    motion: ['|', '/', '-', '\\'],
  },
  violet: {accent: '#d5aaff', secondary: '#fa9bc4', muted: '#a89aba', border: '#5b486e', selection: '#382845', activeFolder: '#452d51', outgoingBackground: '#261c32'},
  azure: {accent: '#7adaff', secondary: '#9eb4ff', muted: '#91a7bf', border: '#3e5775', selection: '#253b52', activeFolder: '#244753', outgoingBackground: '#122433'},
  amber: {accent: '#ffc879', secondary: '#ff9a87', muted: '#b4a28f', border: '#615247', selection: '#47382d', activeFolder: '#57412b', outgoingBackground: '#302317'},
};

export const themeFor = palette => ({...base, ...colors[palette]});
export function outgoingStyle(theme, preference) {
  const preset = outgoingColors[preference];
  return {color: preset?.color ?? theme.accent, backgroundColor: preset?.backgroundColor ?? theme.outgoingBackground};
}
export const ThemeContext = createContext(base);
export const useTheme = () => useContext(ThemeContext);
