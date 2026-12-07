import { buildSync } from 'esbuild';
import { resolve } from 'node:path';

/** DOM tests exercise the production component graph, including local CSS imports. */
export function buildDomBundle(options) {
  const result = buildSync({
    bundle: true,
    platform: 'browser',
    format: 'iife',
    target: 'es2022',
    ...options,
    outfile: resolve('lifeos-ui-test-bundle.js'),
    write: false,
  });
  const js = result.outputFiles.find((file) => file.path.endsWith('.js'));
  if (!js) throw new Error('DOM test bundle did not produce JavaScript');
  return js.text;
}
