import stringWidth from 'string-width';
import {safeText} from './links.js';

const presenceClock = new Intl.DateTimeFormat('it-IT', {hour: '2-digit', minute: '2-digit'});
const presenceDay = new Intl.DateTimeFormat('it-IT', {day: 'numeric', month: 'short'});
const presenceDate = new Intl.DateTimeFormat('it-IT', {day: 'numeric', month: 'short', year: 'numeric'});
const graphemes = new Intl.Segmenter('it', {granularity: 'grapheme'});

export function showChatAuthors(type) {
  return type?._ === 'chatTypeBasicGroup' || (type?._ === 'chatTypeSupergroup' && !type.is_channel);
}

export function inlineAuthor(showAuthors, message, previous) {
  if (!showAuthors || message.outgoing || !message.author) return '';
  const sameSender = !previous?.outgoing && previous?.author === message.author
    && previous?.sender?._ === message.sender?._
    && previous?.sender?.user_id === message.sender?.user_id
    && previous?.sender?.chat_id === message.sender?.chat_id;
  return sameSender ? '' : message.author;
}

export function wrapMessageText(text, width) {
  const rows = [];
  let offset = 0;
  for (const paragraph of text.split(/\r\n|\r|\n/u)) {
    let start = 0;
    let cells = 0;
    let breakAt = 0;
    let breakWidth = 0;
    for (const {segment, index} of graphemes.segment(paragraph)) {
      const printable = safeText(segment);
      const length = stringWidth(printable);
      if (cells && cells + length > width) {
        const wordFits = breakAt > start && cells - breakWidth + length <= width;
        const end = wordFits ? breakAt : index;
        rows.push({offset: offset + start, text: paragraph.slice(start, end)});
        start = end;
        cells = wordFits ? cells - breakWidth : 0;
      }
      cells += length;
      if (/^ +$/u.test(printable)) {
        breakAt = index + segment.length;
        breakWidth = cells;
      }
    }
    rows.push({offset: offset + start, text: paragraph.slice(start)});
    offset += paragraph.length + (text.startsWith('\r\n', offset + paragraph.length) ? 2 : 1);
  }
  return rows;
}

function messageLabel(message) {
  if (message.photo) return '[Foto]';
  if (message.type === 'messagePhoto') return '[Foto protetta o non disponibile]';
  if (message.audio) return `${message.audio.file ? '▶ ' : ''}${message.audio.label}`;
  if (message.type === 'messageSticker') {
    const emoji = safeText(message.sticker?.emoji).trim();
    return `[${message.sticker?.label ?? 'Sticker'}]${emoji ? ` ${emoji}` : ''}`;
  }
  return message.text ? '' : '[Allegato]';
}

export function layoutConversation(messages, width, {showAuthors, clock, stickerFrames}) {
  // Leave room beside each bubble, even in a narrow conversation pane.
  const bodyWidth = Math.max(1, Math.min(width - 4, Math.floor(width * 0.82) - 2));
  const bubbles = [];
  let start = 0;
  for (let index = messages.length - 1; index >= 0; index--) {
    const message = messages[index];
    const author = safeText(inlineAuthor(showAuthors, message, messages[index + 1]));
    const time = clock.format(message.date * 1000);
    const label = messageLabel(message);
    const prefix = label && message.text ? `${label} ` : label;
    const body = wrapMessageText(prefix + (message.text ?? ''), bodyWidth);
    const sticker = stickerFrames?.get(message.sticker?.preview?.id) ?? [];
    const rows = [
      ...(author ? [{author}] : []),
      ...body.map(row => ({text: row.text, offset: row.offset - prefix.length})),
      ...sticker.map(image => ({image})),
      {time},
    ];
    // The outgoing footer reserves enough space for the second check mark.
    let contentWidth = Math.max(stringWidth(author), stringWidth(time) + (message.outgoing ? 3 : 0));
    for (const row of body) contentWidth = Math.max(contentWidth, stringWidth(safeText(row.text)));
    for (const image of sticker) contentWidth = Math.max(contentWidth, stringWidth(image));
    const bubbleWidth = Math.min(bodyWidth, contentWidth) + 2;
    const end = start + rows.length;
    bubbles.push({message, start, end, rows, width: bubbleWidth});
    start = end + 1;
  }
  return bubbles;
}

function selectedBubble(bubbles, position) {
  const index = position ? bubbles.findIndex(bubble => bubble.message.id === position.id) : -1;
  return index < 0 ? bubbles.length - 1 : index;
}

const lastBubbleRow = (bubble, page) => Math.max(0, bubble.rows.length - page);

export function conversationViewport(bubbles, position, page) {
  const index = selectedBubble(bubbles, position);
  if (index < 0) return {visible: [], leading: 0};
  const selected = bubbles[index];
  const row = Math.min(position?.row ?? 0, lastBubbleRow(selected, page));
  const start = Math.max(0, Math.min(selected.start + row, bubbles.at(-1).end - page));
  const end = start + page;
  const visible = [];
  for (const bubble of bubbles) {
    if (bubble.end <= start) continue;
    if (bubble.start >= end) break;
    const from = Math.max(0, start - bubble.start);
    visible.push({...bubble, from, rows: bubble.rows.slice(from, end - bubble.start), selected: bubble === selected});
  }
  return {visible, leading: Math.max(0, page - bubbles.at(-1).end) + Math.max(0, visible[0].start - start)};
}

export function scrollConversation(bubbles, position, page, direction, byPage) {
  let index = selectedBubble(bubbles, position);
  if (index < 0) return null;
  const selected = bubbles[index];
  const last = lastBubbleRow(selected, page);
  let row = Math.min(position?.row ?? 0, last);
  if (byPage) {
    const target = selected.start + row + direction * page;
    if (direction < 0 && row > 0) {
      row = Math.max(0, row - page);
    } else {
      index = direction < 0 ? bubbles.findLastIndex(bubble => bubble.start <= target)
        : bubbles.findIndex(bubble => bubble.end > target);
      if (index < 0 && direction < 0) return undefined;
      if (index < 0) index = bubbles.length - 1;
      row = Math.max(0, Math.min(target - bubbles[index].start, lastBubbleRow(bubbles[index], page)));
    }
  } else if ((direction < 0 && row > 0) || (direction > 0 && row < last)) {
    row += direction;
  } else {
    index += direction;
    if (index < 0) return undefined;
    if (index >= bubbles.length) return position;
    row = direction < 0 ? lastBubbleRow(bubbles[index], page) : 0;
  }
  return index === bubbles.length - 1 && row === 0 ? null : {id: bubbles[index].message.id, row};
}

export function presenceLabel(status, {compact = false, now = new Date()} = {}) {
  const prefix = compact ? '' : 'Ult. accesso ';
  switch (status?._) {
    case 'userStatusOnline': return status.expires * 1000 > now.getTime() ? 'Online' : '';
    case 'userStatusRecently': return compact ? 'Di recente' : `${prefix}di recente`;
    case 'userStatusLastWeek': return compact ? 'Ult. sett.' : `${prefix}nell’ultima settimana`;
    case 'userStatusLastMonth': return compact ? 'Ult. mese' : `${prefix}nell’ultimo mese`;
    case 'userStatusOffline': {
      if (!(status.was_online > 0)) return '';
      const last = new Date(status.was_online * 1000);
      const yesterday = new Date(now);
      yesterday.setDate(now.getDate() - 1);
      const day = last.toDateString() === now.toDateString() ? 'oggi'
        : last.toDateString() === yesterday.toDateString() ? 'ieri'
          : (last.getFullYear() === now.getFullYear() ? presenceDay : presenceDate).format(last);
      return `${prefix}${day} ${presenceClock.format(last)}`;
    }
    default: return '';
  }
}
