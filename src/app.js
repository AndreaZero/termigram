import {createElement as h, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore} from 'react';
import {Box, Text, useApp, useInput, usePaste, useStdin, useStdout} from 'ink';
import stringWidth from 'string-width';
import {localPhoto, previewImage} from './images.js';
import {readWindowsClipboard, showWindowsImage} from './windows-images.js';
import {readMacClipboard, showMacImage} from './macos-images.js';
import {terminalImage} from './terminal-image.js';
import {playErrorSound, playNotificationSound} from './notifications.js';
import {hyperlink, linkedSegments, openWebLink, safeText as line} from './links.js';
import {defaults} from './preferences.js';
import {SettingsView} from './settings-view.js';
import {ThemeContext, outgoingStyle, themeFor} from './theme.js';
import {Footer, FolderBar, Header, Spinner, StatusBar, footerRows} from './shell.js';
import {lastVisibleMessage, observeTerminalFocus, receipt} from './chat-reading.js';
import {createMessageHistory} from './message-history.js';
import {Welcome} from './welcome.js';
import {conversationViewport, layoutConversation, presenceLabel, scrollConversation, showChatAuthors, wrapMessageText} from './chat-display.js';
import {createDraftTyping, typingLabel} from './chat-typing.js';
import {EmojiPicker, emojiColumns, emojis} from './emoji-picker.js';
import {playAudio} from './audio.js';

const mac = process.platform === 'darwin';
const readSystemClipboard = mac ? readMacClipboard : readWindowsClipboard;
const showSystemImage = mac ? showMacImage : showWindowsImage;
const clock = new Intl.DateTimeFormat('it-IT', {hour: '2-digit', minute: '2-digit'});
const clockWithSeconds = new Intl.DateTimeFormat('it-IT', {hour: '2-digit', minute: '2-digit', second: '2-digit'});
const graphemes = new Intl.Segmenter('it', {granularity: 'grapheme'});
const eraseLast = value => value.slice(0, Array.from(graphemes.segment(value)).at(-1)?.index ?? 0);
const draftLimit = 4096;

function appendDraft(draft, input) {
  const room = draftLimit - draft.length;
  const addition = line(input);
  if (addition.length <= room) return draft + addition;
  const boundary = graphemes.segment(addition).containing(room)?.index ?? 0;
  return draft + addition.slice(0, boundary);
}

const chatBatch = 40;
const emptyChats = [];
const stickerCacheLimit = 80;

function panel(theme, title, selected, width, height, children, detail, typing) {
  return h(Box, {flexDirection: 'column', width, height, borderStyle: 'round', borderColor: selected ? theme.accent : theme.border, paddingX: 1},
    h(Box, null,
      h(Box, {flexShrink: 1}, h(Text, {bold: true, color: selected ? theme.accent : theme.muted, wrap: 'truncate-end'}, title)),
      detail && h(Box, {flexShrink: 0, marginLeft: 1, maxWidth: typing ? '80%' : '58%'},
        h(Text, {color: typing || detail === 'Online' ? theme.accent : theme.muted, wrap: 'truncate-end'}, `· ${detail}`))),
    children);
}

function renderLinked(text, links, color, offset = 0) {
  return linkedSegments(text, links ?? [], offset).map((segment, i) => h(Text,
    {key: i, color: segment.link ? color : undefined, underline: segment.link}, segment.text));
}

function MessageBubble({bubble, active, theme, outgoing, readOutbox}) {
  const {message, from, rows, width} = bubble;
  const current = active && bubble.selected;
  const color = message.outgoing ? outgoing.color : theme.text;
  const check = receipt(message, readOutbox);
  const checkColor = check === '✓✓' ? outgoing.color : check === '!' ? theme.error : theme.muted;
  const marker = current && h(Box, {paddingX: 1}, h(Text, {color: theme.accent, bold: true}, message.outgoing ? '▸' : '◂'));
  return h(Box, {justifyContent: message.outgoing ? 'flex-end' : 'flex-start', alignItems: 'flex-start', flexShrink: 0},
    message.outgoing && marker,
    h(Box, {width, flexDirection: 'column', flexShrink: 0, paddingX: 1,
      backgroundColor: current ? theme.selection : message.outgoing ? outgoing.backgroundColor : theme.incomingBackground},
    rows.map((row, index) => {
      const key = from + index;
      if (row.time) return h(Box, {key, justifyContent: 'flex-end'},
        h(Text, {color: current ? theme.accent : theme.muted}, row.time,
          check && h(Text, {color: checkColor}, ` ${check}`)));
      if (row.author) return h(Text, {key, color: theme.secondary, bold: true, wrap: 'truncate-end'}, row.author);
      if (row.image) return h(Text, {key, wrap: 'truncate-end'}, row.image);
      return h(Text, {key, color, wrap: 'truncate-end'},
        row.text ? renderLinked(row.text, message.links, message.outgoing ? outgoing.color : theme.accent, row.offset) : ' ');
    })),
    !message.outgoing && marker);
}

export function App({service, demo = false, readClipboard = readSystemClipboard, playNotification = playNotificationSound,
  playError = playErrorSound, playMessage = playAudio, initialPreferences = defaults, storePreferences, openLink = openWebLink}) {
  const {exit, suspendTerminal} = useApp();
  const {stdin} = useStdin();
  const {stdout} = useStdout();
  const history = useMemo(() => createMessageHistory((chatId, options) => service.messages(chatId, options)), [service]);
  const draftTyping = useMemo(() => createDraftTyping(async (id, composing) => service.sendTyping?.(id, composing)), [service]);
  const [size, setSize] = useState([stdout.columns || 80, stdout.rows || 24]);
  const [folders, setFolders] = useState(() => service.folders());
  const [connection, setConnection] = useState(() => service.connection());
  const [folderChoice, setFolderChoice] = useState('all');
  const [limit, setLimit] = useState(chatBatch);
  const [listing, setListing] = useState(null);
  const [listLoading, setListLoading] = useState(true);
  const [booting, setBooting] = useState(true);
  const [listRevision, setListRevision] = useState(0);
  const [chatChoice, setChatChoice] = useState(null);
  const [openedChat, setOpenedChat] = useState(null);
  const [historyErrorChat, setHistoryErrorChat] = useState(null);
  const [olderLoadingChat, setOlderLoadingChat] = useState(null);
  const [messagePosition, setMessagePosition] = useState(null);
  const [mode, setMode] = useState('chats');
  const [draft, setDraft] = useState('');
  const [emojiIndex, setEmojiIndex] = useState(null);
  const [file, setFile] = useState('');
  const [clipboard, setClipboard] = useState(null);
  const [imagePreview, setImagePreview] = useState(null);
  const [imageFrame, setImageFrame] = useState('');
  const [stickerFrames, setStickerFrames] = useState(() => new Map());
  const [detailOffset, setDetailOffset] = useState(0);
  const [notice, setNotice] = useState(service.notificationsReady === false ? 'Notifiche Telegram non disponibili.' : '');
  const [activity, setActivity] = useState(null);
  const [audioStatus, setAudioStatus] = useState(null);
  const [preferences, setPreferences] = useState(initialPreferences);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [linkView, setLinkView] = useState(null);
  const [linkIndex, setLinkIndex] = useState(0);
  const [busy, setBusy] = useState('');
  const [revision, setRevision] = useState(0);
  const [focused, setFocused] = useState(true);
  const [chatFlashes, setChatFlashes] = useState(() => new Map());
  const [, refreshReceipts] = useState(0);
  const [, refreshPresence] = useState(0);
  const alive = useRef(true);
  const sending = useRef(false);
  const playback = useRef(null);
  const lastDraft = useRef(draft);
  const imageViewer = useRef(null);
  const loadingSticker = useRef(false);
  const nextSoundAt = useRef(0);
  const selectedByFolder = useRef(new Map());

  const theme = themeFor(preferences.palette);
  const outgoing = outgoingStyle(theme, preferences.outgoingColor);
  const shortcuts = preferences.keys;
  const [terminalCols, rows] = size;
  const cols = Math.max(1, terminalCols - 1);
  const wide = preferences.layout === 'auto' && cols >= theme.splitAt;
  const chatWidth = wide ? Math.max(22, Math.min(40, Math.floor(cols * 0.32))) : cols;
  const messageWidth = wide ? cols - chatWidth : cols;
  const folderIndex = folders.findIndex(folder => folder.id === folderChoice);
  const activeFolderIndex = folderIndex === -1 ? folders.findIndex(folder => folder.id === 'all') : folderIndex;
  const folder = folders[activeFolderIndex];
  const activeList = listing?.folderId === folder.id ? listing : null;
  const chats = activeList?.items ?? emptyChats;
  const folderId = folder.id;
  const selectedChat = chats.find(chat => chat.id === chatChoice)
    ?? chats.find(chat => chat.id === selectedByFolder.current.get(folderId)) ?? chats[0];
  const displayedChat = mode === 'chats' ? selectedChat : chats.find(chat => chat.id === openedChat?.id) ?? openedChat;
  const chatId = displayedChat?.id ?? null;
  const chatIndex = Math.max(0, chats.indexOf(selectedChat));
  const cachedMessages = useSyncExternalStore(history.subscribe, () => history.snapshot(chatId));
  const hasHistory = cachedMessages !== undefined;
  const chatMessages = cachedMessages ?? emptyChats;
  const browsingChats = mode === 'chats';
  const showHistory = wide || !browsingChats;
  const message = chatMessages.find(item => item.id === messagePosition?.id) ?? chatMessages[0];
  const messageLinks = message?.links ?? [];
  const emojiOpen = emojiIndex !== null;
  const audioPlaying = audioStatus?.chatId === chatId && audioStatus?.id === message?.id;
  const audioAction = message?.audio?.file && (audioPlaying ? 'Ferma audio' : 'Ascolta');
  const editing = ['compose', 'attach', 'confirm', 'clipboard'].includes(mode);
  const footer = preferences.showLegend === false ? []
    : footerRows({mode: emojiOpen ? 'emoji' : mode, more: activeList?.more, cols, rows, preferences,
      hasLinks: messageLinks.length > 0, demo, audioAction, stickerPreview: Boolean(imagePreview?.label)});
  const panelHeight = Math.max(4, rows - 4 - Number(editing) - footer.length);
  const page = panelHeight - 3;
  const bodyWidth = Math.max(1, messageWidth - 4);
  const emojiColumnCount = emojiColumns(bodyWidth);
  const showAuthors = showChatAuthors(displayedChat?.type);
  const messageClock = preferences.showSeconds ? clockWithSeconds : clock;
  const bubbles = useMemo(() => layoutConversation(chatMessages, bodyWidth, {showAuthors, clock: messageClock, stickerFrames}),
    [chatMessages, bodyWidth, showAuthors, messageClock, stickerFrames]);
  const {visible, leading} = conversationViewport(bubbles, messagePosition, page);
  const activeChatId = mode === 'chats' ? null : chatId;
  const contactStatus = activeChatId !== null && mode !== 'links' ? service.presence?.(activeChatId) : undefined;
  const fullPresence = contactStatus ? presenceLabel(contactStatus) : '';
  const presence = stringWidth(fullPresence) + 2 <= Math.floor((messageWidth - 4) * 0.58)
    ? fullPresence : presenceLabel(contactStatus, {compact: true});
  const typing = activeChatId !== null && mode !== 'links' && !emojiOpen
    ? typingLabel(service.typing?.(activeChatId) ?? [], showAuthors, Math.floor(bodyWidth * 0.8) - 2) : '';
  const seenId = focused && !settingsOpen && !busy && !emojiOpen && cols >= 24 && rows >= 10
    && ['messages', 'compose', 'attach', 'confirm'].includes(mode)
    ? lastVisibleMessage(visible.toReversed().map(bubble => bubble.message)) : 0;
  const readOutbox = service.readOutbox(chatId);
  const soundOn = preferences.sound;
  const scope = useRef({folderId, chatId, limit, mode, soundOn});

  useLayoutEffect(() => { scope.current = {folderId, chatId, limit, mode, soundOn}; }, [folderId, chatId, limit, mode, soundOn]);
  useLayoutEffect(() => { history.focus(activeChatId); }, [history, activeChatId]);
  useLayoutEffect(() => {
    const edited = draft !== lastDraft.current;
    lastDraft.current = draft;
    if (mode !== 'compose' || !focused || busy || !draft.trim()) draftTyping.stop();
    else if (edited) draftTyping.edit(activeChatId);
  }, [activeChatId, busy, draft, draftTyping, focused, mode]);
  useLayoutEffect(() => draftTyping.stop, [draftTyping]);
  useLayoutEffect(() => () => playback.current?.controller.abort(), [activeChatId]);

  const playSound = useCallback(play => {
    const now = Date.now();
    if (!scope.current.soundOn || now < nextSoundAt.current) return;
    nextSoundAt.current = now + 1800;
    play();
  }, []);

  useEffect(() => observeTerminalFocus(stdin, stdout, setFocused), [stdin, stdout]);
  useEffect(() => () => imageViewer.current?.abort(), []);

  useEffect(() => {
    alive.current = true;
    const resize = () => setSize([stdout.columns || 80, stdout.rows || 24]);
    stdout.on('resize', resize);
    let chatTimer;
    let historyTimer;
    const flashTimers = new Map();
    setChatFlashes(previous => previous.size ? new Map() : previous);

    function flash(chatId) {
      if (flashTimers.has(chatId)) return;
      const changeStage = stage => setChatFlashes(previous => {
        const next = new Map(previous);
        if (stage) next.set(chatId, stage);
        else next.delete(chatId);
        return next;
      });
      changeStage('bright');
      const fade = setTimeout(() => changeStage('soft'), 550);
      const clear = setTimeout(() => {
        flashTimers.delete(chatId);
        changeStage(null);
      }, 1750);
      flashTimers.set(chatId, [fade, clear]);
    }

    const unsubscribe = service.subscribe(change => {
      if (change.incoming || change.type === 'notification') flash(change.chatId);
      if (change.type === 'connection') setConnection(service.connection());
      if (change.type === 'folders') setFolders(service.folders());
      if (change.type === 'outbox' && scope.current.chatId === change.chatId) refreshReceipts(value => value + 1);
      if (['presence', 'typing'].includes(change.type) && scope.current.mode !== 'chats' && scope.current.chatId === change.chatId) {
        refreshPresence(value => value + 1);
      }
      if (change.type === 'notification') {
        const {chatId, mode} = scope.current;
        if (mode === 'chats' || chatId !== change.chatId) {
          setActivity(previous => !previous || change.id > previous.id ? change : previous);
        }
        if (change.audible) playSound(playNotification);
      }
      if (change.type === 'chats' && !chatTimer) chatTimer = setTimeout(() => {
        chatTimer = undefined;
        const {folderId, limit} = scope.current;
        const snapshot = service.chatSnapshot(folderId, limit);
        setListing(previous => previous?.folderId === folderId ? {...snapshot, folderId} : previous);
      }, 100);
      if (change.type === 'messages') {
        history.invalidate(change.chatId, change.removedIds, change.edit);
        if (scope.current.chatId !== change.chatId) return;
        if (change.error) {
          setNotice(line(change.error));
          playSound(playError);
        }
        if (!historyTimer) historyTimer = setTimeout(() => {
          historyTimer = undefined;
          setRevision(value => value + 1);
        }, 80);
      }
    });
    setFolders(service.folders());
    setConnection(service.connection());
    return () => {
      alive.current = false;
      clearTimeout(chatTimer);
      clearTimeout(historyTimer);
      for (const timers of flashTimers.values()) timers.forEach(timer => clearTimeout(timer));
      unsubscribe();
      stdout.off('resize', resize);
    };
  }, [service, stdout, history, playNotification, playError, playSound]);

  useEffect(() => {
    if (mode !== 'chats') setActivity(previous => previous?.chatId === chatId ? null : previous);
  }, [chatId, mode]);

  useEffect(() => {
    let current = true;
    setListLoading(true);
    service.chats(folderId, limit).then(data => {
      if (current) setListing({...data, folderId});
    }).catch(error => { if (current) setNotice(line(error.message)); })
      .finally(() => { if (current) { setListLoading(false); setBooting(false); } });
    return () => { current = false; };
  }, [service, folderId, limit, listRevision]);

  useEffect(() => {
    let current = true;
    void service.openChat(activeChatId).catch(error => { if (current) setNotice(line(error.message)); });
    return () => { current = false; };
  }, [activeChatId, service]);

  useEffect(() => {
    if (activeChatId === null || !seenId || seenId <= service.readInbox(activeChatId)) return;
    let current = true;
    let timer;
    const report = retries => {
      void service.readChat(activeChatId, seenId).catch(() => {
        if (!current) return;
        if (retries) timer = setTimeout(() => report(retries - 1), 900);
        else setNotice(`Lettura da sincronizzare. Premi ${shortcuts.refresh} per riprovare.`);
      });
    };
    timer = setTimeout(() => report(1), 120);
    return () => { current = false; clearTimeout(timer); };
  }, [activeChatId, seenId, service, connection, revision, shortcuts.refresh]);

  useEffect(() => {
    if (chatId === null || !showHistory) return;
    let current = true;
    const load = () => history.load(chatId).then(() => {
      if (current) setHistoryErrorChat(previous => previous === chatId ? null : previous);
    }).catch(error => {
      if (!current) return;
      setHistoryErrorChat(chatId);
      setNotice(line(error.message));
    });
    let timer;
    if (browsingChats) timer = setTimeout(load, 65);
    else void load();
    return () => { current = false; clearTimeout(timer); };
  }, [chatId, history, revision, hasHistory, browsingChats, showHistory]);

  useEffect(() => {
    if (messagePosition && hasHistory && message?.id !== messagePosition.id) setMessagePosition(null);
  }, [hasHistory, message, messagePosition]);

  const inlineSticker = mode === 'messages' && cols >= 24 && rows >= 10 && !settingsOpen && !emojiOpen && !busy
    && connection === 'connectionStateReady' && visible.findLast(({message}) => {
      const file = message.sticker?.preview;
      return file && !stickerFrames.has(file.id);
    })?.message.sticker.preview;
  useEffect(() => {
    if (!inlineSticker || loadingSticker.current) return;
    loadingSticker.current = true;
    // Load one visible sticker at a time and keep only the small rendered frames.
    void (async () => {
      let frame = null;
      try {
        const data = await service.image(inlineSticker);
        frame = (await previewImage(data, 12, 6)).split('\n');
      } catch { /* The label is still available and Enter can retry. */ }
      loadingSticker.current = false;
      if (!alive.current) return;
      setStickerFrames(previous => {
        const next = new Map(previous).set(inlineSticker.id, frame);
        if (next.size > stickerCacheLimit) next.delete(next.keys().next().value);
        return next;
      });
    })();
  }, [inlineSticker, service, stickerFrames]);

  const preview = mode === 'clipboard' ? clipboard?.data : mode === 'image' ? imagePreview?.data : null;
  useEffect(() => {
    if (!preview) return;
    let current = true;
    previewImage(preview, Math.max(1, messageWidth - 4), page).then(frame => {
      if (current) setImageFrame(frame);
    }).catch(error => {
      if (!current) return;
      setNotice(line(error.message));
      setMode(clipboard?.returnTo ?? 'messages');
      setClipboard(null);
      setImagePreview(null);
    });
    return () => { current = false; };
  }, [preview, clipboard, messageWidth, page]);

  async function perform(label, task) {
    if (sending.current) return;
    sending.current = true;
    setBusy(label);
    setNotice('');
    try { await task(); }
    catch (error) {
      if (alive.current) {
        setNotice(line(error.message));
        playSound(playError);
      }
    }
    finally {
      sending.current = false;
      if (alive.current) setBusy('');
    }
  }

  const detailLines = mode === 'detail' ? wrapMessageText(message?.text || '', bodyWidth) : [];
  const lastDetailRow = Math.max(0, detailLines.length - page);
  const detailStart = Math.min(detailOffset, lastDetailRow);

  async function savePreferences(value) {
    await storePreferences?.(value);
    if (alive.current) setPreferences(value);
  }

  function selectChat(id) {
    setChatChoice(id);
    setOpenedChat(null);
    setMessagePosition(null);
    setDraft('');
    setFile('');
    setNotice('');
  }

  function refreshHistory(id) {
    if (id !== null) history.invalidate(id);
    setRevision(value => value + 1);
  }

  function refresh() {
    setNotice('');
    setHistoryErrorChat(null);
    setStickerFrames(previous => new Map([...previous].filter(([, frame]) => frame)));
    setListRevision(value => value + 1);
    refreshHistory(chatId);
  }

  function scrollMessages(direction, byPage) {
    const next = scrollConversation(bubbles, messagePosition, page, direction, byPage);
    if (next !== undefined) {
      setMessagePosition(next);
      return;
    }
    if (!history.hasOlder(chatId)) {
      setMessagePosition({id: bubbles[0].message.id, row: 0});
      return;
    }
    if (olderLoadingChat === chatId) return;
    setNotice('');
    setOlderLoadingChat(chatId);
    void history.loadOlder(chatId).then(() => {
      if (!alive.current || scope.current.chatId !== chatId || scope.current.mode !== 'messages') return;
      const items = history.snapshot(chatId) ?? emptyChats;
      const loaded = layoutConversation(items, bodyWidth, {showAuthors, clock: messageClock});
      if (!loaded.length) return;
      const target = scrollConversation(loaded, messagePosition, page, direction, byPage)
        ?? {id: loaded[0].message.id, row: 0};
      setMessagePosition(current => current === messagePosition ? target : current);
    }).catch(error => {
      if (alive.current && scope.current.chatId === chatId) setNotice(line(error.message));
    }).finally(() => {
      if (alive.current) setOlderLoadingChat(current => current === chatId ? null : current);
    });
  }

  function pasteText(value) {
    if (mode === 'attach') setFile(previous => (previous + line(value)).slice(0, 4096));
    else {
      setDraft(previous => appendDraft(previous, value));
      setMode('compose');
    }
  }

  function paste(value) {
    if (busy || settingsOpen || emojiOpen || chatId === null || !['messages', 'compose', 'attach'].includes(mode)) return;
    if (value) { pasteText(value); return; }
    void perform('Leggo gli appunti…', async () => {
      const {image, text} = await readClipboard();
      if (!alive.current) return;
      if (image) {
        setImageFrame('');
        setClipboard({...image, returnTo: mode});
        setMode('clipboard');
      } else if (text) pasteText(text);
      else throw new Error('Gli appunti sono vuoti o non contengono uno screenshot.');
    });
  }

  async function openNativePhoto(image) {
    const controller = new AbortController();
    imageViewer.current = controller;
    try {
      if (await showSystemImage(image, {signal: controller.signal}) && alive.current) exit();
    } finally { imageViewer.current = null; }
  }

  async function openImage(image, fullSize, label) {
    if (!alive.current) return;
    if (fullSize || preferences.viewer === 'window') { await openNativePhoto(image); return; }
    let action = 'unsupported';
    if (preferences.viewer === 'auto' && process.env.WT_SESSION && !process.env.TMUX) {
      await suspendTerminal(async () => {
        action = await terminalImage(image, {stdin, stdout, originalKey: shortcuts.original, accent: theme.accent, stickerLabel: label});
      });
    }
    if (action === 'exit') exit();
    if (action === 'window') await openNativePhoto(image);
    if (action === 'unsupported' && alive.current) {
      setImageFrame('');
      setImagePreview({data: image, label});
      setMode('image');
    }
  }

  async function openSticker({original, preview, label}, fullSize) {
    if (!preview) throw new Error('Anteprima dello sticker non disponibile.');
    const image = await service.image(original ?? preview).catch(error => {
      if (!original || original === preview) throw error;
      return service.image(preview);
    });
    await openImage(image, fullSize, label);
  }

  function toggleAudio() {
    const previous = playback.current;
    if (previous) {
      previous.controller.abort();
      if (previous.chatId === chatId && previous.id === message.id) return;
    }
    const controller = new AbortController();
    const {signal} = controller;
    const current = {chatId, id: message.id, controller};
    playback.current = current;
    setNotice('');
    setAudioStatus({chatId, id: message.id, label: 'Scarico audio…'});
    current.done = (async () => {
      try {
        await previous?.done;
        signal.throwIfAborted();
        await service.audio(chatId, message, path => playMessage(path, {signal, onStart: () => {
          if (alive.current && playback.current === current && !signal.aborted) {
            setAudioStatus({chatId, id: message.id, label: 'Riproduzione audio…'});
          }
        }}), signal);
      } catch (error) {
        if (alive.current && playback.current === current && !signal.aborted) {
          setNotice(line(error.message));
          playSound(playError);
        }
      } finally {
        if (playback.current === current) {
          playback.current = null;
          if (alive.current) setAudioStatus(null);
        }
      }
    })();
  }

  function handleEmoji(key) {
    if (key.escape || key.backspace) { setEmojiIndex(null); return; }
    if (key.return) {
      const emoji = emojis[emojiIndex];
      if (draft.length + emoji.length > draftLimit) setNotice('Il messaggio ha raggiunto il limite di lunghezza.');
      else {
        setDraft(value => value.length + emoji.length <= draftLimit ? value + emoji : value);
        setNotice('');
      }
      setEmojiIndex(null);
      return;
    }
    const step = key.upArrow ? -emojiColumnCount : key.downArrow ? emojiColumnCount
      : key.leftArrow ? -1 : key.rightArrow ? 1 : 0;
    if (step) setEmojiIndex(value => Math.max(0, Math.min(emojis.length - 1, value + step)));
  }

  function handleInput(input, key) {
    if (emojiOpen) {
      if (key.ctrl && input.toLowerCase() === 'e') setEmojiIndex(null);
      else handleEmoji(key);
      return;
    }
    if (key.escape) { exit(); return; }
    if (settingsOpen || busy) return;
    if (key.ctrl && input.toLowerCase() === 'e' && chatId !== null && ['messages', 'compose'].includes(mode)) {
      setMode('compose');
      setEmojiIndex(0);
      return;
    }
    if (key.backspace) {
      if (mode === 'chats') return;
      if (mode === 'compose' && draft) setDraft(eraseLast);
      else if (mode === 'attach' && file) setFile(eraseLast);
      else if (mode === 'messages') { setMode('chats'); setNotice(''); }
      else if (mode === 'confirm') setMode('attach');
      else if (mode === 'clipboard') { setMode(clipboard.returnTo); setClipboard(null); setImageFrame(''); }
      else if (mode === 'links') { setMode(linkView.returnTo); setLinkView(null); }
      else { setMode('messages'); setImageFrame(''); setImagePreview(null); }
      return;
    }
    if (input.toLowerCase() === 'v' && (key.ctrl || key.meta)) { paste(''); return; }
    const matches = action => input === shortcuts[action] && !key.ctrl && !key.meta;
    if (input === 's' && !key.ctrl && !key.meta && ['chats', 'messages', 'detail'].includes(mode)) {
      setSettingsOpen(true);
      return;
    }
    if ((mode === 'chats' || mode === 'messages') && !key.ctrl && !key.meta) {
      if (matches('sound')) {
        void perform('Salvo impostazioni…', () => savePreferences({...preferences, sound: !soundOn}));
        return;
      }
      if (input === 'N' && demo) {
        service.simulateIncoming();
        return;
      }
    }
    if ((mode === 'messages' || mode === 'detail') && matches('links') && messageLinks.length) {
      setLinkView({links: messageLinks, returnTo: mode});
      setLinkIndex(0);
      setMode('links');
      return;
    }
    if (mode === 'links') {
      if (key.upArrow || key.downArrow) {
        setLinkIndex(value => Math.max(0, Math.min(linkView.links.length - 1, value + (key.upArrow ? -1 : 1))));
      }
      if (key.return) void perform('Apro il link…', () => openLink(linkView.links[linkIndex].url));
      return;
    }

    if (mode === 'chats') {
      if (key.leftArrow || key.rightArrow || key.tab) {
        const direction = key.leftArrow || key.shift ? -1 : 1;
        const next = (activeFolderIndex + direction + folders.length) % folders.length;
        if (next !== activeFolderIndex) {
          if (chatId !== null) selectedByFolder.current.set(folderId, chatId);
          setFolderChoice(folders[next].id);
          setLimit(chatBatch);
          selectChat(null);
        }
        return;
      }
      if (key.return && selectedChat) {
        if (selectedChat.id !== openedChat?.id) {
          setDraft('');
          setFile('');
          setMessagePosition(null);
        }
        setOpenedChat(selectedChat);
        setMode('messages');
      }
      if (key.upArrow || key.downArrow || key.pageUp || key.pageDown) {
        const step = key.pageUp ? -page : key.pageDown ? page : key.upArrow ? -1 : 1;
        const next = chats[Math.max(0, Math.min(chats.length - 1, chatIndex + step))];
        if (next && next.id !== chatId) selectChat(next.id);
        else if (step > 0 && activeList?.more && !listLoading) setLimit(value => value + chatBatch);
      }
      if (input === '+' && activeList?.more && !listLoading) setLimit(value => value + chatBatch);
      if (matches('refresh')) refresh();
      return;
    }

    if (mode === 'messages') {
      if (matches('compose')) setMode('compose');
      if (matches('attach')) setMode('attach');
      if (matches('refresh')) refresh();
      if (key.upArrow || key.downArrow || key.pageUp || key.pageDown) {
        scrollMessages(key.upArrow || key.pageUp ? -1 : 1, key.pageUp || key.pageDown);
      }
      if ((key.return || matches('original')) && message?.photo) {
        void perform('Scarico immagine…', async () => openImage(await service.image(message.photo), matches('original')));
      } else if ((key.return || matches('original')) && message?.sticker) {
        void perform('Scarico sticker…', () => openSticker(message.sticker, matches('original')));
      } else if (key.return && message?.audio?.file) {
        toggleAudio();
      } else if (key.return && message?.text) {
        setDetailOffset(0);
        setMode('detail');
      }
      return;
    }

    if (mode === 'image' || mode === 'clipboard') {
      if (matches('original') && preview) void perform(imagePreview?.label ? 'Apro lo sticker…' : 'Apro l’originale…', () => openNativePhoto(preview));
      if (mode === 'clipboard' && key.return && chatId !== null) void perform('Invio screenshot…', async () => {
        await service.sendClipboardPhoto(chatId, clipboard.data);
        if (alive.current) {
          setMode(clipboard.returnTo === 'compose' ? 'compose' : 'messages');
          setClipboard(null);
          setImageFrame('');
          setMessagePosition(null);
          refreshHistory(chatId);
        }
      });
      return;
    }
    if (mode === 'detail') {
      if (key.upArrow || key.downArrow || key.pageUp || key.pageDown) {
        const step = (key.upArrow || key.pageUp ? -1 : 1) * (key.pageUp || key.pageDown ? page : 1);
        setDetailOffset(Math.max(0, Math.min(lastDetailRow, detailStart + step)));
      }
      return;
    }

    if (mode === 'confirm') {
      if (key.return && chatId !== null) void perform('Invio immagine…', async () => {
        await service.sendPhoto(chatId, file);
        if (alive.current) { setFile(''); setMode('messages'); setMessagePosition(null); refreshHistory(chatId); }
      });
      return;
    }

    if (key.return) {
      if (mode === 'attach' && file.trim()) {
        void perform('Verifico il file…', async () => {
          const photo = await localPhoto(file);
          if (alive.current) { setFile(photo.path); setMode('confirm'); }
        });
      } else if (mode === 'compose' && draft.trim() && chatId !== null) {
        draftTyping.stop();
        void perform('Invio messaggio…', async () => {
          await service.sendText(chatId, draft);
          if (alive.current) { setDraft(''); setMode('messages'); setMessagePosition(null); refreshHistory(chatId); }
        });
      }
      return;
    }
    const edit = mode === 'compose' ? setDraft : setFile;
    if (key.delete) edit(eraseLast);
    else if (!key.ctrl && !key.meta && input) edit(value => appendDraft(value, input));
  }

  useInput(handleInput);
  usePaste(paste);

  const chatStart = Math.max(0, chatIndex - page + 1);
  const chatRows = chats.slice(chatStart, chatStart + page).map(chat => {
    const current = chat.id === chatId;
    const flash = chatFlashes.get(chat.id);
    const unread = chat.unread > 99 ? '99+' : String(chat.unread);
    return h(Box, {key: chat.id, justifyContent: 'space-between', backgroundColor: current ? theme.selection : undefined},
      h(Box, {flexGrow: 1, flexShrink: 1}, h(Text, {
        color: flash === 'bright' ? theme.onAccent : flash || current ? theme.accent : theme.text,
        backgroundColor: flash === 'bright' ? theme.accent : flash === 'soft' ? theme.activeFolder : undefined,
        bold: current || Boolean(flash), wrap: 'truncate-end',
      }, line(chat.title))),
      h(Text, {color: chat.unread ? theme.warning : theme.muted}, chat.unread ? ` ${unread} ` : chat.pinned ? ' · ' : ''));
  });
  const title = line(displayedChat?.title || 'Messaggi');
  let content = visible.length ? h(Box, {flexDirection: 'column', paddingTop: leading, gap: 1, flexShrink: 0},
    visible.map(bubble => h(MessageBubble, {key: bubble.message.id, bubble, active: mode === 'messages', theme, outgoing, readOutbox})))
    : h(Text, {color: theme.muted}, chatId !== null ? 'Nessun messaggio' : 'Scegli una chat');
  if (chatId !== null && !hasHistory) content = historyErrorChat === chatId
    ? h(Text, {color: theme.muted, wrap: 'truncate-end'}, `Premi ${shortcuts.refresh} per riprovare`)
    : h(Spinner, {label: 'Carico i messaggi…'});
  if (mode === 'image' || mode === 'clipboard') content = imageFrame ? h(Text, null, imageFrame) : h(Spinner, {label: 'Preparo l’anteprima…'});
  if (mode === 'detail') content = detailLines.slice(detailStart, detailStart + page).map(row => h(Text,
    {key: row.offset, color: message?.outgoing ? outgoing.color : theme.text, wrap: 'truncate-end'},
    row.text ? renderLinked(row.text, messageLinks, message?.outgoing ? outgoing.color : theme.accent, row.offset) : ' '));
  if (mode === 'links') {
    const linkPage = Math.max(1, page - 1);
    const start = Math.max(0, linkIndex - linkPage + 1);
    content = [
      ...linkView.links.slice(start, start + linkPage).map((link, i) => h(Text,
        {key: link.start, color: i + start === linkIndex ? theme.accent : theme.text, wrap: 'truncate-end'},
        `${i + start === linkIndex ? '›' : ' '} ${link.host}  `, hyperlink(link.label, link.url))),
      page > 1 && h(Text, {key: 'address', color: theme.muted, underline: true, wrap: 'truncate-end'},
        hyperlink(linkView.links[linkIndex].url, linkView.links[linkIndex].url)),
    ];
  }
  if (emojiOpen) content = h(EmojiPicker, {index: emojiIndex, columns: emojiColumnCount, rows: page});
  const value = mode === 'compose' ? draft : mode === 'clipboard' ? `${clipboard.width} × ${clipboard.height} · PNG` : file;
  const input = mode === 'compose' ? 'messaggio' : mode === 'attach' ? 'percorso foto'
    : mode === 'clipboard' ? `screenshot → ${title}` : `invia in ${title}`;
  const listContent = chatRows.length ? chatRows : listLoading || !activeList && !notice
    ? h(Spinner, {label: 'Carico le chat…'}) : h(Text, {color: theme.muted}, notice && !activeList ? `Premi ${shortcuts.refresh} per riprovare` : 'Cartella vuota');
  const count = activeList ? `  ${chats.length}${activeList.more ? '+' : ''}` : '';
  const progress = busy || (mode === 'messages' && chatId !== null && olderLoadingChat === chatId ? 'Carico i messaggi precedenti…' : '')
    || (listLoading && activeList ? 'Aggiorno le chat…' : '');
  const activityChat = line(activity?.title);
  const activityAuthor = line(activity?.author);
  const panelTitle = emojiOpen ? (footer.length ? 'Emoji' : 'Emoji · ↵ Aggiungi')
    : mode === 'links' ? `Link / ${title}` : imagePreview?.label ? `${imagePreview.label} / ${title}` : title;
  const status = progress ? h(Spinner, {label: progress})
    : notice ? h(Text, {color: theme.error, wrap: 'truncate-end'}, `! ${notice}`)
      : audioStatus?.chatId === chatId ? h(Text, {color: theme.accent, wrap: 'truncate-end'}, `▸ ${audioStatus.label}`)
        : activity ? h(Text, {color: theme.accent, wrap: 'truncate-end'},
          `● Nuovo messaggio · ${activityAuthor && activityAuthor !== activityChat ? `${activityAuthor} · ` : ''}${activityChat}`)
          : null;
  if (settingsOpen) return h(SettingsView, {preferences, cols, rows, save: savePreferences, close: () => setSettingsOpen(false)});
  if (cols < 24 || rows < 10) return h(Text, {color: theme.warning}, 'Allarga il terminale · Esc per uscire');
  if (booting) return h(ThemeContext.Provider, {value: theme}, h(Welcome, {cols, rows, theme}));

  return h(ThemeContext.Provider, {value: theme}, h(Box, {width: cols, flexDirection: 'column', backgroundColor: theme.background},
    h(Header, {connection, demo, cols}),
    h(FolderBar, {folders: folders.map(item => ({...item, title: line(item.title)})), activeIndex: activeFolderIndex, cols}),
    h(Box, null,
      (wide || mode === 'chats') && panel(theme, `${line(folder.title)}${count}`, mode === 'chats', chatWidth, panelHeight, listContent),
      showHistory && panel(theme, panelTitle,
        !browsingChats, messageWidth, panelHeight, content, emojiOpen ? '' : typing || presence, Boolean(typing))),
    editing && h(Box, {paddingX: 1}, h(Text, {wrap: 'truncate-start'}, h(Text, {color: theme.accent, bold: true}, `❯ ${input}  `),
      h(Text, {color: theme.text}, line(value)), mode === 'compose' || mode === 'attach' ? h(Text, {color: theme.secondary}, '▏') : '')),
    h(StatusBar, {cols}, status),
    footer.length > 0 && h(Footer, {lines: footer}),
  ));
}
