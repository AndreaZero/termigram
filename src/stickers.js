import {maxPhotoBytes} from './images.js';

const thumbnailFormats = new Set(['thumbnailFormatWebp', 'thumbnailFormatJpeg', 'thumbnailFormatPng']);

function availableImage(file) {
  return file?.local && (file.local.can_be_downloaded || file.local.is_downloading_completed)
    && (file.size || file.expected_size) <= maxPhotoBytes ? file : undefined;
}

export function stickerContent(content, selfDestruct) {
  if (content._ !== 'messageSticker') return;
  if (selfDestruct || content.is_secret) return {label: 'Sticker protetto'};

  const {format, emoji, sticker, thumbnail} = content.sticker;
  const type = format?._;
  const label = type === 'stickerFormatTgs' ? 'Sticker animato' : type === 'stickerFormatWebm' ? 'Sticker video' : 'Sticker';
  const original = type === 'stickerFormatWebp' ? availableImage(sticker) : undefined;
  const preview = thumbnailFormats.has(thumbnail?.format?._) ? availableImage(thumbnail.file) : undefined;
  return {label, emoji, original, preview: preview ?? original};
}
