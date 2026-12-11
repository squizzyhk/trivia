import { randomInt } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

/** Reuse the local operator PIN across restarts without publishing a shared default. */
export function resolveHostPin(configured: string | undefined, dataDir: string, persist: boolean): string {
  const explicit = configured?.trim();
  if (explicit) {
    if (explicit.length > 32) throw new Error('SQUIZ_HOST_PIN must be at most 32 characters');
    return explicit;
  }
  const generated = randomInt(1_000_000).toString().padStart(6, '0');
  if (!persist) return generated;
  fs.mkdirSync(dataDir, { recursive: true, mode: 0o700 });
  const file = path.join(dataDir, 'host-pin');
  try {
    fs.writeFileSync(file, generated, { flag: 'wx', mode: 0o600 });
    return generated;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error;
    const saved = fs.readFileSync(file, 'utf8').trim();
    if (!/^\d{6}$/.test(saved)) throw new Error('Invalid saved host PIN; set SQUIZ_HOST_PIN or remove .data/host-pin');
    return saved;
  }
}
