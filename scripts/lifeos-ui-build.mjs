import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { readLifeOSStyles } from './lifeos-styles.mjs';

const root = new URL('../lifeos/ui/', import.meta.url);

/**
 * Emit JS and local CSS in the same build so CSS Modules class names always match.
 * No disk output or runtime style injection; existing CSP and asset routes are retained.
 */
export async function buildLifeOSUI() {
  const result = await build({
    absWorkingDir: fileURLToPath(root),
    entryPoints: ['react-app.jsx'],
    outfile: 'react-app.mjs',
    bundle: true,
    format: 'esm',
    platform: 'browser',
    target: 'es2020',
    minify: true,
    define: { 'process.env.NODE_ENV': '"production"' },
    write: false,
  });
  const js = result.outputFiles.find((file) => file.path.endsWith('.mjs'));
  const css = result.outputFiles.find((file) => file.path.endsWith('.css'));
  if (!js || !css) throw new Error('Expected both LifeOS JavaScript and CSS Modules output');
  return {
    js: js.text,
    css: (await readLifeOSStyles()) + '\n' + css.text,
  };
}
