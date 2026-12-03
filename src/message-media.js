import {availableImage, maxThumbnailBytes, thumbnailFile} from './images.js';

const visualTypes = {
  messagePhoto: ['Foto', 'photo'],
  messageVideo: ['Video', 'video'],
  messageVideoNote: ['Videomessaggio', 'video_note'],
  messageAnimation: ['GIF', 'animation'],
};

const otherLabels = {
  messageExpiredPhoto: 'Foto scaduta', messageExpiredVideo: 'Video scaduto',
  messageExpiredVideoNote: 'Videomessaggio scaduto', messageUnsupported: 'Contenuto non supportato',
  messagePaidMedia: 'Contenuto a pagamento', messageGame: 'Gioco', messageStory: 'Storia',
  messageDice: 'Dado', messageCall: 'Chiamata', messagePinMessage: 'Messaggio fissato',
  messageChatAddMembers: 'Nuovi membri', messageChatDeleteMember: 'Membro rimosso',
  messageChatChangeTitle: 'Titolo della chat modificato', messageChatChangePhoto: 'Foto della chat modificata',
  messageChatDeletePhoto: 'Foto della chat rimossa', messageChatJoinByLink: 'Ingresso tramite invito',
  messageForumTopicCreated: 'Nuovo argomento', messageGift: 'Regalo', messageInvoice: 'Fattura',
};

function miniPhoto(media, file) {
  const data = media?.minithumbnail?.data;
  // Telegram sends a small JPEG in the message itself. Ignore oversized or malformed values.
  if (typeof data === 'string' && data.length <= 8192 && /^[A-Za-z0-9+/]+={0,2}$/u.test(data)) return {data, file};
  return file ? {file} : undefined;
}

function boundedPhotoSizes(photo) {
  return (photo?.sizes ?? []).map(({photo: file}) => file).filter(Boolean);
}

function mediaLabel(...parts) {
  return parts.filter(Boolean).join(' · ');
}

function durationLabel(seconds) {
  return seconds > 0 ? `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}` : '';
}

function sizeLabel(bytes) {
  if (bytes >= 1_000_000) return `${(bytes / 1_000_000).toFixed(1)} MB`;
  if (bytes >= 1000) return `${Math.round(bytes / 1000)} KB`;
  return bytes > 0 ? `${bytes} B` : '';
}

export function visualContent(content, selfDestruct) {
  const visual = visualTypes[content._];
  const protectedMedia = selfDestruct || content.is_secret || content.has_spoiler;
  if (visual) {
    const [label, field] = visual;
    if (protectedMedia) return {media: {label: content.has_spoiler ? `${label} con spoiler` : `${label} · protetto`}};
    const value = content[field];
    const sizes = field === 'photo' ? boundedPhotoSizes(value) : [];
    const photo = sizes.findLast(file => availableImage(file));
    const thumbnail = thumbnailFile(value?.thumbnail, maxThumbnailBytes)
      ?? sizes.find(file => availableImage(file, maxThumbnailBytes));
    const preview = miniPhoto(value, thumbnail);
    return {photo, media: {label: mediaLabel(label, durationLabel(value?.duration), value?.file_name), preview}};
  }
  if (content._ === 'messageDocument') {
    const document = content.document;
    const image = /^image\/(jpeg|png|webp)$/iu.test(document.mime_type) || /\.(jpe?g|png|webp)$/iu.test(document.file_name);
    const kind = image ? 'Immagine' : 'File';
    if (protectedMedia) return {media: {label: `${kind} · protetto`}};
    const file = document.document;
    const photo = image ? availableImage(file) : undefined;
    const thumbnail = image ? thumbnailFile(document.thumbnail, maxThumbnailBytes) ?? availableImage(file, maxThumbnailBytes) : undefined;
    return {photo, media: {label: mediaLabel(kind, document.file_name, sizeLabel(file?.size || file?.expected_size)),
      preview: image ? miniPhoto(document, thumbnail) : undefined}};
  }
  if (content._ === 'messagePoll') return {media: {label: 'Sondaggio', details: [content.poll.question, ...content.poll.options.map(option => option.text)]
    .map(value => typeof value === 'string' ? value : value?.text).filter(Boolean)}};
  if (content._ === 'messageLocation' || content._ === 'messageVenue') {
    const location = content.location ?? content.venue?.location;
    const coordinates = location ? `${location.latitude.toFixed(5)}, ${location.longitude.toFixed(5)}` : '';
    return {media: {label: mediaLabel('Posizione', content.venue?.title, content.venue?.address || coordinates)}};
  }
  if (content._ === 'messageContact') {
    const contact = content.contact;
    return {media: {label: mediaLabel('Contatto', [contact.first_name, contact.last_name].filter(Boolean).join(' '), contact.phone_number)}};
  }
  const label = otherLabels[content._];
  return label ? {media: {label}} : {};
}

export function thumbnailSource(message) {
  return message.sticker?.preview ? {file: message.sticker.preview} : message.media?.preview;
}

export function thumbnailRequest(message, width, background) {
  const source = thumbnailSource(message);
  const id = source?.data ?? source?.file?.id;
  if (id == null) return;
  const columns = Math.min(width, message.sticker ? 12 : width >= 20 ? 20 : 12);
  const rows = message.sticker ? 4 : 5;
  return {source, columns, rows, key: `${columns}/${rows}/${background ?? ''}/${id}`};
}

export async function loadThumbnail(service, source, inline) {
  if (source.data) return Buffer.from(source.data, 'base64');
  return service.image(source.file, {inline});
}
