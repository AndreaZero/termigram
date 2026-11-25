import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createMessageAlerts} from '../src/notifications.js';

const sender = {_: 'messageSenderUser', user_id: 33};
const message = (id, options = {}) => ({id, date: options.date ?? 101, is_silent: options.silent ?? false,
  type: {_: 'notificationTypeNewMessage', message: {sender_id: sender, is_outgoing: options.outgoing ?? false}}});
const group = (items, soundId = '-1') => ({_: 'updateNotificationGroup', chat_id: 8,
  notification_sound_id: soundId, added_notifications: items});

test('avvisa per i nuovi messaggi e rispetta il suono deciso da Telegram', () => {
  const read = createMessageAlerts(100);
  assert.deepEqual(read(group([message(1)])), {id: 1, chatId: 8, sender, audible: true});
  assert.equal(read(group([message(2)], '0')).audible, false);
  assert.equal(read(group([message(3, {silent: true})])).audible, false);
  assert.deepEqual(read(group([message(4), message(5, {silent: true})])), {id: 5, chatId: 8, sender, audible: true});
});

test('ignora notifiche ripristinate, duplicate, vecchie, in uscita e di chiamata', () => {
  const read = createMessageAlerts(100);
  assert.equal(read({_: 'updateActiveNotifications', groups: [{notifications: [message(7)]}]}), undefined);
  assert.equal(read(group([message(7), message(8, {date: 99}), message(9, {outgoing: true}),
    {id: 10, date: 101, type: {_: 'notificationTypeNewCall'}}])), undefined);
  assert.equal(read(group([message(11)])).id, 11);
  assert.equal(read(group([message(11)])), undefined);
});
