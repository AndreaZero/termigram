import assert from 'node:assert/strict';
import {mkdir, mkdtemp, rmdir, unlink, writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {test} from 'node:test';
import {findWindowsExecutable} from '../src/windows-executable.js';

test('Windows helper uses absolute PATH entries and accepts quoted directories', {skip: process.platform !== 'win32'}, async () => {
  const root = await mkdtemp(join(tmpdir(), 'termigram-path-'));
  const directory = join(root, 'FFmpeg; bin');
  const executable = join(directory, 'ffplay.exe');
  await mkdir(directory);
  await writeFile(executable, 'PATH test fixture');
  try {
    assert.equal(await findWindowsExecutable('ffplay.exe', `.;;"${directory}"`), executable);
    assert.equal(await findWindowsExecutable('audio.js', `src;${process.cwd().slice(0, 2)}src`), undefined);
  } finally {
    await unlink(executable);
    await rmdir(directory);
    await rmdir(root);
  }
});
