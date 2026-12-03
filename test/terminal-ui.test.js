import assert from 'node:assert/strict';
import {PassThrough, Writable} from 'node:stream';
import {test} from 'node:test';
import {setTimeout as delay} from 'node:timers/promises';
import {stripVTControlCharacters} from 'node:util';
import {createElement as h} from 'react';
import {render} from 'ink';
import {App} from '../src/app.js';
import {createDemo} from '../src/demo.js';
import {defaults} from '../src/preferences.js';

const enter = '\r';
const escape = '\x1b';
const controlB = '\x02';

function terminal(t, props) {
  let frame = '';
  const stdout = new Writable({write(chunk, _encoding, done) {
    const text = stripVTControlCharacters(chunk.toString());
    if (text.startsWith(' ')) frame = text;
    done();
  }});
  Object.assign(stdout, {columns: 108, rows: 29, isTTY: true});
  const stdin = Object.assign(new PassThrough(), {isTTY: true, setRawMode() {}, ref() {}, unref() {}});
  const app = render(h(App, props), {stdin, stdout, interactive: true, debug: true, patchConsole: false, kittyKeyboard: {mode: 'disabled'}});
  t.after(async () => {
    app.unmount();
    await app.waitUntilExit();
    await props.service.close();
  });
  async function until(pattern) {
    const end = Date.now() + 2500;
    while (!pattern.test(frame) && Date.now() < end) await delay(15);
    assert.match(frame, pattern);
    return frame;
  }
  return {
    key(value) { stdin.write(value); },
    resize(columns) { stdout.columns = columns; stdout.emit('resize'); },
    until,
    async command(command) {
      stdin.write(':');
      await until(/\n :\s+Tab Completa/);
      stdin.write(`\x1b[200~${command}\x1b[201~`);
      await until(new RegExp(`\\n : ${command}`));
      stdin.write(enter);
    },
  };
}

test('mostra media inline e passa da Agent Bro alla bozza in una finestra stretta', {timeout: 15_000}, async t => {
  const service = createDemo();
  const opened = [];
  const sent = [];
  const send = service.sendText;
  service.openChat = async id => { opened.push(id); };
  service.sendText = async (id, value) => { sent.push({id, value}); await send(id, value); };
  const ui = terminal(t, {service, initialPreferences: {...defaults, viewer: 'ansi'}});

  const start = await ui.until(/▀{20}[\s\S]*Ultima luce sul mare\.[\s\S]*▀{8}/);
  assert.match(start.split('\n')[0], /Tutte.*Lavoro.*Archivio/);
  assert.match(start, /T E R M I G R A M[^\n]*\n[^\n]*Connesso/);
  assert.match(start, /Messaggi salvati\s+📌/u);
  assert.match(start, /│ Agent Bro/);
  assert.ok(!opened.includes(6));

  ui.key(enter);
  await ui.until(/↵ Apri\s+↑↓ Messaggio/);
  ui.key('\x1b[A');
  await ui.until(/▸ +▀{20}/u);
  ui.key(enter);
  await ui.until(/o Originale\s+⌫ Messaggi/);
  ui.key(escape);
  await ui.until(/↵ Apri\s+↑↓ Messaggio/);
  ui.key('i');
  await ui.until(/❯ messaggio/);
  ui.key('Bozza salvata');
  await ui.until(/❯ messaggio\s+Bozza salvata/);
  ui.resize(62);
  ui.key(controlB);
  await ui.until(/│ Agent Bro[\s\S]*Ciao Andrea,[\s\S]*Torna alla chat/);
  ui.key('i');
  await ui.until(/❯ messaggio/);
  ui.key('Ciao dalla demo');
  await ui.until(/❯ messaggio\s+Ciao dalla demo/);
  ui.key(enter);
  await ui.until(/Ho ricevuto il messaggio/);
  assert.deepEqual(sent, [{id: 6, value: 'Ciao dalla demo'}]);

  ui.key(controlB);
  const returned = await ui.until(/│ Messaggi salvati[\s\S]*❯ messaggio\s+Bozza salvata/);
  assert.equal(returned.split('\n')[1].match(/╭/gu).length, 1);
});

test('l’inbox include l’archivio e la lettura globale richiede una conferma', {timeout: 15_000}, async t => {
  const service = createDemo();
  const readFolders = [];
  const readFolder = service.readFolder;
  service.readFolder = async id => { readFolders.push(id); await readFolder(id); };
  const ui = terminal(t, {service, demo: true});
  await ui.until(/📌/u);

  await ui.command('inbox');
  const inbox = await ui.until(/│ Non lette\s+3[\s\S]*Progetti 2025/);
  assert.equal((inbox.match(/› Studio/g) ?? []).length, 1);
  assert.deepEqual(readFolders, []);

  await ui.command('leggi tutti');
  await ui.until(/Segna come lette[\s\S]*archivio incluso/);
  ui.key(escape);
  await ui.until(/│ Non lette\s+3/);
  assert.deepEqual(readFolders, []);

  // Recall the cancelled command from the console history, then confirm it.
  ui.key(':');
  await ui.until(/\n :\s+Tab Completa/);
  ui.key('\x1b[A');
  await ui.until(/\n : leggi tutti/);
  ui.key(enter);
  await ui.until(/Segna come lette/);
  ui.key(enter);
  await ui.until(/Tutto letto[\s\S]*Tutte le cartelle segnate come lette/);
  assert.deepEqual(readFolders, service.folders().map(folder => folder.id));

  await ui.command('inbox tutte');
  await ui.until(/│ Tutte \+ archivio\s+6[\s\S]*Progetti 2025/);

  ui.key('?');
  await ui.until(/│ Legenda[\s\S]*:inbox \[tutte\]/);
});

test('riproduce e ferma l’audio selezionato con Spazio e Invio', {timeout: 15_000}, async t => {
  const service = createDemo();
  const ui = terminal(t, {service, async playMessage(_path, {signal, onStart}) {
    onStart();
    await delay(30_000, undefined, {signal});
  }});
  await ui.until(/📌/u);
  await ui.command('chat Studio');
  await ui.until(/▶ Audio[\s\S]*↵ Ascolta/);
  ui.key(' ');
  await ui.until(/■ Audio[\s\S]*Riproduzione audio/);
  ui.key(enter);
  await ui.until(/▶ Audio[\s\S]*↵ Ascolta/);
});
