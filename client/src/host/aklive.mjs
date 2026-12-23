import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

/** Default arknights-live records directory (honours AK_RECORDS_DIR / AK_DATA_DIR like arknights-live itself). */
export function defaultAkLiveRecordsDir({ env = process.env, platform = process.platform } = {}) {
  const records = String(env.AK_RECORDS_DIR || '').trim();
  if (records) return path.resolve(records);
  const data = String(env.AK_DATA_DIR || '').trim();
  if (data) return path.join(path.resolve(data), 'records');
  if (platform === 'win32') {
    const appData = env.APPDATA || path.join(os.homedir(), 'AppData', 'Roaming');
    return path.join(appData, 'arknights-live', 'records');
  }
  if (platform === 'darwin') return path.resolve(path.join(os.homedir(), 'Library', 'Application Support', 'arknights-live', 'records'));
  return path.resolve(path.join(env.XDG_CONFIG_HOME || path.join(os.homedir(), '.config'), 'arknights-live', 'records'));
}

export function resolveAkLiveRecordsDir({ configured, env = process.env, platform = process.platform } = {}) {
  const value = String(configured || '').trim();
  return value ? path.resolve(value) : defaultAkLiveRecordsDir({ env, platform });
}

/**
 * Read-only reader for arknights-live record files (records/*.jsonl):
 *   {"type":"header",schema,createdAt,seat,source,app,gameVersion?,privacy?}
 *   {"type":"frame",t,dir,msg,data(base64)}
 *   {"type":"end",t}
 * Never writes or modifies the records; parses only this client's summary fields and caches by mtime+size.
 */
export class AkLiveReader {
  constructor({ maxRecords = 24 } = {}) {
    this.cache = new Map();
    this.maxRecords = maxRecords;
  }

  async #readRecord(file, stat) {
    const key = `${stat.size}:${Math.round(stat.mtimeMs)}`;
    const hit = this.cache.get(file);
    if (hit && hit.key === key) return hit.meta;
    let text = '';
    try { text = await fs.readFile(file, 'utf8'); } catch { return null; }
    const lines = text.split(/\r?\n/).filter((line) => line.trim());
    let header = null;
    let frames = 0;
    let firstT = null;
    let lastT = null;
    let ended = false;
    for (const line of lines) {
      let row;
      try { row = JSON.parse(line); } catch { continue; } // ignore a half-written trailing line
      if (row.type === 'header') header = row;
      else if (row.type === 'frame') {
        frames += 1;
        const t = Number(row.t);
        if (Number.isFinite(t)) { if (firstT === null) firstT = t; lastT = t; }
      } else if (row.type === 'end') ended = true;
    }
    if (!header && frames === 0) return null;
    const meta = {
      file,
      name: path.basename(file, '.jsonl'),
      createdAt: header?.createdAt || null,
      seat: Number.isInteger(header?.seat) ? header.seat : null,
      app: header?.app || null,
      gameVersion: header?.gameVersion || null,
      privacy: header?.privacy || null,
      interrupted: header?.interrupted === true,
      schema: header?.schema ?? null,
      frames,
      ended,
      durationMs: firstT !== null && lastT !== null ? Math.round(lastT - firstT) : null,
      bytes: stat.size,
      modifiedAt: new Date(stat.mtimeMs).toISOString(),
    };
    this.cache.set(file, { key, meta });
    return meta;
  }

  async scan(dir, { includeLocal = false } = {}) {
    const recordsDir = path.resolve(String(dir || ''));
    let entries;
    try { entries = await fs.readdir(recordsDir, { withFileTypes: true }); }
    catch (error) {
      const base = { detected: false, count: 0, latest: null, recent: [] };
      if (includeLocal) base.recordsDir = recordsDir;
      if (error.code !== 'ENOENT' && error.code !== 'ENOTDIR') base.error = String(error.message || error);
      return base;
    }
    const files = entries.filter((entry) => entry.isFile() && entry.name.endsWith('.jsonl')).map((entry) => path.join(recordsDir, entry.name));
    const stats = (await Promise.all(files.map(async (file) => {
      try { return { file, stat: await fs.stat(file) }; } catch { return null; }
    }))).filter(Boolean).sort((a, b) => b.stat.mtimeMs - a.stat.mtimeMs).slice(0, this.maxRecords);
    const metas = [];
    for (const { file, stat } of stats) {
      const meta = await this.#readRecord(file, stat);
      if (meta) metas.push(meta);
    }
    const recent = metas.map((meta) => (includeLocal ? meta : {
      createdAt: meta.createdAt,
      seat: meta.seat,
      gameVersion: meta.gameVersion,
      interrupted: meta.interrupted,
      frames: meta.frames,
      durationMs: meta.durationMs,
      bytes: meta.bytes,
    }));
    return {
      detected: true,
      ...(includeLocal ? { recordsDir } : {}),
      count: files.length,
      latest: recent[0] || null,
      recent,
    };
  }
}
