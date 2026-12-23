import * as pdfjs from '/vendor/pdf.min.mjs';

pdfjs.GlobalWorkerOptions.workerSrc = '/vendor/pdf.worker.min.mjs';

window.parseDocumentFile = async function (file) {
  const ext = (file.name.split('.').pop() || '').toLowerCase();
  if (file.type.startsWith('image/')) {
    let bitmap;
    try { bitmap = await createImageBitmap(file); } catch { throw new Error('Unsupported or damaged image'); }
    // Preserve enough visual detail for diagrams, layouts, colours and small
    // labels. This is visual input for the model, not an OCR conversion.
    const scale = Math.min(1, 2048 / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const context = canvas.getContext('2d');
    context.fillStyle = '#fff'; context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();
    return { kind: 'image', url: canvas.toDataURL('image/jpeg', 0.82) };
  }
  if (ext === 'pdf') {
    const pdf = await pdfjs.getDocument({ data: await file.arrayBuffer() }).promise;
    const pages = [];
    for (let i = 1; i <= pdf.numPages; i++) {
      const page = await pdf.getPage(i);
      const text = await page.getTextContent();
      pages.push('[Page ' + i + ']\n' + text.items.map(item => item.str).join(' '));
    }
    return { kind: 'text', text: pages.join('\n\n') };
  }
  if (ext === 'docx') {
    const result = await window.mammoth.extractRawText({ arrayBuffer: await file.arrayBuffer() });
    return { kind: 'text', text: result.value };
  }
  if (ext === 'pptx') {
    const zip = await window.JSZip.loadAsync(await file.arrayBuffer());
    const slides = Object.keys(zip.files).filter(name => /^ppt\/slides\/slide\d+\.xml$/.test(name)).sort((a, b) => Number(a.match(/slide(\d+)/)[1]) - Number(b.match(/slide(\d+)/)[1]));
    const presentationXml = zip.files['ppt/presentation.xml'] ? new DOMParser().parseFromString(await zip.files['ppt/presentation.xml'].async('text'), 'application/xml') : null;
    const slideSize = presentationXml && presentationXml.getElementsByTagName('p:sldSz')[0];
    const slideWidth = Number(slideSize && slideSize.getAttribute('cx')) || 9144000;
    const slideHeight = Number(slideSize && slideSize.getAttribute('cy')) || 5143500;
    const output = [];
    for (let i = 0; i < slides.length; i++) {
      const xml = new DOMParser().parseFromString(await zip.files[slides[i]].async('text'), 'application/xml');
      const shapes = Array.from(xml.getElementsByTagName('p:sp'));
      const layout = shapes.map(function (shape, index) {
        const text = Array.from(shape.getElementsByTagName('a:t')).map(node => node.textContent).join(' ').trim();
        const transform = shape.getElementsByTagName('a:xfrm')[0];
        const offset = transform && transform.getElementsByTagName('a:off')[0];
        const extent = transform && transform.getElementsByTagName('a:ext')[0];
        const percentages = offset && extent ? [offset.getAttribute('x'), offset.getAttribute('y'), extent.getAttribute('cx'), extent.getAttribute('cy')].map(Number) : null;
        const box = percentages && percentages.every(Number.isFinite) ? percentages.map((value, part) => Math.round(value / (part % 2 === 0 ? slideWidth : slideHeight) * 100)) : null;
        const fill = shape.getElementsByTagName('a:solidFill')[0];
        const rgb = fill && fill.getElementsByTagName('a:srgbClr')[0];
        const scheme = fill && fill.getElementsByTagName('a:schemeClr')[0];
        const color = rgb ? '#' + rgb.getAttribute('val') : scheme ? 'theme:' + scheme.getAttribute('val') : '';
        const paragraphs = Array.from(shape.getElementsByTagName('a:p'));
        const runSizes = paragraphs.flatMap(function (paragraph) { return Array.from(paragraph.getElementsByTagName('a:rPr')); }).map(function (run) { return Number(run.getAttribute('sz')) / 100; }).filter(Number.isFinite);
        const maxSize = runSizes.length ? Math.max.apply(Math, runSizes) : null;
        if (!text && !color && !box) return '';
        return '形状' + (index + 1) + (box ? ' 位置/尺寸约为 x=' + box[0] + '%, y=' + box[1] + '%, w=' + box[2] + '%, h=' + box[3] + '%' : '') + (color ? ' 填充=' + color : '') + (maxSize ? ' 文字最大字号约=' + maxSize + 'pt' : '') + (text ? ' 文字=' + text.slice(0, 180) : '（装饰形状）');
      }).filter(Boolean);
      const imageCount = xml.getElementsByTagName('p:pic').length;
      const graphicCount = xml.getElementsByTagName('p:graphicFrame').length;
      output.push('[Slide ' + (i + 1) + ']\n文本：' + Array.from(xml.getElementsByTagName('a:t')).map(node => node.textContent).join(' ') + '\n版面线索：共 ' + shapes.length + ' 个文本/形状对象，' + imageCount + ' 张图片，' + graphicCount + ' 个图表/表格框。以下位置和颜色取自 PPT 对象信息，可辅助分析布局；图片本身仍需视觉模型判断。\n' + layout.join('\n'));
    }
    return { kind: 'text', text: output.join('\n\n') };
  }
  if (['xlsx', 'xls', 'csv'].includes(ext)) {
    const workbook = window.XLSX.read(await file.arrayBuffer(), { type: 'array' });
    return { kind: 'text', text: workbook.SheetNames.map(name => '[Sheet: ' + name + ']\n' + window.XLSX.utils.sheet_to_csv(workbook.Sheets[name])).join('\n\n') };
  }
  if (['txt', 'md', 'json', 'js', 'py', 'html', 'css', 'xml', 'yml', 'yaml', 'log'].includes(ext)) {
    return { kind: 'text', text: await file.text() };
  }
  throw new Error('Unsupported format. Use PDF, DOCX, PPTX, XLS/XLSX, CSV, text, or an image.');
};
