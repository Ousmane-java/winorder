/**
 * Le contrat au format Word (.docx), sans dépendance : un .docx est une archive ZIP de fichiers XML.
 * Même contenu que la version écran / PDF : les deux lisent le document enregistré avec le contrat.
 */
import type { Block, ContractDocument } from './template';

const xml = (s: string) =>
  s
    // caractères interdits en XML
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

type RunStyle = { bold?: boolean; size?: number; color?: string };
const run = (text: string, s: RunStyle = {}) =>
  `<w:r><w:rPr>${s.bold ? '<w:b/>' : ''}${s.color ? `<w:color w:val="${s.color}"/>` : ''}${s.size ? `<w:sz w:val="${s.size * 2}"/>` : ''}</w:rPr><w:t xml:space="preserve">${xml(text)}</w:t></w:r>`;

type ParaStyle = RunStyle & { style?: string; align?: 'center' | 'both' | 'left'; after?: number; before?: number; keepNext?: boolean; bullet?: boolean };
const para = (text: string, o: ParaStyle = {}) =>
  `<w:p><w:pPr>${o.style ? `<w:pStyle w:val="${o.style}"/>` : ''}${o.keepNext ? '<w:keepNext/>' : ''}${o.bullet ? '<w:numPr><w:ilvl w:val="0"/><w:numId w:val="1"/></w:numPr>' : ''}${
    o.after !== undefined || o.before !== undefined ? `<w:spacing${o.before !== undefined ? ` w:before="${o.before}"` : ''}${o.after !== undefined ? ` w:after="${o.after}"` : ''}/>` : ''
  }${o.align ? `<w:jc w:val="${o.align}"/>` : ''}</w:pPr>${run(text, o)}</w:p>`;

const WIDTH = 9638; // largeur utile d'une page A4 avec 2 cm de marges, en vingtièmes de point

function table(rows: string[][], widths: number[], opts: { borders?: boolean; shadeFirst?: boolean } = {}): string {
  const borders = opts.borders === false ? 'nil' : 'single';
  const side = (name: string) => `<w:${name} w:val="${borders}" w:sz="4" w:color="D6D9E0"/>`;
  return `<w:tbl><w:tblPr><w:tblW w:w="${WIDTH}" w:type="dxa"/><w:tblBorders>${['top', 'left', 'bottom', 'right', 'insideH', 'insideV'].map(side).join('')}</w:tblBorders><w:tblLayout w:type="fixed"/><w:tblCellMar><w:top w:w="80" w:type="dxa"/><w:left w:w="120" w:type="dxa"/><w:bottom w:w="80" w:type="dxa"/><w:right w:w="120" w:type="dxa"/></w:tblCellMar></w:tblPr><w:tblGrid>${widths.map((w) => `<w:gridCol w:w="${w}"/>`).join('')}</w:tblGrid>${rows
    .map(
      (cells) =>
        `<w:tr><w:trPr><w:cantSplit/></w:trPr>${cells
          .map((c, i) => `<w:tc><w:tcPr><w:tcW w:w="${widths[i]}" w:type="dxa"/>${opts.shadeFirst && i === 0 ? '<w:shd w:val="clear" w:color="auto" w:fill="F3F4F7"/>' : ''}</w:tcPr>${c}</w:tc>`)
          .join('')}</w:tr>`,
    )
    .join('')}</w:tbl>`;
}

const summaryTable = (rows: [string, string][]) =>
  table(rows.map(([k, v]) => [para(k, { bold: true, after: 0, size: 10 }), para(v, { after: 0, size: 10 })]), [3600, WIDTH - 3600], { shadeFirst: true });

function block(b: Block): string {
  if ('p' in b) return para(b.p, { align: 'both' });
  if ('list' in b) return b.list.map((item) => para(item, { bullet: true, align: 'both', after: 40 })).join('');
  return summaryTable(b.table) + para('', { after: 0 });
}

function body(doc: ContractDocument, number: string): string {
  const half = WIDTH / 2;
  return [
    para(`Contrat n° ${number}`, { align: 'center', color: '6B7280', size: 10, after: 40 }),
    para(doc.title, { style: 'Title' }),
    para(doc.subtitle, { align: 'center', color: '6B7280', after: 320 }),
    para('Entre les soussignés', { style: 'Heading1' }),
    table(
      [doc.parties.map((party) => [para(party.label.toUpperCase(), { bold: true, size: 9, color: '2F4A8A', after: 60 }), ...party.lines.map((l) => para(l, { size: 10, after: 30 })), para(party.alias, { size: 9, color: '6B7280', before: 80, after: 0 })].join(''))],
      [half, half],
    ),
    para('Conditions particulières', { style: 'Heading1' }),
    summaryTable(doc.summary),
    para(doc.preamble, { align: 'both', before: 240 }),
    ...doc.articles.map((a, i) => para(`Article ${i + 1}. ${a.title}`, { style: 'Heading1' }) + a.blocks.map(block).join('')),
    para(`Fait en deux exemplaires, à ${doc.signatureCity || '……………………'}, le ……………………`, { before: 360, keepNext: true }),
    table(
      [
        doc.signatures.map((s) =>
          [
            para(s.label, { bold: true, after: 40 }),
            para(`${s.name}${s.role ? `, ${s.role}` : ''}`, { size: 10, after: 40 }),
            para('Signature précédée de la mention « Lu et approuvé », et cachet', { size: 8, color: '6B7280', after: 1400 }),
          ].join(''),
        ),
      ],
      [half, half],
    ),
    para('', { after: 0 }),
  ].join('');
}

const NS = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"';
const HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';

const heading = (id: string, name: string, rpr: string, ppr: string) =>
  `<w:style w:type="paragraph" w:styleId="${id}"><w:name w:val="${name}"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/><w:pPr>${ppr}</w:pPr><w:rPr>${rpr}</w:rPr></w:style>`;

function files(doc: ContractDocument, number: string): [string, string][] {
  const field = (code: string) => `<w:fldSimple w:instr=" ${code} "><w:r><w:t>1</w:t></w:r></w:fldSimple>`;
  return [
    [
      '[Content_Types].xml',
      `${HEAD}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/><Override PartName="/word/numbering.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.numbering+xml"/><Override PartName="/word/footer1.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.footer+xml"/></Types>`,
    ],
    ['_rels/.rels', `${HEAD}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>`],
    [
      'word/_rels/document.xml.rels',
      `${HEAD}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/numbering" Target="numbering.xml"/><Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/footer" Target="footer1.xml"/></Relationships>`,
    ],
    [
      'word/styles.xml',
      `${HEAD}<w:styles ${NS}><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri" w:cs="Calibri"/><w:sz w:val="21"/><w:lang w:val="fr-FR"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="120" w:line="264" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style>${heading('Title', 'Title', '<w:b/><w:color w:val="1F2A44"/><w:sz w:val="36"/>', '<w:spacing w:after="40"/><w:jc w:val="center"/>')}${heading('Heading1', 'heading 1', '<w:b/><w:color w:val="2F4A8A"/><w:sz w:val="23"/>', '<w:keepNext/><w:spacing w:before="280" w:after="120"/><w:outlineLvl w:val="0"/>')}</w:styles>`,
    ],
    [
      'word/numbering.xml',
      `${HEAD}<w:numbering ${NS}><w:abstractNum w:abstractNumId="0"><w:lvl w:ilvl="0"><w:start w:val="1"/><w:numFmt w:val="bullet"/><w:lvlText w:val="•"/><w:pPr><w:ind w:left="567" w:hanging="283"/></w:pPr></w:lvl></w:abstractNum><w:num w:numId="1"><w:abstractNumId w:val="0"/></w:num></w:numbering>`,
    ],
    [
      'word/footer1.xml',
      `${HEAD}<w:ftr ${NS}><w:p><w:pPr><w:jc w:val="center"/><w:rPr><w:color w:val="6B7280"/><w:sz w:val="16"/></w:rPr></w:pPr>${run(`Contrat ${number} · Paraphes : ……… / ……… · Page `, { size: 8, color: '6B7280' })}${field('PAGE')}${run(' / ', { size: 8, color: '6B7280' })}${field('NUMPAGES')}</w:p></w:ftr>`,
    ],
    [
      'word/document.xml',
      `${HEAD}<w:document ${NS}><w:body>${body(doc, number)}<w:sectPr><w:footerReference w:type="default" r:id="rId3"/><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1134" w:right="1134" w:bottom="1134" w:left="1134" w:header="567" w:footer="567" w:gutter="0"/></w:sectPr></w:body></w:document>`,
    ],
  ];
}

/* ------------------------------------------------------------------ archive ZIP (fichiers stockés sans compression) */

const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff;
  for (const b of bytes) c = CRC_TABLE[(c ^ b) & 0xff]! ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

export function zip(entries: [string, string][]): Uint8Array<ArrayBuffer> {
  const enc = new TextEncoder();
  const parts: Uint8Array[] = [];
  const central: Uint8Array[] = [];
  let offset = 0;
  const header = (size: number, write: (v: DataView) => void) => {
    const out = new Uint8Array(size);
    write(new DataView(out.buffer));
    return out;
  };
  for (const [name, content] of entries) {
    const n = enc.encode(name);
    const data = enc.encode(content);
    const crc = crc32(data);
    const common = (v: DataView, at: number) => {
      v.setUint16(at, 20, true); // version minimale
      v.setUint16(at + 2, 0x0800, true); // noms en UTF-8
      v.setUint16(at + 4, 0, true); // sans compression
      v.setUint32(at + 6, 0x00210000, true); // date fixe (1er janvier 1980)
      v.setUint32(at + 10, crc, true);
      v.setUint32(at + 14, data.length, true);
      v.setUint32(at + 18, data.length, true);
      v.setUint16(at + 22, n.length, true);
    };
    const local = header(30, (v) => {
      v.setUint32(0, 0x04034b50, true);
      common(v, 4);
    });
    central.push(
      header(46, (v) => {
        v.setUint32(0, 0x02014b50, true);
        v.setUint16(4, 20, true);
        common(v, 6);
        v.setUint32(42, offset, true);
      }),
      n,
    );
    parts.push(local, n, data);
    offset += local.length + n.length + data.length;
  }
  const centralSize = central.reduce((s, c) => s + c.length, 0);
  const end = header(22, (v) => {
    v.setUint32(0, 0x06054b50, true);
    v.setUint16(8, entries.length, true);
    v.setUint16(10, entries.length, true);
    v.setUint32(12, centralSize, true);
    v.setUint32(16, offset, true);
  });
  const all = [...parts, ...central, end];
  const out = new Uint8Array(all.reduce((s, p) => s + p.length, 0));
  let at = 0;
  for (const p of all) {
    out.set(p, at);
    at += p.length;
  }
  return out;
}

export const contractToDocx = (doc: ContractDocument, number: string) => zip(files(doc, number));
