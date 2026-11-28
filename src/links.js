import {execFile} from 'node:child_process';
import {join} from 'node:path';
import {promisify} from 'node:util';

const controls = /[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/gu;
export const safeText = value => String(value ?? '').replace(controls, ' ');

function webAddress(value) {
  if (!/^https?:\/\//i.test(value) || /[\s\\\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/u.test(value)) return;
  try {
    const parsed = new URL(value);
    if (parsed.username || parsed.password || !parsed.hostname) return;
    return parsed;
  } catch { return undefined; }
}

export function extractLinks(text, entities = []) {
  const links = [];
  function append(start, end, address) {
    const url = webAddress(address);
    if (!url || links.some(link => link.start < end && start < link.end)) return;
    links.push({start, end, url: url.href, host: url.host, label: safeText(text.slice(start, end))});
  }

  for (const entity of entities) {
    const {offset, length, type} = entity;
    if (!Number.isSafeInteger(offset) || !Number.isSafeInteger(length) || offset < 0 || length < 1 || offset + length > text.length) continue;
    if (type?._ === 'textEntityTypeTextUrl') append(offset, offset + length, type.url);
    if (type?._ === 'textEntityTypeUrl') {
      const raw = text.slice(offset, offset + length);
      const domain = /^[\p{L}\d.-]+\.[\p{L}\d-]+(?=[:/?#]|$)/u.test(raw);
      append(offset, offset + length, domain ? `https://${raw}` : raw);
    }
  }
  for (const hit of text.matchAll(/https?:\/\/[^\s\u0000-\u001f\u007f-\u009f<>"'\x60]+/giu)) {
    let url = hit[0].replace(/[.,!?;:]+$/u, '');
    while (url.endsWith(')') && url.split(')').length > url.split('(').length) url = url.slice(0, -1);
    append(hit.index, hit.index + url.length, url);
  }
  return links.sort((first, second) => first.start - second.start);
}

export function hyperlink(label, url) {
  const address = webAddress(url);
  const text = safeText(label);
  return address ? `\x1b]8;;${address.href}\x07${text}\x1b]8;;\x07` : text;
}

export function linkedSegments(text, links, offset = 0) {
  const segments = [];
  let cursor = 0;
  for (const link of links) {
    const start = Math.max(link.start - offset, 0);
    const end = Math.min(link.end - offset, text.length);
    if (end <= start) continue;
    if (cursor < start) segments.push({text: safeText(text.slice(cursor, start))});
    segments.push({text: hyperlink(text.slice(start, end), link.url), link: true});
    cursor = end;
  }
  if (cursor < text.length) segments.push({text: safeText(text.slice(cursor))});
  return segments;
}

export async function openWebLink(value) {
  const url = webAddress(value);
  if (!url) throw new Error('Indirizzo web non valido.');
  if (process.platform === 'darwin') {
    await promisify(execFile)('/usr/bin/open', [url.href], {timeout: 6000}).catch(() => {
      throw new Error('Impossibile aprire il browser.');
    });
    return;
  }
  if (process.platform !== 'win32') throw new Error('Usa Ctrl+clic nel terminale per aprire il link.');
  const executable = join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
  await new Promise((resolve, reject) => {
    const child = execFile(executable, ['-NoProfile', '-NonInteractive', '-Command', '$ErrorActionPreference = "Stop"\nStart-Process -FilePath ([Console]::In.ReadToEnd())'],
      {windowsHide: true, timeout: 6000}, error => error ? reject(new Error('Impossibile aprire il browser.')) : resolve());
    child.stdin.on('error', () => reject(new Error('Impossibile passare il link al browser.')));
    child.stdin.end(url.href);
  });
}
