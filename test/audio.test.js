import assert from 'node:assert/strict';
import {test} from 'node:test';
import {audioContent} from '../src/audio.js';
import {layoutConversation} from '../src/chat-display.js';

const file = {id: 123, local: {can_be_downloaded: true}};
const voice = {_: 'messageVoiceNote', voice_note: {duration: 73, voice: file}};

test('identifica vocali, tracce con titolo e audio inviato come documento', () => {
  assert.deepEqual(audioContent(voice), {label: 'Vocale · 1:13', file});
  assert.deepEqual(audioContent({_: 'messageAudio', audio: {duration: 7, title: 'Intervista', audio: file}}),
    {label: 'Audio · 0:07 · Intervista', file});
  assert.deepEqual(audioContent({_: 'messageDocument', document: {file_name: 'Nota.opus', document: file}}),
    {label: 'Audio · Nota.opus', file});
  assert.equal(audioContent({_: 'messageDocument', document: {file_name: 'Appunti.pdf', document: file}}), undefined);
});

test('rende il vocale riconoscibile in chat e protegge contenuti effimeri o scaduti', () => {
  const audio = audioContent(voice);
  const clock = new Intl.DateTimeFormat('it-IT', {hour: '2-digit', minute: '2-digit'});
  const [bubble] = layoutConversation([{id: 1, date: 1, text: 'Ciao', audio}], 45, {clock});
  assert.equal(bubble.rows[0].text, '▶ Vocale · 1:13 Ciao');
  assert.equal(bubble.rows[0].offset, -('▶ Vocale · 1:13 '.length));
  assert.deepEqual(audioContent(voice, true), {label: 'Vocale protetto'});
  assert.deepEqual(audioContent({_: 'messageExpiredVoiceNote'}), {label: 'Vocale scaduto'});
});
