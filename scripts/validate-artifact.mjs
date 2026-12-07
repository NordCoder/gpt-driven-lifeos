import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const checks = [
  ['scripts/verify-artifact-layout.mjs'],
  ['scripts/generate-lifeos-assets.mjs', '--check'],
  ['scripts/runtime-test.mjs'],
  ['scripts/lifeos-runtime-test.mjs'],
  ['scripts/lifeos-mcp-runtime-test.mjs'],
  ['scripts/lifeos-ui-runtime-test.mjs'],
];
for (const args of checks) {
  console.log('Validating:', args.join(' '));
  const result = spawnSync(process.execPath, args, { cwd: root, stdio: 'inherit', env: process.env });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error('Validation failed: ' + args[0]);
}
console.log('PASS: artifact layout, UI freshness and all four runtime suites');
