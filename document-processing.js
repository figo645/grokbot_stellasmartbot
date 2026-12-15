'use strict';

// Keep each extraction comfortably below common model context and latency limits.
// The complete file is still processed: it is simply read in more turns.
function chunkDocument(text, maxChars = 9000) {
  const source = String(text || '');
  const chunks = [];
  let offset = 0;
  while (offset < source.length) {
    let end = Math.min(offset + maxChars, source.length);
    if (end < source.length) {
      const floor = offset + Math.floor(maxChars * 0.65);
      const newline = source.lastIndexOf('\n', end);
      const space = source.lastIndexOf(' ', end);
      const boundary = Math.max(newline, space);
      if (boundary >= floor) end = boundary + 1;
    }
    if (end <= offset) end = Math.min(offset + maxChars, source.length);
    chunks.push(source.slice(offset, end));
    offset = end;
  }
  return chunks;
}

async function processDocuments(documents, question, summarize, { maxSummaryChars = 20000 } = {}) {
  const summaries = [];
  let chunkCount = 0;
  for (const document of documents || []) {
    const name = String(document.name || '未命名文件').slice(0, 300);
    const chunks = chunkDocument(document.text);
    for (let index = 0; index < chunks.length; index++) {
      chunkCount++;
      const summary = await summarize({
        mode: 'extract', name, index: index + 1, total: chunks.length,
        question, text: chunks[index]
      });
      summaries.push('【' + name + ' · 分段 ' + (index + 1) + '/' + chunks.length + '】\n' + summary);
      if (summaries.join('\n\n').length > maxSummaryChars) {
        const compacted = await summarize({ mode: 'compress', question, summaries: summaries.join('\n\n') });
        summaries.splice(0, summaries.length, '【前序内容综合提要】\n' + compacted);
      }
    }
  }
  return { text: summaries.join('\n\n'), chunkCount };
}

module.exports = { chunkDocument, processDocuments };
