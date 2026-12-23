#!/usr/bin/env node
// Import (and optionally activate) an attention checkpoint into a client data directory without the UI.
// usage: node scripts/import-model.mjs <sourcePath> <name> <version> [--activate] [--data-dir <dir>] [--notes <text>]
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ClientController } from '../src/host/controller.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const clientRoot = path.resolve(here, '..');
const workspaceRoot = path.resolve(clientRoot, '..');
const argv = process.argv.slice(2);
const flag = (key) => { const i = argv.indexOf(key); if (i < 0) return null; const value = argv[i + 1]; argv.splice(i, value && !value.startsWith('--') ? 2 : 1); return value || true; };
const activate = !!flag('--activate');
const notes = String(flag('--notes') || '');
const dataDir = flag('--data-dir');
const [sourcePath, name, version] = argv;
if (!sourcePath || !name || !version) {
  console.error('usage: node scripts/import-model.mjs <sourcePath> <name> <version> [--activate] [--data-dir <dir>] [--notes <text>]');
  process.exit(2);
}
const controller = new ClientController({
  projectRoot: clientRoot,
  workspaceRoot,
  dataDir: path.resolve(String(dataDir || path.join(clientRoot, '.client-state'))),
});
try {
  await controller.init();
  const imported = await controller.importModel({ name, version, sourcePath: path.resolve(String(sourcePath)), notes });
  let info = null;
  if (activate) info = await controller.activateModel(imported.id);
  const status = controller.status();
  console.log(JSON.stringify({
    ok: true,
    imported: { id: imported.id, name: imported.name, version: imported.version, hash: imported.hash, bytes: imported.bytes },
    active: status.model?.id === imported.id,
    modelApi: { running: status.modelApi.running, port: status.modelApi.port, wire: status.modelApi.info?.wire, dyn: status.modelApi.info?.net?.dyn },
  }, null, 2));
} catch (error) {
  console.error('import failed:', error.message || error);
  process.exitCode = 1;
} finally {
  await controller.shutdown();
}
