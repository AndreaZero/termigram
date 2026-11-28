import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createChatTyping, createDraftTyping, typingLabel} from '../src/chat-typing.js';

const action = (chat_id, user_id, type = 'chatActionTyping', topic_id) => ({
  chat_id, topic_id, sender_id: {_: 'messageSenderUser', user_id}, action: {_: type},
});

test('mantiene separati chat e mittenti e scarta gli aggiornamenti del proprio account e dei singoli topic', async () => {
  const changes = [];
  const typing = createChatTyping(id => changes.push(id), async sender => `Utente ${sender.user_id}`);
  typing.update(action(2, 9), 9, true);
  typing.update(action(2, 4, 'chatActionTyping', {_: 'messageTopicForum', forum_topic_id: 1}), 9, true);
  typing.update(action(2, 1), 9, true);
  typing.update(action(2, 1), 9, true);
  typing.update(action(2, 4), 9, true);
  typing.update(action(3, 1), 9, false);
  assert.deepEqual(changes, [2, 2, 3]);
  await Promise.resolve();
  assert.equal(typingLabel(typing.names(2), true, 42), '2 stanno scrivendo…');
  assert.equal(typingLabel(typing.names(3), false, 14), 'Sta scrivendo…');
  typing.update(action(2, 1, 'chatActionCancel'), 9, true);
  assert.equal(typingLabel(typing.names(2), true, 42), 'Utente 4 sta scrivendo…');
  typing.update(action(2, 4, 'chatActionRecordingVoiceNote'), 9, true);
  assert.deepEqual(typing.names(2), []);
  assert.deepEqual(typing.names(3), ['']);
  typing.clear();
  assert.deepEqual(typing.names(3), []);
});

test('una risoluzione del nome tardiva non fa ricomparire un indicatore cancellato', async () => {
  const {promise, resolve} = Promise.withResolvers();
  const changes = [];
  const typing = createChatTyping(id => changes.push(id), () => promise);
  typing.update(action(7, 1), 9, true);
  typing.update(action(7, 1, 'chatActionCancel'), 9, true);
  resolve('Giulia');
  await promise;
  assert.deepEqual(changes, [7, 7]);
  assert.deepEqual(typing.names(7), []);
});

test('l’attività della bozza limita gli aggiornamenti e si ferma al cambio chat', () => {
  const sent = [];
  const typing = createDraftTyping(async (id, active) => sent.push([id, active]));
  typing.edit(1);
  typing.edit(1);
  typing.edit(2);
  typing.stop();
  typing.stop();
  assert.deepEqual(sent, [[1, true], [1, false], [2, true], [2, false]]);
});
