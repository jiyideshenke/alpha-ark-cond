import test from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { ClientController } from '../src/host/controller.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const projectRoot = path.resolve(here, '..');
const repoRoot = existsSync(path.join(projectRoot, '..', 'live', 'server.mjs')) ? path.resolve(projectRoot, '..') : null;
const sourceModel = repoRoot
  ? path.join(repoRoot, 'models', 'econ-v0.3.1-cond', 'cur')
  : path.resolve(projectRoot, '..', 'publish', 'alpha-ark-cond', 'models', 'econ-v0.3.1-cond', 'cur');

test('ClientController loads, switches and validates a real checkpoint without a game', { timeout: 120_000 }, async (t) => {
  const dataDir = await fs.mkdtemp(path.join(os.tmpdir(), 'alpha-ark-controller-'));
  const controller = new ClientController({ projectRoot, dataDir });
  controller.config.apiPort = 21000 + Math.floor(Math.random() * 10000);
  t.after(async () => { await controller.shutdown(); await fs.rm(dataDir, { recursive: true, force: true }); });
  await controller.init();
  const first = controller.status();
  assert.equal(first.modelApi.running, true, first.modelApi.error || 'API not running');
  assert.equal(first.modelApi.info.wire, 1);
  assert.equal(first.modelApi.info.net.dyn, first.modelApi.info.DYN);
  assert.equal(first.session.state, 'stopped');

  const second = await controller.importModel({ name: 'second-fixture', version: 'v2', sourcePath: sourceModel });
  const switched = await controller.activateModel(second.id);
  assert.equal(switched.net.dyn, 92);
  assert.equal(controller.registry.getActive().id, second.id);
  assert.equal(controller.status().session.state, 'stopped');

  controller.armSession();
  await assert.rejects(() => controller.importModel({ name: 'blocked', version: 'v3', sourcePath: sourceModel }), { code: 'SESSION_ACTIVE' });
  await assert.rejects(() => controller.activateModel(first.model.id), { code: 'SESSION_ACTIVE' });
  await controller.stopSession();
  await controller.activateModel(first.model.id);
  assert.equal(controller.registry.getActive().id, first.model.id);
});

test('ClientController imports, activates and discovers the v0.3.1 workspace checkpoint', { timeout: 120_000 }, async (t) => {
  const candidate = path.resolve(projectRoot, '..', 'alpha-ark-v031', 'models', 'econ-v0.3.1');
  if (!existsSync(candidate + '.json')) { t.skip('v0.3.1 checkpoint not present'); return; }
  const dataDir = await fs.mkdtemp(path.join(os.tmpdir(), 'alpha-ark-v031-'));
  const controller = new ClientController({ projectRoot, dataDir });
  controller.config.apiPort = 21000 + Math.floor(Math.random() * 10000);
  t.after(async () => { await controller.shutdown(); await fs.rm(dataDir, { recursive: true, force: true }); });
  await controller.init();
  const imported = await controller.importModel({ name: 'econ-v0.3.1-test', version: 'v0.3.1', sourcePath: candidate });
  const info = await controller.activateModel(imported.id);
  assert.equal(info.wire, 1);
  assert.equal(info.net.dyn, 92);
  assert.equal(controller.registry.getActive().id, imported.id);
  const discovered = await controller.discoverModels();
  assert.ok(Array.isArray(discovered));
  assert.ok(discovered.some((item) => item.alreadyImported && item.alreadyImported.id === imported.id));
});
