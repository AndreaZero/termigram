#!/usr/bin/env node
import {createElement} from 'react';
import {render} from 'ink';
import {App} from './app.js';
import {createDemo} from './demo.js';
import {readPreferences, writePreferences} from './preferences.js';

async function main() {
  const [option, ...extra] = process.argv.slice(2);
  if (option === '--help' || option === '-h') {
    console.log('Termigram\n\n  termigram           Apri Telegram\n  termigram --demo    Prova senza account\n  termigram --doctor  Verifica TDLib');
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

  const demo = option === '--demo';
  let service;
  let preferences;
  let storePreferences;
  if (demo) service = createDemo();
  else {
    const {loadProfile} = await import('./profile.js');
    const {openTelegram} = await import('./telegram.js');
    const profile = await loadProfile();
    preferences = await readPreferences(profile.directory);
    storePreferences = value => writePreferences(profile.directory, value);
    service = await openTelegram(profile);
  }
  try {
    await render(createElement(App, {service, demo, initialPreferences: preferences, storePreferences}),
      {patchConsole: false, incrementalRendering: true, alternateScreen: true}).waitUntilExit();
  } finally {
    await service.close();
  }
}

main().catch(error => {
  const message = error.name === 'AbortError' ? 'Operazione annullata.' : error.message;
  console.error(`Termigram · ${String(message).replace(/[\u0000-\u001f\u007f-\u009f]/gu, ' ')}`);
  process.exitCode = 1;
});
