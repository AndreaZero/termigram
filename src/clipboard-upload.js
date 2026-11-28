import {randomUUID} from 'node:crypto';

const conversionPrefix = 'termigram-clipboard:';
const chunkSize = 512 * 1024;

export function createClipboardUpload(client) {
  const waiting = new Map();
  const active = new Map();

  function release(conversion) {
    clearTimeout(waiting.get(conversion)?.timer);
    waiting.delete(conversion);
  }

  async function generate({conversion, generation_id}) {
    const job = waiting.get(conversion);
    release(conversion);
    const state = {canceled: false};
    active.set(generation_id, state);
    let error;
    try {
      if (!job) throw new Error('Screenshot scaduto. Incollalo di nuovo.');
      for (let offset = 0; offset < job.data.length && !state.canceled; offset += chunkSize) {
        await client.invoke({_: 'writeGeneratedFilePart', generation_id, offset,
          data: job.data.subarray(offset, offset + chunkSize).toString('base64')});
      }
    } catch (cause) {
      error = {_: 'error', code: 400, message: job ? 'Preparazione screenshot fallita.' : cause.message};
    } finally {
      try {
        if (!state.canceled) await client.invoke({_: 'finishFileGeneration', generation_id, error}).catch(() => {});
      } finally { active.delete(generation_id); }
    }
  }

  return {
    async send(chatId, data) {
      if (waiting.size + active.size >= 4) throw new Error('Attendi gli screenshot in coda e riprova.');
      const conversion = conversionPrefix + randomUUID();
      const timer = setTimeout(() => release(conversion), 120_000);
      timer.unref();
      waiting.set(conversion, {data, timer});
      try {
        return await client.invoke({_: 'sendMessage', chat_id: chatId, input_message_content: {
          _: 'inputMessageDocument',
          document: {
            _: 'inputDocument', disable_content_type_detection: true,
            document: {_: 'inputFileGenerated', original_path: 'Screenshot.png', conversion, expected_size: data.length},
          },
        }});
      } catch (error) {
        release(conversion);
        throw error;
      }
    },
    update(event) {
      if (event._ === 'updateFileGenerationStart' && event.conversion.startsWith(conversionPrefix)) return generate(event);
      if (event._ === 'updateFileGenerationStop') {
        const job = active.get(event.generation_id);
        if (job) job.canceled = true;
      }
    },
    close() {
      for (const conversion of waiting.keys()) release(conversion);
      for (const job of active.values()) job.canceled = true;
    },
  };
}
