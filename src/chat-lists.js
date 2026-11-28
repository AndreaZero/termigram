const main = {id: 'all', title: 'Tutte', chatList: {_: 'chatListMain'}};
const archive = {id: 'archive', title: 'Archivio', chatList: {_: 'chatListArchive'}};

function listId(list) {
  if (list._ === 'chatListMain') return main.id;
  if (list._ === 'chatListArchive') return archive.id;
  return `folder:${list.chat_folder_id}`;
}

export function createChatLists(client) {
  let folders = [main, archive];
  let selfUserId;
  const chats = new Map();
  const inbox = new Map();
  const outbox = new Map();
  const positions = new Map();
  const loading = new Map();
  const started = new Set();
  const exhausted = new Set();

  function privateUserId(chatId) {
    const type = chats.get(chatId)?.type;
    return type?._ === 'chatTypePrivate' && type.user_id !== selfUserId ? type.user_id : undefined;
  }

  function title(chatId) {
    const chat = chats.get(chatId);
    if (chat?.type?._ === 'chatTypePrivate' && chat.type.user_id === selfUserId) return 'Messaggi salvati';
    return chat?.title;
  }

  function setPosition(chatId, position) {
    const id = listId(position.list);
    if (!positions.has(id)) positions.set(id, new Map());
    const order = BigInt(position.order);
    if (order === 0n) positions.get(id).delete(chatId);
    else positions.get(id).set(chatId, {order, pinned: position.is_pinned});
  }

  function replacePositions(chatId, values) {
    for (const list of positions.values()) list.delete(chatId);
    values.forEach(position => setPosition(chatId, position));
  }

  function apply(update) {
    switch (update._) {
      case 'updateChatFolders': {
        const entries = update.chat_folders.map(folder => ({
          id: `folder:${folder.id}`,
          title: folder.name?.text?.text || 'Cartella',
          colorId: folder.color_id,
          chatList: {_: 'chatListFolder', chat_folder_id: folder.id},
        }));
        entries.splice(update.main_chat_list_position, 0, main);
        folders = [...entries, archive];
        for (const id of positions.keys()) {
          if (!folders.some(folder => folder.id === id)) positions.delete(id);
        }
        for (const id of started) {
          if (!folders.some(folder => folder.id === id)) started.delete(id);
        }
        exhausted.clear();
        return 'folders';
      }
      case 'updateNewChat': {
        const chat = update.chat;
        chats.set(chat.id, {id: chat.id, title: chat.title, unread: chat.unread_count, ...(chat.type && {type: chat.type})});
        inbox.set(chat.id, chat.last_read_inbox_message_id ?? 0);
        outbox.set(chat.id, chat.last_read_outbox_message_id ?? 0);
        replacePositions(chat.id, chat.positions);
        return 'chats';
      }
      case 'updateChatLastMessage':
      case 'updateChatDraftMessage':
        replacePositions(update.chat_id, update.positions);
        return 'chats';
      case 'updateChatPosition':
        setPosition(update.chat_id, update.position);
        return 'chats';
      case 'updateChatTitle':
      case 'updateChatReadInbox': {
        const chat = chats.get(update.chat_id);
        if (!chat) return;
        if (update._ === 'updateChatTitle') chat.title = update.title;
        else {
          chat.unread = update.unread_count;
          if (update.last_read_inbox_message_id !== undefined) inbox.set(update.chat_id, update.last_read_inbox_message_id);
        }
        return 'chats';
      }
      case 'updateChatReadOutbox':
        outbox.set(update.chat_id, update.last_read_outbox_message_id);
        return 'outbox';
    }
  }

  function snapshot(id, limit) {
    const items = [...(positions.get(id) ?? [])].filter(([chatId]) => chats.has(chatId));
    items.sort(([a, x], [b, y]) => x.order === y.order ? b - a : x.order > y.order ? -1 : 1);
    return {
      items: items.slice(0, limit).map(([chatId, {pinned}]) => ({...chats.get(chatId), title: title(chatId), pinned})),
      more: items.length > limit || !exhausted.has(id),
    };
  }

  async function load(id, limit) {
    const folder = folders.find(item => item.id === id);
    if (!folder) return {items: [], more: false};
    let count = positions.get(id)?.size ?? 0;
    while ((!started.has(id) || count < limit) && !exhausted.has(id)) {
      if (!loading.has(id)) {
        const request = client.invoke({_: 'loadChats', chat_list: folder.chatList, limit: count < limit ? limit - count : limit})
          .then(() => { started.add(id); })
          .catch(error => { if (error.code === 404) exhausted.add(id); else throw error; })
          .finally(() => loading.delete(id));
        loading.set(id, request);
      }
      await loading.get(id);
      const next = positions.get(id)?.size ?? 0;
      if (next <= count) break;
      count = next;
    }
    return snapshot(id, limit);
  }

  return {apply, folders: () => folders, load, snapshot, title, type: chatId => chats.get(chatId)?.type,
    privateUserId, setSelfUser: userId => { selfUserId = userId; },
    readInbox: chatId => inbox.get(chatId) ?? 0, readOutbox: chatId => outbox.get(chatId) ?? 0};
}
