import {open} from 'node:fs/promises';
import {isAbsolute, resolve} from 'node:path';
import sharp from 'sharp';

export const maxPhotoBytes = 10_000_000;
export const maxPhotoPixels = 24_000_000;
export const maxThumbnailBytes = 512_000;
const formats = new Set(['jpeg', 'png', 'webp']);
const thumbnailFormats = new Set(['thumbnailFormatWebp', 'thumbnailFormatJpeg', 'thumbnailFormatPng']);
const decode = input => sharp(input, {limitInputPixels: maxPhotoPixels});

export function availableImage(file, maxBytes = maxPhotoBytes) {
  return file?.local && (file.local.can_be_downloaded || file.local.is_downloading_completed)
    && (file.size || file.expected_size || 0) <= maxBytes ? file : undefined;
}

export function thumbnailFile(thumbnail, maxBytes) {
  return thumbnailFormats.has(thumbnail?.format?._) ? availableImage(thumbnail.file, maxBytes) : undefined;
}

export async function imageBytes(path) {
  const file = await open(path, 'r');
  try {
    const info = await file.stat();
    if (!info.isFile() || !info.size || info.size > maxPhotoBytes) throw new Error('Scegli un file immagine fino a 10 MB.');
    const data = Buffer.alloc(info.size + 1);
    const {bytesRead} = await file.read({buffer: data, position: 0});
    if (bytesRead !== info.size) throw new Error('Il file è cambiato durante la lettura. Riprova.');
    return data.subarray(0, bytesRead);
  } finally {
    await file.close();
  }
}

function validatedDecoder(data) {
  if (!data.length || data.length > maxPhotoBytes) throw new Error('L’immagine supera il limite di 10 MB o è vuota.');
  const jpeg = data[0] === 0xff && data[1] === 0xd8 && data[2] === 0xff;
  const png = data.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
  const webp = data.toString('ascii', 0, 4) === 'RIFF' && data.toString('ascii', 8, 12) === 'WEBP';
  if (!jpeg && !png && !webp) throw new Error('Formato immagine non supportato.');
  return decode(data);
}

async function decoderFor(input) {
  if (typeof input !== 'string') return validatedDecoder(input);
  if (!isAbsolute(input)) throw new Error('Percorso immagine non valido.');
  return validatedDecoder(await imageBytes(input));
}

export async function inspectImage(input) {
  const {width, height, format} = await (await decoderFor(input)).metadata();
  if (!formats.has(format)) throw new Error('Scegli un’immagine JPEG, PNG o WebP.');
  return {width, height, format};
}

export async function localPhoto(value) {
  const path = resolve(value.trim().replace(/^"(.*)"$/, '$1'));
  const {width, height, format} = await inspectImage(path);
  const asPhoto = format === 'jpeg' && width + height <= 10000 && Math.max(width, height) <= Math.min(width, height) * 20;
  return {path, width, height, asPhoto};
}

export async function previewImage(input, cols, rows, background = '#171c26') {
  const image = await decoderFor(input);
  const {data, info} = await image.rotate().resize(cols, rows * 2, {fit: 'inside'}).flatten({background})
    .toColourspace('srgb').raw().toBuffer({resolveWithObject: true});
  const matte = background.slice(1).match(/../g).map(value => parseInt(value, 16)).join(';');
  const rgb = (x, y) => {
    const offset = (y * info.width + x) * info.channels;
    return y < info.height ? `${data[offset]};${data[offset + 1]};${data[offset + 2]}` : matte;
  };
  const lines = [];
  for (let y = 0; y < info.height; y += 2) {
    let line = '';
    for (let x = 0; x < info.width; x++) {
      line += `\x1b[38;2;${rgb(x, y)}m\x1b[48;2;${rgb(x, y + 1)}m▀`;
    }
    lines.push(`${line}\x1b[0m`);
  }
  return lines.join('\n');
}

export async function sixelPixels(input, width, height) {
  return (await decoderFor(input)).rotate().resize(width, height, {fit: 'inside', withoutEnlargement: true})
    .flatten({background: '#171c26'}).toColourspace('srgb').ensureAlpha().raw().toBuffer({resolveWithObject: true});
}

export async function previewPng(input) {
  return (await decoderFor(input)).rotate().png().toBuffer();
}
