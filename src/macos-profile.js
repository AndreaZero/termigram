import {execFile} from 'node:child_process';
import {isAbsolute} from 'node:path';
import {promisify} from 'node:util';

const run = promisify(execFile);
const security = '/usr/bin/security';
const options = {timeout: 60000, maxBuffer: 4096};
const item = ['-s', 'Termigram', '-a', 'Telegram'];

export async function readMacProfile() {
  try {
    const {stdout} = await run(security, ['default-keychain'], options);
    const path = /^"(.+)"$/u.exec(stdout.trim())?.[1];
    if (!path || !isAbsolute(path)) throw new Error('Portachiavi non disponibile.');
    const {stdout: password} = await run(security, ['find-generic-password', '-w', ...item, path], options);
    return Buffer.from(password.trim(), 'base64');
  } catch (error) {
    // security returns errSecItemNotFound (-25300) as an 8-bit exit status.
    if (error.code === 44) return;
    throw new Error('Impossibile leggere il profilo Termigram. Controlla che il Portachiavi sia sbloccato.');
  }
}

export async function writeMacProfile(data) {
  // The command is read from a pipe so no secret appears in the process arguments.
  const command = run(security, ['-q', '-i'], options);
  command.child.stdin.on('error', () => {});
  command.child.stdin.end(`add-generic-password ${item.join(' ')} -w ${data.toString('base64')}\n`);
  try {
    await command;
  } catch (error) {
    if (error.code === 45) throw new Error('Il profilo Termigram esiste già nel Portachiavi. Riapri Termigram.');
    throw new Error('Impossibile salvare il profilo Termigram. Controlla che il Portachiavi sia sbloccato.');
  }
}
