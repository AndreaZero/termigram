import {isAbsolute, join, relative, sep} from 'node:path';
import tdl from 'tdl';
import prebuilt from 'prebuilt-tdlib';
import {ask} from './profile.js';
import {imageBytes, localPhoto, maxPhotoBytes} from './images.js';
import {createChatLists} from './chat-lists.js';
import {createClipboardUpload} from './clipboard-upload.js';
import {createMessageAlerts} from './notifications.js';
import {extractLinks} from './links.js';

tdl.configure({tdjson: prebuilt.getTdjson(), verbosityLevel: 0});

export function tdlibVersion() {
  return tdl.execute({_: 'getOption', name: 'version'}).value;
}

function photoOf(message) {
  const content = message.content;
  if (message.self_destruct_type || content.is_secret || content.has_spoiler) return undefined;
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

function normalizeMessage(message) {
  const formatted = message.content.text ?? message.content.caption;
  const text = formatted?.text ?? '';
  return {
    id: message.id,
    date: message.date,
    outgoing: message.is_outgoing,
    sender: message.sender_id,
    text,
    links: extractLinks(text, formatted?.entities),
    photo: photoOf(message),
    type: message.content._,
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
    tdlibParameters: {device_model: 'Termigram', system_language_code: 'it', application_version: '0.1.0', use_message_database: false},
  });
  const lists = createChatLists(client);
  const clipboard = createClipboardUpload(client);
  const messageAlert = createMessageAlerts();
  const listeners = new Set();
  let connection = 'connectionStateConnecting';
  const publish = change => listeners.forEach(listener => listener(change));
  client.on('update', update => {
    void clipboard.update(update);
    const alert = messageAlert(update);
    if (alert && listeners.size) {
      const title = lists.title(alert.chatId) || 'Chat Telegram';
      void senderName(alert.sender).then(author => publish({...alert, type: 'notification', title, author}));
    }
    const listChange = lists.apply(update);
    if (listChange) publish({type: listChange});
    if (update._ === 'updateConnectionState') {
      connection = update.state._;
      publish({type: 'connection'});
    }
    if (['updateNewMessage', 'updateMessageSendSucceeded', 'updateMessageSendFailed'].includes(update._)) {
      publish({type: 'messages', chatId: update.message.chat_id,
        error: update._ === 'updateMessageSendFailed' ? 'Invio fallito. Controlla la chat.' : undefined});
    }
    if (['updateDeleteMessages', 'updateMessageContent'].includes(update._)) {
      publish({type: 'messages', chatId: update.chat_id});
    }
  });
  let loadingError;
  client.on('error', error => { loadingError = error; });
  try {
    process.stdout.write('Accesso Telegram. Se richiesto, inserisci il codice ricevuto e la password 2FA.\n');
    await client.login({
      getPhoneNumber: retry => ask(retry ? 'Numero non valido, riprova: ' : 'Numero con prefisso internazionale: '),
      getAuthCode: retry => ask(retry ? 'Codice non valido, riprova: ' : 'Codice Telegram: ', true),
      getPassword: (_hint, retry) => ask(retry ? 'Password errata, riprova: ' : 'Password 2FA: ', true),
      getEmailAddress: () => ask('Email richiesta da Telegram: '),
      getEmailCode: () => ask('Codice email: ', true),
      confirmOnAnotherDevice: () => process.stdout.write('Controlla la richiesta di accesso nell’app Telegram.\n'),
      getName: () => { throw new Error('Accedi con un numero già registrato su Telegram.'); },
    });
  } catch (error) {
    await client.close().catch(() => {});
    throw loadingError ?? error;
  }

  const names = new Map();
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

  const notificationsReady = await client.invoke({_: 'setOption', name: 'notification_group_count_max',
    value: {_: 'optionValueInteger', value: '15'}}).then(() => true, () => false);

  return {
    folders: lists.folders,
    chats: lists.load,
    chatSnapshot: lists.snapshot,
    connection: () => connection,
    notificationsReady,
    async messages(chatId) {
      const {messages} = await client.invoke({_: 'getChatHistory', chat_id: chatId, from_message_id: 0, offset: 0, limit: 40});
      return Promise.all(messages.map(async message => ({...normalizeMessage(message), author: message.is_outgoing ? 'Tu' : await senderName(message.sender_id)})));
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
      const content = asPhoto ? {_: 'inputMessagePhoto', photo: file, width, height}
        : {_: 'inputMessageDocument', document: file, disable_content_type_detection: true};
      return client.invoke({_: 'sendMessage', chat_id: chatId, input_message_content: content});
    },
    sendClipboardPhoto: clipboard.send,
    async image(file) {
      if ((file.size || file.expected_size) > maxPhotoBytes) throw new Error('Anteprima disponibile fino a 10 MB.');
      const copy = await client.invoke({_: 'downloadFile', file_id: file.id, priority: 16, limit: maxPhotoBytes + 1, synchronous: true});
      try {
        if (!copy.local.is_downloading_completed || !copy.local.path || copy.size > maxPhotoBytes) {
          throw new Error('Download incompleto o immagine troppo grande.');
        }
        return await imageBytes(copy.local.path);
      } finally {
        if (copy.local.can_be_deleted && copy.local.path) {
          const cached = relative(mediaDirectory, copy.local.path);
          if (cached && cached !== '..' && !cached.startsWith(`..${sep}`) && !isAbsolute(cached)) {
            await client.invoke({_: 'deleteFile', file_id: file.id}).catch(() => {});
          }
        }
      }
    },
    close: () => { clipboard.close(); return client.close(); },
  };
}
