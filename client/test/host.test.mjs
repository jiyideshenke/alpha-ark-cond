import test from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { inspectCheckpoint, ModelRegistry, discoverCheckpoints } from '../src/host/model-registry.mjs';
import { DeviceAuth } from '../src/host/security.mjs';
import { createGateway } from '../src/host/gateway.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const workspace = path.resolve(here, '..', '..');
const modelRepo = existsSync(path.join(workspace, 'live', 'server.mjs')) ? workspace : path.join(workspace, 'publish', 'alpha-ark-cond');
const modelPath = path.join(modelRepo, 'models', 'econ-v0.3.1-cond', 'cur');

async function tempDir(t) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'alpha-ark-client-'));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  return dir;
}

test('inspectCheckpoint validates the shipped attention checkpoint', async () => {
  const result = await inspectCheckpoint(modelPath);
  assert.equal(result.ok, true, result.errors?.join('; '));
  assert.equal(result.metadata.kind, 'attn');
  assert.equal(result.metadata.dyn, 92);
  assert.equal(result.metadata.d, 128);
  assert.match(result.hash, /^[0-9a-f]{64}$/);
});

test('ModelRegistry imports an immutable revision and detects source updates', async (t) => {
  const dir = await tempDir(t);
  const registry = new ModelRegistry({ dataDir: dir });
  await registry.init();
  const profile = await registry.importModel({ name: 'test-profile', version: 'fixture', sourcePath: modelPath, activate: true });
  assert.equal(registry.getActive().id, profile.id);
  assert.notEqual(profile.netPath, modelPath);
  assert.equal((await inspectCheckpoint(profile.netPath)).hash, profile.hash);
  const source = await registry.inspectSource(profile.id);
  assert.equal(source.changed, false);
  assert.equal(registry.list()[0].active, true);
});

test('DeviceAuth supports one-time pairing and rejects replay', async (t) => {
  const dir = await tempDir(t);
  const auth = new DeviceAuth({ dataDir: dir, localToken: 'desktop-secret' });
  await auth.init();
  const pair = auth.createPairing();
  const result = await auth.pair(pair.code, 'test phone');
  assert.equal(auth.authenticate(result.token).role, 'remote');
  assert.equal(auth.authenticate('wrong-token'), null);
  await assert.rejects(() => auth.pair(pair.code, 'replay'), { status: 410 });
  assert.equal(auth.authenticate('desktop-secret').role, 'local');
});

test('Gateway exposes status only with a paired token', async (t) => {
  const dir = await tempDir(t);
  const auth = new DeviceAuth({ dataDir: dir, localToken: 'desktop-secret' });
  await auth.init();
  const port = 19000 + Math.floor(Math.random() * 800);
  let lanEnabled = false;
  const controller = {
    config: { gatewayPort: port },
    registry: { list: () => [{ id: 'm1', name: 'demo', version: 'v1', hash: 'abc', sourcePath: 'private', netPath: 'private' }] },
    settings: () => ({ gatewayPort: port, lanEnabled }),
    status: ({ includeLocal }) => ({ includeLocal, session: { state: 'stopped' }, modelApi: { running: true }, logs: [] }),
    updateSettings: async () => ({}),
    on() {}, off() {},
  };
  const gateway = createGateway({ controller, auth, staticRoot: path.join(workspace, 'client', 'public') });
  await gateway.start();
  lanEnabled = true;
  t.after(() => gateway.close());
  const unauth = await fetch(`http://127.0.0.1:${port}/api/status`);
  assert.equal(unauth.status, 401);
  const preflight = await fetch(`http://127.0.0.1:${port}/api/status`, { method: 'OPTIONS', headers: { origin: 'https://localhost', 'access-control-request-headers': 'authorization' } });
  assert.equal(preflight.status, 204);
  assert.equal(preflight.headers.get('access-control-allow-origin'), 'https://localhost');
  const pair = auth.createPairing();
  const paired = await fetch(`http://127.0.0.1:${port}/api/pair`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ code: pair.code, name: 'phone' }) });
  assert.equal(paired.status, 200);
  const credentials = await paired.json();
  const response = await fetch(`http://127.0.0.1:${port}/api/status`, { headers: { authorization: `Bearer ${credentials.token}`, origin: 'https://localhost' } });
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('access-control-allow-origin'), 'https://localhost');
  assert.equal((await response.json()).includeLocal, false);
});

test('discoverCheckpoints finds workspace attention checkpoints and ModelRegistry removes only inactive versions', async (t) => {
  const dir = await tempDir(t);
  const roots = [path.join(workspace, 'alpha-ark-v031', 'models'), path.join(modelRepo, 'models')].filter((d) => existsSync(d));
  const found = await discoverCheckpoints(roots, { maxDepth: 2 });
  assert.ok(found.length >= 1);
  assert.ok(found.every((item) => item.ok && item.metadata.kind === 'attn'));
  assert.ok(found.some((item) => item.netPath.endsWith('econ-v0.3.1') || item.netPath.endsWith('cur')));
  const source = found[0].netPath;
  const registry = new ModelRegistry({ dataDir: dir });
  await registry.init();
  const first = await registry.importModel({ name: 'one', version: 'v1', sourcePath: source, activate: true });
  await assert.rejects(() => registry.remove(first.id), { code: 'MODEL_ACTIVE' });
  const second = await registry.importModel({ name: 'two', version: 'v2', sourcePath: source, activate: true });
  const revisionDir = path.dirname(first.netPath);
  await registry.remove(first.id);
  assert.equal(registry.get(first.id), null);
  assert.equal(registry.getActive().id, second.id);
  await assert.rejects(() => fs.stat(revisionDir), { code: 'ENOENT' });
});

test('Gateway exposes model discovery and delete only to the local token', async (t) => {
  const dir = await tempDir(t);
  const auth = new DeviceAuth({ dataDir: dir, localToken: 'desktop-secret' });
  await auth.init();
  const port = 19000 + Math.floor(Math.random() * 800);
  const removed = [];
  const controller = {
    config: { gatewayPort: port },
    registry: { list: () => [] },
    settings: () => ({ gatewayPort: port, lanEnabled: false }),
    status: () => ({ session: { state: 'stopped' }, modelApi: { running: true }, logs: [] }),
    discoverModels: async () => [{ netPath: 'demo', suggestedName: 'demo', hash: 'a'.repeat(64), bytes: 4, metadata: { d: 128, layers: 3, dyn: 92 }, suggestedVersion: 'workspace', alreadyImported: null }],
    removeModel: async (id) => { removed.push(id); return { id }; },
    updateSettings: async () => ({}),
    on() {}, off() {},
  };
  const gateway = createGateway({ controller, auth, staticRoot: path.join(workspace, 'client', 'public') });
  await gateway.start();
  t.after(() => gateway.close());
  const device = await auth.pair(auth.createPairing().code, 'phone');
  const base = `http://127.0.0.1:${port}`;
  const localDiscover = await fetch(`${base}/api/models/discover`, { headers: { authorization: 'Bearer desktop-secret' } });
  assert.equal(localDiscover.status, 200);
  assert.equal((await localDiscover.json()).candidates.length, 1);
  const remoteDiscover = await fetch(`${base}/api/models/discover`, { headers: { authorization: `Bearer ${device.token}` } });
  assert.equal(remoteDiscover.status, 403);
  const localDelete = await fetch(`${base}/api/models/model-1`, { method: 'DELETE', headers: { authorization: 'Bearer desktop-secret' } });
  assert.equal(localDelete.status, 200);
  assert.deepEqual(removed, ['model-1']);
  const remoteDelete = await fetch(`${base}/api/models/model-2`, { method: 'DELETE', headers: { authorization: `Bearer ${device.token}` } });
  assert.equal(remoteDelete.status, 403);
});
