import sharp from 'sharp';
import {setTimeout as delay} from 'node:timers/promises';
import {fileURLToPath} from 'node:url';
import {localPhoto} from './images.js';
import {extractLinks} from './links.js';
import {historyLimit} from './message-history.js';
import {chatName, isUnread} from './chat-lists.js';

function demoStickerImage() {
  const size = 128;
  const pixels = Buffer.alloc(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const radius = Math.hypot(x - 64, y - 64);
      if (radius > 57) continue;
      const eye = Math.hypot(x - 45, y - 50) < 6 || Math.hypot(x - 83, y - 50) < 6;
      const smile = y > 70 && Math.hypot(x - 64, y - 69) < 23;
      const color = radius > 51 ? [255, 255, 255] : eye || smile ? [29, 28, 54] : [255, 199, 64];
      pixels.set([...color, 255], (y * size + x) * 4);
    }
  }
  return sharp(pixels, {raw: {width: size, height: size, channels: 4}}).webp().toBuffer();
}

export function createDemo() {
  const now = Math.floor(Date.now() / 1000);
  const chats = [
    {id: 1, title: 'Messaggi salvati', unread: 0, pinned: true},
    {id: 2, title: 'Studio', unread: 2, type: {_: 'chatTypePrivate', user_id: 2}},
    {id: 3, title: 'Appunti', unread: 0},
    {id: 4, title: 'Andrea e Marco', unread: 1, type: {_: 'chatTypeBasicGroup'}},
    {id: 5, title: 'Progetti 2025', unread: 1, type: {_: 'chatTypeSupergroup', is_channel: true}},
    {id: 6, title: 'Agent Bro', unread: 0, type: {_: 'chatTypePrivate', user_id: 6}},
  ];
  const folders = [
    {id: 'all', title: 'Tutte'},
    {id: 'folder:1', title: 'Lavoro', colorId: 5},
    {id: 'folder:2', title: 'Personale', colorId: 0},
    {id: 'folder:3', title: 'Da leggere', colorId: 1},
    {id: 'archive', title: 'Archivio'},
  ];
  const members = new Map([['all', [1, 2, 6, 3, 4]], ['folder:1', [2, 1]], ['folder:2', [4, 3, 6]], ['folder:3', [2, 4]], ['archive', [5]]]);
  const linkExample = 'Qui trovi la guida di Telegram e https://core.telegram.org/tdlib/';
  const linkEntities = [{offset: linkExample.indexOf('la guida'), length: 'la guida di Telegram'.length,
    type: {_: 'textEntityTypeTextUrl', url: 'https://telegram.org/faq'}}];
  const stickerSample = {id: 1, sample: 'sticker'};
  const photoSample = {id: 2, sample: 'photo'};
  const history = new Map([
    [1, [
      {id: 6, author: 'Tu', outgoing: true, date: now, text: '', type: 'messageSticker',
        sticker: {emoji: '🙂', label: 'Sticker', preview: stickerSample, original: stickerSample}},
      {id: 3, author: 'Tu', outgoing: true, date: now - 15, text: 'Ultima luce sul mare.', photo: photoSample,
        media: {label: 'Foto', preview: {file: photoSample}}, type: 'messagePhoto'},
      {id: 2, author: 'Tu', outgoing: true, date: now - 60, text: linkExample, links: extractLinks(linkExample, linkEntities), type: 'messageText'},
      {id: 1, author: 'Tu', outgoing: true, date: now - 120, text: 'Uno spazio per tenere foto e promemoria.', type: 'messageText'},
    ]],
    [2, [
      {id: 5, author: 'Giulia', date: now - 30, type: 'messageAudio', text: '',
        audio: {label: 'Audio · Suono di prova', file: {path: fileURLToPath(new URL('./sounds/notification.wav', import.meta.url))}}},
      {id: 2, author: 'Giulia', date: now - 70, type: 'messageText',
        text: 'Le foto sono pronte. Le aggiungo qui nel pomeriggio. 📷\n\nHo tenuto anche gli originali. Dimmi pure se ti serve uno scatto in alta risoluzione.'},
      {id: 1, author: 'Tu', outgoing: true, date: now - 140, text: 'Come sono venute le foto?', type: 'messageText'},
    ]],
    [3, [{id: 1, date: now - 240, text: 'Bozza del prossimo incontro.', type: 'messageDocument',
      media: {label: 'File · appunti.pdf · 32 KB'}}]],
    [4, [
      {id: 4, author: 'Marco', date: now - 95, text: 'Ti giro le foto quando arrivo.', type: 'messageText'},
      {id: 3, author: 'Marco', date: now - 120, text: 'Ho fatto qualche scatto.', type: 'messageText'},
      {id: 2, author: 'Sara', date: now - 190, text: 'Com’è andata?', type: 'messageText'},
    ]],
    [5, [{id: 1, date: now - 600, text: 'Abbiamo aggiornato il calendario del progetto.', type: 'messageText'}]],
    [6, [
      {id: 2, date: now - 40, text: 'Ciao Andrea, dimmi pure su cosa vuoi lavorare.', type: 'messageText'},
      {id: 1, date: now - 110, outgoing: true, text: 'Ciao Bro!', type: 'messageText'},
    ]],
  ]);
  const listeners = new Set();
  const inbox = new Map();
  let lastId = 6;
  let lastFileId = 2;
  let incomingTimer;
  let broTimer;
  let studioTyping = false;
  function add(chatId, message, outgoing = true) {
    history.set(chatId, [{...message, id: ++lastId, outgoing, date: Math.floor(Date.now() / 1000)}, ...history.get(chatId)]);
    listeners.forEach(callback => callback({type: 'messages', chatId, incoming: !outgoing}));
  }

  const chatById = id => chats.find(chat => chat.id === id);
  function chatSnapshot(folderId, limit) {
    const ids = members.get(folderId) ?? [];
    return {items: ids.slice(0, limit).map(chatById), more: ids.length > limit};
  }

  function inboxSnapshot(unreadOnly) {
    const items = chats.filter(chat => !unreadOnly || isUnread(chat)).sort((a, b) =>
      (history.get(b.id)[0]?.date ?? 0) - (history.get(a.id)[0]?.date ?? 0));
    return {items, more: false};
  }

  function markChatRead(chatId) {
    const chat = chatById(chatId);
    inbox.set(chatId, history.get(chatId)[0]?.id ?? 0);
    if (chat.unread) {
      chat.unread = 0;
      listeners.forEach(callback => callback({type: 'chats'}));
    }
  }

  return {
    folders: () => folders,
    connection: () => 'connectionStateReady',
    chatSnapshot,
    inboxSnapshot,
    async loadInbox(unreadOnly, signal) { await delay(240, undefined, {signal}); return inboxSnapshot(unreadOnly); },
    async findChats(query) { return chats.filter(chat => chatName(chat.title).includes(chatName(query))); },
    chat: chatById,
    agentBro: (chatId = 6) => chatById(chatId ?? 6),
    async chats(folderId, limit) { await delay(360); return chatSnapshot(folderId, limit); },
    async openChat() {},
    presence: chatId => chatId === 2 ? {_: 'userStatusOffline', was_online: now - 300} : undefined,
    typing: chatId => chatId === 2 && studioTyping ? ['Giulia'] : chatId === 6 && broTimer ? ['Agent Bro'] : [],
    readInbox: chatId => inbox.get(chatId) ?? 0,
    readOutbox: chatId => chatId === 1 ? 2 : 0,
    async markChatRead(chatId) { markChatRead(chatId); },
    async readFolder(folderId) { for (const id of members.get(folderId)) markChatRead(id); },
    async readChat(chatId, messageId) {
      if (messageId <= (inbox.get(chatId) ?? 0)) return;
      inbox.set(chatId, messageId);
      const chat = chats.find(item => item.id === chatId);
      if (chat.unread && messageId >= history.get(chatId)[0]?.id) {
        chat.unread = 0;
        listeners.forEach(callback => callback({type: 'chats'}));
      }
    },
    async messages(chatId, {before} = {}) {
      const messages = history.get(chatId);
      return (before ? messages.filter(message => message.id < before) : messages).slice(0, historyLimit);
    },
    subscribe(callback) { listeners.add(callback); return () => listeners.delete(callback); },
    simulateIncoming() {
      if (incomingTimer) return;
      const chat = chats[1];
      studioTyping = true;
      listeners.forEach(callback => callback({type: 'typing', chatId: chat.id}));
      incomingTimer = setTimeout(() => {
        incomingTimer = undefined;
        studioTyping = false;
        const message = {id: ++lastId, author: 'Giulia', date: Math.floor(Date.now() / 1000),
          text: 'Questo è un messaggio di prova.', type: 'messageText'};
        history.set(chat.id, [message, ...history.get(chat.id)]);
        chat.unread++;
        listeners.forEach(callback => {
          callback({type: 'typing', chatId: chat.id});
          callback({type: 'chats'});
          callback({type: 'messages', chatId: chat.id, incoming: true});
          callback({type: 'notification', chatId: chat.id, id: message.id, title: chat.title, author: message.author, audible: true});
        });
      }, 3500);
    },
    async sendText(chatId, text) {
      add(chatId, {text, links: extractLinks(text), type: 'messageText'});
      if (chatId !== 6) return;
      clearTimeout(broTimer);
      broTimer = setTimeout(() => {
        broTimer = undefined;
        add(chatId, {text: 'Ho ricevuto il messaggio. Questa è una risposta della demo.', type: 'messageText'}, false);
        listeners.forEach(callback => callback({type: 'typing', chatId}));
      }, 1200);
      listeners.forEach(callback => callback({type: 'typing', chatId}));
    },
    async sendPhoto(chatId, value) {
      const {path} = await localPhoto(value);
      const photo = {id: ++lastFileId, path};
      add(chatId, {text: '', photo, media: {label: 'Foto', preview: {file: photo}}, type: 'messagePhoto'});
    },
    async sendClipboardPhoto(chatId, data) {
      const photo = {id: ++lastFileId, data};
      add(chatId, {text: '', photo, media: {label: 'Screenshot', preview: {file: photo}}, type: 'messagePhoto'});
    },
    async audio(_chatId, message, play) { await play(message.audio.file.path); },
    async image({path, data, sample}) {
      if (data) return data;
      if (path) return path;
      if (sample === 'sticker') return demoStickerImage();
      const width = 192;
      const height = 96;
      const pixels = Buffer.alloc(width * height * 3);
      for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
          const p = (y * width + x) * 3;
          const sun = Math.hypot(x - 133, y - 32) < 16;
          const land = y > 65 + Math.sin(x / 21) * 9;
          pixels[p] = sun ? 255 : land ? 17 : 50 + y * 2;
          pixels[p + 1] = sun ? 210 : land ? 72 + (x % 35) : 54 + y;
          pixels[p + 2] = sun ? 127 : land ? 93 : 124;
        }
      }
      return sharp(pixels, {raw: {width, height, channels: 3}}).png().toBuffer();
    },
    async close() { clearTimeout(incomingTimer); clearTimeout(broTimer); },
  };
}
