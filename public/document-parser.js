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
    const output = [];
    for (let i = 0; i < slides.length; i++) {
      const xml = new DOMParser().parseFromString(await zip.files[slides[i]].async('text'), 'application/xml');
      output.push('[Slide ' + (i + 1) + ']\n' + Array.from(xml.getElementsByTagName('a:t')).map(node => node.textContent).join(' '));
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
