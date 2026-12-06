import { existsSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
export const ROOT = resolve(__dirname, '..');

export function loadEnvFile(envPath = resolve(ROOT, '.env')) {
  if (!existsSync(envPath)) return {};
  const parsed = {};
  const lines = readFileSync(envPath, 'utf8').split(/\r?\n/);
  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eqIdx = line.indexOf('=');
    if (eqIdx <= 0) continue;
    const key = line.slice(0, eqIdx).trim();
    let val = line.slice(eqIdx + 1).trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    }
    if (!process.env[key]) {
      process.env[key] = val;
    }
    parsed[key] = val;
  }
  return parsed;
}

export function resolveFoundryBinary(name) {
  const exe = process.platform === 'win32' ? `${name}.exe` : name;
  const candidates = [
    process.env.FOUNDRY_BIN ? resolve(process.env.FOUNDRY_BIN, exe) : null,
    'C:\\Users\\24525\\Documents\\Codex\\tools\\foundry\\' + exe,
    process.env.USERPROFILE ? resolve(process.env.USERPROFILE, '.foundry', 'bin', exe) : null,
  ].filter(Boolean);

  for (const path of candidates) {
    if (existsSync(path)) return path;
  }
  return name;
}
