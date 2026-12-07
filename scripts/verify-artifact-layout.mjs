import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile, readdir, lstat } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const dist = join(root, 'dist');

async function fileNames(directory, prefix = '') {
  const names = [];
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const name = prefix + entry.name;
    if (entry.isDirectory()) names.push(...await fileNames(join(directory, entry.name), name + '/'));
    else {
      assert.ok(entry.isFile(), 'Unexpected artifact entry: ' + name);
      names.push(name);
    }
  }
  return names.sort();
}

async function equalFiles(source, target) {
  assert.deepEqual(await readFile(join(root, source)), await readFile(join(dist, target)),
    'Deployment file differs from source: ' + target);
}

const journal = JSON.parse(await readFile(join(root, 'drizzle/meta/_journal.json'), 'utf8'));
assert.equal(journal.dialect, 'sqlite');
assert.ok(Array.isArray(journal.entries) && journal.entries.length > 0);
const names = journal.entries.map(entry => entry.tag + '.sql');
assert.equal(new Set(names).size, names.length, 'Duplicate migration tag');
for (const [index, entry] of journal.entries.entries()) {
  assert.equal(entry.idx, index, 'Non-contiguous migration journal');
  assert.match(entry.tag, /^\d{4}_[a-z0-9_]+$/);
  if (index) assert.ok(entry.when > journal.entries[index - 1].when, 'Migration timestamps must increase');
}
for (const directory of ['drizzle', 'migrations']) {
  assert.deepEqual((await readdir(join(root, directory))).filter(name => name.endsWith('.sql')).sort(),
    [...names].sort(), 'SQL migrations differ from journal: ' + directory);
}
const normalize = value => value.replace(/^\s*--> statement-breakpoint\s*$/gm, '')
  .split(/\r?\n/).map(line => line.trim()).filter(Boolean).join('\n');
for (const name of names) {
  const production = await readFile(join(root, 'drizzle', name), 'utf8');
  const fixture = await readFile(join(root, 'migrations', name), 'utf8');
  assert.equal(normalize(production), normalize(fixture), 'Fixture SQL differs from migration: ' + name);
  await equalFiles('drizzle/' + name, '.openai/drizzle/' + name);
}
await equalFiles('drizzle/meta/_journal.json', '.openai/drizzle/meta/_journal.json');
await equalFiles('.openai/hosting.json', '.openai/hosting.json');
await equalFiles('worker/probe.wasm', 'server/probe.wasm');

const expected = [
  'server/index.js', 'server/probe.wasm', 'server/mtcute.wasm', '.openai/hosting.json',
  '.openai/drizzle/meta/_journal.json', ...names.map(name => '.openai/drizzle/' + name),
].sort();
assert.deepEqual(await fileNames(dist), expected, 'Unexpected or missing deployment files');
for (const name of expected) {
  const info = await lstat(join(dist, name));
  assert.ok(info.isFile() && info.size > 0, 'Invalid artifact file: ' + name);
}
for (const name of ['server/probe.wasm', 'server/mtcute.wasm']) {
  const data = await readFile(join(dist, name));
  assert.ok(WebAssembly.validate(data), 'Invalid WASM binary: ' + name);
}

const bundle = await readFile(join(dist, 'server/index.js'));
console.log(JSON.stringify({
  status: 'ok',
  migrations: names,
  files: expected.length,
  worker_bytes: bundle.length,
  worker_sha256: createHash('sha256').update(bundle).digest('hex'),
}, null, 2));
