// MSIX tile images derived from the shipped app icon (public/icon-512.png, also the NSIS icon).
// Pure Node: decode the 8-bit PNG, area-average resample, and write PNGs with the Up filter and a
// small pure-JavaScript deflate (fixed Huffman codes, greedy matching) so every build host produces
// byte-identical files. Node's zlib is not used for writing because its output can change between
// zlib builds. The Store's app certification kit rejects images of 204800 bytes or more, which the
// earlier stored (uncompressed) blocks exceeded at 310x310.
const { inflateSync } = require('node:zlib');

// Scale-100 images without resource qualifiers, so the package needs no resources.pri.
const TILES = [
  { file: 'StoreLogo.png', width: 50, height: 50 },
  { file: 'Square44x44Logo.png', width: 44, height: 44 },
  { file: 'Square71x71Logo.png', width: 71, height: 71 },
  { file: 'Square150x150Logo.png', width: 150, height: 150 },
  { file: 'Wide310x150Logo.png', width: 310, height: 150 },
  { file: 'Square310x310Logo.png', width: 310, height: 310 },
];

const signature = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

const crcTable = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});

function crc32(buffer) {
  let crc = 0xffffffff;
  for (const byte of buffer) crc = crcTable[(crc ^ byte) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

function decodePng(data) {
  if (!Buffer.isBuffer(data) || data.length < 8 || !data.subarray(0, 8).equals(signature)) {
    throw new Error('Not a PNG file.');
  }
  let offset = 8;
  let header;
  const idat = [];
  while (offset + 12 <= data.length) {
    const length = data.readUInt32BE(offset);
    const type = data.toString('latin1', offset + 4, offset + 8);
    const body = data.subarray(offset + 8, offset + 8 + length);
    if (body.length !== length || offset + 12 + length > data.length) throw new Error('Truncated PNG chunk.');
    if (crc32(data.subarray(offset + 4, offset + 8 + length)) !== data.readUInt32BE(offset + 8 + length)) {
      throw new Error(`PNG ${type} chunk has a bad CRC.`);
    }
    if (type === 'IHDR') header = body;
    else if (type === 'IDAT') idat.push(body);
    else if (type === 'IEND') break;
    offset += 12 + length;
  }
  if (!header || !idat.length) throw new Error('PNG is missing IHDR or IDAT.');
  const width = header.readUInt32BE(0);
  const height = header.readUInt32BE(4);
  const [depth, colorType, compression, filter, interlace] = header.subarray(8, 13);
  const channels = { 2: 3, 6: 4 }[colorType];
  if (depth !== 8 || !channels || compression || filter || interlace || !width || !height) {
    throw new Error('Only non-interlaced 8-bit RGB or RGBA PNG icons are supported.');
  }
  const raw = inflateSync(Buffer.concat(idat));
  const stride = width * channels;
  if (raw.length !== height * (stride + 1)) throw new Error('PNG image data has the wrong size.');
  const pixels = Buffer.alloc(height * stride);
  for (let y = 0; y < height; y++) {
    const type = raw[y * (stride + 1)];
    const line = raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1));
    const out = pixels.subarray(y * stride, (y + 1) * stride);
    const prior = y ? pixels.subarray((y - 1) * stride, y * stride) : null;
    for (let x = 0; x < stride; x++) {
      const left = x >= channels ? out[x - channels] : 0;
      const up = prior ? prior[x] : 0;
      const upLeft = prior && x >= channels ? prior[x - channels] : 0;
      let predictor;
      if (type === 0) predictor = 0;
      else if (type === 1) predictor = left;
      else if (type === 2) predictor = up;
      else if (type === 3) predictor = (left + up) >> 1;
      else if (type === 4) {
        const estimate = left + up - upLeft;
        const a = Math.abs(estimate - left);
        const b = Math.abs(estimate - up);
        const c = Math.abs(estimate - upLeft);
        predictor = a <= b && a <= c ? left : b <= c ? up : upLeft;
      } else {
        throw new Error(`Unknown PNG filter ${type}.`);
      }
      out[x] = (line[x] + predictor) & 0xff;
    }
  }
  return { width, height, channels, pixels };
}

function chunk(type, body) {
  const out = Buffer.alloc(12 + body.length);
  out.writeUInt32BE(body.length, 0);
  out.write(type, 4, 'latin1');
  body.copy(out, 8);
  out.writeUInt32BE(crc32(out.subarray(4, 8 + body.length)), 8 + body.length);
  return out;
}

function bitWriter() {
  const bytes = [];
  let current = 0;
  let count = 0;
  const put = (bit) => {
    current |= bit << count;
    if (++count === 8) {
      bytes.push(current);
      current = 0;
      count = 0;
    }
  };
  return {
    // Extra bits and header fields go least significant bit first.
    bits(value, length) { for (let i = 0; i < length; i++) put((value >> i) & 1); },
    // Huffman codes go most significant bit first.
    code(value, length) { for (let i = length - 1; i >= 0; i--) put((value >> i) & 1); },
    finish() { return Buffer.from(count ? [...bytes, current] : bytes); },
  };
}

const LENGTH_BASE = [3, 4, 5, 6, 7, 8, 9, 10, 11, 13, 15, 17, 19, 23, 27, 31, 35, 43, 51, 59, 67, 83, 99, 115, 131,
  163, 195, 227, 258];
const LENGTH_EXTRA = [0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 2, 2, 2, 2, 3, 3, 3, 3, 4, 4, 4, 4, 5, 5, 5, 5, 0];
const DISTANCE_BASE = [1, 2, 3, 4, 5, 7, 9, 13, 17, 25, 33, 49, 65, 97, 129, 193, 257, 385, 513, 769, 1025, 1537,
  2049, 3073, 4097, 6145, 8193, 12289, 16385, 24577];
const DISTANCE_EXTRA = [0, 0, 0, 0, 1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6, 6, 7, 7, 8, 8, 9, 9, 10, 10, 11, 11, 12, 12, 13, 13];

// The fixed literal/length code from RFC 1951 section 3.2.6.
function writeSymbol(writer, symbol) {
  if (symbol < 144) writer.code(0x30 + symbol, 8);
  else if (symbol < 256) writer.code(0x190 + symbol - 144, 9);
  else if (symbol < 280) writer.code(symbol - 256, 7);
  else writer.code(0xc0 + symbol - 280, 8);
}

// One final fixed-Huffman block with greedy LZ77 matches (32 KiB window, 64-candidate chains).
function deflateZlib(data) {
  const writer = bitWriter();
  writer.bits(0x78, 8);
  writer.bits(0x01, 8);
  writer.bits(1, 1);
  writer.bits(1, 2);
  const head = new Int32Array(1 << 15).fill(-1);
  const previous = new Int32Array(data.length).fill(-1);
  const hash = (at) => ((data[at] << 10) ^ (data[at + 1] << 5) ^ data[at + 2]) & 0x7fff;
  const insert = (at) => {
    if (at + 2 >= data.length) return;
    const key = hash(at);
    previous[at] = head[key];
    head[key] = at;
  };
  let at = 0;
  while (at < data.length) {
    let bestLength = 0;
    let bestDistance = 0;
    if (at + 2 < data.length) {
      let candidate = head[hash(at)];
      for (let chain = 64; candidate >= 0 && at - candidate <= 32768 && chain > 0; chain--) {
        let length = 0;
        while (length < 258 && at + length < data.length && data[candidate + length] === data[at + length]) length++;
        if (length > bestLength) {
          bestLength = length;
          bestDistance = at - candidate;
          if (length === 258) break;
        }
        candidate = previous[candidate];
      }
    }
    if (bestLength >= 3) {
      let lengthCode = 0;
      while (lengthCode < 28 && LENGTH_BASE[lengthCode + 1] <= bestLength) lengthCode++;
      writeSymbol(writer, 257 + lengthCode);
      writer.bits(bestLength - LENGTH_BASE[lengthCode], LENGTH_EXTRA[lengthCode]);
      let distanceCode = 0;
      while (distanceCode < 29 && DISTANCE_BASE[distanceCode + 1] <= bestDistance) distanceCode++;
      writer.code(distanceCode, 5);
      writer.bits(bestDistance - DISTANCE_BASE[distanceCode], DISTANCE_EXTRA[distanceCode]);
      for (let k = 0; k < bestLength; k++) insert(at + k);
      at += bestLength;
    } else {
      writeSymbol(writer, data[at]);
      insert(at);
      at++;
    }
  }
  writeSymbol(writer, 256);
  let a = 1;
  let b = 0;
  for (const byte of data) {
    a = (a + byte) % 65521;
    b = (b + a) % 65521;
  }
  const adler = Buffer.alloc(4);
  adler.writeUInt32BE(((b << 16) | a) >>> 0);
  return Buffer.concat([writer.finish(), adler]);
}

function encodePng({ width, height, channels, pixels }) {
  const stride = width * channels;
  const raw = Buffer.alloc(height * (stride + 1));
  // Filter type 2 (Up) on every row: the icon's smooth gradients become runs the matcher finds.
  for (let y = 0; y < height; y++) {
    const row = y * (stride + 1);
    raw[row] = 2;
    for (let x = 0; x < stride; x++) {
      const up = y ? pixels[(y - 1) * stride + x] : 0;
      raw[row + 1 + x] = (pixels[y * stride + x] - up) & 0xff;
    }
  }
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header[8] = 8;
  header[9] = channels === 4 ? 6 : 2;
  return Buffer.concat([
    signature,
    chunk('IHDR', header),
    chunk('sRGB', Buffer.from([0])),
    chunk('IDAT', deflateZlib(raw)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

// Area-average resampling: each output pixel averages the source area it covers. Integer
// arithmetic on fixed weights keeps the result identical on every host.
function resize(image, width, height) {
  const { channels } = image;
  const weights = (source, target) => Array.from({ length: target }, (_, index) => {
    const start = (index * source) / target;
    const end = ((index + 1) * source) / target;
    const taps = [];
    for (let s = Math.floor(start); s < Math.ceil(end); s++) {
      const weight = Math.min(end, s + 1) - Math.max(start, s);
      if (weight > 0) taps.push([s, Math.round(weight * 4096)]);
    }
    return taps;
  });
  const columns = weights(image.width, width);
  const rows = weights(image.height, height);
  const horizontal = new Uint32Array(image.height * width * channels);
  for (let y = 0; y < image.height; y++) {
    for (let x = 0; x < width; x++) {
      const total = columns[x].reduce((sum, [, weight]) => sum + weight, 0);
      for (let c = 0; c < channels; c++) {
        let sum = 0;
        for (const [s, weight] of columns[x]) sum += image.pixels[(y * image.width + s) * channels + c] * weight;
        horizontal[(y * width + x) * channels + c] = Math.round((sum * 256) / total);
      }
    }
  }
  const pixels = Buffer.alloc(height * width * channels);
  for (let y = 0; y < height; y++) {
    const total = rows[y].reduce((sum, [, weight]) => sum + weight, 0);
    for (let x = 0; x < width; x++) {
      for (let c = 0; c < channels; c++) {
        let sum = 0;
        for (const [s, weight] of rows[y]) sum += horizontal[(s * width + x) * channels + c] * weight;
        pixels[(y * width + x) * channels + c] = Math.min(255, Math.round(sum / total / 256));
      }
    }
  }
  return { width, height, channels, pixels };
}

// Center the square icon and extend each row's edge colors so the gradient continues sideways.
function widen(square, width) {
  const { height, channels } = square;
  const left = (width - square.width) >> 1;
  const pixels = Buffer.alloc(width * height * channels);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const sx = Math.min(square.width - 1, Math.max(0, x - left));
      square.pixels.copy(pixels, (y * width + x) * channels, (y * square.width + sx) * channels,
        (y * square.width + sx + 1) * channels);
    }
  }
  return { width, height, channels, pixels };
}

function renderTiles(icon) {
  const source = decodePng(icon);
  if (source.width !== source.height || source.width < 310) throw new Error('The tile icon must be square and at least 310 px.');
  return TILES.map((tile) => {
    const square = resize(source, Math.min(tile.width, tile.height), Math.min(tile.width, tile.height));
    const image = tile.width === tile.height ? square : widen(square, tile.width);
    return { file: tile.file, data: encodePng(image) };
  });
}

module.exports = { TILES, MAX_TILE_BYTES: 204800, decodePng, deflateZlib, encodePng, renderTiles };
