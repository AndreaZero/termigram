export function createChatReading(invoke, lastRead) {
  let opened = null;
  let opening = Promise.resolve();
  const pending = new Map();

  function open(chatId) {
    opening = opening.catch(() => {}).then(async () => {
      if (opened === chatId) return;
      if (opened !== null) {
        const previous = opened;
        opened = null;
        await invoke({_: 'closeChat', chat_id: previous}).catch(() => {});
      }
      if (chatId !== null) {
        await invoke({_: 'openChat', chat_id: chatId});
        opened = chatId;
      }
    });
    return opening;
  }

  async function read(chatId, messageId) {
    if (!messageId || messageId <= lastRead(chatId)) return;
    const previous = pending.get(chatId);
    if (previous) {
      await previous.promise;
      if (messageId <= previous.id) return;
      return read(chatId, messageId);
    }
    const promise = invoke({_: 'viewMessages', chat_id: chatId, message_ids: [messageId],
      source: {_: 'messageSourceChatHistory'}, force_read: true});
    pending.set(chatId, {id: messageId, promise});
    try { await promise; }
    finally { pending.delete(chatId); }
  }

  return {open, read};
}

export function lastVisibleMessage(messages) {
  return messages.find(message => message.id > 0 && !message.sending)?.id ?? 0;
}

export function receipt(message, lastReadOutbox) {
  if (!message.outgoing) return '';
  if (message.sending === 'messageSendingStatePending') return '…';
  if (message.sending) return '!';
  return message.id <= lastReadOutbox ? '✓✓' : '✓';
}

export function observeTerminalFocus(stdin, stdout, setFocused) {
  let tail = '';
  function onData(chunk) {
    const input = tail + chunk.toString();
    for (const [, action] of input.matchAll(/\x1b\[([IO])/g)) setFocused(action === 'I');
    tail = input.endsWith('\x1b[') ? '\x1b[' : input.endsWith('\x1b') ? '\x1b' : '';
  }
  stdin.on('data', onData);
  stdout.write('\x1b[?1004h');
  return () => {
    stdin.off('data', onData);
    stdout.write('\x1b[?1004l');
  };
}
