import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { AkLiveReader, resolveAkLiveRecordsDir } from '../src/host/aklive.mjs';
import { DeviceAuth } from '../src/host/security.mjs';
import { createGateway } from '../src/host/gateway.mjs';
import { ClientController } from '../src/host/controller.mjs';

const sample = (dir, name = 'match-a.jsonl') => fs.writeFile(path.join(dir, name), [
  JSON.stringify({ type: 'header', schema: 1, createdAt: '2026-12-22T10:00:00.000Z', seat: 2, source: 'sample', app: 'arknights-live/0.1', gameVersion: 'V3_1_1' }),
  JSON.stringify({ type: 'frame', t: 1000, dir: 's2c', msg: 300, data: 'AA==' }),
  JSON.stringify({ type: 'frame', t: 46000, dir: 's2c', msg: 302, data: 'AA==' }),
  JSON.stringify({ type: 'frame', t: 91000, dir: 's2c', msg: 303, data: 'AA==' }),
  '{"type":"frame","t":92000', // half-written tail line while arknights-live is still recording
  JSON.stringify({ type: 'end', t: 91000 }),
].join('\n') + '\n');

test('resolveAkLiveRecordsDir honours configured path, AK_RECORDS_DIR, AK_DATA_DIR and platform defaults', () => {
  assert.equal(resolveAkLiveRecordsDir({ configured: 'D:\\recs', env: {}, platform: 'win32' }), path.resolve('D:\\recs'));
  assert.equal(resolveAkLiveRecordsDir({ configured: '', env: { AK_RECORDS_DIR: 'C:\\r' }, platform: 'win32' }), path.resolve('C:\\r'));
  assert.equal(resolveAkLiveRecordsDir({ configured: '', env: { AK_DATA_DIR: 'C:\\data' }, platform: 'win32' }), path.resolve('C:\\data', 'records'));
  assert.equal(resolveAkLiveRecordsDir({ configured: '', env: { APPDATA: 'C:\\Users\\x\\AppData\\Roaming' }, platform: 'win32' }), path.resolve('C:\\Users\\x\\AppData\\Roaming', 'arknights-live', 'records'));
  const linuxDefault = resolveAkLiveRecordsDir({ configured: '', env: { XDG_CONFIG_HOME: '/home/x/.cfg' }, platform: 'linux' });
  assert.equal(linuxDefault, path.resolve('/home/x/.cfg', 'arknights-live', 'records'));
});

test('AkLiveReader scans records read-only, ignores a half-written line and redacts paths for remote', async (t) => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'aklive-records-'));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  const reader = new AkLiveReader();
  const empty = await reader.scan(dir, { includeLocal: true });
  assert.equal(empty.detected, true);
  assert.equal(empty.count, 0);
  assert.equal(empty.recordsDir, path.resolve(dir));
  await sample(dir);
  const local = await reader.scan(dir, { includeLocal: true });
  assert.equal(local.count, 1);
  assert.equal(local.latest.name, 'match-a');
  assert.equal(local.latest.frames, 3);
  assert.equal(local.latest.durationMs, 90000);
  assert.equal(local.latest.seat, 2);
  assert.equal(local.latest.gameVersion, 'V3_1_1');
  assert.equal(local.latest.ended, true);
  const remote = await reader.scan(dir, { includeLocal: false });
  assert.equal(remote.detected, true);
  assert.equal(remote.recordsDir, undefined);
  assert.equal(remote.recent[0].file, undefined);
  assert.equal(remote.recent[0].name, undefined);
  assert.equal(remote.recent[0].durationMs, 90000);
  const missing = await new AkLiveReader().scan(path.join(dir, 'absent'), { includeLocal: false });
  assert.equal(missing.detected, false);
  assert.equal(missing.count, 0);
});

test('Gateway exposes /api/aklive to both roles but strips local paths for paired phones', async (t) => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'aklive-gw-'));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  const auth = new DeviceAuth({ dataDir: dir, localToken: 'desktop-secret' });
  await auth.init();
  const port = 19800 + Math.floor(Math.random() * 400);
  const controller = {
    config: { gatewayPort: port },
    registry: { list: () => [] },
    settings: () => ({ gatewayPort: port, lanEnabled: false }),
    status: () => ({ session: { state: 'stopped' }, modelApi: { running: true }, logs: [] }),
    akLiveStatus: async ({ includeLocal }) => ({ detected: true, count: 1, recordsDir: includeLocal ? 'C:/private/records' : undefined, latest: null, recent: [] }),
    updateSettings: async () => ({}),
    on() {}, off() {},
  };
  const gateway = createGateway({ controller, auth, staticRoot: dir });
  await gateway.start();
  t.after(() => gateway.close());
  const device = await auth.pair(auth.createPairing().code, 'phone');
  const base = `http://127.0.0.1:${port}`;
  assert.equal((await fetch(`${base}/api/aklive`)).status, 401);
  const local = await fetch(`${base}/api/aklive`, { headers: { authorization: 'Bearer desktop-secret' } });
  assert.equal((await local.json()).recordsDir, 'C:/private/records');
  const remote = await fetch(`${base}/api/aklive`, { headers: { authorization: `Bearer ${device.token}` } });
  const remoteBody = await remote.json();
  assert.equal(remoteBody.recordsDir, undefined);
  assert.equal(remoteBody.count, 1);
});

test('ClientController persists akLiveRecordsDir and reports local records without exposing it to remote settings', { timeout: 120_000 }, async (t) => {
  const clientRoot = path.resolve(import.meta.dirname, '..');
  const workspaceRoot = path.resolve(clientRoot, '..');
  if (!(await fs.stat(path.join(workspaceRoot, 'publish', 'alpha-ark-cond', 'live', 'server.mjs')).catch(() => null))) { t.skip('model API not present'); return; }
  const dataDir = await fs.mkdtemp(path.join(os.tmpdir(), 'aklive-ctl-'));
  const recDir = await fs.mkdtemp(path.join(os.tmpdir(), 'aklive-ctl-rec-'));
  const controller = new ClientController({ projectRoot: clientRoot, workspaceRoot, dataDir });
  controller.config.apiPort = 22000 + Math.floor(Math.random() * 8000);
  t.after(async () => {
    await controller.shutdown();
    await fs.rm(dataDir, { recursive: true, force: true });
    await fs.rm(recDir, { recursive: true, force: true });
  });
  await controller.init();
  await sample(recDir);
  await controller.updateSettings({ akLiveRecordsDir: recDir });
  const localSettings = controller.settings({ includeLocal: true });
  const remoteSettings = controller.settings({ includeLocal: false });
  assert.equal(localSettings.akLiveRecordsDir, recDir);
  assert.equal(remoteSettings.akLiveRecordsDir, undefined);
  const local = await controller.akLiveStatus({ includeLocal: true });
  assert.equal(local.detected, true);
  assert.equal(local.count, 1);
  assert.equal(local.recordsDir, recDir);
  const remote = await controller.akLiveStatus({ includeLocal: false });
  assert.equal(remote.count, 1);
  assert.equal(remote.recordsDir, undefined);
});
