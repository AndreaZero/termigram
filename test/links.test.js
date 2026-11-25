import assert from 'node:assert/strict';
import {test} from 'node:test';
import {extractLinks, hyperlink, linkedSegments, openWebLink} from '../src/links.js';

test('estrae URL e link sotto un’etichetta usando gli offset UTF-16 di Telegram', () => {
  const text = '👋 Guida e https://example.net/articolo.';
  const links = extractLinks(text, [{offset: 3, length: 5, type: {_: 'textEntityTypeTextUrl', url: 'https://example.org/aiuto'}}]);
  assert.deepEqual(links.map(({label, url, host}) => ({label, url, host})), [
    {label: 'Guida', url: 'https://example.org/aiuto', host: 'example.org'},
    {label: 'https://example.net/articolo', url: 'https://example.net/articolo', host: 'example.net'},
  ]);
  const segment = linkedSegments('ida e', links, 5)[0];
  assert.equal(segment.link, true);
  assert.equal(segment.text, '\x1b]8;;https://example.org/aiuto\x07ida\x1b]8;;\x07');

  const domain = extractLinks('example.org/docs', [{offset: 0, length: 16, type: {_: 'textEntityTypeUrl'}}]);
  assert.equal(domain[0].url, 'https://example.org/docs');
});

test('respinge protocolli locali, credenziali nell’URL e caratteri di controllo', async () => {
  for (const url of ['file:///C:/file', 'https://falso.example@vero.example', 'javascript:alert(1)', 'https://example.net/\x07']) {
    assert.equal(hyperlink('test', url), 'test');
    await assert.rejects(openWebLink(url), /non valido/);
  }
  assert.equal(hyperlink('a\x1bb', 'https://example.net'), '\x1b]8;;https://example.net/\x07a b\x1b]8;;\x07');
});
