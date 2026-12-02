const http = require('http');
const fs   = require('fs');
const path = require('path');
const zlib = require('zlib');
const { pipeline } = require('stream');
const { createDatabase, ValidationError } = require('./db');

const ROOT = __dirname;

function loadDotEnv(envPath) {
  if (!fs.existsSync(envPath)) return;
  const raw = fs.readFileSync(envPath, 'utf8');
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eqIdx = trimmed.indexOf('=');
    if (eqIdx === -1) continue;
    const key = trimmed.slice(0, eqIdx).trim();
    if (!key || Object.prototype.hasOwnProperty.call(process.env, key)) continue;
    let val = trimmed.slice(eqIdx + 1).trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    }
    process.env[key] = val;
  }
}

loadDotEnv(path.join(ROOT, '.env'));

const PORT = Number(process.env.PORT) || 3000;
const HOST = process.env.HOST || (process.env.PORT ? '0.0.0.0' : '127.0.0.1');
const db   = createDatabase(process.env.DATABASE_URL);

const MAX_JSON_BYTES = 16 * 1024;

const MIME = {
  html: 'text/html; charset=utf-8',
  css:  'text/css; charset=utf-8',
  js:   'application/javascript; charset=utf-8',
  jpg:  'image/jpeg',
  jpeg: 'image/jpeg',
  png:  'image/png',
  webp: 'image/webp',
  gif:  'image/gif',
  mp3:  'audio/mpeg',
  mp4:  'video/mp4',
  webm: 'video/webm',
  mov:  'video/quicktime',
  svg:  'image/svg+xml',
  ico:  'image/x-icon',
};

const COMPRESSIBLE_EXT = new Set(['html', 'css', 'js', 'svg']);

function sendJson(res, statusCode, payload, extraHeaders = {}) {
  const body = JSON.stringify(payload);
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'Content-Length': Buffer.byteLength(body),
    ...extraHeaders,
  });
  res.end(body);
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let totalBytes = 0;
    let settled = false;

    req.on('data', (chunk) => {
      if (settled) return;
      totalBytes += chunk.length;
      if (totalBytes > MAX_JSON_BYTES) {
        settled = true;
        req.pause();
        const err = new Error('Request body is too large.');
        err.statusCode = 413;
        reject(err);
        return;
      }
      chunks.push(chunk);
    });

    req.on('end', () => {
      if (settled) return;
      settled = true;
      const raw = Buffer.concat(chunks).toString('utf8').trim();
      if (!raw) {
        resolve({});
        return;
      }
      try {
        const parsed = JSON.parse(raw);
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
          const err = new Error('JSON body must be an object.');
          err.statusCode = 400;
          reject(err);
          return;
        }
        resolve(parsed);
      } catch {
        const err = new Error('Invalid JSON payload.');
        err.statusCode = 400;
        reject(err);
      }
    });

    req.on('error', (err) => {
      if (settled) return;
      settled = true;
      reject(err);
    });
  });
}

async function handleApiRequest(req, res, cleanUrl, searchParams) {
  if (cleanUrl === '/api/health') {
    if (req.method === 'HEAD') {
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }).end();
      return;
    }
    if (req.method !== 'GET') {
      sendJson(res, 405, { error: 'Method not allowed.' }, { Allow: 'GET, HEAD' });
      return;
    }
    if (db && searchParams.get('db') === '1') {
      try {
        await db.ping();
        sendJson(res, 200, { ok: true, storage: 'postgres', database: 'connected' });
      } catch (err) {
        console.error('Database health check failed:', err.message);
        sendJson(res, 503, { ok: false, storage: 'postgres', database: 'error' });
      }
      return;
    }
    sendJson(res, 200, { ok: true, storage: db ? 'postgres' : 'local' });
    return;
  }

  if (cleanUrl === '/api/notes') {
    if (req.method === 'GET') {
      if (!db) {
        sendJson(res, 200, { storage: 'local', notes: [] });
        return;
      }
      try {
        const notes = await db.listNotes();
        sendJson(res, 200, { storage: 'postgres', notes });
      } catch (err) {
        console.error('Failed to load notes from Postgres:', err.message);
        sendJson(res, 500, { error: 'Could not load notes right now. Please try again.' });
      }
      return;
    }

    if (req.method === 'POST') {
      if (!db) {
        sendJson(res, 501, { error: 'Database is not configured on the server.' });
        return;
      }
      try {
        const body = await readJsonBody(req);
        const note = await db.createNote({
          name: body.name,
          message: body.message,
        });
        sendJson(res, 201, { storage: 'postgres', note });
      } catch (err) {
        if (err instanceof ValidationError || err.statusCode === 400 || err.statusCode === 413) {
          sendJson(
            res,
            err.statusCode,
            { error: err.message },
            err.statusCode === 413 ? { Connection: 'close' } : {}
          );
          return;
        }
        console.error('Failed to save note to Postgres:', err.message);
        sendJson(res, 500, { error: 'Could not save this note right now. Please try again.' });
      }
      return;
    }

    sendJson(res, 405, { error: 'Method not allowed.' }, { Allow: 'GET, POST' });
    return;
  }

  sendJson(res, 404, { error: 'API endpoint not found.' });
}

const server = http.createServer((req, res) => {
  // Decode URL components so filenames with spaces like "1st day.jpg" work cleanly
  let reqUrl;
  let cleanUrl;
  try {
    const normalizedUrl = req.url.startsWith('/')
      ? '/' + req.url.slice(1).replace(/^\/+/, '')
      : req.url;
    reqUrl = new URL(normalizedUrl, 'http://localhost');
    cleanUrl = decodeURIComponent(reqUrl.pathname);
  } catch {
    res.writeHead(400).end();
    return;
  }

  if (cleanUrl.startsWith('/api/')) {
    handleApiRequest(req, res, cleanUrl, reqUrl.searchParams).catch((err) => {
      console.error('Unhandled API error:', err);
      if (!res.headersSent) {
        sendJson(res, 500, { error: 'Internal server error.' });
      }
    });
    return;
  }

  const urlPath  = cleanUrl === '/' ? '/index.html' : cleanUrl;
  const filePath = path.resolve(ROOT, '.' + urlPath);
  const relative = path.relative(ROOT, filePath).split(path.sep);
  if (relative.join('/') !== 'index.html' && !['assets', 'css', 'js'].includes(relative[0])) {
    res.writeHead(404).end();
    return;
  }

  fs.stat(filePath, (err, stats) => {
    if (err || !stats.isFile()) {
      res.writeHead(404, { 'Content-Type': 'text/plain' });
      res.end('404 Not Found: ' + cleanUrl);
      return;
    }

    const ext  = path.extname(filePath).slice(1).toLowerCase();
    const type = MIME[ext] || 'application/octet-stream';
    const etag = `W/"${stats.size}-${Math.floor(stats.mtimeMs)}"`;
    const cacheControl = relative[0] === 'assets'
      ? 'public, max-age=604800'
      : (ext === 'html' ? 'no-cache' : 'public, max-age=300, stale-while-revalidate=86400');

    // Support Audio/Video Range Requests for smooth seeking / streaming
    const range = req.headers.range;
    if (range && ['mp3', 'mp4', 'webm', 'mov'].includes(ext)) {
      const parts = /^bytes=(\d*)-(\d*)$/.exec(range);
      if (!parts || (!parts[1] && !parts[2])) {
        res.writeHead(416, { 'Content-Range': `bytes */${stats.size}` }).end();
        return;
      }
      const start = parts[1] ? Number(parts[1]) : Math.max(0, stats.size - Number(parts[2]));
      const end = parts[1] && parts[2] ? Math.min(Number(parts[2]), stats.size - 1) : stats.size - 1;
      if (start > end) {
        res.writeHead(416, { 'Content-Range': `bytes */${stats.size}` }).end();
        return;
      }
      const chunkSize = (end - start) + 1;
      const file = fs.createReadStream(filePath, { start, end });
      res.writeHead(206, {
        'Content-Range': `bytes ${start}-${end}/${stats.size}`,
        'Accept-Ranges': 'bytes',
        'Content-Length': chunkSize,
        'Content-Type': type,
        'Cache-Control': cacheControl,
        ETag: etag,
      });
      pipeline(file, res, () => {});
      return;
    }

    if (req.headers['if-none-match'] === etag) {
      res.writeHead(304, { ETag: etag, 'Cache-Control': cacheControl }).end();
      return;
    }

    const acceptsGzip = COMPRESSIBLE_EXT.has(ext) && /\bgzip\b/i.test(req.headers['accept-encoding'] || '');
    if (acceptsGzip && req.method !== 'HEAD') {
      res.writeHead(200, {
        'Content-Type': type,
        'Content-Encoding': 'gzip',
        Vary: 'Accept-Encoding',
        'Cache-Control': cacheControl,
        ETag: etag,
      });
      pipeline(fs.createReadStream(filePath), zlib.createGzip({ level: 6 }), res, () => {});
      return;
    }

    res.writeHead(200, {
      'Content-Type': type,
      'Content-Length': stats.size,
      'Accept-Ranges': 'bytes',
      'Cache-Control': cacheControl,
      ETag: etag,
    });
    if (req.method === 'HEAD') {
      res.end();
      return;
    }
    pipeline(fs.createReadStream(filePath), res, () => {});
  });

});

server.listen(PORT, HOST, () => {
  const mode = db ? 'Neon Postgres enabled' : 'localStorage fallback (DATABASE_URL not set)';
  console.log(`\n💜 Anniversary site running smoothly at http://${HOST}:${PORT} [${mode}]\n`);
  if (db) {
    db.ensureSchema().catch((err) => {
      console.error('Initial schema check will retry on next request:', err.message);
    });
  }
});

function shutdown(signal) {
  console.log(`\nReceived ${signal}, shutting down gracefully...`);
  server.close(async () => {
    if (db) {
      await db.close().catch(() => {});
    }
    process.exit(0);
  });
  server.closeIdleConnections?.();
}

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
