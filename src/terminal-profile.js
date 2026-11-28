import {execFile} from 'node:child_process';
import {mkdir, readFile, writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {promisify} from 'node:util';
import {findWindowsExecutable} from './windows-executable.js';

const run = promisify(execFile);
const guid = '{a639e7ce-58dc-4db5-b0c5-87bf7cfa0be9}';

export function terminalProfile(fontSize, node, entry) {
  return {profiles: [{guid, name: 'Termigram CLI', commandline: `"${node}" "${entry}"`, font: {size: Number(fontSize)}}]};
}

export async function launchTerminal(localAppData, fontSize, node, entry, {focus = false} = {}) {
  const directory = join(localAppData, 'Microsoft', 'Windows Terminal', 'Fragments', 'Termigram');
  await mkdir(directory, {recursive: true});
  const file = join(directory, 'profile.json');
  const profile = `${JSON.stringify(terminalProfile(fontSize, node, entry), null, 2)}\n`;
  const previous = await readFile(file, 'utf8').catch(error => { if (error.code !== 'ENOENT') throw error; });
  if (previous !== profile) {
    await writeFile(file, profile, 'utf8');
    if (process.env.WT_SESSION) console.log('Profilo Termigram CLI aggiornato. Se il font precedente resta visibile, riapri Windows Terminal.');
  }
  const args = ['-w', 'new'];
  if (focus) args.push('--focus');
  args.push('new-tab', '--profile', guid);
  if (focus) {
    // Start Termigram even if the running Terminal instance has not loaded the new profile yet.
    args.push('--', ...[node, entry].map(path => path.replaceAll(';', '\\;')));
  }
  try {
    const executable = await findWindowsExecutable('wt.exe');
    if (!executable) throw new Error('Windows Terminal non trovato nel PATH.');
    await run(executable, args, {windowsHide: true, timeout: 6000});
  } catch {
    throw new Error('Impossibile avviare il profilo Termigram. Apri Windows Terminal e scegli Termigram CLI dal menu dei profili.');
  }
}
