import assert from 'node:assert/strict';
import {test} from 'node:test';
import stringWidth from 'string-width';
import {bubbleContentWidth, conversationViewport, inlineAuthor, layoutConversation, presenceLabel, scrollConversation, showChatAuthors, wrapMessageText} from '../src/chat-display.js';
import {extractLinks, linkedSegments} from '../src/links.js';
import {thumbnailRequest, visualContent} from '../src/message-media.js';

test('mostra il mittente nei gruppi quando cambia, distinguendo identità con lo stesso nome', () => {
  const user = {author: 'Alex', sender: {_: 'messageSenderUser', user_id: 2}};
  assert.equal(showChatAuthors({_: 'chatTypePrivate'}), false);
  assert.equal(showChatAuthors({_: 'chatTypeSupergroup', is_channel: true}), false);
  assert.equal(showChatAuthors({_: 'chatTypeSupergroup', is_channel: false}), true);
  assert.equal(showChatAuthors({_: 'chatTypeBasicGroup'}), true);
  assert.equal(inlineAuthor(false, user), '');
  assert.equal(inlineAuthor(true, user), 'Alex');
  assert.equal(inlineAuthor(true, user, user), '');
  assert.equal(inlineAuthor(true, user, {...user, sender: {_: 'messageSenderUser', user_id: 3}}), 'Alex');
  assert.equal(inlineAuthor(true, {...user, outgoing: true}), '');
});

test('usa solo la precisione dell’ultimo accesso condivisa da Telegram', () => {
  const now = new Date(2026, 10, 25, 14, 30);
  const was_online = new Date(2026, 10, 24, 12, 10).getTime() / 1000;
  assert.equal(presenceLabel({_: 'userStatusOffline', was_online}, {now}), 'Ult. accesso ieri 12:10');
  assert.equal(presenceLabel({_: 'userStatusOffline', was_online}, {now, compact: true}), 'ieri 12:10');
  assert.equal(presenceLabel({_: 'userStatusOnline', expires: now.getTime() / 1000 + 30}, {now}), 'Online');
  assert.equal(presenceLabel({_: 'userStatusRecently'}, {now}), 'Ult. accesso di recente');
  assert.equal(presenceLabel({_: 'userStatusEmpty'}, {now}), '');
  assert.equal(presenceLabel({_: 'userStatusOffline', was_online: 0}, {now}), '');
});

test('manda a capo le parole e conserva paragrafi, emoji e link delle didascalie', () => {
  assert.deepEqual(wrapMessageText('Foto dal mare', 10).map(row => row.text), ['Foto dal ', 'mare']);
  const url = 'https://example.org/album/ostia';
  const text = `Foto 👩🏽‍💻\r\n\r\n${url}`;
  const message = {id: 1, date: 1, text, type: 'messagePhoto', media: {label: 'Foto', preview: {file: {id: 7}}}, links: extractLinks(text)};
  const clock = new Intl.DateTimeFormat('it-IT', {hour: '2-digit', minute: '2-digit'});
  const {key} = thumbnailRequest(message, bubbleContentWidth(19));
  const [bubble] = layoutConversation([message], 19, {clock, thumbnailFrames: new Map([[key, ['▀▀']]])});
  const body = bubble.rows.filter(row => 'text' in row);
  assert.equal(bubble.rows[0].image, '▀▀');
  assert.equal(body[0].text, 'Foto 👩🏽‍💻');
  assert.equal(body[1].text, '');
  assert.equal(body.slice(2).map(row => row.text).join(''), url);
  for (const row of body) assert.ok(stringWidth(row.text) <= bubble.width - 2);
  for (const row of body.slice(2)) {
    assert.deepEqual(linkedSegments(row.text, message.links, row.offset), [
      {text: `\x1b]8;;${url}\x07${row.text}\x1b]8;;\x07`, link: true},
    ]);
  }
});

test('mostra la miniatura e l’orario dello sticker o un’etichetta quando manca l’immagine', () => {
  const clock = new Intl.DateTimeFormat('it-IT', {hour: '2-digit', minute: '2-digit'});
  const messages = [
    {id: 2, date: 2, type: 'messageSticker', sticker: {label: 'Sticker', emoji: '🙂', preview: {id: 42}}},
    {id: 1, date: 1, type: 'messageSticker', sticker: {label: 'Sticker video', emoji: '🎞️'}},
  ];
  const row = `\x1b[38;2;255;199;64m${'▀'.repeat(12)}\x1b[0m`;
  const {key} = thumbnailRequest(messages[0], bubbleContentWidth(30));
  const [unavailable, sticker] = layoutConversation(messages, 30, {clock, thumbnailFrames: new Map([[key, [row]]])});

  assert.equal(unavailable.rows[0].text, 'Sticker video 🎞️');
  assert.equal(unavailable.rows.length, 2);
  assert.equal(sticker.rows[0].image, row);
  assert.ok(sticker.rows[1].time);
  assert.equal(sticker.width, 14);
});

test('sceglie una miniatura piccola, protegge gli spoiler e identifica gli altri media', () => {
  const local = {can_be_downloaded: true};
  const thumb = {id: 2, size: 12_000, local};
  const original = {id: 3, size: 850_000, local};
  const photo = {_: 'messagePhoto', photo: {sizes: [{photo: thumb}, {photo: original}]}};
  assert.deepEqual(visualContent(photo, false), {photo: original, media: {label: 'Foto', preview: {file: thumb}}});
  assert.deepEqual(visualContent({...photo, has_spoiler: true}, false), {media: {label: 'Foto con spoiler'}});
  assert.equal(visualContent(photo, true).media.preview, undefined);

  const video = {_: 'messageVideo', video: {duration: 67, file_name: 'mare.mp4', minithumbnail: {data: 'YWJj'}}};
  assert.deepEqual(visualContent(video, false).media, {label: 'Video · 1:07 · mare.mp4', preview: {data: 'YWJj', file: undefined}});
  assert.equal(visualContent({_: 'messageDocument', document: {file_name: 'mappa.pdf', document: {size: 72_000}}}, false).media.label,
    'File · mappa.pdf · 72 KB');
});

test('fa scorrere una bolla più alta della finestra e raggiunge i messaggi precedenti', () => {
  const lines = Array.from({length: 17}, (_, index) => `Riga ${index + 1}`);
  const clock = new Intl.DateTimeFormat('it-IT', {hour: '2-digit', minute: '2-digit', second: '2-digit'});
  const messages = [{id: 2, date: 2, text: lines.join('\n'), outgoing: true}, {id: 1, date: 1, text: 'Ciao'}];
  const bubbles = layoutConversation(messages, 19, {clock});
  const page = 5;
  let position = null;
  const shown = new Set();
  for (let turn = 0; turn < 5; turn++) {
    const {visible} = conversationViewport(bubbles, position, page);
    assert.equal(visible[0].message.id, 2);
    assert.equal(visible[0].rows.length, page);
    visible[0].rows.forEach(row => { if (row.text) shown.add(row.text); });
    position = scrollConversation(bubbles, position, page, 1, true);
  }
  assert.deepEqual([...shown], lines);
  assert.deepEqual(scrollConversation(bubbles, {id: 2, row: 1}, page, -1, false), null);
  const older = scrollConversation(bubbles, null, page, -1, false);
  assert.deepEqual(older, {id: 1, row: 0});
  assert.equal(scrollConversation(bubbles, older, page, -1, false), undefined);
  assert.equal(scrollConversation(layoutConversation(messages.slice(1), 19, {clock}), null, page, 1, true), null);
});
