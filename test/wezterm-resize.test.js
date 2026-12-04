import assert from 'node:assert/strict';
import {EventEmitter, once} from 'node:events';
import {test} from 'node:test';
import {setTimeout as delay} from 'node:timers/promises';
import {watchWezTermResize} from '../src/wezterm-resize.js';

test('aggiorna le colonne dal TTY anche se WezTerm non ha generato un evento resize', {timeout: 3000}, async t => {
  let actualSize = [100, 18];
  const stdout = Object.assign(new EventEmitter(), {
    columns: 100,
    rows: 18,
    _handle: {
      getWindowSize(dimensions) {
        dimensions.push(...actualSize);
        return 0;
      },
    },
  });
  let clears = 0;
  const dispose = watchWezTermResize(stdout, () => { clears++; });
  t.after(dispose);
  actualSize = [52, 40];
  await Promise.race([
    once(stdout, 'resize'),
    delay(1500).then(() => assert.fail('resize non ricevuto')),
  ]);
  assert.deepEqual([stdout.columns, stdout.rows], actualSize);
  assert.equal(clears, 1);
  stdout.emit('resize');
  assert.equal(clears, 1);
});
