import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { ROOT } from './foundry-env.mjs';
import { verifyDeployment } from '../src/deployment-check.js';

try {
  const path = process.argv[2] ?? resolve(ROOT, 'deployments/me-testnet.json');
  console.log(JSON.stringify(await verifyDeployment(JSON.parse(readFileSync(path, 'utf8'))), null, 2));
} catch (error) {
  console.error('Deployment check failed:', error.message);
  process.exitCode = 1;
}
