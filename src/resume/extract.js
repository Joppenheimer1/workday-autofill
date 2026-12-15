// File → plain text, entirely in the browser. PDF via vendored pdf.js,
// DOCX via a small ZIP reader + the browser's DecompressionStream. No network.
import * as pdfjs from "../../vendor/pdfjs/pdf.min.mjs";

pdfjs.GlobalWorkerOptions.workerSrc = chrome.runtime.getURL("vendor/pdfjs/pdf.worker.min.mjs");

export async function extractText(file) {
  const buf = new Uint8Array(await file.arrayBuffer());
  const name = file.name.toLowerCase();
  if (name.endsWith(".pdf") || file.type === "application/pdf") return pdfText(buf);
  if (name.endsWith(".docx")) return docxText(buf);
  throw new Error("Only PDF and DOCX résumés are supported.");
}

// Rebuild lines from positioned text items; a wide horizontal gap becomes a
// tab so "Title ........ Jan 2020 – Present" keeps its two columns apart.
async function pdfText(buf) {
  const doc = await pdfjs.getDocument({ data: buf, isEvalSupported: false, useSystemFonts: true }).promise;
  const out = [];
  for (let n = 1; n <= doc.numPages; n++) {
    const page = await doc.getPage(n);
    const { items } = await page.getTextContent();
    const rows = [];
    for (const it of items) {
      if (!it.str.trim()) continue;
      const y = it.transform[5], x = it.transform[4], h = Math.abs(it.transform[3]) || 10;
      let row = rows.find((r) => Math.abs(r.y - y) < h * 0.5);
      if (!row) rows.push((row = { y, items: [] }));
      row.items.push({ x, w: it.width, s: it.str, h });
    }
    rows.sort((a, b) => b.y - a.y);
    for (const r of rows) {
      r.items.sort((a, b) => a.x - b.x);
      let line = "", end = null;
      for (const it of r.items) {
        if (end !== null) {
          const gap = it.x - end;
          if (gap > it.h * 1.5) line += "\t";
          else if (gap > it.h * 0.15 && !line.endsWith(" ") && !it.s.startsWith(" ")) line += " ";
        }
        line += it.s;
        end = it.x + it.w;
      }
      out.push(line.trim());
    }
  }
  return out.join("\n");
}

async function docxText(buf) {
  const xml = await unzipEntry(buf, "word/document.xml");
  if (!xml) throw new Error("This DOCX has no word/document.xml.");
  const doc = new DOMParser().parseFromString(xml, "application/xml");
  const W = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
  const lines = [];
  for (const p of doc.getElementsByTagNameNS(W, "p")) {
    let s = "";
    for (const n of p.getElementsByTagNameNS("*", "*")) {
      if (n.namespaceURI !== W) continue;
      if (n.localName === "t") s += n.textContent;
      else if (n.localName === "tab") s += "\t";
      else if (n.localName === "br" || n.localName === "cr") s += "\n";
    }
    // Word list items carry no bullet character in the text; mark them.
    if (p.getElementsByTagNameNS(W, "numPr").length && s.trim()) s = "• " + s;
    lines.push(s);
  }
  return lines.join("\n");
}

async function unzipEntry(buf, wanted) {
  const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65557); i--) if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
  if (eocd < 0) throw new Error("Not a valid DOCX (zip) file.");
  const count = dv.getUint16(eocd + 10, true);
  let p = dv.getUint32(eocd + 16, true);
  const dec = new TextDecoder();
  for (let i = 0; i < count; i++) {
    const method = dv.getUint16(p + 10, true), csize = dv.getUint32(p + 20, true);
    const nlen = dv.getUint16(p + 28, true), xlen = dv.getUint16(p + 30, true), clen = dv.getUint16(p + 32, true);
    const local = dv.getUint32(p + 42, true);
    const name = dec.decode(buf.subarray(p + 46, p + 46 + nlen));
    if (name === wanted) {
      const start = local + 30 + dv.getUint16(local + 26, true) + dv.getUint16(local + 28, true);
      const data = buf.subarray(start, start + csize);
      if (method === 0) return dec.decode(data);
      if (method !== 8) throw new Error("Unsupported DOCX compression.");
      const stream = new Blob([data]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
      return dec.decode(await new Response(stream).arrayBuffer());
    }
    p += 46 + nlen + xlen + clen;
  }
  return null;
}
