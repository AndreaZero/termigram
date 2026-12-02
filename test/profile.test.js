import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {test} from 'node:test';
import {reserveWindowsProfile} from '../src/profile.js';

test('impedisce una seconda apertura del profilo Windows e lo libera dopo la chiusura',
  {skip: process.platform !== 'win32'}, async () => {
    const directory = join(tmpdir(), `termigram-profile-${randomUUID()}`);
    const release = await reserveWindowsProfile(directory);
    try {
      await assert.rejects(reserveWindowsProfile(directory.toUpperCase()), /Termigram è già aperto/);
    } finally {
      await release();
    }
    const reopened = await reserveWindowsProfile(directory);
    await reopened();
  });
