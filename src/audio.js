import {spawn} from 'node:child_process';
import {dirname, isAbsolute} from 'node:path';
import {findWindowsExecutable} from './windows-executable.js';

const audioExtensions = /\.(mp3|m4a|aac|ogg|oga|opus|wav|flac|aif|aiff|amr)$/i;

export function audioContent(content, selfDestruct) {
  if (content._ === 'messageExpiredVoiceNote') return {label: 'Vocale scaduto'};
  const voice = content._ === 'messageVoiceNote';
  const audio = voice ? content.voice_note : content._ === 'messageAudio' ? content.audio : undefined;
  const document = content._ === 'messageDocument' && content.document;
  const audioDocument = document && (/^audio\//i.test(document.mime_type) || audioExtensions.test(document.file_name));
  if (!audio && !audioDocument) return;
  if (selfDestruct || content.is_secret) return {label: voice ? 'Vocale protetto' : 'Audio protetto'};

  const duration = audio?.duration;
  const time = Number.isSafeInteger(duration) && duration > 0
    ? `${Math.floor(duration / 60)}:${String(duration % 60).padStart(2, '0')}` : '';
  const title = voice ? '' : audio?.title || audio?.file_name || document?.file_name;
  const label = [voice ? 'Vocale' : 'Audio', time, title].filter(Boolean).join(' · ');
  const file = voice ? audio.voice : audio?.audio ?? document.document;
  return {label, file: file?.local && (file.local.can_be_downloaded || file.local.is_downloading_completed) ? file : undefined};
}

export async function playAudio(path, {signal, onStart} = {}) {
  signal?.throwIfAborted();
  if (!isAbsolute(path)) throw new Error('Percorso audio non valido.');
  const executable = process.platform === 'win32' ? await findWindowsExecutable('ffplay.exe') : 'ffplay';
  signal?.throwIfAborted();
  const missingPlayer = () => new Error('Per ascoltare l’audio, aggiungi ffplay (FFmpeg) al PATH.');
  if (!executable) throw missingPlayer();

  const player = spawn(executable, ['-nodisp', '-autoexit', '-vn', '-nostats', '-loglevel', 'error',
    '-protocol_whitelist', 'file', '-format_whitelist', 'ogg,mp3,mov,matroska,webm,flac,wav,aac,aiff,amr', '-i', path],
  {signal, cwd: isAbsolute(executable) ? dirname(executable) : undefined, windowsHide: true, stdio: ['ignore', 'ignore', 'pipe']});
  await new Promise((resolve, reject) => {
    let launchError;
    let failed = false;
    player.once('spawn', () => onStart?.());
    player.stderr.on('data', () => { failed = true; });
    player.on('error', error => { launchError = error; });
    player.once('close', code => {
      if (signal?.aborted) reject(signal.reason);
      else if (launchError?.code === 'ENOENT') reject(missingPlayer());
      else if (launchError || code !== 0 || failed) reject(new Error('Riproduzione audio non riuscita.'));
      else resolve();
    });
  });
}
