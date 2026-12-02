import assert from 'node:assert/strict';
import {test} from 'node:test';
import {stickerContent} from '../src/stickers.js';

const original = {id: 1, size: 600, local: {can_be_downloaded: true}};
const preview = {id: 2, size: 0, expected_size: 200, local: {is_downloading_completed: true}};
const thumbnail = {format: {_: 'thumbnailFormatWebp'}, file: preview};

function message(format, thumbnail) {
  return {_: 'messageSticker', sticker: {format: {_: format}, emoji: '🙂', sticker: original, thumbnail}};
}

test('usa il WebP completo per aprire lo sticker statico e la miniatura nella chat', () => {
  assert.deepEqual(stickerContent(message('stickerFormatWebp', thumbnail)), {label: 'Sticker', emoji: '🙂', original, preview});
  assert.equal(stickerContent(message('stickerFormatWebp')).preview, original);
});

test('usa solo le miniature compatibili per gli sticker animati e video', () => {
  const animated = stickerContent(message('stickerFormatTgs', thumbnail));
  assert.equal(animated.label, 'Sticker animato');
  assert.equal(animated.preview, preview);
  assert.equal(animated.original, undefined);

  const video = stickerContent(message('stickerFormatWebm', {...thumbnail, format: {_: 'thumbnailFormatJpeg'}}));
  assert.equal(video.label, 'Sticker video');
  assert.equal(video.preview, preview);
  assert.equal(video.original, undefined);
  assert.equal(stickerContent(message('stickerFormatWebm', {...thumbnail, format: {_: 'thumbnailFormatWebm'}})).preview, undefined);
  assert.equal(stickerContent(message('stickerFormatTgs')).preview, undefined);
});

test('esclude file protetti, troppo grandi o non scaricabili', () => {
  const content = message('stickerFormatWebp', thumbnail);
  assert.deepEqual(stickerContent(content, true), {label: 'Sticker protetto'});
  assert.deepEqual(stickerContent({...content, is_secret: true}), {label: 'Sticker protetto'});
  const oversized = {...thumbnail, file: {...preview, expected_size: 10_000_001}};
  assert.equal(stickerContent(message('stickerFormatWebp', oversized)).preview, original);
  const unavailable = {...thumbnail, file: {...preview, local: {}}};
  assert.equal(stickerContent(message('stickerFormatTgs', unavailable)).preview, undefined);
  assert.equal(stickerContent({_: 'messageDocument'}), undefined);
});
