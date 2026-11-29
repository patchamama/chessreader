import { createServer } from 'node:http';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import { Store } from './store.mjs';
import { Native } from './native.mjs';
import { HttpError, requireValue, keys, id } from './validation.mjs';

const prefix = '/api/multimodal';
const defaultRoot = fileURLToPath(new URL('../../../temp/multimodal-lab/data/', import.meta.url));
const jsonLimit = 1024 * 1024;

function guard(request) {
  const port = request.socket.localPort;
  requireValue([`127.0.0.1:${port}`, `localhost:${port}`].includes(request.headers.host), 'Host not allowed', 403);
  const origin = request.headers.origin;
  const origins = [5180, 5190, port].flatMap(p => [`http://127.0.0.1:${p}`, `http://localhost:${p}`]);
  requireValue(!origin || origins.includes(origin), 'Origin not allowed', 403);
  requireValue(!['cross-site'].includes(request.headers['sec-fetch-site']), 'Cross-site request denied', 403);
}
function query(url, allowed) {
  requireValue([...url.searchParams.keys()].every(key => allowed.includes(key) && url.searchParams.getAll(key).length === 1), 'Unexpected query parameters');
  return Object.fromEntries(url.searchParams);
}
async function body(request, limit) {
  if (request.headers['content-length'] !== undefined) {
    requireValue(/^\d+$/.test(request.headers['content-length']), 'Invalid content length');
    requireValue(Number(request.headers['content-length']) <= limit, 'Body too large', 413);
  }
  return await new Promise((resolveBody, reject) => {
    const chunks = [];
    let size = 0;
    const timer = setTimeout(() => finish(new HttpError(408, 'Body timed out')), 15000);
    const onData = chunk => {
      size += chunk.length;
      if (size > limit) finish(new HttpError(413, 'Body too large'));
      else chunks.push(chunk);
    };
    const onEnd = () => finish(null, Buffer.concat(chunks));
    const onError = () => finish(new HttpError(400, 'Incomplete body'));
    function finish(error, data) {
      clearTimeout(timer);
      request.off('data', onData); request.off('end', onEnd);
      request.off('error', onError); request.off('aborted', onError);
      if (error) { request.resume(); reject(error); } else resolveBody(data);
    }
    request.on('data', onData); request.on('end', onEnd);
    request.on('error', onError); request.on('aborted', onError);
  });
}
async function json(request, limit = jsonLimit) {
  requireValue(request.headers['content-type']?.split(';')[0].trim().toLowerCase() === 'application/json', 'Expected application/json', 415);
  const bytes = await body(request, limit);
  let value;
  try { value = JSON.parse(bytes.toString('utf8')); }
  catch { throw new HttpError(400, 'Invalid JSON'); }
  return { value, bytes };
}
function send(response, status, value, headers = {}) {
  response.writeHead(status, {
    'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store',
    'x-content-type-options': 'nosniff', 'cross-origin-resource-policy': 'same-origin',
    'content-security-policy': "default-src 'none'; sandbox", ...headers,
  });
  response.end(Buffer.isBuffer(value) ? value : JSON.stringify(value));
}

export async function createLabServer(options = {}) {
  const store = new Store(resolve(options.root || defaultRoot), options.maxUpload);
  await store.init();
  const native = new Native(store, options);
  const server = createServer(async (request, response) => {
    try {
      guard(request);
      const url = new URL(request.url, 'http://127.0.0.1');
      // Refuse encoded separators and dot segments instead of interpreting filesystem paths.
      requireValue(!/%(?:2e|2f|5c)|\\|\/\.\.(?:\/|$)/i.test(request.url), 'Invalid route');
      requireValue(url.pathname.startsWith(prefix + '/'), 'Route not found', 404);
      const parts = url.pathname.slice(prefix.length + 1).split('/');
      const method = request.method;
      if (parts.length === 1 && parts[0] === 'health' && method === 'GET') {
        query(url, []);
        return send(response, 200, await native.health());
      }
      if (parts.join('/') === 'diagnostics/phone' && method === 'POST') {
        query(url, []);
        return send(response, 200, await native.phone((await json(request)).value));
      }
      if (parts[0] !== 'entries') throw new HttpError(404, 'Route not found');
      if (parts.length === 1) {
        query(url, []);
        if (method === 'GET') return send(response, 200, await store.list());
        if (method === 'POST') {
          const { value } = await json(request);
          keys(value, ['label']);
          return send(response, 201, await store.create(value.label));
        }
      }
      const entryId = id(parts[1]);
      if (parts.length === 2 && method === 'GET') {
        query(url, []);
        return send(response, 200, await store.get(entryId));
      }
      if (parts.length === 4 && parts[2] === 'assets' && method === 'GET') {
        query(url, []);
        const asset = await store.original(entryId, parts[3]);
        return send(response, 200, asset.bytes, { 'content-type': asset.metadata.mimeType,
          'content-length': asset.bytes.length, 'content-disposition': `attachment; filename="${asset.metadata.id}"` });
      }
      if (parts.length === 3 && method === 'POST') {
        const action = parts[2];
        if (action === 'assets') {
          const input = query(url, ['kind', 'capturedAt', 'clockDomain']);
          input.mimeType = request.headers['content-type']?.split(';')[0].trim().toLowerCase();
          if (request.headers['x-original-name'] !== undefined) input.originalName = request.headers['x-original-name'];
          // Metadata and signatures are validated centrally before committing any data.
          requireValue(['audio', 'motion', 'phone-log'].includes(input.kind), 'Invalid asset kind');
          await store.get(entryId);
          const bytes = await body(request, store.maxUpload);
          return send(response, 201, await store.upload(entryId, input, bytes));
        }
        query(url, []);
        if (action === 'events') return send(response, 201, await store.addEvent(entryId, (await json(request)).value));
        if (action === 'bluetooth') {
          const { value, bytes } = await json(request, store.maxUpload);
          return send(response, 201, await store.importRecording(entryId, value, bytes));
        }
        if (action === 'transcriptions') return send(response, 201, await native.transcribe(entryId, (await json(request)).value));
      }
      throw new HttpError(404, 'Route not found');
    } catch (error) {
      request.resume();
      if (!response.headersSent) send(response, error instanceof HttpError ? error.status : 500,
        { error: error instanceof HttpError ? error.message : 'Internal backend error' });
    }
  });
  server.headersTimeout = 10000;
  server.requestTimeout = 20000;
  server.timeout = 200000;
  return server;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const server = await createLabServer();
  server.listen(5190, '127.0.0.1', () => console.log('Multimodal API: http://127.0.0.1:5190/api/multimodal'));
  for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, () => server.close());
}
