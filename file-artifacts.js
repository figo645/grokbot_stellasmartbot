'use strict';
const fs = require('fs');
const path = require('path');
const JSZip = require('jszip');
const { Document, Packer, Paragraph, TextRun, HeadingLevel, Table, TableRow, TableCell, WidthType, AlignmentType, ShadingType, BorderStyle, Header, Footer, PageNumber } = require('docx');
const pptxgen = require('pptxgenjs');

const ARTIFACT_DIR = path.join(__dirname, 'data', 'artifacts');
fs.mkdirSync(ARTIFACT_DIR, { recursive: true });
const safeName = value => String(value || 'stellasmartbot-document').replace(/[^\w\u4e00-\u9fff.-]+/g, '-').slice(0, 80) || 'stellasmartbot-document';
function rows(text) { return String(text || '').split(/\r?\n/).filter(Boolean).map(line => line.split(/\t|\s{2,}|\s*[|｜]\s*/).map(cell => cell.trim())); }
const xml = value => String(value ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const columnName = index => { let output = ''; for (let i = index + 1; i; i = Math.floor((i - 1) / 26)) output = String.fromCharCode(65 + ((i - 1) % 26)) + output; return output; };
function workbookSheet(sheet, index, fallbackRows) {
  const raw = Array.isArray(sheet.rows) ? sheet.rows : fallbackRows;
  const headers = Array.isArray(sheet.headers) && sheet.headers.length ? sheet.headers : raw[0] || [];
  const data = Array.isArray(sheet.headers) ? raw : raw.slice(1);
  return { name: safeName(sheet.name || ('Sheet' + (index + 1))).slice(0, 31), title: String(sheet.title || sheet.name || 'StellaSmartBot 工作表'), subtitle: String(sheet.subtitle || '由 StellaSmartBot 生成，可编辑与复核'), headers, rows: data };
}
function cellXml(value, address, style) {
  if (value === null || value === undefined || value === '') return '<c r="' + address + '" s="' + style + '"/>';
  if (typeof value === 'string' && value.startsWith('=')) return '<c r="' + address + '" s="6"><f>' + xml(value.slice(1)) + '</f></c>';
  if (typeof value === 'number' && Number.isFinite(value)) return '<c r="' + address + '" s="' + style + '"><v>' + value + '</v></c>';
  return '<c r="' + address + '" s="' + style + '" t="inlineStr"><is><t xml:space="preserve">' + xml(value) + '</t></is></c>';
}
const BRAND = { navy: '17365D', blue: '1F4E78', sky: 'DCEAF7', pale: 'F3F7FB', line: 'D9E2F3', ink: '1F2937', muted: '52677D', accent: '38A3A5' };
// PingFang SC ships with macOS; it is the Chinese system face used by Office
// on macOS. Latin text keeps the Aptos family in Word.
const DOC_FONT = { ascii: 'Aptos', hAnsi: 'Aptos', eastAsia: 'PingFang SC', cs: 'Aptos' };
const PPT_FONT = 'PingFang SC';
async function styledXlsx(sheets) {
  const zip = new JSZip();
  const styleXml = '<?xml version="1.0" encoding="UTF-8"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><numFmts count="2"><numFmt numFmtId="164" formatCode="yyyy-mm-dd"/><numFmt numFmtId="165" formatCode="#\,##0.00;[Red]-#\,##0.00"/></numFmts><fonts count="5"><font><sz val="10"/><color rgb="FF' + BRAND.ink + '"/><name val="Helvetica Neue"/><family val="2"/></font><font><b/><sz val="16"/><color rgb="FFFFFFFF"/><name val="Helvetica Neue"/></font><font><i/><sz val="10"/><color rgb="FF' + BRAND.muted + '"/><name val="Helvetica Neue"/></font><font><b/><sz val="10"/><color rgb="FFFFFFFF"/><name val="Helvetica Neue"/></font><font><b/><sz val="10"/><color rgb="FF' + BRAND.blue + '"/><name val="Helvetica Neue"/></font></fonts><fills count="7"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF' + BRAND.navy + '"/></patternFill></fill><fill><patternFill patternType="solid"><fgColor rgb="FF' + BRAND.blue + '"/></patternFill></fill><fill><patternFill patternType="solid"><fgColor rgb="FF' + BRAND.pale + '"/></patternFill></fill><fill><patternFill patternType="solid"><fgColor rgb="FF' + BRAND.sky + '"/></patternFill></fill><fill><patternFill patternType="solid"><fgColor rgb="FFE8F4F4"/></patternFill></fill></fills><borders count="3"><border><left/><right/><top/><bottom/><diagonal/></border><border><left style="thin"><color rgb="FF' + BRAND.line + '"/></left><right style="thin"><color rgb="FF' + BRAND.line + '"/></right><top style="thin"><color rgb="FF' + BRAND.line + '"/></top><bottom style="thin"><color rgb="FF' + BRAND.line + '"/></bottom><diagonal/></border><border><left/><right/><top/><bottom style="thin"><color rgb="FF' + BRAND.blue + '"/></bottom><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="8"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" applyAlignment="1"><alignment vertical="center"/></xf><xf numFmtId="0" fontId="1" fillId="2" borderId="0" applyAlignment="1"><alignment vertical="center"/></xf><xf numFmtId="0" fontId="2" fillId="0" borderId="2" applyAlignment="1"><alignment vertical="center"/></xf><xf numFmtId="0" fontId="3" fillId="3" borderId="1" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf><xf numFmtId="0" fontId="0" fillId="0" borderId="1" applyAlignment="1"><alignment vertical="center" wrapText="1"/></xf><xf numFmtId="0" fontId="0" fillId="4" borderId="1" applyAlignment="1"><alignment vertical="center" wrapText="1"/></xf><xf numFmtId="0" fontId="4" fillId="5" borderId="1" applyAlignment="1"><alignment vertical="center"/></xf><xf numFmtId="165" fontId="0" fillId="6" borderId="1" applyAlignment="1"><alignment horizontal="right" vertical="center"/></xf></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles><tableStyles count="0" defaultTableStyle="TableStyleMedium2" defaultPivotStyle="PivotStyleLight16"/></styleSheet>';
  zip.file('[Content_Types].xml', '<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>' + sheets.map((_, i) => '<Override PartName="/xl/worksheets/sheet' + (i + 1) + '.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>').join('') + '</Types>');
  zip.file('_rels/.rels', '<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>');
  zip.file('xl/styles.xml', styleXml);
  zip.file('xl/workbook.xml', '<?xml version="1.0" encoding="UTF-8"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>' + sheets.map((sheet, i) => '<sheet name="' + xml(sheet.name) + '" sheetId="' + (i + 1) + '" r:id="rId' + (i + 1) + '"/>').join('') + '</sheets></workbook>');
  zip.file('xl/_rels/workbook.xml.rels', '<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' + sheets.map((_, i) => '<Relationship Id="rId' + (i + 1) + '" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet' + (i + 1) + '.xml"/>').join('') + '<Relationship Id="rId' + (sheets.length + 1) + '" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>');
  sheets.forEach((sheet, index) => {
    const widthCount = Math.max(1, sheet.headers.length, ...sheet.rows.map(row => row.length));
    const maxRow = 4 + sheet.rows.length;
    const widths = Array.from({ length: widthCount }, (_, column) => Math.min(42, Math.max(12, ...[sheet.headers, ...sheet.rows].map(row => String(row?.[column] ?? '').length + 2))));
    const row = (number, values, style) => '<row r="' + number + '"' + (number === 1 ? ' ht="30" customHeight="1"' : number === 2 ? ' ht="20" customHeight="1"' : number === 4 ? ' ht="25" customHeight="1"' : ' ht="18" customHeight="1"') + '>' + values.map((value, column) => cellXml(value, columnName(column) + number, style instanceof Function ? style(column) : style)).join('') + '</row>';
    const dataRows = sheet.rows.map((values, i) => row(i + 5, values, i % 2 ? 5 : 4)).join('');
    const range = 'A4:' + columnName(widthCount - 1) + Math.max(4, maxRow);
    zip.file('xl/worksheets/sheet' + (index + 1) + '.xml', '<?xml version="1.0" encoding="UTF-8"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetPr><pageSetUpPr fitToPage="1"/></sheetPr><sheetViews><sheetView workbookViewId="0" showGridLines="0"><pane ySplit="4" topLeftCell="A5" activePane="bottomLeft" state="frozen"/><selection pane="bottomLeft" activeCell="A5" sqref="A5"/></sheetView></sheetViews><cols>' + widths.map((width, column) => '<col min="' + (column + 1) + '" max="' + (column + 1) + '" width="' + width + '" customWidth="1"/>').join('') + '</cols><sheetData>' + row(1, [sheet.title], 1) + row(2, [sheet.subtitle], 2) + row(3, [], 0) + row(4, sheet.headers, 3) + dataRows + '</sheetData><mergeCells count="2"><mergeCell ref="A1:' + columnName(widthCount - 1) + '1"/><mergeCell ref="A2:' + columnName(widthCount - 1) + '2"/></mergeCells><autoFilter ref="' + range + '"/><pageMargins left="0.25" right="0.25" top="0.5" bottom="0.5" header="0.3" footer="0.3"/><pageSetup orientation="landscape" fitToWidth="1" fitToHeight="0"/><printOptions horizontalCentered="1"/></worksheet>');
  });
  return zip.generateAsync({ type: 'nodebuffer' });
}
function tableFromLines(lines) {
  const cells = lines.map(line => line.split(/\t|\s*[|｜]\s*/).map(value => value.trim())).filter(row => row.length > 1);
  if (cells.length < 2) return null;
  return new Table({ width: { size: 100, type: WidthType.PERCENTAGE }, rows: cells.map((values, rowIndex) => new TableRow({ children: values.map(value => new TableCell({ shading: rowIndex === 0 ? { type: ShadingType.CLEAR, color: BRAND.blue, fill: BRAND.blue } : rowIndex % 2 ? { type: ShadingType.CLEAR, color: BRAND.pale, fill: BRAND.pale } : undefined, borders: { top: { style: BorderStyle.SINGLE, color: BRAND.line, size: 4 }, bottom: { style: BorderStyle.SINGLE, color: BRAND.line, size: 4 }, left: { style: BorderStyle.SINGLE, color: BRAND.line, size: 4 }, right: { style: BorderStyle.SINGLE, color: BRAND.line, size: 4 } }, children: [new Paragraph({ children: [new TextRun({ text: value, bold: rowIndex === 0, color: rowIndex === 0 ? 'FFFFFF' : BRAND.ink, font: DOC_FONT })], spacing: { before: 60, after: 60 } })] })) })) });
}
async function docx(text) {
  const lines = String(text || '').split(/\r?\n/).map(line => line.trim()).filter(Boolean);
  const title = (lines.shift() || 'StellaSmartBot 文档').replace(/^#+\s*/, '');
  const children = [new Paragraph({ children: [new TextRun({ text: 'STELLASMARTBOT', bold: true, color: BRAND.accent, size: 18, font: DOC_FONT })], spacing: { after: 100 } }), new Paragraph({ text: title, heading: HeadingLevel.TITLE, spacing: { after: 180 } }), new Paragraph({ children: [new TextRun({ text: '由 StellaSmartBot 生成，内容可继续编辑与复核', italics: true, color: BRAND.muted, font: DOC_FONT })], spacing: { after: 300 } })];
  for (let i = 0; i < lines.length;) {
    const tableLines = [];
    while (i < lines.length && (/\t|[|｜]/.test(lines[i]))) tableLines.push(lines[i++]);
    const table = tableFromLines(tableLines);
    if (table) { children.push(table); children.push(new Paragraph({ text: '', spacing: { after: 100 } })); continue; }
    if (tableLines.length) {
      tableLines.forEach(line => children.push(new Paragraph({ children: [new TextRun({ text: line, font: DOC_FONT })], spacing: { after: 110 }, alignment: AlignmentType.LEFT })));
      continue;
    }
    const line = lines[i++];
    const heading = line.match(/^(#{1,3})\s+(.+)/);
    if (heading) children.push(new Paragraph({ children: [new TextRun({ text: heading[2], bold: true, color: BRAND.blue })], heading: heading[1].length === 1 ? HeadingLevel.HEADING_1 : HeadingLevel.HEADING_2, spacing: { before: 220, after: 100 }, keepNext: true }));
    else if (/^(?:[-*•]|\d+[.、])\s+/.test(line)) children.push(new Paragraph({ text: line.replace(/^(?:[-*•]|\d+[.、])\s+/, ''), bullet: { level: 0 }, spacing: { after: 70 } }));
    else children.push(new Paragraph({ children: [new TextRun({ text: line, font: DOC_FONT })], spacing: { after: 110 }, alignment: AlignmentType.LEFT }));
  }
  const document = new Document({ styles: { default: { document: { run: { font: DOC_FONT, size: 22, color: BRAND.ink }, paragraph: { spacing: { line: 300 } } } }, paragraphStyles: [{ id: 'Title', name: 'Title', basedOn: 'Normal', next: 'Normal', run: { font: DOC_FONT, size: 38, bold: true, color: BRAND.navy }, paragraph: { spacing: { after: 220 } } }, { id: 'Heading1', name: 'Heading 1', basedOn: 'Normal', next: 'Normal', run: { font: DOC_FONT, size: 28, bold: true, color: BRAND.navy }, paragraph: { spacing: { before: 240, after: 120 } } }, { id: 'Heading2', name: 'Heading 2', basedOn: 'Normal', next: 'Normal', run: { font: DOC_FONT, size: 24, bold: true, color: BRAND.blue } }] }, sections: [{ properties: { page: { margin: { top: 1000, right: 1100, bottom: 900, left: 1100 } } }, headers: { default: new Header({ children: [new Paragraph({ children: [new TextRun({ text: 'STELLASMARTBOT  |  智能协作文件', size: 16, color: BRAND.muted, font: DOC_FONT })], border: { bottom: { style: BorderStyle.SINGLE, color: BRAND.line, size: 6 } } })] }) }, footers: { default: new Footer({ children: [new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun({ text: 'StellaSmartBot  ·  第 ', color: BRAND.muted, size: 16, font: DOC_FONT }), new TextRun({ children: [PageNumber.CURRENT], color: BRAND.muted, size: 16, font: DOC_FONT }), new TextRun({ text: ' 页', color: BRAND.muted, size: 16, font: DOC_FONT })] })] }) }, children }] });
  return Packer.toBuffer(document);
}
async function pptx(text) {
  const deck = new pptxgen();
  deck.layout = 'LAYOUT_WIDE';
  deck.author = 'StellaSmartBot';
  deck.subject = 'StellaSmartBot 生成的演示文稿';
  deck.theme = { headFontFace: PPT_FONT, bodyFontFace: PPT_FONT, lang: 'zh-CN' };
  const chunks = String(text || '').split(/\n\s*\n/).filter(Boolean).map(block => block.split(/\r?\n/).filter(Boolean));
  (chunks.length ? chunks : [['StellaSmartBot 演示文稿']]).forEach((lines, index) => {
    const slide = deck.addSlide(); slide.background = { color: index ? 'F6F8FC' : BRAND.navy };
    const title = lines[0].replace(/^#+\s*/, '');
    slide.addShape(deck.ShapeType.rect, { x: 0, y: 0, w: 0.17, h: 7.5, line: { color: index ? BRAND.accent : 'FFFFFF', transparency: index ? 0 : 65 }, fill: { color: index ? BRAND.accent : BRAND.navy } });
    slide.addText(index === 0 ? 'STELLASMARTBOT' : ('0' + (index + 1)).slice(-2) + '  /  STELLASMARTBOT', { x: 0.72, y: 0.34, w: 4, h: 0.24, fontFace: PPT_FONT, fontSize: 9, bold: true, charSpacing: 1.2, color: index ? BRAND.accent : 'B9DDE2', margin: 0 });
    slide.addText(title, { x: 0.7, y: index ? 0.85 : 1.15, w: 11.6, h: index ? 0.58 : 0.8, fontFace: PPT_FONT, fontSize: index ? 28 : 38, bold: true, color: index ? BRAND.navy : 'FFFFFF', margin: 0, breakLine: false, fit: 'shrink' });
    if (index === 0) {
      slide.addText(lines.slice(1).join('  ') || '由 StellaSmartBot 生成的可编辑演示文稿', { x: 0.72, y: 2.25, w: 8.9, h: 0.45, fontFace: PPT_FONT, fontSize: 17, color: 'D7E8F5', margin: 0, fit: 'shrink' });
      slide.addShape(deck.ShapeType.line, { x: 0.72, y: 3.15, w: 2.2, h: 0, line: { color: BRAND.accent, width: 2.5 } });
    } else {
      const bullets = lines.slice(1, 9).map(item => item.replace(/^(?:[-*•]|\d+[.、])\s+/, ''));
      const left = bullets.slice(0, Math.ceil(bullets.length / 2)); const right = bullets.slice(Math.ceil(bullets.length / 2));
      [[left, 0.78], [right, 6.78]].filter(pair => pair[0].length).forEach(pair => {
        slide.addShape(deck.ShapeType.roundRect, { x: pair[1], y: 1.75, w: 5.45, h: 4.55, rectRadius: 0.08, line: { color: 'DCE6F1', width: 0.8 }, fill: { color: 'FFFFFF' } });
        slide.addText(pair[0].map(item => ({ text: item, options: { bullet: { indent: 17 }, hanging: 3, breakLine: true } })), { x: pair[1] + 0.34, y: 2.08, w: 4.75, h: 3.85, fontFace: PPT_FONT, fontSize: 17, color: '27384A', paraSpaceAfterPt: 15, margin: 0.03, valign: 'top', breakLine: true, fit: 'shrink' });
      });
    }
    slide.addShape(deck.ShapeType.line, { x: 0.7, y: 6.83, w: 11.8, h: 0, line: { color: index ? 'D6E2EE' : '7596B4', width: 0.8 } });
    slide.addText(String(index + 1), { x: 12.0, y: 7.0, w: 0.5, h: 0.18, fontSize: 9, color: index ? '6E7D8C' : 'D9EAF7', align: 'right', margin: 0 });
  });
  return deck.write({ outputType: 'nodebuffer' });
}
async function createArtifact(format, name, text, plan = null) {
  const ext = { xlsx: 'xlsx', docx: 'docx', pptx: 'pptx' }[format];
  if (!ext) throw new Error('仅支持 xlsx、docx、pptx');
  const id = Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 8);
  const filename = safeName(name) + '.' + ext;
  let buffer;
  if (format === 'xlsx') {
    const sourceSheets = Array.isArray(plan?.sheets) && plan.sheets.length ? plan.sheets : [{ name: '工作内容', title: safeName(name), rows: plan?.rows || rows(text) }];
    const sheets = sourceSheets.slice(0, 20).map((sheet, index) => workbookSheet(sheet, index, rows(text)));
    buffer = await styledXlsx(sheets);
  } else if (format === 'docx') {
    const content = Array.isArray(plan?.paragraphs) ? plan.paragraphs.join('\n') : text;
    buffer = await docx(content);
  } else {
    const content = Array.isArray(plan?.slides) ? plan.slides.map(slide => [slide.title, ...(slide.bullets || [])].filter(Boolean).join('\n')).join('\n\n') : text;
    buffer = await pptx(content);
  }
  fs.writeFileSync(path.join(ARTIFACT_DIR, id + '-' + filename), buffer);
  return { id, filename, size: buffer.length, url: '/api/files/' + encodeURIComponent(id + '-' + filename) };
}
module.exports = { createArtifact, ARTIFACT_DIR };
