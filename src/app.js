import {createElement as h, useEffect, useLayoutEffect, useRef, useState} from 'react';
import {Box, Text, useApp, useInput, usePaste, useStdin, useStdout} from 'ink';
import {localPhoto, previewImage} from './images.js';
import {readWindowsClipboard, showWindowsImage} from './windows-images.js';
import {terminalImage} from './terminal-image.js';
import {theme} from './theme.js';
import {Footer, FolderBar, Header, Spinner} from './shell.js';

const controls = /[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/gu;
const line = value => String(value ?? '').replace(controls, ' ');
const clock = new Intl.DateTimeFormat('it-IT', {hour: '2-digit', minute: '2-digit'});
const graphemes = new Intl.Segmenter('it', {granularity: 'grapheme'});
const eraseLast = value => value.slice(0, Array.from(graphemes.segment(value)).at(-1)?.index ?? 0);

const chatBatch = 40;
const emptyChats = [];

function panel(title, selected, width, height, children) {
  return h(Box, {flexDirection: 'column', width, height, borderStyle: 'round', borderColor: selected ? theme.accent : theme.border, paddingX: 1},
    h(Text, {bold: true, color: selected ? theme.accent : theme.muted, wrap: 'truncate-end'}, title), children);
}

function shortMessage(message) {
  const prefix = message.photo ? '[Foto] ' : message.type === 'messagePhoto' ? '[Foto protetta o non disponibile] ' : '';
  return prefix + (message.text || (prefix ? '' : '[Allegato]'));
}

export function App({service, demo = false, readClipboard = readWindowsClipboard}) {
  const {exit, suspendTerminal} = useApp();
  const {stdin} = useStdin();
  const {stdout} = useStdout();
  const [size, setSize] = useState([stdout.columns || 80, stdout.rows || 24]);
  const [folders, setFolders] = useState(() => service.folders());
  const [connection, setConnection] = useState(() => service.connection());
  const [folderChoice, setFolderChoice] = useState('all');
  const [limit, setLimit] = useState(chatBatch);
  const [listing, setListing] = useState(null);
  const [listLoading, setListLoading] = useState(true);
  const [listRevision, setListRevision] = useState(0);
  const [chatChoice, setChatChoice] = useState(null);
  const [openedChat, setOpenedChat] = useState(null);
  const [messages, setMessages] = useState([]);
  const [historyFor, setHistoryFor] = useState(null);
  const [messageId, setMessageId] = useState(null);
  const [mode, setMode] = useState('chats');
  const [draft, setDraft] = useState('');
  const [file, setFile] = useState('');
  const [clipboard, setClipboard] = useState(null);
  const [pixels, setPixels] = useState(null);
  const [imageFrame, setImageFrame] = useState('');
  const [detailOffset, setDetailOffset] = useState(0);
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState('');
  const [revision, setRevision] = useState(0);
  const alive = useRef(true);
  const sending = useRef(false);
  const selectedByFolder = useRef(new Map());

  const [cols, rows] = size;
  const wide = cols >= theme.splitAt;
  const chatWidth = wide ? theme.sidebarWidth : cols;
  const messageWidth = wide ? cols - chatWidth : cols;
  const panelHeight = Math.max(4, rows - 6);
  const page = panelHeight - 3;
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
  const chatMessages = historyFor === chatId ? messages : emptyChats;
  const messageIndex = Math.max(0, chatMessages.findIndex(message => message.id === messageId));
  const message = chatMessages[messageIndex];
  const scope = useRef({folderId, chatId, limit});

  useLayoutEffect(() => { scope.current = {folderId, chatId, limit}; }, [folderId, chatId, limit]);

  useEffect(() => {
    alive.current = true;
    const resize = () => setSize([stdout.columns || 80, stdout.rows || 24]);
    stdout.on('resize', resize);
    let chatTimer;
    let historyTimer;
    const unsubscribe = service.subscribe(change => {
      if (change.type === 'connection') setConnection(service.connection());
      if (change.type === 'folders') setFolders(service.folders());
      if (change.type === 'chats' && !chatTimer) chatTimer = setTimeout(() => {
        chatTimer = undefined;
        const {folderId, limit} = scope.current;
        const snapshot = service.chatSnapshot(folderId, limit);
        setListing(previous => previous?.folderId === folderId ? {...snapshot, folderId} : previous);
      }, 100);
      if (change.type === 'messages' && scope.current.chatId === change.chatId) {
        if (change.error) setNotice(line(change.error));
        if (!historyTimer) historyTimer = setTimeout(() => {
          historyTimer = undefined;
          setRevision(value => value + 1);
        }, 160);
      }
    });
    setFolders(service.folders());
    setConnection(service.connection());
    return () => {
      alive.current = false;
      clearTimeout(chatTimer);
      clearTimeout(historyTimer);
      unsubscribe();
      stdout.off('resize', resize);
    };
  }, [service, stdout]);

  useEffect(() => {
    let current = true;
    setListLoading(true);
    service.chats(folderId, limit).then(data => {
      if (current) setListing({...data, folderId});
    }).catch(error => { if (current) setNotice(line(error.message)); })
      .finally(() => { if (current) setListLoading(false); });
    return () => { current = false; };
  }, [service, folderId, limit, listRevision]);

  useEffect(() => {
    if (chatId === null) return;
    let current = true;
    const timer = setTimeout(() => {
      service.messages(chatId).then(items => {
        if (!current) return;
        setMessages(items);
        setHistoryFor(chatId);
        setMessageId(previous => items.some(item => item.id === previous) ? previous : null);
      }).catch(error => {
        if (current) { setHistoryFor(chatId); setNotice(line(error.message)); }
      });
    }, 110);
    return () => { current = false; clearTimeout(timer); };
  }, [chatId, service, revision]);

  const preview = mode === 'clipboard' ? clipboard?.data : mode === 'image' ? pixels : null;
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
      setPixels(null);
    });
    return () => { current = false; };
  }, [preview, clipboard, messageWidth, page]);

  async function perform(label, task) {
    if (sending.current) return;
    sending.current = true;
    setBusy(label);
    setNotice('');
    try { await task(); }
    catch (error) { if (alive.current) setNotice(line(error.message)); }
    finally {
      sending.current = false;
      if (alive.current) setBusy('');
    }
  }

  const detailLines = mode === 'detail' ? (message?.text || '').split(/\r?\n/).flatMap(row => {
    const width = Math.max(1, Math.floor((messageWidth - 4) / 2));
    const letters = Array.from(graphemes.segment(line(row)), item => item.segment);
    return Array.from({length: Math.max(1, Math.ceil(letters.length / width))}, (_, i) => letters.slice(i * width, (i + 1) * width).join(''));
  }) : [];

  function selectChat(id) {
    setChatChoice(id);
    setOpenedChat(null);
    setMessageId(null);
    setDraft('');
    setFile('');
    setNotice('');
  }

  function refresh() {
    setNotice('');
    setListRevision(value => value + 1);
    setRevision(value => value + 1);
  }

  function pasteText(value) {
    if (mode === 'attach') setFile(previous => (previous + line(value)).slice(0, 4096));
    else {
      setDraft(previous => (previous + line(value)).slice(0, 4096));
      setMode('compose');
    }
  }

  function paste(value) {
    if (busy || chatId === null || !['messages', 'compose', 'attach'].includes(mode)) return;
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

  async function openPhoto(photo, fullSize = false) {
    const image = await service.image(photo);
    if (!alive.current) return;
    if (fullSize) { await showWindowsImage(image); return; }
    let action = 'unsupported';
    if (process.env.WT_SESSION && !process.env.TMUX) {
      await suspendTerminal(async () => { action = await terminalImage(image, {stdin, stdout}); });
    }
    if (action === 'window') await showWindowsImage(image);
    if (action === 'unsupported' && alive.current) { setImageFrame(''); setPixels(image); setMode('image'); }
  }

  function handleInput(input, key) {
    if (busy) return;
    if (input.toLowerCase() === 'v' && (key.ctrl || key.meta)) { paste(''); return; }
    if (key.escape) {
      if (mode === 'chats' || cols < 24 || rows < 10) exit();
      else if (mode === 'messages') { setMode('chats'); setNotice(''); }
      else if (mode === 'confirm') setMode('attach');
      else if (mode === 'clipboard') { setMode(clipboard.returnTo); setClipboard(null); setImageFrame(''); }
      else { setMode('messages'); setImageFrame(''); setPixels(null); }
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
          setMessageId(null);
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
      if (input === 'r') refresh();
      return;
    }

    if (mode === 'messages') {
      if (input === 'i') setMode('compose');
      if (input === 'a') setMode('attach');
      if (input === 'r') refresh();
      if (key.upArrow || key.downArrow) {
        const next = Math.max(0, Math.min(chatMessages.length - 1, messageIndex + (key.upArrow ? 1 : -1)));
        setMessageId(next === 0 ? null : chatMessages[next]?.id ?? null);
      }
      if ((key.return || input === 'o') && message?.photo) {
        void perform('Scarico immagine…', () => openPhoto(message.photo, input === 'o'));
      } else if (key.return && message?.text) {
        setDetailOffset(0);
        setMode('detail');
      }
      return;
    }

    if (mode === 'image' || mode === 'clipboard') {
      if (input === 'o' && preview) void perform('Apro l’originale…', () => showWindowsImage(preview));
      if (mode === 'clipboard' && key.return && chatId !== null) void perform('Invio screenshot…', async () => {
        await service.sendClipboardPhoto(chatId, clipboard.data);
        if (alive.current) {
          setMode(clipboard.returnTo === 'compose' ? 'compose' : 'messages');
          setClipboard(null);
          setImageFrame('');
          setMessageId(null);
          setRevision(value => value + 1);
        }
      });
      return;
    }
    if (mode === 'detail') {
      if (key.upArrow) setDetailOffset(value => Math.max(0, value - 1));
      if (key.downArrow) setDetailOffset(value => Math.min(Math.max(0, detailLines.length - page), value + 1));
      return;
    }

    if (mode === 'confirm') {
      if (key.return && chatId !== null) void perform('Invio immagine…', async () => {
        await service.sendPhoto(chatId, file);
        if (alive.current) { setFile(''); setMode('messages'); setMessageId(null); setRevision(value => value + 1); }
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
        void perform('Invio messaggio…', async () => {
          await service.sendText(chatId, draft);
          if (alive.current) { setDraft(''); setMode('messages'); setMessageId(null); setRevision(value => value + 1); }
        });
      }
      return;
    }
    const edit = mode === 'compose' ? setDraft : setFile;
    if (key.backspace || key.delete) edit(eraseLast);
    else if (!key.ctrl && !key.meta && input) edit(value => (value + line(input)).slice(0, 4096));
  }

  useInput(handleInput);
  usePaste(paste);

  const chatStart = Math.max(0, chatIndex - page + 1);
  const messageStart = Math.max(0, messageIndex - page + 1);
  const chatRows = chats.slice(chatStart, chatStart + page).map(chat => {
    const current = chat.id === chatId;
    const unread = chat.unread > 99 ? '99+' : String(chat.unread);
    return h(Box, {key: chat.id, justifyContent: 'space-between', backgroundColor: current ? theme.selection : undefined},
      h(Box, {flexGrow: 1, flexShrink: 1}, h(Text, {color: current ? theme.accent : theme.text, bold: current, wrap: 'truncate-end'},
        `${current ? '›' : ' '} ${line(chat.title)}`)),
      h(Text, {color: chat.unread ? theme.warning : theme.muted}, chat.unread ? ` ${unread} ` : chat.pinned ? ' · ' : ''));
  });
  const messageRows = chatMessages.slice(messageStart, messageStart + page).reverse().map(item => {
    const current = item.id === message?.id && mode === 'messages';
    const pending = item.sending === 'messageSendingStatePending';
    return h(Box, {key: item.id, backgroundColor: current ? theme.selection : undefined}, h(Text, {color: theme.text, wrap: 'truncate-end'},
      h(Text, {color: current ? theme.accent : theme.muted}, `${current ? '›' : ' '} ${clock.format(item.date * 1000)}  `),
      item.author ? h(Text, {color: item.outgoing ? theme.accent : theme.secondary, bold: current}, `${line(item.author)}  `) : '',
      line(shortMessage(item)), item.sending ? h(Text, {color: pending ? theme.warning : theme.error}, pending ? '  [in coda]' : '  [fallito]') : ''));
  });

  const title = line(displayedChat?.title || 'Messaggi');
  const content = mode === 'image' || mode === 'clipboard'
    ? (imageFrame ? h(Text, null, imageFrame) : h(Spinner, {label: 'Preparo l’anteprima…'}))
    : mode === 'detail' ? detailLines.slice(detailOffset, detailOffset + page).map((row, i) => h(Text, {key: i, wrap: 'truncate-end'}, row || ' '))
    : chatId !== null && historyFor !== chatId ? h(Spinner, {label: 'Carico i messaggi…'})
      : messageRows.length ? messageRows
        : h(Text, {color: theme.muted}, chatId !== null ? 'Nessun messaggio' : 'Scegli una chat');
  const editing = ['compose', 'attach', 'confirm', 'clipboard'].includes(mode);
  const value = mode === 'compose' ? draft : mode === 'clipboard' ? `${clipboard.width} × ${clipboard.height} · PNG` : file;
  const input = mode === 'compose' ? 'messaggio' : mode === 'attach' ? 'percorso foto'
    : mode === 'clipboard' ? `screenshot → ${title}` : `invia in ${title}`;
  const listContent = chatRows.length ? chatRows : listLoading || !activeList && !notice
    ? h(Spinner, {label: 'Carico le chat…'}) : h(Text, {color: theme.muted}, notice && !activeList ? 'Premi r per riprovare' : 'Cartella vuota');
  const count = activeList ? `  ${chats.length}${activeList.more ? '+' : ''}` : '';
  const progress = busy || (listLoading && activeList ? 'Aggiorno le chat…' : '');
  if (cols < 24 || rows < 10) return h(Text, {color: theme.warning}, 'Allarga il terminale · Esc per uscire');

  return h(Box, {flexDirection: 'column'},
    h(Header, {connection, demo}),
    h(FolderBar, {folders: folders.map(item => ({...item, title: line(item.title)})), activeIndex: activeFolderIndex, cols}),
    h(Box, null,
      (wide || mode === 'chats') && panel(`${line(folder.title)}${count}`, mode === 'chats', chatWidth, panelHeight, listContent),
      (wide || mode !== 'chats') && panel(title, mode !== 'chats', messageWidth, panelHeight, content)),
    h(Box, {paddingX: 1}, editing ? h(Text, {wrap: 'truncate-start'}, h(Text, {color: theme.accent, bold: true}, `❯ ${input}  `),
      h(Text, {color: theme.text}, line(value)), mode === 'compose' || mode === 'attach' ? h(Text, {color: theme.secondary}, '▏') : '') : h(Text, null, ' ')),
    h(Box, {paddingX: 1}, progress ? h(Spinner, {label: progress}) : h(Text, {color: theme.error, wrap: 'truncate-end'}, notice ? `! ${notice}` : ' ')),
    h(Footer, {mode, more: activeList?.more, cols}),
  );
}
