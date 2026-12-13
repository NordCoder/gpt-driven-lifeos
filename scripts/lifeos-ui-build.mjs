import { fileURLToPath } from 'node:url';
import { readFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import { build } from 'esbuild';
import { readLifeOSStyles } from './lifeos-styles.mjs';

const root = new URL('../lifeos/ui/', import.meta.url);

/**
 * Emit JS and local CSS in the same build so CSS Modules class names always match.
 * No disk output. The document editor uses CSP-nonced CodeMirror styles at runtime.
 */
export async function buildLifeOSUI() {
  let safeTableLoaded = false;
  const result = await build({
    plugins: [{
      name: 'atomic-table-no-image-preview',
      setup(context) {
        context.onLoad({ filter: /[\\/]@atomic-editor[\\/]editor[\\/]dist[\\/]table-widget\.js$/ }, async (args) => {
          const original = await readFile(args.path, 'utf8');
          // Atomic 0.6.2: preserve table editing, but never construct images
          // from a cell's Markdown. Fail closed if upstream changes this hook.
          const call = 'const imgs = extractCellImages(text);';
          if (original.split(call).length !== 2 || original.split('img.src = src;').length !== 2)
            throw new Error('Review Atomic table image policy before updating the dependency');
          safeTableLoaded = true;
          return {
            contents: original.replace(call, 'const imgs = [];'),
            loader: 'js',
            resolveDir: dirname(args.path),
          };
        });
      },
    }],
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
  if (!safeTableLoaded) throw new Error('Atomic table safety adapter was not applied');
  const js = result.outputFiles.find((file) => file.path.endsWith('.mjs'));
  const css = result.outputFiles.find((file) => file.path.endsWith('.css'));
  if (!js || !css) throw new Error('Expected both LifeOS JavaScript and CSS Modules output');
  return {
    js: js.text,
    css: (await readLifeOSStyles()) + '\n' + css.text,
  };
}
