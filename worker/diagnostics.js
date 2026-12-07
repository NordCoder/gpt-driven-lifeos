const digest = 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad';
const wasm = Uint8Array.of(
  0,97,115,109,1,0,0,0, 1,5,1,96,0,1,127, 3,2,1,0,
  7,10,1,6,97,110,115,119,101,114,0,0, 10,6,1,4,0,65,42,11,
);
let isolateId;
const maxBatchMs = 5000;
const maxOperationMs = 2000;
const now = () => performance.now();
const elapsed = start => Math.round(now() - start);
const isoNow = () => new Date().toISOString();
const hex = bytes => Array.from(new Uint8Array(bytes), x => x.toString(16).padStart(2, '0')).join('');

export const batchSchema = {
  type: 'array', minItems: 1, maxItems: 10,
  items: {
    type: 'object', additionalProperties: false, required: ['delay_ms'],
    properties: {
      delay_ms: { type: 'integer', minimum: 0, maximum: 2500 },
      fail: { type: 'boolean' },
    },
  },
};

const telegramEndpoints = [
  ['test', 'https://venus.web.telegram.org/apiws_test'],
  ['production', 'https://venus.web.telegram.org/apiws'],
];

async function probe(present, run) {
  if (!present) return { available: false, works: false, error_type: 'unavailable' };
  try {
    const works = Boolean(await run());
    return { available: true, works, error_type: works ? null : 'unexpected_result' };
  } catch (error) {
    return { available: true, works: false, error_type: error instanceof Error ? error.name : 'Error' };
  }
}

async function timedFetch(url, options, timeoutMs, consume) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await consume(await fetch(url, { ...options, signal: controller.signal, redirect: 'error' }));
  } finally {
    clearTimeout(timer);
  }
}

async function closeSocket(socket, timeoutMs) {
  if (socket.readyState === 3) return true;
  return new Promise(resolve => {
    const finish = closed => {
      clearTimeout(timer);
      socket.removeEventListener('close', onClose);
      resolve(closed);
    };
    const onClose = event => finish(event.wasClean && event.code !== 1006);
    const timer = setTimeout(() => finish(false), timeoutMs);
    socket.addEventListener('close', onClose, { once: true });
    try {
      socket.close(1000, 'probe complete');
    } catch {
      finish(false);
    }
  });
}

function networkErrorType(error) {
  const name = error instanceof Error ? error.name : 'Error';
  if (name === 'AbortError') return 'connect_timeout';
  const message = String(error?.message ?? '');
  if (/not allowed|disallowed|denied|restricted|blocked/i.test(message)) return 'network_policy';
  if (/not implemented|not supported|unsupported/i.test(message)) return 'unsupported_api';
  if (/certificate|tls|ssl/i.test(message)) return 'tls_error';
  if (/dns|resolve|ENOTFOUND/i.test(message)) return 'dns_error';
  return name;
}

async function nativeWebSocket(url) {
  const started = now();
  const result = { method: 'WebSocket', success: false, connection_closed: null, error_type: null };
  let socket;
  try {
    socket = new WebSocket(url.replace('https:', 'wss:'), 'binary');
    const opened = await new Promise(resolve => {
      const finish = errorType => {
        clearTimeout(timer);
        socket.removeEventListener('open', onOpen);
        socket.removeEventListener('error', onError);
        socket.removeEventListener('close', onClose);
        resolve(errorType);
      };
      const onOpen = () => finish(null);
      const onError = () => finish('socket_error');
      const onClose = () => finish('closed_before_open');
      const timer = setTimeout(() => finish('connect_timeout'), 2500);
      socket.addEventListener('open', onOpen);
      socket.addEventListener('error', onError);
      socket.addEventListener('close', onClose);
    });
    result.error_type = opened ?? (socket.protocol === 'binary' ? null : 'subprotocol_not_negotiated');
    result.success = result.error_type === null;
  } catch (error) {
    result.error_type = networkErrorType(error);
  } finally {
    if (socket) {
      const closed = await closeSocket(socket, 750);
      result.connection_closed = result.success ? closed : (closed || socket.readyState === 3);
      if (!result.connection_closed && !result.error_type) result.error_type = 'close_unconfirmed';
    }
  }
  return { ...result, elapsed_ms: elapsed(started) };
}

async function fetchWebSocket(url) {
  const started = now();
  const result = { method: 'fetch_upgrade', success: false, connection_closed: null, error_type: null };
  try {
    await timedFetch(url, {
      headers: { Upgrade: 'websocket', 'Sec-WebSocket-Protocol': 'binary' },
    }, 2500, async response => {
      const socket = response.webSocket;
      if (response.status !== 101 || !socket) {
        result.error_type = response.status === 101 ? 'missing_websocket' : 'http_status';
        result.http_status = response.status;
        await response.body?.cancel();
        return;
      }
      try {
        socket.accept();
        result.success = response.headers.get('Sec-WebSocket-Protocol') === 'binary';
        if (!result.success) result.error_type = 'subprotocol_not_negotiated';
      } finally {
        result.connection_closed = await closeSocket(socket, 750);
      }
      if (!result.connection_closed && !result.error_type) result.error_type = 'close_unconfirmed';
    });
  } catch (error) {
    result.error_type = networkErrorType(error);
  }
  return { ...result, elapsed_ms: elapsed(started) };
}

export async function telegramTransportProbe() {
  const results = [];
  for (const [environment, url] of telegramEndpoints) {
    const started = now();
    const attempts = [await fetchWebSocket(url)];
    if (!attempts[0].success && attempts[0].connection_closed !== false) {
      attempts.push(await nativeWebSocket(url));
    }
    const { success, connection_closed, error_type } = attempts.at(-1);
    results.push({ environment, dc: 2, transport: 'wss', success, connection_closed, error_type,
      elapsed_ms: elapsed(started), attempts });
    if (connection_closed === false) {
      if (environment === 'test') results.push({
        environment: 'production', dc: 2, transport: 'wss', success: false,
        connection_closed: null, error_type: 'previous_close_unconfirmed', elapsed_ms: 0, attempts: [],
      });
      break;
    }
  }
  return results;
}

async function fetchCheck(url) {
  const started = now();
  try {
    const status = await timedFetch(url, {}, 1500, async response => {
      await response.body?.cancel();
      return response.status;
    });
    return { works: true, http_status: status, elapsed_ms: elapsed(started) };
  } catch (error) {
    return { works: false, error_type: networkErrorType(error), elapsed_ms: elapsed(started) };
  }
}

async function nodeModule(name, run) {
  let module;
  try {
    module = await import(name);
  } catch (error) {
    // Variable import keeps unavailable builtins from preventing Worker startup.
    return { available: false, works: false, error_type: error.name };
  }
  return probe(true, () => run(module));
}

export async function runtimeProbe(env) {
  const present = name => typeof globalThis[name] !== 'undefined';
  const fetchControls = Promise.all([
    fetchCheck('https://core.telegram.org/mtproto/transports'),
    fetchCheck('https://example.com/'),
    fetchCheck('https://venus.web.telegram.org/'),
  ]);
  const checks = {
    WebSocket: probe(present('WebSocket'), async () => {
      const pair = new WebSocketPair();
      const [left, right] = Object.values(pair);
      left.accept();
      right.accept();
      try {
        return await new Promise(resolve => {
          const timer = setTimeout(() => resolve(false), 350);
          right.addEventListener('message', event => {
            clearTimeout(timer);
            resolve(event.data === 'probe');
          }, { once: true });
          left.send('probe');
        });
      } finally {
        left.close(1000);
        right.close(1000);
      }
    }),
    fetch: probe(present('fetch'), async () => (await fetchControls).some(result => result.works)),
    'crypto.subtle': probe(Boolean(globalThis.crypto?.subtle), async () =>
      hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode('abc'))) === digest),
    'crypto.getRandomValues': probe(typeof globalThis.crypto?.getRandomValues === 'function', () =>
      crypto.getRandomValues(new Uint8Array(32)).some(Boolean)),
    WebAssembly: probe(present('WebAssembly'), async () => {
      const { instance } = await WebAssembly.instantiate(wasm);
      return instance.exports.answer() === 42;
    }),
    TextEncoder: probe(present('TextEncoder'), () => hex(new TextEncoder().encode('ё')) === 'd191'),
    TextDecoder: probe(present('TextDecoder'), () => new TextDecoder().decode(Uint8Array.of(209,145)) === 'ё'),
    ArrayBuffer: probe(present('ArrayBuffer'), () => new ArrayBuffer(4).slice(1).byteLength === 3),
    Uint8Array: probe(present('Uint8Array'), () => Uint8Array.of(42).subarray(0, 1)[0] === 42),
    BigInt: probe(present('BigInt'), () => String(BigInt('9007199254740993') + BigInt(1)) === '9007199254740994'),
    Buffer: probe(present('Buffer'), () => Buffer.from('abc').toString('hex') === '616263'),
    'setTimeout/clearTimeout': probe(present('setTimeout') && present('clearTimeout'), async () => {
      let cancelledTimerRan = false;
      clearTimeout(setTimeout(() => { cancelledTimerRan = true; }, 0));
      await new Promise(resolve => setTimeout(resolve, 10));
      return !cancelledTimerRan;
    }),
    AbortController: probe(present('AbortController'), () => {
      const controller = new AbortController();
      let fired = false;
      controller.signal.addEventListener('abort', () => { fired = true; });
      controller.abort();
      return controller.signal.aborted && fired;
    }),
    ReadableStream: probe(present('ReadableStream'), async () => {
      const reader = new ReadableStream({ start(c) { c.enqueue(42); c.close(); } }).getReader();
      return (await reader.read()).value === 42 && (await reader.read()).done;
    }),
    WritableStream: probe(present('WritableStream'), async () => {
      let received;
      const writer = new WritableStream({ write(value) { received = value; } }).getWriter();
      await writer.write(42);
      await writer.close();
      return received === 42;
    }),
  };
  const nodes = {
    crypto: nodeModule('node:crypto', m => m.createHash('sha256').update('abc').digest('hex') === digest),
    buffer: nodeModule('node:buffer', m => m.Buffer.from('abc').length === 3),
    events: nodeModule('node:events', m => new m.EventEmitter().once('probe', () => {}).emit('probe')),
    stream: nodeModule('node:stream', async m => {
      for await (const value of m.Readable.from([42])) return value === 42;
      return false;
    }),
    util: nodeModule('node:util', m => m.format('%s', 'ok') === 'ok'),
  };
  const wasmModule = probe(present('WebAssembly'), async () => {
    const module = (await import('./probe.wasm')).default;
    const instance = await WebAssembly.instantiate(module);
    return instance.exports.answer() === 42;
  });
  const resolve = async list => Object.fromEntries(
    await Promise.all(Object.entries(list).map(async ([name, pending]) => [name, await pending])),
  );
  const [telegramDocs, control, telegramDc] = await fetchControls;
  return {
    fetch_controls: { telegram_docs: telegramDocs, example_com: control, telegram_dc: telegramDc },
    globals: await resolve(checks),
    node_modules: await resolve(nodes),
    synthetic_secret_matches: env?.MCP_SYNTHETIC_PROBE === 'synthetic-runtime-marker-v1',
    wasm_artifact_module: await wasmModule,
    wasm_byte_validation: globalThis.WebAssembly?.validate(wasm) ?? false,
  };
}

export async function batchProbe(operations, rpcId) {
  if (!Array.isArray(operations) || operations.length < 1 || operations.length > 10 ||
      operations.some(op => !op || typeof op !== 'object' || Array.isArray(op) ||
        Object.keys(op).some(key => key !== 'delay_ms' && key !== 'fail') ||
        !Number.isInteger(op.delay_ms) || op.delay_ms < 0 || op.delay_ms > 2500 ||
        (Object.hasOwn(op, 'fail') && typeof op.fail !== 'boolean'))) {
    throw new TypeError('invalid_operations');
  }

  const started = now();
  const trace = [];
  const result = {
    mcp_call_id: rpcId, execution_id: crypto.randomUUID(), isolate_id: (isolateId ??= crypto.randomUUID()),
    operations: trace, success: true, operations_overlapped: false, error_type: null,
  };
  for (const [index, op] of operations.entries()) {
    const remaining = maxBatchMs - elapsed(started);
    if (remaining <= 0) {
      result.error_type = 'batch_timeout';
      break;
    }
    const limit = Math.min(maxOperationMs, remaining);
    const start = now();
    const startedAt = isoNow();
    await new Promise(resolve => setTimeout(resolve, Math.min(op.delay_ms, limit)));
    const duration = elapsed(start);
    const errorType = (remaining <= maxOperationMs && elapsed(started) >= maxBatchMs)
      ? 'batch_timeout'
      : op.delay_ms > limit ? 'operation_timeout' : op.fail ? 'synthetic_error' : null;
    const entry = {
      index, started_at: startedAt, finished_at: isoNow(), elapsed_ms: duration,
      success: !errorType, error_type: errorType,
    };
    if (trace.length && startedAt < trace.at(-1).finished_at) result.operations_overlapped = true;
    trace.push(entry);
    if (errorType) {
      result.error_type = errorType;
      break;
    }
  }
  result.success = !result.error_type;
  result.elapsed_ms = elapsed(started);
  return result;
}
