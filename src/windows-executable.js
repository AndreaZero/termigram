import {lstat} from 'node:fs/promises';
import {win32} from 'node:path';

export async function findWindowsExecutable(name, pathValue = process.env.PATH ?? '') {
  // Resolve an absolute path to avoid Windows' implicit current-directory lookup.
  for (const entry of pathValue.match(/(?:"[^"]*"|'[^']*'|[^;"'])+/g) ?? []) {
    const directory = entry.trim().replace(/^(['"])(.*)\1$/u, '$2');
    if (!win32.isAbsolute(directory) || win32.parse(directory).root.length < 2) continue;
    const path = win32.join(directory, name);
    const file = await lstat(path).catch(() => null);
    if (file?.isFile() || file?.isSymbolicLink()) return path;
  }
}
