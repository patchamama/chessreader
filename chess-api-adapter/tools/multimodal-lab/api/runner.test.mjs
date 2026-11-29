import test from 'node:test';
import assert from 'node:assert/strict';
import { runChild } from './native.mjs';

// These are real synthetic Node child processes, not ASR/device proof.
test('real child runner passes metacharacters literally and pipes original bytes', async () => {
  const literal = '$(not-a-command); & ../../not-a-path';
  const result = await runChild(process.execPath, ['-e',
    'let input="";process.stdin.on("data",c=>input+=c);process.stdin.on("end",()=>process.stdout.write(JSON.stringify([process.argv[1],input])))', literal],
  { timeout: 5000, maxBuffer: 1024, input: Buffer.from('synthetic audio bytes') });
  assert.deepEqual(JSON.parse(result), [literal, 'synthetic audio bytes']);
});

test('real child runner bounds timeout and kills a stalled child', async () => {
  await assert.rejects(runChild(process.execPath, ['-e', 'setInterval(()=>{},1000)'],
    { timeout: 100, maxBuffer: 1024 }), error => error.killed === true && error.signal === 'SIGKILL');
});

test('real child runner rejects output overflow and nonzero exit', async () => {
  await assert.rejects(runChild(process.execPath, ['-e', 'process.stdout.write("x".repeat(4096))'],
    { timeout: 5000, maxBuffer: 1024 }), error => error.code === 'ERR_CHILD_PROCESS_STDIO_MAXBUFFER');
  await assert.rejects(runChild(process.execPath, ['-e', 'process.exit(2)'],
    { timeout: 5000, maxBuffer: 1024 }), error => error.code === 2);
});
