export const historyLimit = 40;

export async function fetchChatHistory(invoke, chatId, {before = 0, onFirstPage, signal} = {}) {
  const result = [];
  let cursor = before;
  while (result.length < historyLimit && !signal?.aborted) {
    const remaining = historyLimit - result.length;
    const {messages} = await invoke({_: 'getChatHistory', chat_id: chatId, from_message_id: cursor,
      offset: 0, limit: remaining + (cursor ? 1 : 0), only_local: false});
    const older = cursor ? messages.filter(message => message.id < cursor) : messages;
    if (!older.length || signal?.aborted) break;
    if (!result.length && older.length < historyLimit) onFirstPage?.(older);
    result.push(...older.slice(0, remaining));
    cursor = result.at(-1).id;
  }
  return result;
}

export function createMessageHistory(fetchMessages, {maxChats = 24, maxAge = 60_000, now = Date.now} = {}) {
  const entries = new Map();
  const pending = new Map();
  const listeners = new Set();
  let version = 0;
  const publish = () => {
    version++;
    listeners.forEach(listener => listener());
  };
  let activeChat = null;

  function remember(chatId, entry) {
    entries.delete(chatId);
    entries.set(chatId, entry);
    if (entries.size > maxChats) entries.delete(entries.keys().next().value);
  }

  function focus(chatId) {
    if (chatId === activeChat) return;
    const previous = entries.get(activeChat);
    const request = pending.get(activeChat);
    if (request?.kind === 'older') request.controller.abort();
    activeChat = chatId;
    if (previous?.messages.length > historyLimit) {
      previous.messages = previous.messages.slice(0, historyLimit);
      previous.end = false;
      publish();
    }
  }

  function load(chatId) {
    const cached = entries.get(chatId);
    if (cached) {
      remember(chatId, cached);
      if (now() < cached.freshUntil) return Promise.resolve();
    }

    const previous = pending.get(chatId);
    if (previous) {
      if (previous.kind === 'recent' && !previous.controller.signal.aborted) return previous.promise;
      return previous.promise.catch(() => {}).then(() => load(chatId));
    }

    return requestHistory(chatId, 'recent', {onFirstPage: cached ? undefined : messages => {
      if (entries.has(chatId)) return;
      remember(chatId, {messages: messages.slice(0, historyLimit), freshUntil: 0, end: false});
      publish();
    }});
  }

  function loadOlder(chatId) {
    const entry = entries.get(chatId);
    if (chatId !== activeChat || !entry?.messages.length || entry.end) return Promise.resolve();
    const previous = pending.get(chatId);
    if (previous) {
      if (previous.kind === 'older') return previous.promise;
      return previous.promise.then(() => loadOlder(chatId));
    }
    return requestHistory(chatId, 'older', {before: entry.messages.at(-1).id});
  }

  function requestHistory(chatId, kind, {before, onFirstPage}) {
    const controller = new AbortController();
    const {signal} = controller;
    const request = {kind, controller};
    request.promise = Promise.resolve().then(() => fetchMessages(chatId, {
      before, signal,
      onFirstPage: onFirstPage && (messages => {
        if (pending.get(chatId) === request && !signal.aborted) onFirstPage(messages);
      }),
    })).then(messages => {
      if (signal.aborted) return;
      const entry = entries.get(chatId);
      if (kind === 'older') {
        if (chatId !== activeChat || entry?.messages.at(-1)?.id !== before) return;
        const older = messages.filter(message => message.id < before).slice(0, historyLimit);
        entry.messages = [...entry.messages, ...older];
        entry.end = older.length < historyLimit;
      } else {
        const recent = messages.slice(0, historyLimit);
        const boundary = recent.at(-1)?.id;
        const overlap = recent.length === historyLimit && chatId === activeChat
          ? entry?.messages.findIndex(message => message.id === boundary) ?? -1 : -1;
        remember(chatId, {
          messages: overlap >= 0 ? [...recent, ...entry.messages.slice(overlap + 1)] : recent,
          end: recent.length < historyLimit || (overlap >= 0 && entry.end),
          freshUntil: now() + maxAge,
        });
      }
      publish();
    }).finally(() => pending.delete(chatId));
    pending.set(chatId, request);
    return request.promise;
  }

  function invalidate(chatId, removedIds, edit) {
    const request = pending.get(chatId);
    if (request && (request.kind === 'recent' || removedIds?.length || edit)) request.controller.abort();
    const entry = entries.get(chatId);
    if (!entry) return;
    entry.freshUntil = 0;
    if (removedIds?.length) {
      const removed = new Set(removedIds);
      const messages = entry.messages.filter(message => !removed.has(message.id));
      if (messages.length !== entry.messages.length) { entry.messages = messages; publish(); }
    }
    if (edit) {
      const index = entry.messages.findIndex(message => message.id === edit.id);
      if (index >= 0) { entry.messages = entry.messages.with(index, edit.apply(entry.messages[index])); publish(); }
    }
  }

  return {
    load, loadOlder, invalidate, focus,
    hasOlder: chatId => {
      const entry = entries.get(chatId);
      return Boolean(entry?.messages.length && !entry.end);
    },
    snapshot: chatId => entries.get(chatId)?.messages,
    version: () => version,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}
