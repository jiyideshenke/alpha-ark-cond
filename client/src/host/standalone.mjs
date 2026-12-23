import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ClientController } from './controller.mjs';
import { DeviceAuth } from './security.mjs';
import { createGateway } from './gateway.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const projectRoot = path.resolve(here, '..', '..');
const arg = (key, fallback) => { const index = process.argv.indexOf(key); return index >= 0 ? process.argv[index + 1] : fallback; };
const dataDir = path.resolve(arg('--data-dir', process.env.CLIENT_DATA_DIR || path.join(projectRoot, '.client-state')));
const port = Number(arg('--port', process.env.CLIENT_GATEWAY_PORT || 18778));
const localToken = process.env.CLIENT_LOCAL_TOKEN;
if (!localToken) throw new Error('Set CLIENT_LOCAL_TOKEN for the standalone loopback development host.');

const controller = new ClientController({ projectRoot, dataDir });
controller.config.gatewayPort = Number.isInteger(port) && port > 0 && port <= 65535 ? port : 18778;
await controller.init();
const auth = new DeviceAuth({ dataDir, localToken });
await auth.init();
controller.attachAuth(auth);
const gateway = createGateway({ controller, auth, staticRoot: path.join(projectRoot, 'dist') });
const address = await gateway.start();
console.log(`AlphaArk standalone host: ${address.scheme}://127.0.0.1:${address.port}/`);
console.log('Loopback only. Use CLIENT_LOCAL_TOKEN as the desktop access token.');

let closing = false;
async function close() {
  if (closing) return;
  closing = true;
  await controller.shutdown();
  await gateway.close();
  process.exit(0);
}
process.on('SIGINT', close);
process.on('SIGTERM', close);
