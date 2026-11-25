import {createContext, useContext} from 'react';

const base = {
  accent: '#56e6bb',
  secondary: '#b7a5ff',
  text: '#dce4f0',
  muted: '#8e9cb7',
  border: '#465470',
  selection: '#25314a',
  activeFolder: '#213f3c',
  warning: '#ffd087',
  error: '#ff899d',
  folderColors: ['#ff899d', '#ffb980', '#e1d77a', '#76db9a', '#71ddeb', '#94b7ff', '#c7a8ff'],
  motion: ['◐', '◓', '◑', '◒'],
  sidebarWidth: 30,
  splitAt: 78,
};

const colors = {
  mint: {},
  violet: {accent: '#d5aaff', secondary: '#fa9bc4', muted: '#a89aba', border: '#5b486e', selection: '#382845', activeFolder: '#452d51'},
  azure: {accent: '#7adaff', secondary: '#9eb4ff', muted: '#91a7bf', border: '#3e5775', selection: '#253b52', activeFolder: '#244753'},
  amber: {accent: '#ffc879', secondary: '#ff9a87', muted: '#b4a28f', border: '#615247', selection: '#47382d', activeFolder: '#57412b'},
};

export const themeFor = palette => ({...base, ...colors[palette]});
export const ThemeContext = createContext(base);
export const useTheme = () => useContext(ThemeContext);
