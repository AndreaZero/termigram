import {execFile} from 'node:child_process';
import {randomBytes} from 'node:crypto';
import {mkdir, readFile, writeFile} from 'node:fs/promises';
import {isAbsolute, join} from 'node:path';
import {createInterface} from 'node:readline/promises';
import {Writable} from 'node:stream';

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
  const base = process.env.LOCALAPPDATA;
  if (process.platform !== 'win32' || !base || !isAbsolute(base)) {
    throw new Error('Il profilo Telegram richiede Windows. La demo è disponibile con --demo.');
  }
  return join(base, 'Termigram');
}

export async function loadProfile() {
  const directory = profileDirectory();
  await mkdir(directory, {recursive: true});
  const path = join(directory, 'profile.dat');
  const existing = await readFile(path).catch(error => {
    if (error.code !== 'ENOENT') throw error;
  });
  if (existing) {
    const profile = JSON.parse((await dpapi('Unprotect', existing)).toString('utf8'));
    return {...profile, directory};
  }

  process.stdout.write('Copia API ID e API hash da https://my.telegram.org/apps\n');
  const apiId = Number((await ask('API ID: ')).trim());
  const apiHash = (await ask('API hash: ', true)).trim();
  if (!Number.isInteger(apiId) || apiId < 1 || apiId > 2147483647 || !/^[\da-f]{32}$/i.test(apiHash)) {
    throw new Error('Controlla API ID e API hash e riavvia Termigram.');
  }
  const profile = {apiId, apiHash, databaseEncryptionKey: randomBytes(32).toString('base64')};
  const protectedData = await dpapi('Protect', Buffer.from(JSON.stringify(profile)));
  await writeFile(path, protectedData, {flag: 'wx'});
  return {...profile, directory};
}
