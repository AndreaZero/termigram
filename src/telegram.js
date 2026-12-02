import {isAbsolute, join, relative, sep} from 'node:path';
import debug from 'debug';
import tdl from 'tdl';
import prebuilt from 'prebuilt-tdlib';
import {ask} from './profile.js';
import {imageBytes, localPhoto, maxPhotoBytes} from './images.js';
import {createChatLists} from './chat-lists.js';
import {createClipboardUpload} from './clipboard-upload.js';
import {createMessageAlerts} from './notifications.js';
import {extractLinks} from './links.js';
import {createChatReading} from './chat-reading.js';
import {fetchChatHistory} from './message-history.js';
import {showChatAuthors} from './chat-display.js';
import {createChatTyping} from './chat-typing.js';
import {audioContent} from './audio.js';
import {stickerContent} from './stickers.js';

// TDLib requests and updates can contain credentials and private messages.
if (process.env.DEBUG) debug.enable(`${process.env.DEBUG},-tdl,-tdl:*`);
tdl.configure({tdjson: prebuilt.getTdjson(), verbosityLevel: 0});

export function tdlibVersion() {
  return tdl.execute({_: 'getOption', name: 'version'}).value;
}

function photoOf(content, selfDestruct) {
  if (selfDestruct || content.is_secret || content.has_spoiler) return undefined;
  if (content._ === 'messagePhoto') {
    return [...content.photo.sizes].reverse().find(({photo}) =>
      (photo.size || photo.expected_size) <= maxPhotoBytes &&
      (photo.local.can_be_downloaded || photo.local.is_downloading_completed))?.photo;
  }
  if (content._ === 'messageDocument' && (/^image\/(jpeg|png|webp)$/i.test(content.document.mime_type)
    || /\.(jpe?g|png|webp)$/i.test(content.document.file_name))) {
    return content.document.document;
  }
}

function messageContent(content, selfDestruct) {
  const formatted = content.text ?? content.caption;
  const text = formatted?.text ?? (content._ === 'messageAnimatedEmoji' ? content.emoji ?? '' : '');
  const audio = audioContent(content, selfDestruct);
  return {text, links: extractLinks(text, formatted?.entities), photo: audio ? undefined : photoOf(content, selfDestruct),
    audio, sticker: stickerContent(content, selfDestruct), type: content._};
}

function normalizeMessage(message) {
  const selfDestruct = Boolean(message.self_destruct_type);
  return {
    id: message.id,
    date: message.date,
    outgoing: message.is_outgoing,
    sender: message.sender_id,
    ...messageContent(message.content, selfDestruct),
    selfDestruct,
    sending: message.sending_state?._,
  };
}

export async function openTelegram(profile) {
  const {directory, ...credentials} = profile;
  const mediaDirectory = join(directory, 'media');
  const client = tdl.createClient({
    ...credentials,
    databaseDirectory: join(directory, 'database'),
    filesDirectory: mediaDirectory,
    tdlibParameters: {device_model: 'Termigram', system_language_code: 'it', application_version: '0.1.0', use_message_database: true},
  });
  const lists = createChatLists(client);
  const reading = createChatReading(request => client.invoke(request), lists.readInbox);
  const clipboard = createClipboardUpload(client);
  const messageAlert = createMessageAlerts();
  const listeners = new Set();
  const statuses = new Map();
  const names = new Map();
  const imageDownloads = new Map();
  let openChatId = null;
  let selfId;
  let connection = 'connectionStateConnecting';
  const publish = change => listeners.forEach(listener => listener(change));
  const typing = createChatTyping(chatId => publish({type: 'typing', chatId}), senderName);
  const publishPresence = userId => {
    if (userId === lists.privateUserId(openChatId)) publish({type: 'presence', chatId: openChatId});
  };
  client.on('update', update => {
    void clipboard.update(update);
    const alert = messageAlert(update);
    if (alert && listeners.size) {
      const title = lists.title(alert.chatId) || 'Chat Telegram';
      void senderName(alert.sender).then(author => publish({...alert, type: 'notification', title, author}));
    }
    const listChange = lists.apply(update);
    if (listChange) publish({type: listChange, chatId: update.chat_id});
    if (update._ === 'updateUser') {
      const {id, status, type} = update.user;
      if (type?._ === 'userTypeRegular') {
        statuses.set(id, status);
        publishPresence(id);
      } else if (statuses.delete(id)) publishPresence(id);
    }
    if (update._ === 'updateUserStatus' && statuses.has(update.user_id)) {
      statuses.set(update.user_id, update.status);
      publishPresence(update.user_id);
    }
    if (update._ === 'updateConnectionState') {
      connection = update.state._;
      if (connection === 'connectionStateWaitingForNetwork') typing.clear();
      publish({type: 'connection'});
    }
    if (update._ === 'updateChatAction') typing.update(update, selfId, showChatAuthors(lists.type(update.chat_id)));
    if (['updateNewMessage', 'updateMessageSendSucceeded', 'updateMessageSendFailed'].includes(update._)) {
      publish({type: 'messages', chatId: update.message.chat_id,
        incoming: update._ === 'updateNewMessage' && !update.message.is_outgoing,
        error: update._ === 'updateMessageSendFailed' ? 'Invio fallito. Controlla la chat.' : undefined});
    }
    if (update._ === 'updateChatLastMessage') {
      publish({type: 'messages', chatId: update.chat_id});
    }
    if (update._ === 'updateMessageContent') {
      publish({type: 'messages', chatId: update.chat_id, edit: {id: update.message_id,
        apply: message => ({...message, ...messageContent(update.new_content, message.selfDestruct)})}});
    }
    if (update._ === 'updateDeleteMessages' && !update.from_cache) {
      publish({type: 'messages', chatId: update.chat_id, removedIds: update.message_ids});
    }
  });
  let rejectStartup;
  const startupError = new Promise((_, reject) => { rejectStartup = reject; });
  client.on('error', error => rejectStartup?.(error));
  try {
    process.stdout.write('Apro la sessione Telegram…\n');
    await Promise.race([startupError, client.login({
      getPhoneNumber: retry => ask(retry ? 'Numero non valido, riprova: ' : 'Numero con prefisso internazionale: '),
      getAuthCode: retry => ask(retry ? 'Codice non valido, riprova: ' : 'Codice Telegram: ', true),
      getPassword: (_hint, retry) => ask(retry ? 'Password errata, riprova: ' : 'Password 2FA: ', true),
      getEmailAddress: () => ask('Email richiesta da Telegram: '),
      getEmailCode: () => ask('Codice email: ', true),
      confirmOnAnotherDevice: () => process.stdout.write('Controlla la richiesta di accesso nell’app Telegram.\n'),
      getName: () => { throw new Error('Accedi con un numero già registrato su Telegram.'); },
    })]);
  } catch (error) {
    await client.close().catch(() => {});
    throw error;
  } finally {
    rejectStartup = undefined;
  }

  async function senderName(sender) {
    if (!sender) return '';
    const user = sender._ === 'messageSenderUser';
    const id = user ? sender.user_id : sender.chat_id;
    const key = `${sender._}/${id}`;
    if (!names.has(key)) {
      const request = user ? {_: 'getUser', user_id: id} : {_: 'getChat', chat_id: id};
      names.set(key, client.invoke(request).then(value => user ? [value.first_name, value.last_name].filter(Boolean).join(' ') : value.title)
        .catch(() => ''));
    }
    return names.get(key);
  }

  const prepareMessages = async (messages, showAuthors) => showAuthors
    ? Promise.all(messages.map(async message => ({...normalizeMessage(message),
      author: message.is_outgoing ? undefined : await senderName(message.sender_id)})))
    : messages.map(normalizeMessage);

  const [me, notificationsReady] = await Promise.all([
    client.invoke({_: 'getMe'}).catch(() => null),
    client.invoke({_: 'setOption', name: 'notification_group_count_max',
      value: {_: 'optionValueInteger', value: '15'}}).then(() => true, () => false),
  ]);
  if (me) {
    selfId = me.id;
    lists.setSelfUser(selfId);
  }

  async function withDownloadedFile(file, use, {maxBytes = 0, signal} = {}) {
    signal?.throwIfAborted();
    const cancel = () => { void client.invoke({_: 'cancelDownloadFile', file_id: file.id}).catch(() => {}); };
    signal?.addEventListener('abort', cancel, {once: true});
    let copy;
    try {
      copy = await client.invoke({_: 'downloadFile', file_id: file.id, priority: 16,
        limit: maxBytes ? maxBytes + 1 : 0, synchronous: true});
    } finally {
      signal?.removeEventListener('abort', cancel);
    }
    try {
      signal?.throwIfAborted();
      if (!copy.local.is_downloading_completed || !copy.local.path || maxBytes && copy.size > maxBytes) {
        throw new Error('Download incompleto o file troppo grande.');
      }
      return await use(copy.local.path);
    } finally {
      if (copy.local.can_be_deleted && copy.local.path) {
        const cached = relative(mediaDirectory, copy.local.path);
        if (cached && cached !== '..' && !cached.startsWith(`..${sep}`) && !isAbsolute(cached)) {
          await client.invoke({_: 'deleteFile', file_id: file.id}).catch(() => {});
        }
      }
    }
  }

  return {
    folders: lists.folders,
    chats: lists.load,
    chatSnapshot: lists.snapshot,
    connection: () => connection,
    notificationsReady,
    openChat(chatId) { openChatId = chatId; return reading.open(chatId); },
    presence: chatId => statuses.get(lists.privateUserId(chatId)),
    typing: typing.names,
    async sendTyping(chatId, composing) {
      const type = lists.type(chatId);
      if (connection !== 'connectionStateReady' || !(lists.privateUserId(chatId) || showChatAuthors(type) || type?._ === 'chatTypeSecret')) return;
      await client.invoke({_: 'sendChatAction', chat_id: chatId, action: composing ? {_: 'chatActionTyping'} : null});
    },
    readChat: reading.read,
    readInbox: lists.readInbox,
    readOutbox: lists.readOutbox,
    async messages(chatId, {before, onFirstPage, signal} = {}) {
      const showAuthors = showChatAuthors(lists.type(chatId));
      const messages = await fetchChatHistory(request => client.invoke(request), chatId, {before, signal,
        onFirstPage: onFirstPage && (page => { void prepareMessages(page, showAuthors).then(onFirstPage).catch(() => {}); }),
      });
      return prepareMessages(messages, showAuthors);
    },
    subscribe(callback) {
      listeners.add(callback);
      return () => listeners.delete(callback);
    },
    async sendText(chatId, text) {
      return client.invoke({_: 'sendMessage', chat_id: chatId, input_message_content: {
        _: 'inputMessageText', text: {_: 'formattedText', text, entities: []},
      }});
    },
    async sendPhoto(chatId, value) {
      const {path, width, height, asPhoto} = await localPhoto(value);
      const file = {_: 'inputFileLocal', path};
      const content = asPhoto
        ? {_: 'inputMessagePhoto', photo: {_: 'inputPhoto', photo: file, width, height}}
        : {_: 'inputMessageDocument', document: {_: 'inputDocument', document: file, disable_content_type_detection: true}};
      return client.invoke({_: 'sendMessage', chat_id: chatId, input_message_content: content});
    },
    sendClipboardPhoto: clipboard.send,
    async image(file) {
      if ((file.size || file.expected_size) > maxPhotoBytes) throw new Error('Anteprima disponibile fino a 10 MB.');
      // The inline sticker preview and the viewer can request the same TDLib file.
      if (!imageDownloads.has(file.id)) {
        const download = withDownloadedFile(file, imageBytes, {maxBytes: maxPhotoBytes})
          .finally(() => imageDownloads.delete(file.id));
        imageDownloads.set(file.id, download);
      }
      return imageDownloads.get(file.id);
    },
    async audio(chatId, message, play, signal) {
      await withDownloadedFile(message.audio.file, play, {signal});
      if (message.type === 'messageVoiceNote' && !message.outgoing && !signal.aborted) {
        void client.invoke({_: 'openMessageContent', chat_id: chatId, message_id: message.id}).catch(() => {});
      }
    },
    close: () => { typing.clear(); clipboard.close(); return client.close(); },
  };
}
