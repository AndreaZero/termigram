import {execFile} from 'node:child_process';
import {createHash, randomBytes} from 'node:crypto';
import {mkdir, readFile, stat, writeFile} from 'node:fs/promises';
import {createServer} from 'node:net';
import {homedir} from 'node:os';
import {isAbsolute, join, resolve} from 'node:path';
import {createInterface} from 'node:readline/promises';
import {Writable} from 'node:stream';
import {readMacProfile, writeMacProfile} from './macos-profile.js';

export async function ask(label, hidden = false) {
  const output = hidden ? new Writable({write(_value, _encoding, done) { done(); }}) : process.stdout;
  const reader = createInterface({input: process.stdin, output, terminal: true, historySize: 0});
  const cancel = new AbortController();
  reader.on('SIGINT', () => cancel.abort());
  try {
    if (hidden) process.stdout.write(label);
    return await reader.question(hidden ? '' : label, {signal: cancel.signal});
  } finally {
    reader.close();
    if (hidden) process.stdout.write('\n');
  }
}

function dpapi(operation, input) {
  const script = `
    $ErrorActionPreference = 'Stop'
    Add-Type -AssemblyName System.Security
    $bytes = [Convert]::FromBase64String([Console]::In.ReadToEnd())
    $result = [Security.Cryptography.ProtectedData]::${operation}($bytes, $null, 'CurrentUser')
    [Console]::Write([Convert]::ToBase64String($result))
  `;
  const powershell = join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
  return new Promise((resolve, reject) => {
    const child = execFile(powershell, ['-NoProfile', '-NonInteractive', '-Command', script], {windowsHide: true, timeout: 15000}, (error, stdout) => {
      if (error || !stdout.trim()) reject(new Error('Windows non ha potuto accedere al profilo protetto di Termigram.'));
      else resolve(Buffer.from(stdout.trim(), 'base64'));
    });
    child.stdin.on('error', reject);
    child.stdin.end(input.toString('base64'));
  });
}

export function profileDirectory() {
  if (process.platform === 'darwin') return join(homedir(), 'Library', 'Application Support', 'Termigram');
  const base = process.env.LOCALAPPDATA;
  if (process.platform !== 'win32' || !base || !isAbsolute(base)) {
    throw new Error('Profilo locale non disponibile. Termigram supporta macOS e Windows.');
  }
  return join(base, 'Termigram');
}

export function reserveWindowsProfile(directory) {
  const profile = createHash('sha256').update(resolve(directory).toLowerCase()).digest('hex');
  const pipe = `\\\\.\\pipe\\termigram-${profile}`;
  const server = createServer(socket => socket.destroy());
  return new Promise((acquired, reject) => {
    server.once('error', error => reject(error.code === 'EADDRINUSE'
      ? new Error('Termigram è già aperto con questo profilo. Torna al suo pannello o alla sua finestra.') : error));
    server.listen(pipe, () => {
      server.unref();
      acquired(() => new Promise(closed => server.close(closed)));
    });
  });
}

async function readWindowsProfile(path) {
  const existing = await readFile(path).catch(error => {
    if (error.code !== 'ENOENT') throw error;
  });
  if (existing) return dpapi('Unprotect', existing);
}

async function promptProfile() {
  process.stdout.write('Copia API ID e API hash da https://my.telegram.org/apps\n');
  const apiId = Number((await ask('API ID: ')).trim());
  const apiHash = (await ask('API hash: ', true)).trim();
  if (!Number.isInteger(apiId) || apiId < 1 || apiId > 2147483647 || !/^[\da-f]{32}$/i.test(apiHash)) {
    throw new Error('Controlla API ID e API hash e riavvia Termigram.');
  }
  return {apiId, apiHash, databaseEncryptionKey: randomBytes(32).toString('base64')};
}

export async function loadProfile() {
  const directory = profileDirectory();
  const mac = process.platform === 'darwin';
  const path = join(directory, 'profile.dat');
  const data = mac ? await readMacProfile() : await readWindowsProfile(path);
  if (mac && !data) {
    const database = await stat(join(directory, 'database'), {throwIfNoEntry: false});
    if (database) throw new Error('Chiave del database assente dal Portachiavi. Ripristina la voce Termigram o rinomina la cartella locale prima di creare una nuova sessione.');
  }

  const profile = data ? JSON.parse(data.toString('utf8')) : await promptProfile();
  await mkdir(directory, {recursive: true, mode: 0o700});
  if (!data) {
    const serialized = Buffer.from(JSON.stringify(profile));
    if (mac) await writeMacProfile(serialized);
    else await writeFile(path, await dpapi('Protect', serialized), {flag: 'wx'});
  }
  return {...profile, directory};
}
