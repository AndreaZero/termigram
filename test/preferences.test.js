import assert from 'node:assert/strict';
import {mkdtemp, rmdir, unlink, writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {test} from 'node:test';
import {bindShortcut, defaults, readPreferences, resolvePreferences, writePreferences} from '../src/preferences.js';

test('preferenze valide persistono e le impostazioni precedenti ricevono i valori mancanti', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'termigram-prefs-'));
  const file = join(directory, 'preferences.json');
  try {
    assert.deepEqual(await readPreferences(directory), defaults);
    const prefs = bindShortcut({...defaults, palette: 'violet', sound: false}, 'compose', 'w');
    await writePreferences(directory, prefs);
    assert.deepEqual(await readPreferences(directory), prefs);
    const next = {...prefs, palette: 'matrix', outgoingColor: 'rose', layout: 'single', viewer: 'window', showLegend: false,
      agentBroChatId: 6, pinnedChatIds: [2, -500, 7]};
    await writePreferences(directory, next);
    assert.deepEqual(await readPreferences(directory), next);
    await writeFile(file, '{"sound":false}');
    assert.deepEqual(await readPreferences(directory), {...defaults, sound: false});
    await writeFile(file, '{malformato');
    assert.deepEqual(await readPreferences(directory), defaults);
  } finally {
    await unlink(file).catch(() => {});
    await rmdir(directory);
  }
});

test('le scorciatoie duplicate e riservate non possono bloccare le impostazioni', () => {
  assert.throws(() => bindShortcut(defaults, 'links', 's'), /impostazioni/);
  assert.throws(() => bindShortcut(defaults, 'links', 'p'), /fissa i pannelli/);
  assert.throws(() => bindShortcut(defaults, 'links', 'i'), /già assegnata/);
  assert.deepEqual(resolvePreferences({keys: {links: 'i'}, palette: ['mint'], layout: 'invalid', outgoingColor: 'invalid'}), defaults);
});

test('mantiene in ordine al massimo cinque pannelli distinti oltre ad Agent Bro', () => {
  const prefs = resolvePreferences({agentBroChatId: 6, pinnedChatIds: [0, 6, 2, 2, '3', -4, 5, 7, 8, 9]});
  assert.deepEqual(prefs.pinnedChatIds, [2, -4, 5, 7, 8]);
});
