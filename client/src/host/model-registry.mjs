import { createHash, randomUUID } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';

const isInt = (x, min = 0) => Number.isInteger(x) && x >= min;
const safeName = (value, fallback) => String(value || fallback).trim().slice(0, 80) || fallback;
const readJson = async (file) => JSON.parse(await fs.readFile(file, 'utf8'));

async function digestFiles(netPath) {
  const [weights, meta] = await Promise.all([
    fs.readFile(netPath),
    fs.readFile(`${netPath}.json`),
  ]);
  return createHash('sha256').update(weights).update(Buffer.from([0])).update(meta).digest('hex');
}

export async function inspectCheckpoint(netPath) {
  const fullPath = path.resolve(netPath);
  const errors = [];
  let spec;
  let hash;
  try {
    spec = await readJson(`${fullPath}.json`);
  } catch (error) {
    return { ok: false, netPath: fullPath, errors: [`无法读取模型元数据：${error.message}`] };
  }
  try {
    const stat = await fs.stat(fullPath);
    if (!stat.isFile()) errors.push('模型权重路径不是文件');
    const bytes = await fs.readFile(fullPath);
    if (bytes.byteLength % 4 !== 0) errors.push('权重文件长度不是 Float32 数据的整数倍');
    const tensorCount = Array.isArray(spec.tensors)
      ? spec.tensors.reduce((sum, entry) => {
          if (!Array.isArray(entry) || !Array.isArray(entry[1]) || entry[1].some((x) => !isInt(x, 0))) return sum;
          return sum + Math.max(1, entry[1].reduce((a, b) => a * b, 1));
        }, 0)
      : 0;
    if (spec.kind !== 'attn') errors.push(`不支持的模型类型：${String(spec.kind)}`);
    if (!isInt(spec.d, 1) || !isInt(spec.heads, 1) || spec.d % spec.heads !== 0) errors.push('模型维度 d/heads 无效');
    if (!isInt(spec.layers, 1) || !isInt(spec.dyn, 1)) errors.push('模型层数或动态特征维度无效');
    if (!Array.isArray(spec.off) || !Array.isArray(spec.tensors) || tensorCount === 0) errors.push('模型元数据缺少 off/tensors');
    if (tensorCount && bytes.byteLength / 4 !== tensorCount) errors.push(`权重长度不匹配：元数据需要 ${tensorCount} 个 Float32，文件有 ${bytes.byteLength / 4} 个`);
    hash = await digestFiles(fullPath);
    return {
      ok: errors.length === 0,
      netPath: fullPath,
      hash,
      bytes: stat.size,
      metadata: {
        kind: spec.kind,
        d: spec.d,
        heads: spec.heads,
        layers: spec.layers,
        dyn: spec.dyn,
        tensors: Array.isArray(spec.tensors) ? spec.tensors.length : 0,
      },
      errors,
    };
  } catch (error) {
    return { ok: false, netPath: fullPath, errors: [`无法读取模型权重：${error.message}`] };
  }
}

export class ModelRegistry {
  constructor({ dataDir, defaultNetPath }) {
    this.dataDir = path.resolve(dataDir);
    this.storePath = path.join(this.dataDir, 'models.json');
    this.modelDir = path.join(this.dataDir, 'models');
    this.defaultNetPath = defaultNetPath ? path.resolve(defaultNetPath) : null;
    this.store = { activeId: null, profiles: [] };
  }

  async init() {
    await fs.mkdir(this.modelDir, { recursive: true });
    try {
      const saved = await readJson(this.storePath);
      if (saved && Array.isArray(saved.profiles)) this.store = { activeId: saved.activeId || null, profiles: saved.profiles };
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
    }
    if (this.store.profiles.length === 0 && this.defaultNetPath) {
      const inspection = await inspectCheckpoint(this.defaultNetPath);
      if (inspection.ok) await this.importModel({ name: 'kl05-final', version: 'initial', sourcePath: this.defaultNetPath, activate: true });
    }
    await this.#save();
    return this.list();
  }

  async #save() {
    const temp = `${this.storePath}.tmp`;
    await fs.writeFile(temp, JSON.stringify(this.store, null, 2), 'utf8');
    await fs.rename(temp, this.storePath);
  }

  list() {
    return this.store.profiles.map((p) => ({ ...p, active: p.id === this.store.activeId }));
  }

  get(id) {
    return this.store.profiles.find((p) => p.id === id) || null;
  }

  getActive() {
    return this.get(this.store.activeId);
  }

  async importModel({ name, version, sourcePath, notes = '', activate = false }) {
    const source = path.resolve(String(sourcePath || ''));
    const inspected = await inspectCheckpoint(source);
    if (!inspected.ok) throw Object.assign(new Error(inspected.errors.join('; ')), { code: 'MODEL_INVALID', details: inspected });
    const id = randomUUID();
    const revisionDir = path.join(this.modelDir, id);
    await fs.mkdir(revisionDir, { recursive: true });
    const stagedPath = path.join(revisionDir, 'model.bin');
    try {
      await fs.copyFile(source, stagedPath);
      await fs.copyFile(`${source}.json`, `${stagedPath}.json`);
      const staged = await inspectCheckpoint(stagedPath);
      if (!staged.ok || staged.hash !== inspected.hash) throw new Error('导入副本校验失败');
      const profile = {
        id,
        name: safeName(name, path.basename(path.dirname(source)) || 'model'),
        version: safeName(version, new Date().toISOString().slice(0, 10)),
        sourcePath: source,
        netPath: stagedPath,
        hash: staged.hash,
        metadata: staged.metadata,
        bytes: staged.bytes,
        notes: String(notes || '').trim().slice(0, 500),
        importedAt: new Date().toISOString(),
      };
      this.store.profiles.push(profile);
      if (activate) this.store.activeId = id;
      await this.#save();
      return { ...profile, active: activate };
    } catch (error) {
      await fs.rm(revisionDir, { recursive: true, force: true });
      throw error;
    }
  }

  async setActive(id) {
    if (!this.get(id)) throw Object.assign(new Error('找不到模型版本'), { code: 'MODEL_NOT_FOUND' });
    this.store.activeId = id;
    await this.#save();
    return this.getActive();
  }

  async inspectSource(id) {
    const profile = this.get(id);
    if (!profile) throw Object.assign(new Error('找不到模型版本'), { code: 'MODEL_NOT_FOUND' });
    const current = await inspectCheckpoint(profile.sourcePath);
    return { ...current, changed: current.hash !== profile.hash };
  }
}
