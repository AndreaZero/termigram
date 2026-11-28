import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createChatLists} from '../src/chat-lists.js';

const main = {_: 'chatListMain'};
const archive = {_: 'chatListArchive'};
const work = {_: 'chatListFolder', chat_folder_id: 4};
const position = (list, order, pinned = false) => ({list, order, is_pinned: pinned});
const newChat = (id, positions) => ({_: 'updateNewChat', chat: {id, title: `Chat ${id}`, unread_count: 0, positions}});
const workFolder = {id: 4, name: {text: {text: 'Lavoro'}}, color_id: 5};
const folderUpdate = (chat_folders, main_chat_list_position = 0) => ({_: 'updateChatFolders', chat_folders, main_chat_list_position});

test('mantiene ordine, fissati, archivio e modifiche delle cartelle', () => {
  const lists = createChatLists({});
  lists.apply(folderUpdate([workFolder], 1));
  assert.deepEqual(lists.folders().map(folder => folder.title), ['Lavoro', 'Tutte', 'Archivio']);

  lists.apply(newChat(20, [position(main, '100'), position(work, '9007199254740992')]));
  lists.apply(newChat(10, [position(work, '9007199254740993', true), position(archive, '50')]));
  assert.deepEqual(lists.snapshot('folder:4', 40).items.map(chat => chat.id), [10, 20]);
  assert.equal(lists.snapshot('folder:4', 40).items[0].pinned, true);
  assert.deepEqual(lists.snapshot('all', 40).items.map(chat => chat.id), [20]);

  lists.apply({_: 'updateChatReadInbox', chat_id: 20, unread_count: 7});
  lists.apply({_: 'updateChatTitle', chat_id: 20, title: 'Team'});
  assert.deepEqual(lists.snapshot('all', 40).items[0], {id: 20, title: 'Team', unread: 7, pinned: false});

  lists.apply({_: 'updateChatLastMessage', chat_id: 10, positions: [position(archive, '62')]});
  lists.apply({_: 'updateChatPosition', chat_id: 20, position: position(main, '0')});
  assert.deepEqual(lists.snapshot('folder:4', 40).items.map(chat => chat.id), [20]);
  assert.deepEqual(lists.snapshot('archive', 40).items.map(chat => chat.id), [10]);
  assert.deepEqual(lists.snapshot('all', 40).items, []);

  lists.apply(folderUpdate([]));
  assert.deepEqual(lists.folders().map(folder => folder.id), ['all', 'archive']);
  assert.deepEqual(lists.snapshot('folder:4', 40).items, []);
});

test('completa pagine parziali, condivide le richieste e riconosce fine lista', async () => {
  const requests = [];
  const lists = createChatLists({async invoke(request) {
    requests.push(request);
    await Promise.resolve();
    if (requests.length > 3) throw Object.assign(new Error('fine lista'), {code: 404});
    const id = requests.length;
    lists.apply(newChat(id, [position(work, String(id))]));
  }});
  lists.apply(folderUpdate([workFolder]));
  const [one, two] = await Promise.all([lists.load('folder:4', 2), lists.load('folder:4', 2)]);
  assert.equal(requests.length, 2);
  assert.deepEqual(one, two);
  assert.deepEqual(requests[0].chat_list, work);
  assert.deepEqual(one.items.map(chat => chat.id), [2, 1]);
  assert.equal(one.more, true);
  const all = await lists.load('folder:4', 4);
  assert.deepEqual(all.items.map(chat => chat.id), [3, 2, 1]);
  assert.equal(all.more, false);
  await lists.load('folder:4', 5);
  assert.equal(requests.length, 4);
});

test('identifica Messaggi salvati dall’utente della chat privata', () => {
  const lists = createChatLists({});
  const own = newChat(11, [position(main, '100'), position(archive, '75')]);
  own.chat.type = {_: 'chatTypePrivate', user_id: 11};
  const other = newChat(22, [position(main, '99')]);
  other.chat.type = {_: 'chatTypePrivate', user_id: 22};
  other.chat.title = own.chat.title;
  lists.apply(own);
  lists.apply(other);
  lists.setSelfUser(11);
  lists.apply({_: 'updateChatTitle', chat_id: 11, title: 'Nome cambiato'});

  assert.deepEqual(lists.snapshot('all', 40).items.map(chat => chat.title), ['Messaggi salvati', other.chat.title]);
  assert.equal(lists.snapshot('archive', 40).items[0].title, 'Messaggi salvati');
  assert.equal(lists.title(11), 'Messaggi salvati');
  assert.equal(lists.privateUserId(11), undefined);
  assert.equal(lists.privateUserId(22), 22);
});
