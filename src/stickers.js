import {availableImage, thumbnailFile} from './images.js';

export function stickerContent(content, selfDestruct) {
  if (content._ !== 'messageSticker') return;
  if (selfDestruct || content.is_secret) return {label: 'Sticker protetto'};

  const {format, emoji, sticker, thumbnail} = content.sticker;
  const type = format?._;
  const label = type === 'stickerFormatTgs' ? 'Sticker animato' : type === 'stickerFormatWebm' ? 'Sticker video' : 'Sticker';
  const original = type === 'stickerFormatWebp' ? availableImage(sticker) : undefined;
  const preview = thumbnailFile(thumbnail);
  return {label, emoji, original, preview: preview ?? original};
}
