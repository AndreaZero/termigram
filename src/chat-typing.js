import stringWidth from 'string-width';
import {safeText} from './links.js';

const refreshAfter = 4000;
const idleAfter = 5000;

const senderKey = sender => `${sender._}/${sender.user_id ?? sender.chat_id}`;

export function createChatTyping(publish, senderName) {
  const chats = new Map();

  return {
    clear: () => chats.clear(),
    names: id => [...(chats.get(id)?.values() ?? [])].map(entry => entry.name),
    update(update, selfId, showNames) {
      const {chat_id, topic_id, sender_id, action} = update;
      // TDLib also sends a chat-wide update for activity in a topic.
      if (topic_id || !sender_id) return;
      if (sender_id._ === 'messageSenderUser' && sender_id.user_id === selfId) return;
      const key = senderKey(sender_id);
      let entries = chats.get(chat_id);
      // TDLib emits cancellation and coalesces repeated typing updates.
      if (action._ !== 'chatActionTyping') {
        if (entries?.delete(key)) {
          if (!entries.size) chats.delete(chat_id);
          publish(chat_id);
        }
        return;
      }
      if (entries?.has(key)) return;
      if (!entries) {
        entries = new Map();
        chats.set(chat_id, entries);
      }
      const entry = {name: ''};
      entries.set(key, entry);
      publish(chat_id);
      if (showNames) void senderName(sender_id).then(name => {
        if (!name || chats.get(chat_id)?.get(key) !== entry) return;
        entry.name = name;
        publish(chat_id);
      });
    },
  };
}

export function typingLabel(names, group, maxWidth) {
  if (!names.length) return '';
  if (names.length > 1) {
    const label = `${names.length} stanno scrivendo…`;
    return stringWidth(label) <= maxWidth ? label : 'Scrivono…';
  }
  const named = `${safeText(names[0]).trim() || 'Qualcuno'} sta scrivendo…`;
  return group && stringWidth(named) <= maxWidth ? named : 'Sta scrivendo…';
}

export function createDraftTyping(send) {
  let chatId = null;
  let lastSignal = 0;
  let timer;

  function stop() {
    clearTimeout(timer);
    if (chatId === null) return;
    const previous = chatId;
    chatId = null;
    void send(previous, false).catch(() => {});
  }

  return {
    edit(id) {
      if (id === null) return;
      if (id !== chatId) stop();
      const now = Date.now();
      if (chatId === null || now - lastSignal >= refreshAfter) {
        chatId = id;
        lastSignal = now;
        void send(id, true).catch(() => {});
      }
      clearTimeout(timer);
      timer = setTimeout(stop, idleAfter);
      timer.unref();
    },
    stop,
  };
}
