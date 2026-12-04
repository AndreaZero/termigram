#!/usr/bin/env node
import {createElement} from 'react';
import {dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {render} from 'ink';
import {App} from './app.js';
import {createDemo} from './demo.js';
import {readPreferences, writePreferences} from './preferences.js';
import {welcomeLines} from './welcome.js';
import {watchWezTermResize} from './wezterm-resize.js';

async function main() {
  const [option, ...extra] = process.argv.slice(2);
  if (option === '--help' || option === '-h') {
    console.log('Termigram\n\n  termigram             Apri Telegram\n  termigram --demo      Prova senza account\n  termigram --doctor    Verifica TDLib');
    if (process.platform === 'win32') {
      console.log('  termigram --terminal  Apri il profilo con il font scelto\n  termigram --focus     Apri una finestra senza barra del titolo e schede');
    }
    return;
  }
  if ((option === '--terminal' || option === '--focus') && !extra.length) {
    if (process.platform !== 'win32') throw new Error('Questa opzione richiede Windows Terminal. Avvia direttamente termigram nel tuo terminale.');
    const {profileDirectory} = await import('./profile.js');
    const {launchTerminal} = await import('./terminal-profile.js');
    const directory = profileDirectory();
    const preferences = await readPreferences(directory);
    await launchTerminal(dirname(directory), preferences.fontSize, process.execPath, fileURLToPath(import.meta.url), {
      focus: option === '--focus',
    });
    return;
  }
  if (option === '--doctor' && !extra.length) {
    const {tdlibVersion} = await import('./telegram.js');
    const version = tdlibVersion();
    if (!version) throw new Error('TDLib non ha restituito la versione.');
    console.log(`Termigram · TDLib ${version}`);
    return;
  }
  if (extra.length || (option && option !== '--demo')) throw new Error('Opzione non valida. Usa termigram --help.');
  if (!process.stdin.isTTY || !process.stdout.isTTY) throw new Error('Avvia Termigram in un terminale interattivo.');
  process.stdout.write(`${welcomeLines(process.stdout.columns - 1, process.stdout.rows).join('\n')}\n\n`);

  const demo = option === '--demo';
  let service;
  let preferences;
  let storePreferences;
  let releaseProfile;
  try {
    if (demo) service = createDemo();
    else {
      const {loadProfile, profileDirectory, reserveWindowsProfile} = await import('./profile.js');
      if (process.platform === 'win32') releaseProfile = await reserveWindowsProfile(profileDirectory());
      const {openTelegram} = await import('./telegram.js');
      const profile = await loadProfile();
      preferences = await readPreferences(profile.directory);
      storePreferences = value => writePreferences(profile.directory, value);
      service = await openTelegram(profile);
    }
    const windowsWezTerm = process.platform === 'win32' && Boolean(process.env.WEZTERM_PANE);
    const terminal = render(createElement(App, {service, demo, initialPreferences: preferences, storePreferences}),
      {patchConsole: false, alternateScreen: true, incrementalRendering: !windowsWezTerm});
    const stopResizeWatch = windowsWezTerm ? watchWezTermResize(process.stdout, () => {
      // Discard the old frame before Ink draws at the new size.
      terminal.clear();
      process.stdout.write('\x1b[2J\x1b[H');
    }) : undefined;
    try { await terminal.waitUntilExit(); }
    finally { stopResizeWatch?.(); }
  } finally {
    try { await service?.close(); }
    finally { await releaseProfile?.(); }
  }
}

main().catch(error => {
  const message = error.name === 'AbortError' ? 'Operazione annullata.' : error.message;
  console.error(`Termigram · ${String(message).replace(/[\u0000-\u001f\u007f-\u009f]/gu, ' ')}`);
  process.exitCode = 1;
});
