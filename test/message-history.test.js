import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createMessageHistory, fetchChatHistory, historyLimit} from '../src/message-history.js';

test('riusa la cronologia fresca e limita le chat e i messaggi in memoria', async () => {
  const calls = [];
  let now = 0;
  const cache = createMessageHistory(async chatId => {
    calls.push(chatId);
    return Array.from({length: historyLimit + 4}, (_, i) => ({id: 50 - i}));
  }, {maxChats: 2, maxAge: 60, now: () => now});

  await cache.load(1);
  const saved = cache.snapshot(1);
  assert.equal(saved.length, historyLimit);
  await cache.load(2);
  await cache.load(1);
  await cache.load(3);
  assert.equal(cache.snapshot(1), saved);
  assert.equal(cache.snapshot(2), undefined);
  assert.deepEqual(calls, [1, 2, 3]);

  now = 60;
  const refresh = cache.load(1);
  assert.equal(cache.snapshot(1), saved);
  await refresh;
  assert.deepEqual(calls, [1, 2, 3, 1]);
});

test('una cancellazione aggiorna subito la cache e invalida la risposta già in corso', async () => {
  const initial = [{id: 3}, {id: 2}];
  const latest = [{id: 4}, {id: 2}];
  const oldResponse = Promise.withResolvers();
  const responses = [initial, oldResponse.promise, latest];
  const cache = createMessageHistory(() => responses.shift());
  await cache.load(1);
  cache.invalidate(1);
  const old = cache.load(1);
  assert.equal(cache.load(1), old);
  await Promise.resolve();

  const snapshots = [];
  cache.subscribe(() => snapshots.push(cache.snapshot(1).map(message => message.id)));
  cache.invalidate(1, [3]);
  const refresh = cache.load(1);
  oldResponse.resolve(initial);
  await Promise.all([old, refresh]);
  assert.deepEqual(snapshots, [[2], [4, 2]]);
  assert.equal(responses.length, 0);
});

test('una richiesta fallita lascia la cronologia disponibile e può essere ripetuta', async () => {
  let fail = false;
  const cache = createMessageHistory(async () => {
    if (fail) throw new Error('offline');
    return [];
  });
  await cache.load(1);
  const snapshot = cache.snapshot(1);
  cache.invalidate(1);
  fail = true;
  await assert.rejects(cache.load(1), /offline/);
  assert.equal(cache.snapshot(1), snapshot);
  fail = false;
  await cache.load(1);
  assert.deepEqual(cache.snapshot(1), []);
});

test('una prima pagina TDLib con un solo messaggio viene completata nella stessa apertura', async () => {
  const pages = [[50], [50, 48, 47], [46, 43], []];
  const calls = [];
  const cache = createMessageHistory((chatId, options) => fetchChatHistory(async request => {
    calls.push(request.from_message_id);
    return {messages: pages.shift().map(id => ({id}))};
  }, chatId, options));
  const snapshots = [];
  cache.subscribe(() => snapshots.push(cache.snapshot(1).map(message => message.id)));

  await cache.load(1);
  await cache.load(1);
  assert.deepEqual(calls, [0, 50, 47, 43]);
  assert.deepEqual(snapshots, [[50], [50, 48, 47, 46, 43]]);
  assert.equal(cache.hasOlder(1), false);

  pages.push([51], [50, 48, 47, 46, 43], []);
  cache.invalidate(1);
  await cache.load(1);
  assert.deepEqual(snapshots.slice(2), [[51, 50, 48, 47, 46, 43]]);
});

test('risale lo storico e mantiene i messaggi più vecchi quando arriva un nuovo messaggio', async () => {
  const calls = [];
  let lastId = 85;
  const cache = createMessageHistory(async (_chatId, {before = 0}) => {
    calls.push(before);
    const first = before ? before - 1 : lastId;
    return Array.from({length: Math.min(first, historyLimit)}, (_, i) => ({id: first - i}));
  });

  cache.focus(1);
  await cache.load(1);
  assert.equal(cache.snapshot(1).at(-1).id, 46);
  await Promise.all([cache.loadOlder(1), cache.loadOlder(1)]);
  assert.equal(cache.snapshot(1).at(-1).id, 6);

  lastId = 86;
  cache.invalidate(1, [10], {id: 9, apply: message => ({...message, text: 'modificato'})});
  await cache.load(1);
  assert.equal(cache.snapshot(1)[0].id, 86);
  assert.equal(cache.snapshot(1).at(-1).id, 6);
  assert.equal(cache.snapshot(1).some(message => message.id === 10), false);
  assert.equal(cache.snapshot(1).find(message => message.id === 9).text, 'modificato');

  await cache.loadOlder(1);
  assert.equal(cache.snapshot(1).at(-1).id, 1);
  assert.equal(cache.hasOlder(1), false);
  cache.focus(null);
  assert.equal(cache.snapshot(1).length, historyLimit);
  assert.deepEqual(calls, [0, 46, 0, 6]);
});
