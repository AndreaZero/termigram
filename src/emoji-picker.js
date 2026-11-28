import {createElement as h} from 'react';
import {Box, Text} from 'ink';
import {useTheme} from './theme.js';

export const emojis = [
  '😀', '😂', '🤣', '😊', '🥹', '😍', '😘', '😎', '🤔', '🙃', '😅', '😭',
  '😤', '😱', '🙄', '🫠', '🤯', '🥳', '😴', '🤩', '🤦', '🤷', '👀', '💀',
  '❤️', '🩵', '💜', '🤍', '💔', '🫶', '👍', '👎', '👏', '🙌', '🙏', '💪',
  '🤝', '👋', '✌️', '🤌', '🔥', '✨', '🎉', '💯', '✅', '❌', '⚠️', '🚀',
  '🍕', '🍻', '☕', '🎵', '🎮', '📷', '🌊', '☀️', '🌴', '🐶', '🐱', '🇮🇹',
];

const cellWidth = 4;

export function emojiColumns(width) {
  return Math.max(1, Math.min(12, Math.floor(width / cellWidth)));
}

export function EmojiPicker({index, columns, rows}) {
  const theme = useTheme();
  const firstRow = Math.max(0, Math.floor(index / columns) - rows + 1);
  return h(Box, {flexDirection: 'column'},
    Array.from({length: rows}, (_, row) => (firstRow + row) * columns)
      .filter(start => start < emojis.length)
      .map(start => h(Box, {key: start},
        emojis.slice(start, start + columns).map((emoji, column) => {
          const selected = start + column === index;
          return h(Box, {key: emoji, width: cellWidth, justifyContent: 'center', flexShrink: 0,
            backgroundColor: selected ? theme.selection : undefined},
          h(Text, {color: selected ? theme.accent : theme.text, inverse: selected}, emoji));
        }))));
}
