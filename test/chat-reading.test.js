import assert from 'node:assert/strict';
import {PassThrough} from 'node:stream';
import {test} from 'node:test';
import {createChatReading, lastVisibleMessage, observeTerminalFocus, receipt} from '../src/chat-reading.js';

test('apertura chat serializzata e lettura confermata fino al messaggio visibile', async () => {
  const calls = [];
  let read = 10;
  const chat = createChatReading(async request => {
    calls.push(request);
    if (request._ === 'viewMessages') read = request.message_ids[0];
  }, () => read);
  await Promise.all([chat.open(7), chat.open(9), chat.open(null)]);
  await chat.read(9, 10);
  await Promise.all([chat.read(9, 16), chat.read(9, 15), chat.read(9, 18)]);
  assert.deepEqual(calls.map(request => [request._, request.chat_id]), [
    ['openChat', 7], ['closeChat', 7], ['openChat', 9], ['closeChat', 9], ['viewMessages', 9], ['viewMessages', 9],
  ]);
  assert.deepEqual(calls[4], {_: 'viewMessages', chat_id: 9, message_ids: [16], source: {_: 'messageSourceChatHistory'}, force_read: true});
  assert.equal(read, 18);
});

test('stato in coda, inviato, letto e fallito usa la conferma outbox TDLib', () => {
  const queued = {id: 30, outgoing: true, sending: 'messageSendingStatePending'};
  assert.equal(lastVisibleMessage([queued, {id: 23, outgoing: false}]), 23);
  assert.equal(receipt(queued, 100), '…');
  assert.equal(receipt({...queued, sending: 'messageSendingStateFailed'}, 100), '!');
  assert.equal(receipt({id: 23, outgoing: true}, 22), '✓');
  assert.equal(receipt({id: 23, outgoing: true}, 23), '✓✓');
  assert.equal(receipt({id: 23, outgoing: false}, 23), '');
});

test('segue le sequenze di focus anche quando il terminale le consegna a pezzi', () => {
  const stdin = new PassThrough();
  const stdout = new PassThrough();
  const focused = [];
  const stop = observeTerminalFocus(stdin, stdout, value => focused.push(value));
  stdin.write('\x1b');
  stdin.write('[O');
  stdin.write('\x1b[I');
  stop();
  stdin.write('\x1b[O');
  assert.deepEqual(focused, [false, true]);
});
