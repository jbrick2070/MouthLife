const { createReadStream } = require('node:fs');
const { realpath, stat } = require('node:fs/promises');
const path = require('node:path');
const { Readable } = require('node:stream');

const scheme = 'app:';
const host = 'mouthlife';
const startURL = 'app://mouthlife/index.html';
const mimeTypes = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json',
  '.webmanifest': 'application/manifest+json',
  '.jpg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.m4a': 'audio/mp4',
  '.ico': 'image/x-icon',
};
const csp = [
  "default-src 'none'",
  "script-src 'self'",
  // The pinned game uses this exact handler to keep clicks inside a modal from dismissing it.
  "script-src-attr 'unsafe-hashes' 'sha256-jHF5hTIlMDyGZRAsNK0HO/WFYrwPvI2I1q0o1xKKB6I='",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "media-src 'self' blob:",
  "connect-src 'self'",
  "font-src 'self'",
  "manifest-src 'self'",
  "base-uri 'none'",
  "frame-ancestors 'none'",
  "form-action 'none'",
].join('; ');

function localAddress(value) {
  try {
    const address = new URL(value);
    if (address.protocol === scheme && address.host === host && !address.username && !address.password) {
      return address;
    }
  } catch {}
  return null;
}

function relativeAsset(address) {
  try {
    if (/%(?:2f|5c)/i.test(address.pathname)) return null;
    const raw = decodeURIComponent(address.pathname).slice(1);
    if (!raw) return 'index.html';
    const parts = raw.split('/');
    if (parts.some((part) => (
      !part || part === '.' || part === '..' || /[^a-zA-Z0-9_. -]/.test(part) ||
      part.endsWith('.') || part.endsWith(' ') || /^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(part)
    ))) return null;
    return path.join(...parts);
  } catch {
    return null;
  }
}

function byteRange(header, size) {
  if (!header) return undefined;
  const match = /^bytes=(\d*)-(\d*)$/.exec(header);
  if (!match || (!match[1] && !match[2]) || size === 0) return null;
  const first = match[1] ? Number(match[1]) : null;
  const last = match[2] ? Number(match[2]) : null;
  if ((first !== null && !Number.isSafeInteger(first)) || (last !== null && !Number.isSafeInteger(last))) return null;
  if (first === null) return last ? { start: Math.max(size - last, 0), end: size - 1 } : null;
  if (first >= size || (last !== null && last < first)) return null;
  return { start: first, end: Math.min(last ?? size - 1, size - 1) };
}

async function serveAsset(request, root) {
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    return new Response(null, { status: 405, headers: { Allow: 'GET, HEAD' } });
  }
  const address = localAddress(request.url);
  const relative = address && relativeAsset(address);
  if (!relative || relative.toLowerCase() === 'sw.js') return new Response(null, { status: 404 });

  let file;
  let size;
  try {
    file = await realpath(path.join(root, relative));
    const contained = path.relative(root, file);
    if (!contained || contained === '..' || contained.startsWith('..' + path.sep) || path.isAbsolute(contained)) {
      return new Response(null, { status: 404 });
    }
    const info = await stat(file);
    if (!info.isFile()) return new Response(null, { status: 404 });
    size = info.size;
  } catch (error) {
    if (error.code === 'ENOENT' || error.code === 'ENOTDIR') return new Response(null, { status: 404 });
    throw error;
  }

  const headers = {
    'Content-Type': mimeTypes[path.extname(file).toLowerCase()] ?? 'application/octet-stream',
    'Accept-Ranges': 'bytes',
    'Cache-Control': 'no-store',
    'Content-Security-Policy': csp,
    'X-Content-Type-Options': 'nosniff',
  };
  const range = byteRange(request.headers.get('range'), size);
  if (range === null) {
    headers['Content-Range'] = `bytes */${size}`;
    return new Response(null, { status: 416, headers });
  }
  if (range) {
    headers['Content-Range'] = `bytes ${range.start}-${range.end}/${size}`;
    headers['Content-Length'] = String(range.end - range.start + 1);
  } else {
    headers['Content-Length'] = String(size);
  }
  const body = request.method === 'HEAD' ? null : Readable.toWeb(createReadStream(file, range));
  return new Response(body, { status: range ? 206 : 200, headers });
}

module.exports = { byteRange, localAddress, serveAsset, startURL };
