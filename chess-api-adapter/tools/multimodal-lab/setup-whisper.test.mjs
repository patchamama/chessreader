import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const script = fileURLToPath(new URL('./setup-whisper.sh', import.meta.url));
const root = fileURLToPath(new URL('../../temp/multimodal-lab/toolchain', import.meta.url));
const snapshot = () => existsSync(root) ? statSync(root).mtimeMs : null;
const usage = 'Usage: bash tools/multimodal-lab/setup-whisper.sh [--help]\n';

test('setup help is exact and does not provision tools or models', () => {
  const before = snapshot();
  const result = spawnSync('bash', [script, '--help'], { encoding: 'utf8' });
  assert.equal(result.status, 0);
  assert.equal(result.stdout, usage + 'Install project-local whisper.cpp v1.8.7 (Metal) and the multilingual base model.\nNo global installs or camera/microphone access. Requires network, Python 3, Git, curl and Apple command-line tools.\n');
  assert.equal(result.stderr, '');
  assert.equal(snapshot(), before);
});

test('unknown arguments fail before any installation', () => {
  const before = snapshot();
  const result = spawnSync('bash', [script, '--unknown'], { encoding: 'utf8' });
  assert.equal(result.status, 2);
  assert.equal(result.stdout, '');
  assert.equal(result.stderr, usage);
  assert.equal(snapshot(), before);
});
