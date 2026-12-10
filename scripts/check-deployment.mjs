import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { ROOT } from './foundry-env.mjs';
import { verifyDeployment } from '../src/deployment-check.js';

try {
  const local = resolve(ROOT, 'deployments/me-testnet.json');
  const path = process.argv[2] ?? (existsSync(local) ? local : resolve(ROOT, 'deployments/harbor-public.json'));
  console.log(JSON.stringify(await verifyDeployment(JSON.parse(readFileSync(path, 'utf8'))), null, 2));
} catch (error) {
  console.error('Deployment check failed:', error.message);
  process.exitCode = 1;
}
