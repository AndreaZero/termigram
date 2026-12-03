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

test('l’inbox carica anche archivio e cartelle filtrate, deduplica e mantiene le chat marcate manualmente', async () => {
  const calls = new Map();
  const lists = createChatLists({async invoke({chat_list}) {
    const key = chat_list._;
    const attempts = (calls.get(key) ?? 0) + 1;
    calls.set(key, attempts);
    if (key === 'chatListFolder' && attempts === 1) return;
    if (key === 'chatListFolder' && attempts === 2) {
      const unread = newChat(30, [position(work, '10')]);
      unread.chat.unread_count = 1;
      unread.chat.last_message = {date: 55};
      lists.apply(unread);
      return;
    }
    throw Object.assign(new Error('fine lista'), {code: 404});
  }});
  lists.apply(folderUpdate([workFolder]));
  const duplicate = newChat(10, [position(main, '10'), position(work, '100', true)]);
  duplicate.chat.unread_count = 4;
  duplicate.chat.last_message = {date: 48};
  lists.apply(duplicate);
  lists.apply(newChat(20, [position(archive, '20')]));
  lists.apply({_: 'updateChatIsMarkedAsUnread', chat_id: 20, is_marked_as_unread: true});

  const {items} = await lists.loadInbox(true);
  assert.deepEqual(items.map(chat => chat.id), [30, 10, 20]);
  assert.equal(items[1].pinned, true);
  assert.equal(calls.get('chatListFolder'), 3);
  assert.equal(calls.get('chatListArchive'), 1);
  lists.apply({_: 'updateChatIsMarkedAsUnread', chat_id: 20, is_marked_as_unread: false});
  assert.deepEqual(lists.inboxSnapshot(true).items.map(chat => chat.id), [30, 10]);
});

test('Agent Bro automatico usa un solo nome privato e l’assegnazione manuale conserva l’identità', () => {
  const lists = createChatLists({});
  const update = (id, type) => lists.apply({_: 'updateNewChat', chat: {id, title: 'Agent Bro', unread_count: 0, positions: [], type}});
  update(15, {_: 'chatTypeBasicGroup'});
  assert.equal(lists.agentBro(), undefined);
  update(11, {_: 'chatTypePrivate', user_id: 11});
  assert.equal(lists.agentBro().id, 11);
  update(12, {_: 'chatTypePrivate', user_id: 12});
  assert.equal(lists.agentBro(), undefined);
  lists.apply({_: 'updateChatTitle', chat_id: 11, title: 'Bro personale'});
  assert.equal(lists.agentBro(11).title, 'Bro personale');
});
