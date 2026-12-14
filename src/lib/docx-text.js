// Pulls the text out of a .docx in the browser. A .docx is a ZIP holding word/document.xml,
// so this reads the ZIP directory itself and inflates that one entry with the browser's
// built-in DecompressionStream. No dependency, nothing leaves the page.

const EOCD = 0x06054b50;      // end of central directory
const CENTRAL = 0x02014b50;   // central directory file header
const LOCAL = 0x04034b50;     // local file header

const u16 = (view, at) => view.getUint16(at, true);
const u32 = (view, at) => view.getUint32(at, true);

function findEndOfCentralDirectory(view) {
  // The record is 22 bytes plus a comment of up to 64 KB; scan back from the end.
  const limit = Math.max(0, view.byteLength - 22 - 0xffff);
  for (let at = view.byteLength - 22; at >= limit; at -= 1) {
    if (u32(view, at) === EOCD) return at;
  }
  return -1;
}

function readEntries(view) {
  const eocd = findEndOfCentralDirectory(view);
  if (eocd < 0) throw new Error('This does not look like a .docx file.');
  const count = u16(view, eocd + 10);
  let at = u32(view, eocd + 16);
  const entries = new Map();
  for (let i = 0; i < count; i += 1) {
    if (at + 46 > view.byteLength || u32(view, at) !== CENTRAL) break;
    const method = u16(view, at + 10);
    const compressedSize = u32(view, at + 20);
    const nameLength = u16(view, at + 28);
    const extraLength = u16(view, at + 30);
    const commentLength = u16(view, at + 32);
    const localOffset = u32(view, at + 42);
    const name = new TextDecoder().decode(new Uint8Array(view.buffer, view.byteOffset + at + 46, nameLength));
    entries.set(name, { method, compressedSize, localOffset });
    at += 46 + nameLength + extraLength + commentLength;
  }
  return entries;
}

async function inflate(bytes, method) {
  if (method === 0) return bytes;
  if (method !== 8) throw new Error('This .docx uses a compression method this page cannot read. Save it again from Word or Google Docs.');
  if (typeof DecompressionStream !== 'function') throw new Error('This browser cannot open .docx files. Export a PDF instead.');
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

function entryBytes(view, entry) {
  const at = entry.localOffset;
  if (u32(view, at) !== LOCAL) throw new Error('This .docx is damaged.');
  const nameLength = u16(view, at + 26);
  const extraLength = u16(view, at + 28);
  const start = at + 30 + nameLength + extraLength;
  return new Uint8Array(view.buffer, view.byteOffset + start, entry.compressedSize);
}

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };

export function xmlToText(xml) {
  return xml
    .replace(/<w:tab\/>/g, '\t')
    .replace(/<w:br\s*\/>/g, '\n')
    .replace(/<\/w:p>/g, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&(#\d+|#x[0-9a-f]+|[a-z]+);/gi, (whole, code) => {
      if (code[0] === '#') {
        const point = code[1].toLowerCase() === 'x' ? parseInt(code.slice(2), 16) : parseInt(code.slice(1), 10);
        return Number.isFinite(point) ? String.fromCodePoint(point) : whole;
      }
      return ENTITIES[code.toLowerCase()] ?? whole;
    })
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n[ \t]*\n+/g, '\n')
    .trim();
}

export async function docxToText(buffer) {
  const view = new DataView(buffer instanceof ArrayBuffer ? buffer : buffer.buffer);
  const entries = readEntries(view);
  const entry = entries.get('word/document.xml');
  if (!entry) throw new Error('This .docx has no readable document text.');
  const xml = new TextDecoder().decode(await inflate(entryBytes(view, entry), entry.method));
  const text = xmlToText(xml);
  if (text.length < 20) throw new Error('That .docx had almost no text in it.');
  return text;
}
