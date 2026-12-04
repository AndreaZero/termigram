import {createElement as h, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore} from 'react';
import {Box, Text, useApp, useInput, usePaste, useStdin, useStdout} from 'ink';
import stringWidth from 'string-width';
import {localPhoto, previewImage} from './images.js';
import {readWindowsClipboard, showWindowsImage} from './windows-images.js';
import {readMacClipboard, showMacImage} from './macos-images.js';
import {terminalImage} from './terminal-image.js';
import {playErrorSound, playNotificationSound} from './notifications.js';
import {hyperlink, linkedSegments, openWebLink, safeText as line} from './links.js';
import {defaults, maxPinnedChats, resolvePreferences} from './preferences.js';
import {chatPaneLayout} from './chat-pane-layout.js';
import {SettingsView} from './settings-view.js';
import {ThemeContext, outgoingStyle, themeFor} from './theme.js';
import {Footer, FolderBar, Spinner, StatusBar, footerRows} from './shell.js';
import {lastVisibleMessage, observeTerminalFocus, receipt} from './chat-reading.js';
import {createMessageHistory} from './message-history.js';
import {Welcome} from './welcome.js';
import {bubbleContentWidth, conversationViewport, layoutConversation, presenceLabel, scrollConversation, showChatAuthors, wrapMessageText} from './chat-display.js';
import {createDraftTyping, typingLabel} from './chat-typing.js';
import {EmojiPicker, emojiColumns, emojis} from './emoji-picker.js';
import {playAudio} from './audio.js';
import {chatName} from './chat-lists.js';
import {loadThumbnail, thumbnailRequest, thumbnailSource} from './message-media.js';
import {CommandBar, CommandHelp, completeCommand, editCommand, legendRows, parseCommand} from './command-console.js';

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
const thumbnailCacheLimit = 100;
const inboxId = 'inbox';

function panel(theme, title, selected, width, height, children, {detail, typing, badge, accent = theme.accent} = {}) {
  return h(Box, {flexDirection: 'column', width, height, borderStyle: 'round', borderColor: selected ? theme.accent : theme.border, paddingX: 1},
    h(Box, {justifyContent: badge ? 'space-between' : undefined, height: 1, flexShrink: 0},
      h(Box, {flexShrink: 1}, h(Text, {bold: true, color: selected ? theme.accent : accent, wrap: 'truncate-end'}, title)),
      detail && h(Box, {flexShrink: 0, marginLeft: 1, maxWidth: typing ? '76%' : '58%'}, typing ? h(Spinner, {label: detail})
        : h(Text, {color: detail === 'Online' ? theme.accent : theme.muted, wrap: 'truncate-end'}, `· ${detail}`)),
      badge && h(Text, {color: theme.muted, wrap: 'truncate-end'}, badge)),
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
      if (row.meta) return h(Text, {key, color: theme.secondary, wrap: 'truncate-end'}, row.meta);
      return h(Text, {key, color, wrap: 'truncate-end'},
        row.text ? renderLinked(row.text, message.links, message.outgoing ? outgoing.color : theme.accent, row.offset) : ' ');
    })),
    !message.outgoing && marker);
}

function showConversation({visible, leading}, {active, theme, outgoing, readOutbox, empty}) {
  return visible.length ? h(Box, {flexDirection: 'column', paddingTop: leading, gap: 1, flexShrink: 0},
    visible.map(bubble => h(MessageBubble, {key: bubble.message.id, bubble, active, theme, outgoing, readOutbox})))
    : h(Text, {color: theme.muted, wrap: 'truncate-end'}, empty);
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
  const [inbox, setInbox] = useState(null);
  const [limit, setLimit] = useState(chatBatch);
  const [listing, setListing] = useState(null);
  const [listLoading, setListLoading] = useState(true);
  const [booting, setBooting] = useState(true);
  const [listRevision, setListRevision] = useState(0);
  const [chatChoice, setChatChoice] = useState(null);
  const [openedChat, setOpenedChat] = useState(null);
  const [paneTarget, setPaneTarget] = useState(null);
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
  const [thumbnailFrames, setThumbnailFrames] = useState(() => new Map());
  const [detailOffset, setDetailOffset] = useState(0);
  const [notice, setNotice] = useState(service.notificationsReady === false ? 'Notifiche Telegram non disponibili.' : '');
  const [feedback, setFeedback] = useState('');
  const [consolePanel, setConsolePanel] = useState(null);
  const [activity, setActivity] = useState(null);
  const [audioStatus, setAudioStatus] = useState(null);
  const [preferences, setPreferences] = useState(() => resolvePreferences(initialPreferences));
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
  const loadingThumbnails = useRef(new Set());
  const loadingInbox = useRef(null);
  const commandHistory = useRef([]);
  const mainReturn = useRef(null);
  const paneReturns = useRef(new Map());
  const nextSoundAt = useRef(0);
  const selectedByFolder = useRef(new Map());

  const theme = themeFor(preferences.palette);
  const outgoing = outgoingStyle(theme, preferences.outgoingColor);
  const shortcuts = preferences.keys;
  const [terminalCols, rows] = size;
  const cols = Math.max(1, terminalCols - 1);
  const wide = preferences.layout === 'auto' && cols >= theme.splitAt;
  const broFocused = paneTarget?.kind === 'bro';
  const broChat = service.agentBro?.(broFocused ? paneTarget.chat.id : preferences.agentBroChatId)
    ?? (broFocused ? paneTarget.chat : null);
  const broId = broChat?.id ?? null;
  const pinnedIds = useMemo(() => preferences.pinnedChatIds.filter(id => id !== broId), [preferences.pinnedChatIds, broId]);
  const sidePanes = [broChat && {kind: 'bro', chat: broChat}, ...pinnedIds.map(id => ({kind: 'pin',
    chat: service.chat?.(id) ?? {id, title: `Chat ${id}`}}))].filter(Boolean);
  const activeKey = paneTarget?.chat.id ?? 'main';
  const activePane = sidePanes.find(pane => pane.chat.id === activeKey) ?? paneTarget;
  const browsingChats = mode === 'chats';
  const tabs = inbox ? [...folders, {id: inboxId, title: inbox.unreadOnly ? 'Non lette' : 'Tutte + archivio'}] : folders;
  const folderIndex = tabs.findIndex(folder => folder.id === folderChoice);
  const activeFolderIndex = folderIndex === -1 ? tabs.findIndex(folder => folder.id === 'all') : folderIndex;
  const folder = tabs[activeFolderIndex];
  const folderId = folder.id;
  const activeList = folderId === inboxId ? inbox.snapshot : listing?.folderId === folderId ? listing : null;
  const hideBroFromList = wide && cols >= 91 && broId !== null;
  const onlyBro = hideBroFromList && folderId !== inboxId && activeList?.items.length === 1 && activeList.items[0].id === broId;
  const chats = hideBroFromList && folderId !== inboxId ? activeList?.items.filter(chat => chat.id !== broId) ?? emptyChats
    : activeList?.items ?? emptyChats;
  const selectedChat = chats.find(chat => chat.id === chatChoice)
    ?? chats.find(chat => chat.id === selectedByFolder.current.get(folderId)) ?? chats[0];
  const mainMode = paneTarget ? mainReturn.current?.mode : mode;
  const mainChat = mainMode === 'chats' ? selectedChat : service.chat?.(openedChat?.id) ?? openedChat;
  const displayedChat = activePane?.chat ?? mainChat;
  const chatId = displayedChat?.id ?? null;
  const chatIndex = Math.max(0, chats.indexOf(selectedChat));
  useSyncExternalStore(history.subscribe, history.version);
  const cachedMessages = history.snapshot(chatId);
  const hasHistory = cachedMessages !== undefined;
  const chatMessages = cachedMessages ?? emptyChats;
  const message = chatMessages.find(item => item.id === messagePosition?.id) ?? chatMessages[0];
  const messageLinks = message?.links ?? [];
  const emojiOpen = emojiIndex !== null;
  const audioPlaying = audioStatus?.chatId === chatId && audioStatus?.id === message?.id;
  const audioAction = message?.audio?.file && (audioPlaying ? 'Ferma audio' : 'Ascolta');
  const editing = ['compose', 'attach', 'confirm', 'clipboard'].includes(mode);
  const footer = preferences.showLegend === false || consolePanel ? []
    : footerRows({mode: emojiOpen ? 'emoji' : mode, more: activeList?.more, cols, rows: rows - Number(editing), preferences,
      hasLinks: messageLinks.length > 0, demo, audioAction, stickerPreview: Boolean(imagePreview?.label)});
  // Leave one terminal row free so Windows can update individual lines without clearing the viewport.
  const panelHeight = Math.max(4, rows - 5 - Number(editing) - footer.length);
  const layout = useMemo(() => chatPaneLayout({width: cols, height: panelHeight, wide, browsing: browsingChats,
    active: activeKey, bro: broId, pinned: pinnedIds}), [cols, panelHeight, wide, browsingChats, activeKey, broId, pinnedIds]);
  const paneSlots = layout.rows.flat();
  const activeSlot = paneSlots.find(slot => slot.key === activeKey);
  const showHistory = Boolean(activeSlot);
  const messageWidth = activeSlot?.width ?? cols;
  const listPage = panelHeight - 3;
  const page = activeSlot ? activeSlot.height - 3 : listPage;
  const bodyWidth = Math.max(1, messageWidth - 4);
  const emojiColumnCount = emojiColumns(bodyWidth);
  const showAuthors = showChatAuthors(displayedChat?.type);
  const messageClock = preferences.showSeconds ? clockWithSeconds : clock;
  const matte = theme.background;
  const audioId = audioStatus?.chatId === chatId ? audioStatus.id : null;
  const bubbles = useMemo(() => layoutConversation(chatMessages, bodyWidth, {
    showAuthors, clock: messageClock, thumbnailFrames, background: matte, audioId,
  }), [chatMessages, bodyWidth, showAuthors, messageClock, thumbnailFrames, matte, audioId]);
  const passiveLayout = useMemo(() => {
    const layouts = new WeakMap();
    return (messages, width, authors) => {
      const cached = layouts.get(messages);
      if (cached?.width === width && cached.authors === authors) return cached.bubbles;
      const bubbles = layoutConversation(messages, width, {showAuthors: authors, clock: messageClock, thumbnailFrames, background: matte});
      layouts.set(messages, {width, authors, bubbles});
      return bubbles;
    };
  }, [messageClock, thumbnailFrames, matte]);
  const viewport = conversationViewport(bubbles, messagePosition, page);
  const visibleSideIds = new Set(paneSlots.filter(slot => slot.key !== 'main').map(slot => slot.key));
  const mainChatId = mainChat?.id ?? null;
  const duplicateMain = visibleSideIds.has(mainChatId);
  const passivePanes = paneSlots.filter(slot => slot.key !== activeKey).map(slot => {
    const target = sidePanes.find(pane => pane.chat.id === slot.key);
    const chat = slot.key === 'main' ? mainChat : target?.chat;
    const id = chat?.id ?? null;
    const messages = slot.key === 'main' && duplicateMain ? undefined : history.snapshot(id);
    const width = slot.width - 4;
    const position = slot.key === 'main' ? mainReturn.current?.messagePosition : paneReturns.current.get(id)?.messagePosition;
    const paneBubbles = messages ? passiveLayout(messages, width, showChatAuthors(chat?.type)) : emptyChats;
    return {...slot, target, chat, id, messages, bodyWidth: width, viewport: conversationViewport(paneBubbles, position, slot.height - 3)};
  });
  const passiveIds = useMemo(() => layout.rows.flat().filter(slot => slot.key !== activeKey)
    .map(slot => slot.key === 'main' ? (duplicateMain ? null : mainChatId) : slot.key)
    .filter(id => id !== null && id !== chatId), [layout, activeKey, chatId, duplicateMain, mainChatId]);
  const helpLines = useMemo(() => consolePanel?.kind === 'help' ? legendRows(cols - 4, preferences) : [],
    [consolePanel?.kind, cols, preferences]);
  const activeChatId = mode === 'chats' ? null : chatId;
  const contactStatus = activeChatId !== null && mode !== 'links' ? service.presence?.(activeChatId) : undefined;
  const fullPresence = contactStatus ? presenceLabel(contactStatus) : '';
  const presence = stringWidth(fullPresence) + 2 <= Math.floor((messageWidth - 4) * 0.58)
    ? fullPresence : presenceLabel(contactStatus, {compact: true});
  const typing = activeChatId !== null && mode !== 'links' && !emojiOpen
    ? typingLabel(service.typing?.(activeChatId) ?? [], showAuthors, Math.floor(bodyWidth * 0.8) - 2) : '';
  const seenId = focused && !settingsOpen && !busy && !emojiOpen && !consolePanel && cols >= 24 && rows >= 10
    && ['messages', 'compose', 'attach', 'confirm'].includes(mode)
    ? lastVisibleMessage(viewport.visible.toReversed().map(bubble => bubble.message)) : 0;
  const readOutbox = service.readOutbox(chatId);
  const soundOn = preferences.sound;
  const scope = useRef({folderId, chatId, passiveIds, limit, mode, soundOn});

  useLayoutEffect(() => {
    scope.current = {folderId, chatId, passiveIds, limit, mode, soundOn};
  }, [folderId, chatId, passiveIds, limit, mode, soundOn]);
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
  useEffect(() => () => { imageViewer.current?.abort(); loadingInbox.current?.abort(); }, []);
  useLayoutEffect(() => {
    const resize = () => {
      const columns = stdout.columns || 80;
      const rows = stdout.rows || 24;
      setSize(previous => previous[0] === columns && previous[1] === rows ? previous : [columns, rows]);
    };
    stdout.on('resize', resize);
    resize();
    return () => stdout.off('resize', resize);
  }, [stdout]);

  useEffect(() => {
    alive.current = true;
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
      const currentChat = scope.current.chatId === change.chatId;
      const otherChat = scope.current.passiveIds.includes(change.chatId);
      if (change.type === 'outbox' && (currentChat || otherChat)) refreshReceipts(value => value + 1);
      if (['presence', 'typing'].includes(change.type) && (otherChat || currentChat && scope.current.mode !== 'chats')) {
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
        if (folderId !== inboxId) {
          const snapshot = service.chatSnapshot(folderId, limit);
          setListing(previous => previous?.folderId === folderId ? {...snapshot, folderId} : previous);
        } else refreshPresence(value => value + 1);
        setInbox(previous => previous && {...previous, snapshot: service.inboxSnapshot(previous.unreadOnly)});
      }, 100);
      if (change.type === 'messages') {
        history.invalidate(change.chatId, change.removedIds, change.edit);
        if (!currentChat && !otherChat) return;
        if (currentChat && change.error) {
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
    };
  }, [service, stdout, history, playNotification, playError, playSound]);

  useEffect(() => {
    if (mode !== 'chats') setActivity(previous => previous?.chatId === chatId ? null : previous);
  }, [chatId, mode]);

  useEffect(() => {
    if (folderId === inboxId) { setListLoading(false); return; }
    let current = true;
    setListLoading(true);
    service.chats(folderId, limit).then(data => {
      if (current) setListing({...data, folderId});
    }).catch(error => { if (current) setNotice(line(error.message)); })
      .finally(() => { if (current) { setListLoading(false); setBooting(false); } });
    return () => { current = false; };
  }, [service, folderId, limit, listRevision]);

  useEffect(() => {
    if (connection !== 'connectionStateReady' || !service.resolveAgentBro) return;
    let current = true;
    void service.resolveAgentBro(preferences.agentBroChatId).then(() => {
      if (current) refreshPresence(value => value + 1);
    }).catch(() => {});
    return () => { current = false; };
  }, [service, connection, preferences.agentBroChatId]);

  useEffect(() => {
    if (connection !== 'connectionStateReady' || !service.resolveChat) return;
    let current = true;
    for (const id of pinnedIds) {
      if (service.chat?.(id)) continue;
      void service.resolveChat(id).then(() => {
        if (current) setRevision(value => value + 1);
      }).catch(() => {});
    }
    return () => { current = false; };
  }, [service, connection, pinnedIds]);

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
    if (!passiveIds.length) return;
    const timer = setTimeout(() => {
      for (const id of passiveIds) void history.load(id).catch(() => {});
    }, 100);
    return () => clearTimeout(timer);
  }, [passiveIds, history, revision]);

  useEffect(() => {
    if (messagePosition && hasHistory && message?.id !== messagePosition.id) setMessagePosition(null);
  }, [hasHistory, message, messagePosition]);

  const thumbnails = [];
  if (showHistory && !consolePanel && !settingsOpen && !emojiOpen && cols >= 24 && rows >= 10) {
    const panes = passivePanes.map(pane => [pane.viewport, pane.bodyWidth]);
    if (!(activeKey === 'main' && duplicateMain) && ['chats', 'messages', 'compose', 'attach', 'confirm'].includes(mode)) {
      panes.unshift([viewport, bodyWidth]);
    }
    for (const [pane, width] of panes) {
      for (const {message} of pane.visible.toReversed()) {
        const request = thumbnailRequest(message, bubbleContentWidth(width), matte);
        if (request && !thumbnailFrames.has(request.key) && (request.source.data || connection === 'connectionStateReady')) {
          thumbnails.push(request);
        }
      }
    }
  }
  useEffect(() => {
    for (const request of thumbnails) {
      const {key, source, columns, rows} = request;
      if (loadingThumbnails.current.size >= 2) break;
      if (loadingThumbnails.current.has(key)) continue;
      loadingThumbnails.current.add(key);
      void loadThumbnail(service, source, true).then(data => previewImage(data, columns, rows, matte))
        .then(frame => frame.split('\n'), () => null).then(frame => {
          loadingThumbnails.current.delete(key);
          if (!alive.current) return;
          setThumbnailFrames(previous => {
            const next = new Map(previous).set(key, frame);
            if (next.size > thumbnailCacheLimit) next.delete(next.keys().next().value);
            return next;
          });
        });
    }
  }, [thumbnails, service, matte]);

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
    setFeedback('');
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
    const next = resolvePreferences(value);
    await storePreferences?.(next);
    if (alive.current) setPreferences(next);
  }

  function selectChat(id) {
    setChatChoice(id);
    setOpenedChat(null);
    setMessagePosition(null);
    setDraft('');
    setFile('');
    setNotice('');
    setFeedback('');
  }

  function switchPane(target) {
    if (target?.chat.id === paneTarget?.chat.id) {
      if (target?.kind !== paneTarget?.kind) setPaneTarget(target);
      return;
    }
    const current = {mode, draft, file, messagePosition};
    const movingMainChat = !paneTarget && target && !browsingChats && chatId === target.chat.id;
    if (paneTarget) paneReturns.current.set(paneTarget.chat.id, current);
    else mainReturn.current = movingMainChat ? {mode: 'chats', draft: '', file: '', messagePosition: null} : current;

    const saved = movingMainChat ? current : target ? paneReturns.current.get(target.chat.id) : mainReturn.current;
    draftTyping.stop();
    lastDraft.current = saved?.draft ?? '';
    setDraft(lastDraft.current);
    setFile(saved?.file ?? '');
    setMessagePosition(saved?.messagePosition ?? null);
    setPaneTarget(target);
    setMode(target ? (saved?.mode === 'compose' ? 'compose' : 'messages') : saved.mode);
    setNotice('');
    setFeedback('');
  }

  const nextPane = sidePanes[sidePanes.findIndex(pane => pane.chat.id === activeKey) + 1] ?? null;

  function toggleBro() {
    if (broFocused) { switchPane(null); return; }
    if (broChat) { switchPane({kind: 'bro', chat: broChat}); return; }
    void perform('Cerco Agent Bro…', async () => {
      const target = await service.resolveAgentBro?.(preferences.agentBroChatId);
      if (!target) throw new Error('Apri la chat di Agent Bro e usa :bro qui per assegnarla.');
      if (alive.current) switchPane({kind: 'bro', chat: target});
    });
  }

  function togglePin() {
    if (chatId === null) return;
    if (chatId === broId) { setNotice('Agent Bro ha già un pannello dedicato.'); return; }
    const removing = pinnedIds.includes(chatId);
    if (!removing && pinnedIds.length >= maxPinnedChats) {
      setNotice(`Puoi fissare fino a ${maxPinnedChats} chat oltre ad Agent Bro.`);
      return;
    }
    const nextIds = removing ? pinnedIds.filter(id => id !== chatId) : [...pinnedIds, chatId];
    void perform('Salvo i pannelli…', async () => {
      await savePreferences({...preferences, pinnedChatIds: nextIds});
      if (!alive.current) return;
      if (removing && paneTarget) switchPane(null);
      if (!removing && !browsingChats) {
        paneReturns.current.set(chatId, {mode, draft, file, messagePosition});
        setMode('chats');
        setDraft('');
        setFile('');
        setMessagePosition(null);
      }
      setFeedback(`${line(displayedChat.title)} ${removing ? 'rimossa dai pannelli' : 'fissata nei pannelli'}.`);
    });
  }

  function goToFolder(id) {
    if (paneTarget) switchPane(null);
    if (id !== folderId) {
      if (selectedChat) selectedByFolder.current.set(folderId, selectedChat.id);
      setFolderChoice(id);
      setLimit(chatBatch);
      selectChat(null);
    }
    setMode('chats');
  }

  function openConversation(chat) {
    if (!chat) return;
    const target = sidePanes.find(pane => pane.chat.id === chat.id);
    if (target) { switchPane(target); return; }
    if (paneTarget) switchPane(null);
    if (chat.id !== openedChat?.id) {
      setDraft('');
      setFile('');
      setMessagePosition(null);
    }
    if (chats.some(item => item.id === chat.id)) setChatChoice(chat.id);
    setOpenedChat(chat);
    setNotice('');
    setFeedback('');
    setMode('messages');
  }

  function openInbox(unreadOnly, navigate) {
    if (connection === 'connectionStateWaitingForNetwork') {
      setNotice('Riconnettiti a Telegram per caricare tutte le cartelle.');
      return;
    }
    const controller = new AbortController();
    void perform('Carico tutte le cartelle… · Esc annulla', async () => {
      loadingInbox.current = controller;
      try {
        const cancelled = new Promise(resolve => controller.signal.addEventListener('abort', () => resolve(null), {once: true}));
        const snapshot = await Promise.race([service.loadInbox(unreadOnly, controller.signal), cancelled]);
        if (!snapshot || !alive.current || controller.signal.aborted) return;
        setInbox({unreadOnly, snapshot});
        if (navigate) goToFolder(inboxId);
      } catch (error) {
        if (!controller.signal.aborted) throw error;
      } finally { loadingInbox.current = null; }
    });
  }

  function refreshHistory(id) {
    if (id !== null) history.invalidate(id);
    setRevision(value => value + 1);
  }

  function refresh() {
    setNotice('');
    setFeedback('');
    setHistoryErrorChat(null);
    setThumbnailFrames(previous => new Map([...previous].filter(([, frame]) => frame)));
    if (folderId === inboxId) openInbox(inbox.unreadOnly, false);
    setListRevision(value => value + 1);
    for (const id of passiveIds) history.invalidate(id);
    refreshHistory(chatId);
  }

  function markFoldersRead(targets) {
    void perform('Segno come lette le cartelle…', async () => {
      const failed = [];
      for (const [index, target] of targets.entries()) {
        if (!alive.current) return;
        setBusy(`Lettura ${index + 1}/${targets.length} · ${line(target.title)}`);
        try { await service.readFolder(target.id); }
        catch { failed.push(line(target.title)); }
      }
      if (!alive.current) return;
      setInbox(previous => previous && {...previous, snapshot: service.inboxSnapshot(previous.unreadOnly)});
      if (failed.length) throw new Error(`${targets.length - failed.length}/${targets.length} cartelle aggiornate. Da riprovare ${failed.join(', ')}.`);
      setFeedback(targets.length > 1 ? 'Tutte le cartelle segnate come lette.' : `${line(targets[0].title)} segnata come letta.`);
    });
  }

  function results(title, kind, items) {
    setConsolePanel({kind: 'results', title, resultKind: kind, items, index: 0});
  }

  function runCommand(value) {
    setConsolePanel(null);
    setNotice('');
    setFeedback('');
    let command;
    try { command = parseCommand(value); }
    catch (error) { setNotice(error.message); return; }
    if (!command) return;
    const {name, argument} = command;
    switch (name) {
      case 'help': setConsolePanel({kind: 'help', offset: 0}); break;
      case 'q': exit(); break;
      case 'impostazioni': setSettingsOpen(true); break;
      case 'aggiorna': refresh(); break;
      case 'ultimo':
        if (browsingChats && selectedChat) openConversation(selectedChat);
        setMessagePosition(null);
        break;
      case 'inbox': openInbox(argument !== 'tutte', true); break;
      case 'archivio': goToFolder('archive'); break;
      case 'cartella': {
        const matching = tabs.filter(item => chatName(item.title).includes(chatName(argument)));
        const exact = matching.filter(item => chatName(item.title) === chatName(argument));
        if (!matching.length) setNotice('Nessuna cartella corrispondente.');
        else if (exact.length === 1 || matching.length === 1) goToFolder((exact[0] ?? matching[0]).id);
        else results('Cartelle', 'folder', exact.length ? exact : matching);
        break;
      }
      case 'chat': {
        void perform('Cerco la chat…', async () => {
          const matches = await service.findChats(argument);
          if (!alive.current) return;
          if (!matches.length) throw new Error('Nessuna chat corrispondente.');
          const exact = matches.filter(chat => chatName(chat.title) === chatName(argument));
          if (exact.length === 1 || matches.length === 1) openConversation(exact[0] ?? matches[0]);
          else results('Chat corrispondenti', 'chat', exact.length ? exact : matches);
        });
        break;
      }
      case 'bro': {
        if (!argument) { toggleBro(); break; }
        if (argument === 'qui' && (browsingChats || !displayedChat)) {
          setNotice('Apri la chat da assegnare prima di usare :bro qui.');
          break;
        }
        void perform('Salvo Agent Bro…', async () => {
          const agentBroChatId = argument === 'qui' ? displayedChat.id : null;
          await savePreferences({...preferences, agentBroChatId});
          if (!alive.current) return;
          if (argument === 'qui') switchPane({kind: 'bro', chat: displayedChat});
          else if (broFocused) switchPane(null);
          setFeedback(argument === 'qui' ? `Pannello Agent Bro collegato a ${line(displayedChat.title)}.` : 'Rilevamento automatico di Agent Bro attivo.');
        });
        break;
      }
      case 'leggi': {
        if (connection === 'connectionStateWaitingForNetwork') {
          setNotice('Riconnettiti a Telegram per segnare le chat come lette.');
          break;
        }
        if (argument === 'tutti' || argument === 'cartella') {
          if (argument === 'cartella' && folderId === inboxId) {
            setNotice('Scegli una cartella Telegram o usa :leggi tutti.');
            break;
          }
          const all = argument === 'tutti';
          const label = all ? 'Tutte le chat, archivio incluso.' : line(folder.title);
          setConsolePanel({kind: 'confirm', label, targets: all ? folders : [folder]});
        } else if (chatId !== null) {
          void perform('Segno la chat come letta…', async () => {
            await service.markChatRead(chatId);
            if (alive.current) setFeedback(`${line(displayedChat.title)} segnata come letta.`);
          });
        } else setNotice('Seleziona prima una chat.');
        break;
      }
    }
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
    if (consolePanel?.kind === 'input') {
      const insert = text => setConsolePanel(current => current?.kind === 'input'
        ? {...current, ...editCommand(current, text, {})} : current);
      if (value) insert(value);
      else void readClipboard().then(({text}) => { if (text) insert(text); }).catch(() => {});
      return;
    }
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
      await showSystemImage(image, {signal: controller.signal});
    } finally { imageViewer.current = null; }
  }

  async function openImage(image, fullSize, label) {
    if (!alive.current) return;
    if (fullSize || preferences.viewer === 'window') { await openNativePhoto(image); return; }
    let action = 'unsupported';
    if (preferences.viewer === 'auto' && process.env.WT_SESSION && !process.env.TMUX) {
      await suspendTerminal(async () => {
        action = await terminalImage(image, {stdin, stdout, originalKey: shortcuts.original, accent: theme.accent, label});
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
    setFeedback('');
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

  function handleConsoleInput(input, key) {
    if (key.escape) { setConsolePanel(null); return; }
    const {kind} = consolePanel;
    if (kind === 'confirm') {
      if (key.return) {
        setConsolePanel(null);
        markFoldersRead(consolePanel.targets);
      }
      return;
    }
    const step = key.upArrow || key.pageUp ? -(key.pageUp ? listPage : 1)
      : key.downArrow || key.pageDown ? key.pageDown ? listPage : 1 : 0;
    if (kind === 'help') {
      if (step) setConsolePanel({...consolePanel, offset: Math.max(0, Math.min(helpLines.length - listPage, consolePanel.offset + step))});
      return;
    }
    if (kind === 'results') {
      const {items, index} = consolePanel;
      if (step) setConsolePanel({...consolePanel, index: Math.max(0, Math.min(items.length - 1, index + step))});
      if (key.return) {
        setConsolePanel(null);
        if (consolePanel.resultKind === 'folder') goToFolder(items[index].id);
        else openConversation(items[index]);
      }
      return;
    }
    if (key.return) {
      const value = consolePanel.value.trim();
      if (value && value !== commandHistory.current.at(-1)) commandHistory.current = [...commandHistory.current.slice(-39), value];
      runCommand(value);
      return;
    }
    if (key.tab) {
      const value = completeCommand(consolePanel.value, tabs);
      setConsolePanel({...consolePanel, value, cursor: value.length});
      return;
    }
    if (key.upArrow || key.downArrow) {
      const history = commandHistory.current;
      const old = consolePanel.historyIndex;
      const index = Math.max(0, Math.min(history.length, old + (key.upArrow ? -1 : 1)));
      const historyDraft = old === history.length ? consolePanel.value : consolePanel.historyDraft;
      const value = history[index] ?? historyDraft;
      setConsolePanel({...consolePanel, value, cursor: value.length, historyIndex: index, historyDraft});
      return;
    }
    if ((key.ctrl || key.meta) && input.toLowerCase() === 'v') { paste(''); return; }
    setConsolePanel({...consolePanel, ...editCommand(consolePanel, input, key)});
  }

  function goBack() {
    if (mode === 'messages') {
      if (paneTarget) switchPane(null);
      else { setMode('chats'); setNotice(''); setFeedback(''); }
    } else if (mode === 'confirm') setMode('attach');
    else if (mode === 'clipboard') { setMode(clipboard.returnTo); setClipboard(null); setImageFrame(''); }
    else if (mode === 'links') { setMode(linkView.returnTo); setLinkView(null); }
    else { setMode('messages'); setImageFrame(''); setImagePreview(null); }
  }

  function handleInput(input, key) {
    if (emojiOpen) {
      if (key.ctrl && input.toLowerCase() === 'e') setEmojiIndex(null);
      else handleEmoji(key);
      return;
    }
    if (settingsOpen) return;
    if (consolePanel) { handleConsoleInput(input, key); return; }
    if (busy || sending.current) {
      if (key.escape) loadingInbox.current?.abort();
      return;
    }
    if (key.escape) {
      if (mode === 'chats') exit();
      else goBack();
      return;
    }
    if (key.ctrl && input.toLowerCase() === 'b' && ['chats', 'messages', 'compose'].includes(mode)) {
      if (sidePanes.length || paneTarget) switchPane(nextPane);
      else toggleBro();
      return;
    }
    if (input === 'p' && !key.ctrl && !key.meta && (browsingChats || mode === 'messages')) {
      togglePin();
      return;
    }
    if ((input === ':' || input === '?') && !key.ctrl && !key.meta && ['chats', 'messages'].includes(mode)) {
      setConsolePanel(input === '?' ? {kind: 'help', offset: 0}
        : {kind: 'input', value: '', cursor: 0, historyIndex: commandHistory.current.length, historyDraft: ''});
      return;
    }
    if (key.ctrl && input.toLowerCase() === 'e' && chatId !== null && ['messages', 'compose'].includes(mode)) {
      setMode('compose');
      setEmojiIndex(0);
      return;
    }
    if (key.backspace) {
      if (mode === 'chats') return;
      if (mode === 'compose' && draft) setDraft(eraseLast);
      else if (mode === 'attach' && file) setFile(eraseLast);
      else goBack();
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
        const next = (activeFolderIndex + direction + tabs.length) % tabs.length;
        if (next !== activeFolderIndex) goToFolder(tabs[next].id);
        return;
      }
      if (key.return) openConversation(selectedChat);
      if (key.upArrow || key.downArrow || key.pageUp || key.pageDown) {
        const step = key.pageUp ? -listPage : key.pageDown ? listPage : key.upArrow ? -1 : 1;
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
      } else if ((key.return || matches('original')) && message?.sticker?.preview) {
        void perform('Scarico sticker…', () => openSticker(message.sticker, matches('original')));
      } else if ((key.return || input === ' ' && !key.ctrl && !key.meta) && message?.audio?.file) {
        toggleAudio();
      } else if (key.return && message?.media?.preview) {
        void perform('Apro anteprima…', async () => openImage(await loadThumbnail(service, thumbnailSource(message)), false, line(message.media.label)));
      } else if (key.return && message?.text) {
        setDetailOffset(0);
        setMode('detail');
      }
      return;
    }

    if (mode === 'image' || mode === 'clipboard') {
      if (matches('original') && preview) void perform('Apro l’immagine…', () => openNativePhoto(preview));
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

  const chatStart = Math.max(0, chatIndex - listPage + 1);
  const chatRows = chats.slice(chatStart, chatStart + listPage).map(chat => {
    const current = chat.id === mainChat?.id;
    const flash = chatFlashes.get(chat.id);
    const unread = chat.unread > 99 ? '99+' : chat.unread ? String(chat.unread) : chat.markedUnread ? '●' : '';
    return h(Box, {key: chat.id, height: 1, flexShrink: 0, backgroundColor: current ? theme.selection : undefined},
      h(Text, {color: theme.accent, bold: true}, current ? '› ' : '  '),
      h(Box, {flexGrow: 1, flexShrink: 1}, h(Text, {
        color: flash === 'bright' ? theme.onAccent : flash || current ? theme.accent : theme.text,
        backgroundColor: flash === 'bright' ? theme.accent : flash === 'soft' ? theme.activeFolder : undefined,
        bold: current || Boolean(flash), wrap: 'truncate-end',
      }, line(chat.title))),
      chat.pinned && h(Text, {color: theme.secondary}, ' 📌'),
      pinnedIds.includes(chat.id) && h(Text, {color: theme.secondary}, ' ▣'),
      unread && h(Text, {color: theme.warning, backgroundColor: theme.ribbon, bold: true}, ` ${unread} `));
  });
  const title = line(displayedChat?.title || 'Messaggi');
  const broTitle = broChat?.title && chatName(broChat.title) !== 'agent bro' ? `Agent Bro · ${line(broChat.title)}` : 'Agent Bro';
  const paneHint = h(Text, {color: theme.muted, wrap: 'truncate-end'}, 'Invio o Ctrl+B per aprire');
  let content = showConversation(viewport, {active: mode === 'messages', theme, outgoing, readOutbox,
    empty: chatId !== null ? 'Nessun messaggio' : 'Scegli una chat'});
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
  if (activeKey === 'main' && duplicateMain) content = paneHint;
  const value = mode === 'compose' ? draft : mode === 'clipboard' ? `${clipboard.width} × ${clipboard.height} · PNG` : file;
  const input = mode === 'compose' ? 'messaggio' : mode === 'attach' ? 'percorso foto'
    : mode === 'clipboard' ? `screenshot → ${title}` : `invia in ${title}`;
  const emptyList = onlyBro ? 'Agent Bro a destra' : folderId === inboxId && inbox.unreadOnly ? 'Tutto letto' : 'Cartella vuota';
  const listContent = chatRows.length ? chatRows : listLoading || !activeList && !notice
    ? h(Spinner, {label: 'Carico le chat…'}) : h(Text, {color: theme.muted, wrap: 'truncate-end'}, notice && !activeList ? `Premi ${shortcuts.refresh} per riprovare` : emptyList);
  const count = activeList ? `${chats.length}${activeList.more ? '+' : ''}` : '';
  const progress = busy || (mode === 'messages' && chatId !== null && olderLoadingChat === chatId ? 'Carico i messaggi precedenti…' : '')
    || (listLoading && activeList ? 'Aggiorno le chat…' : '');
  const activityChat = line(activity?.title);
  const activityAuthor = line(activity?.author);
  const panelTitle = emojiOpen ? (footer.length ? 'Emoji' : 'Emoji · ↵ Aggiungi')
    : mode === 'links' ? `Link / ${title}` : imagePreview?.label ? `${imagePreview.label} / ${title}`
      : broFocused ? broTitle : activeKey === 'main' && duplicateMain ? 'Messaggi' : title;
  const status = progress ? h(Spinner, {label: progress})
    : notice ? h(Text, {color: theme.error, wrap: 'truncate-end'}, `! ${notice}`)
      : audioStatus?.chatId === chatId ? h(Spinner, {label: audioStatus.label})
        : feedback ? h(Text, {color: theme.accent, wrap: 'truncate-end'}, `✓ ${feedback}`)
          : activity ? h(Text, {color: theme.accent, wrap: 'truncate-end'},
          `● Nuovo messaggio · ${activityAuthor && activityAuthor !== activityChat ? `${activityAuthor} · ` : ''}${activityChat}`)
            : null;
  if (settingsOpen) return h(SettingsView, {preferences, cols, rows, save: savePreferences, close: () => setSettingsOpen(false)});
  if (cols < 24 || rows < 10) return h(Text, {color: theme.warning}, 'Allarga il terminale');
  if (booting) return h(ThemeContext.Provider, {value: theme}, h(Welcome, {cols, rows, theme}));

  function renderPane(slot) {
    if (slot.key === activeKey) return panel(theme, panelTitle, !browsingChats, slot.width, slot.height, content,
      {detail: emojiOpen ? '' : typing || presence, typing: Boolean(typing), accent: paneTarget ? theme.secondary : theme.text});

    const pane = passivePanes.find(item => item.key === slot.key);
    const main = pane.key === 'main';
    const duplicate = main && duplicateMain;
    const title = pane.target?.kind === 'bro' ? broTitle : duplicate ? 'Messaggi' : line(pane.chat?.title || 'Messaggi');
    const detail = main ? '' : typingLabel(service.typing?.(pane.id) ?? [], showChatAuthors(pane.chat?.type),
      Math.floor(pane.bodyWidth * 0.76) - 2);
    const unread = pane.chat?.unread;
    const badge = !main && !detail && (unread ? String(unread) : pane.chat?.markedUnread ? '●' : '');
    const contents = duplicate ? paneHint : pane.messages === undefined && pane.id !== null
      ? h(Text, {color: theme.muted, wrap: 'truncate-end'}, main ? 'Carico i messaggi…' : 'Ctrl+B per aprire')
      : showConversation(pane.viewport, {active: false, theme, outgoing, readOutbox: service.readOutbox(pane.id),
        empty: pane.id !== null ? 'Nessun messaggio' : 'Scegli una chat'});
    return panel(theme, title, false, slot.width, slot.height, contents,
      {detail, typing: Boolean(detail), badge, accent: main ? theme.text : theme.secondary});
  }

  let overlay;
  if (consolePanel?.kind === 'help') {
    const offset = Math.min(consolePanel.offset, Math.max(0, helpLines.length - listPage));
    overlay = panel(theme, 'Legenda', true, cols, panelHeight, h(CommandHelp, {lines: helpLines, offset, page: listPage}));
  } else if (consolePanel?.kind === 'confirm') {
    overlay = panel(theme, 'Segna come lette', true, cols, panelHeight,
      wrapMessageText(consolePanel.label, cols - 4).slice(0, listPage).map(({text, offset}) => h(Text, {key: offset, color: theme.warning}, text)));
  } else if (consolePanel?.kind === 'results') {
    const {index, items} = consolePanel;
    const start = Math.min(Math.max(0, index - listPage + 1), Math.max(0, items.length - listPage));
    overlay = panel(theme, consolePanel.title, true, cols, panelHeight, items.slice(start, start + listPage).map((item, row) => {
      const current = start + row === index;
      return h(Text, {key: item.id, color: current ? theme.accent : theme.text, backgroundColor: current ? theme.selection : undefined,
        bold: current, wrap: 'truncate-end'}, `${current ? '›' : ' '} ${line(item.title)}`);
    }), {badge: String(items.length)});
  }

  const grid = layout.rows.length > 0 && h(Box, {flexDirection: 'column', gap: 1},
    layout.rows.map((row, index) => h(Box, {key: index, gap: 1},
      row.map(slot => h(Box, {key: slot.key, flexShrink: 0}, renderPane(slot))))));

  return h(ThemeContext.Provider, {value: theme}, h(Box, {width: cols, flexDirection: 'column', backgroundColor: theme.background},
    h(FolderBar, {folders: tabs.map(item => ({...item, title: line(item.title)})), activeIndex: activeFolderIndex, cols}),
    overlay ?? h(Box, {gap: 1},
      layout.listWidth > 0 && panel(theme, folderId === inboxId ? folder.title : 'Chat', browsingChats,
        layout.listWidth, panelHeight, listContent, {badge: count, accent: theme.text}),
      grid),
    editing && h(Box, {paddingX: 1}, h(Text, {wrap: 'truncate-start'}, h(Text, {color: theme.accent, bold: true}, `❯ ${input}  `),
      h(Text, {color: theme.text}, line(value)), mode === 'compose' || mode === 'attach' ? h(Text, {color: theme.secondary}, '▏') : '')),
    h(CommandBar, {consolePanel, cols, status, canPin: chatId !== null && chatId !== broId && (browsingChats || mode === 'messages'),
      pinned: pinnedIds.includes(chatId), nextPaneLabel: nextPane?.kind === 'bro' ? 'Agent Bro'
        : nextPane ? line(nextPane.chat.title) : paneTarget ? 'Torna alla chat' : ''}),
    footer.length > 0 && h(Footer, {lines: footer}),
    h(StatusBar, {cols, connection, demo}),
  ));
}
