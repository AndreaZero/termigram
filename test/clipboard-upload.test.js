import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createClipboardUpload} from '../src/clipboard-upload.js';

test('trasferisce lo screenshot in memoria senza ricomprimerlo', async () => {
  const data = Buffer.alloc(600_000, 73);
  const requests = [];
  const upload = createClipboardUpload({async invoke(request) { requests.push(request); }});
  try {
    await upload.send(37, data);
    const [{chat_id, input_message_content}] = requests;
    assert.equal(chat_id, 37);
    assert.equal(input_message_content._, 'inputMessageDocument');
    const document = input_message_content.document;
    assert.equal(document._, 'inputDocument');
    assert.equal(document.disable_content_type_detection, true);
    const {_: type, conversion, original_path, expected_size} = document.document;
    assert.equal(type, 'inputFileGenerated');
    assert.equal(original_path, 'Screenshot.png');
    assert.equal(expected_size, data.length);

    await upload.update({_: 'updateFileGenerationStart', conversion, generation_id: '17'});
    const [, first, rest, finish] = requests;
    assert.equal(first.offset, 0);
    assert.equal(rest.offset, 512 * 1024);
    assert.deepEqual(Buffer.concat([first, rest].map(part => Buffer.from(part.data, 'base64'))), data);
    assert.equal(finish._, 'finishFileGeneration');
    assert.equal(finish.generation_id, '17');
    assert.equal(finish.error, undefined);
  } finally { upload.close(); }
});

test('ferma la generazione quando TDLib annulla il caricamento', async () => {
  const requests = [];
  const upload = createClipboardUpload({async invoke(request) {
    requests.push(request);
    if (request._ === 'writeGeneratedFilePart') upload.update({_: 'updateFileGenerationStop', generation_id: request.generation_id});
  }});
  try {
    await upload.send(37, Buffer.alloc(600_000));
    const {conversion} = requests[0].input_message_content.document.document;
    await upload.update({_: 'updateFileGenerationStart', conversion, generation_id: '18'});
    assert.deepEqual(requests.map(request => request._), ['sendMessage', 'writeGeneratedFilePart']);
  } finally { upload.close(); }
});
