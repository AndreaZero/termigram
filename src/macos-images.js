import {execFile} from 'node:child_process';
import {mkdtemp, rm, writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {promisify} from 'node:util';
import {inspectImage, maxPhotoBytes, maxPhotoPixels, previewPng} from './images.js';

const run = promisify(execFile);
const clipboardScript = `
ObjC.import('AppKit');
function run() {
  const pasteboard = $.NSPasteboard.generalPasteboard;
  if (pasteboard.isNil()) throw new Error('Pasteboard unavailable');

  let png = pasteboard.dataForType($.NSPasteboardTypePNG);
  if (png.isNil()) {
    const tiff = pasteboard.dataForType($.NSPasteboardTypeTIFF);
    if (!tiff.isNil()) {
      const bitmap = $.NSBitmapImageRep.alloc.initWithData(tiff);
      if (bitmap.isNil()) throw new Error('Invalid TIFF');
      if (bitmap.pixelsWide * bitmap.pixelsHigh > ${maxPhotoPixels}) return 'large';
      png = bitmap.representationUsingTypeProperties($.NSBitmapImageFileTypePNG, $.NSDictionary.dictionary);
      if (png.isNil()) throw new Error('Invalid PNG');
    }
  }
  if (!png.isNil()) {
    if (png.length > ${maxPhotoBytes}) return 'large';
    return 'image:' + ObjC.unwrap(png.base64EncodedStringWithOptions(0));
  }

  const text = ObjC.unwrap(pasteboard.stringForType($.NSPasteboardTypeString));
  return typeof text === 'string' ? 'text:' + JSON.stringify(text.slice(0, 4096)) : '';
}
`;

export async function readMacClipboard() {
  let result;
  try {
    const {stdout} = await run('/usr/bin/osascript', ['-l', 'JavaScript', '-e', clipboardScript], {
      timeout: 7000,
      maxBuffer: Math.ceil(maxPhotoBytes * 4 / 3) + 1024,
    });
    result = stdout.trim();
  } catch {
    throw new Error('Non riesco a leggere gli appunti di macOS. Riprova da un terminale nella sessione grafica.');
  }
  if (result === 'large') throw new Error('Screenshot oltre il limite di 10 MB o 24 megapixel.');
  if (result.startsWith('text:')) return {text: JSON.parse(result.slice(5))};
  if (!result.startsWith('image:')) return {};
  const data = Buffer.from(result.slice(6), 'base64');
  const {width, height, format} = await inspectImage(data);
  if (format !== 'png') throw new Error('macOS non ha restituito uno screenshot PNG valido.');
  return {image: {data, width, height}};
}

export async function showMacImage(input, {signal} = {}) {
  const data = await previewPng(input);
  signal?.throwIfAborted();
  const directory = await mkdtemp(join(tmpdir(), 'termigram-photo-'));
  const path = join(directory, 'Foto.png');
  try {
    await writeFile(path, data, {mode: 0o600});
    await run('/usr/bin/qlmanage', ['-p', path], {signal});
  } catch {
    signal?.throwIfAborted();
    throw new Error('Non riesco ad aprire la foto in Anteprima rapida.');
  } finally {
    await rm(directory, {recursive: true, force: true});
  }
}
