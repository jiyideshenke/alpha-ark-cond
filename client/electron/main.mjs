import { app, BrowserWindow, dialog, ipcMain } from 'electron';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { ClientController } from '../src/host/controller.mjs';
import { createGateway } from '../src/host/gateway.mjs';
import { DeviceAuth } from '../src/host/security.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const clientRoot = path.resolve(here, '..');
const packagedWorkspace = path.resolve(path.dirname(process.execPath), '..', '..', '..');
const workspaceRoot = process.env.CLIENT_WORKSPACE_ROOT || (fs.existsSync(path.join(packagedWorkspace, 'publish', 'alpha-ark-cond')) ? packagedWorkspace : path.resolve(clientRoot, '..'));
let controller;
let gateway;
let auth;
let localUrl;
let shuttingDown = false;

function choosePath(properties, title) {
  return dialog.showOpenDialog({ title, properties }).then((result) => result.canceled ? null : result.filePaths[0] || null);
}

app.whenReady().then(async () => {
  const dataDir = app.getPath('userData');
  controller = new ClientController({ projectRoot: clientRoot, dataDir, workspaceRoot });
  await controller.init();
  auth = new DeviceAuth({ dataDir });
  await auth.init();
  controller.attachAuth(auth);
  gateway = createGateway({ controller, auth, staticRoot: path.join(clientRoot, 'dist') });
  const address = await gateway.start();
  localUrl = `${address.scheme}://127.0.0.1:${address.port}/`;

  ipcMain.handle('client:local-token', () => auth.localToken);
  ipcMain.handle('client:choose-model-file', () => choosePath(['openFile'], '选择模型权重文件'));
  ipcMain.handle('client:choose-directory', (_event, title = '选择目录') => choosePath(['openDirectory'], title));
  ipcMain.handle('client:choose-tls-key', () => choosePath(['openFile'], '选择 TLS 私钥'));
  ipcMain.handle('client:choose-tls-cert', () => choosePath(['openFile'], '选择 TLS 证书'));
  ipcMain.handle('client:local-url', () => localUrl);

  const window = new BrowserWindow({
    width: 1180,
    height: 820,
    minWidth: 760,
    minHeight: 620,
    backgroundColor: '#0b1020',
    webPreferences: {
      preload: path.join(here, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  await window.loadURL(localUrl);
  app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) void window.loadURL(localUrl); });
}).catch((error) => {
  dialog.showErrorBox('客户端启动失败', error.stack || error.message || String(error));
  app.quit();
});

app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
app.on('before-quit', (event) => {
  if (shuttingDown) return;
  event.preventDefault();
  shuttingDown = true;
  Promise.resolve(controller?.shutdown()).finally(() => gateway?.close()).finally(() => app.exit(0));
});
