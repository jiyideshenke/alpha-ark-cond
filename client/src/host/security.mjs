import { createHash, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';

const hashToken = (token) => createHash('sha256').update(token).digest();
const equalToken = (a, b) => {
  const x = hashToken(a), y = hashToken(b);
  return timingSafeEqual(x, y);
};

export class DeviceAuth {
  constructor({ dataDir, localToken = randomBytes(32).toString('base64url') }) {
    this.storePath = path.join(path.resolve(dataDir), 'devices.json');
    this.localToken = localToken;
    this.devices = [];
    this.pending = null;
    this.attempts = 0;
  }

  async init() {
    await fs.mkdir(path.dirname(this.storePath), { recursive: true });
    try {
      const saved = JSON.parse(await fs.readFile(this.storePath, 'utf8'));
      if (Array.isArray(saved.devices)) this.devices = saved.devices;
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
    }
  }

  createPairing() {
    const code = randomBytes(24).toString('base64url');
    this.pending = { digest: hashToken(code).toString('hex'), expiresAt: Date.now() + 5 * 60_000 };
    this.attempts = 0;
    return { code, expiresAt: new Date(this.pending.expiresAt).toISOString() };
  }

  authenticate(token) {
    if (!token || typeof token !== 'string') return null;
    if (equalToken(token, this.localToken)) return { role: 'local', deviceId: 'desktop' };
    const digest = hashToken(token).toString('hex');
    const device = this.devices.find((entry) => entry.digest === digest);
    return device ? { role: 'remote', deviceId: device.id, name: device.name } : null;
  }

  async pair(code, name = 'Phone') {
    if (!this.pending || Date.now() > this.pending.expiresAt || this.attempts >= 8) {
      this.pending = null;
      throw Object.assign(new Error('配对码已过期或不可用，请在 PC 上重新生成'), { status: 410 });
    }
    this.attempts++;
    const codeDigest = hashToken(String(code || ''));
    const expectedDigest = Buffer.from(this.pending.digest, 'hex');
    if (codeDigest.length !== expectedDigest.length || !timingSafeEqual(codeDigest, expectedDigest)) {
      throw Object.assign(new Error('配对码无效'), { status: 401 });
    }
    this.pending = null;
    const token = randomBytes(32).toString('base64url');
    const device = { id: randomUUID(), name: String(name || 'Phone').trim().slice(0, 50) || 'Phone', digest: hashToken(token).toString('hex'), pairedAt: new Date().toISOString() };
    this.devices.push(device);
    await this.#save();
    return { token, device: { id: device.id, name: device.name, pairedAt: device.pairedAt } };
  }

  async removeDevice(id) {
    this.devices = this.devices.filter((entry) => entry.id !== id);
    await this.#save();
  }

  listDevices() {
    return this.devices.map(({ id, name, pairedAt }) => ({ id, name, pairedAt }));
  }

  async #save() {
    const temp = `${this.storePath}.tmp`;
    await fs.writeFile(temp, JSON.stringify({ devices: this.devices }, null, 2), 'utf8');
    await fs.rename(temp, this.storePath);
  }
}
