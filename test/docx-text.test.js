import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { docxToText, xmlToText } from '../src/lib/docx-text.js';

const encoder = new TextEncoder();

async function deflate(bytes) {
  const stream = new Blob([bytes]).stream().pipeThrough(new CompressionStream('deflate-raw'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

// A minimal ZIP writer, so the test owns the bytes it feeds the parser.
async function zip(files) {
  const chunks = [];
  const central = [];
  let offset = 0;
  for (const file of files) {
    const name = encoder.encode(file.name);
    const raw = encoder.encode(file.text);
    const data = file.store ? raw : await deflate(raw);
    const method = file.store ? 0 : 8;
    const local = new DataView(new ArrayBuffer(30));
    local.setUint32(0, 0x04034b50, true);
    local.setUint16(8, method, true);
    local.setUint32(18, data.length, true);
    local.setUint32(22, raw.length, true);
    local.setUint16(26, name.length, true);
    chunks.push(new Uint8Array(local.buffer), name, data);
    const entry = new DataView(new ArrayBuffer(46));
    entry.setUint32(0, 0x02014b50, true);
    entry.setUint16(10, method, true);
    entry.setUint32(20, data.length, true);
    entry.setUint32(24, raw.length, true);
    entry.setUint16(28, name.length, true);
    entry.setUint32(42, offset, true);
    central.push(new Uint8Array(entry.buffer), name);
    offset += 30 + name.length + data.length;
  }
  const centralSize = central.reduce((total, part) => total + part.length, 0);
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true);
  end.setUint16(8, files.length, true);
  end.setUint16(10, files.length, true);
  end.setUint32(12, centralSize, true);
  end.setUint32(16, offset, true);
  const all = [...chunks, ...central, new Uint8Array(end.buffer)];
  const out = new Uint8Array(all.reduce((total, part) => total + part.length, 0));
  let at = 0;
  for (const part of all) { out.set(part, at); at += part.length; }
  return out.buffer;
}

const documentXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>
<w:p><w:r><w:t>Shobhit Gupta</w:t></w:r></w:p>
<w:p><w:r><w:t>Software Engineer</w:t></w:r></w:p>
<w:p><w:r><w:t>Experience</w:t></w:r></w:p>
<w:p><w:r><w:t>Built a billing service</w:t><w:tab/><w:t>cut latency 40%</w:t></w:r></w:p>
<w:p><w:r><w:t>R&amp;D and C++ work</w:t></w:r></w:p>
</w:body></w:document>`;

describe('reading text out of a .docx', () => {
  it('inflates the document part and turns paragraphs into lines', async () => {
    const buffer = await zip([{ name: 'word/document.xml', text: documentXml }, { name: '[Content_Types].xml', text: '<Types/>' }]);
    const text = await docxToText(buffer);
    assert.equal(text.split('\n')[0], 'Shobhit Gupta');
    assert.match(text, /Built a billing service\tcut latency 40%/);
    assert.match(text, /R&D and C\+\+ work/, 'entities are decoded');
    assert.equal(text.split('\n').length, 5);
  });
  it('reads a stored (uncompressed) entry too', async () => {
    const buffer = await zip([{ name: 'word/document.xml', text: documentXml, store: true }]);
    assert.match(await docxToText(buffer), /Shobhit Gupta/);
  });
  it('says what is wrong instead of returning junk', async () => {
    await assert.rejects(() => docxToText(new Uint8Array([1, 2, 3, 4, 5]).buffer), /does not look like a \.docx/);
    const noDocument = await zip([{ name: 'word/styles.xml', text: '<styles/>' }]);
    await assert.rejects(() => docxToText(noDocument), /no readable document text/);
    const thin = await zip([{ name: 'word/document.xml', text: '<w:document><w:body><w:p><w:r><w:t>hi</w:t></w:r></w:p></w:body></w:document>' }]);
    await assert.rejects(() => docxToText(thin), /almost no text/);
  });
});

describe('xml to text', () => {
  it('handles breaks, tabs, entities and nested runs', () => {
    assert.equal(xmlToText('<w:p><w:r><w:t>One</w:t></w:r></w:p><w:p><w:r><w:t>Two</w:t><w:br/><w:t>Three</w:t></w:r></w:p>'), 'One\nTwo\nThree');
    assert.equal(xmlToText('<w:t>a &lt; b &amp;&amp; c &#8212; d &#x2014; e</w:t>'), 'a < b && c — d — e');
    assert.equal(xmlToText('<w:t>  trailing spaces   </w:t>'), 'trailing spaces');
    assert.equal(xmlToText(''), '');
  });
});
