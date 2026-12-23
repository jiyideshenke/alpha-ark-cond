import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import path from 'node:path';
import { existsSync } from 'node:fs';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, '..', '..');
const bridge = existsSync(path.join(repoRoot, 'live-exec', 'bridge.mjs'))
  ? path.join(repoRoot, 'live-exec', 'bridge.mjs')
  : path.resolve(repoRoot, 'publish', 'alpha-ark-cond', 'live-exec', 'bridge.mjs');

test('bridge --fail-closed does not submit an end fallback when the model API is unavailable', async () => {
  const plans = [];
  const server = http.createServer((req, res) => {
    const send = (status, body) => { res.writeHead(status, { 'content-type': 'application/json' }); res.end(JSON.stringify(body)); };
    if (req.method === 'GET' && req.url === '/api/relay/state') return send(200, {
      status: 'waiting_plan',
      request_id: 'failure-safety',
      state: { shop: [], bench: [], equip_bag: [], board: [], legal_actions: [{ id: 22, desc: 'end' }] },
    });
    if (req.method === 'POST' && req.url === '/api/relay/plan') {
      const chunks = [];
      req.on('data', (chunk) => chunks.push(chunk));
      req.on('end', () => { plans.push(JSON.parse(Buffer.concat(chunks).toString())); send(200, { ok: true }); });
      return;
    }
    send(404, { error: 'not found' });
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const hubPort = server.address().port;
  const child = spawn(process.execPath, [bridge, '--hub', `http://127.0.0.1:${hubPort}`, '--api', 'http://127.0.0.1:1', '--fail-closed', '--poll', '0.2', '--verbose'], { stdio: ['ignore', 'pipe', 'pipe'] });
  let output = '';
  child.stdout.on('data', (chunk) => { output += chunk; });
  child.stderr.on('data', (chunk) => { output += chunk; });
  try {
    await new Promise((resolve) => setTimeout(resolve, 1800));
  } finally {
    await new Promise((resolve) => { child.once('exit', resolve); child.kill('SIGTERM'); });
    await new Promise((resolve) => server.close(resolve));
  }
  assert.equal(plans.length, 0, `unexpected hub plans: ${JSON.stringify(plans)}`);
  assert.match(output, /decision failed/);
  assert.match(output, /fail-closed: no hub plan submitted/);
});
