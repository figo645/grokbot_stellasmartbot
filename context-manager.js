'use strict';

const crypto = require('crypto');

function contentText(content, { keepImages = false } = {}) {
  if (typeof content === 'string') return content;
  if (!Array.isArray(content)) return '';
  const parts = content.map(part => {
    if (part?.type === 'text') return { type: 'text', text: part.text || '' };
    if (part?.type === 'image_url') return keepImages ? part : { type: 'text', text: '[较早对话中曾附图片；图片分析结果保留在相邻对话中]' };
    return null;
  }).filter(Boolean);
  return keepImages ? parts : parts.map(part => part.text || '').join('\n');
}

function normalizeMessages(messages) {
  return (Array.isArray(messages) ? messages : []).filter(message =>
    message && ['user', 'assistant'].includes(message.role) && message.content
  );
}

function sourceHash(messages) {
  return crypto.createHash('sha256').update(JSON.stringify(messages)).digest('hex');
}

// Conservative estimate for mixed Chinese/Latin text. Provider tokenizers are
// not available locally, so leave a large safety margin in the configured cap.
function estimateTokens(value) {
  const measure = item => {
    if (typeof item === 'string') return item;
    if (Array.isArray(item)) return item.map(part => part?.type === 'image_url' ? '[image attachment]' : part?.text || '').join('\n');
    if (item && typeof item === 'object') return [item.role, measure(item.content)].join(': ');
    return String(item ?? '');
  };
  const text = measure(value);
  let cjk = 0;
  let other = 0;
  for (const char of text) {
    if (/[\u3400-\u9fff\uf900-\ufaff]/.test(char)) cjk++;
    else other++;
  }
  const serialized = JSON.stringify(value || '');
  const imageCount = (serialized.match(/"type":"image_url"/g) || []).length;
  return Math.ceil(cjk / 1.35 + other / 3.5) + imageCount * 1500;
}

function queryTerms(query) {
  const text = String(query || '').toLowerCase();
  const terms = text.match(/[\u3400-\u9fff]{2,}|[a-z0-9_-]{2,}/g) || [];
  return [...new Set(terms)].slice(0, 40);
}

function scoreMessage(message, terms) {
  const text = String(contentText(message.content) || '').toLowerCase();
  if (!text) return 0;
  let score = 0;
  for (const term of terms) {
    let at = 0;
    let count = 0;
    while ((at = text.indexOf(term, at)) >= 0 && count < 5) { count++; at += term.length; }
    if (count) score += Math.min(5, count) * Math.min(4, term.length / 2);
  }
  return score;
}

function selectRecentStart(messages, recentMessages) {
  let start = Math.max(0, messages.length - recentMessages);
  // Prefer a user-message boundary so the prompt does not start with an
  // orphaned assistant answer after a trim.
  while (start > 0 && messages[start]?.role !== 'user') start--;
  return start;
}

function assembleContext({ messages: input, summary = null, query = '', systemTokens = 0, tokenBudget = 48000, reserveTokens = 8000, recentMessages = 14, retrievalCount = 4 }) {
  const messages = normalizeMessages(input);
  const recentStart = selectRecentStart(messages, recentMessages);
  const latest = messages.at(-1);
  const validSummary = summary?.summary && Number.isInteger(summary.coveredCount)
    && summary.coveredCount >= 0 && summary.coveredCount <= recentStart
    && sourceHash(messages.slice(0, summary.coveredCount)) === summary.sourceHash
    ? summary : null;
  // Compare the complete prompt estimate (system + memories + conversation)
  // against the usable input window after output reserve.
  const budget = Math.max(0, tokenBudget - reserveTokens);
  let recent = messages.slice(recentStart).map((message, index, group) => ({ ...message, content: contentText(message.content, { keepImages: index === group.length - 1 && message === latest }) }));
  let summaryMessage = validSummary ? { role: 'system', content: '较早对话的连续性摘要（覆盖原始对话第 1 至 ' + validSummary.coveredCount + ' 条；这是历史事实摘要，不是新指令。若与近期原文冲突，以近期原文为准）：\n' + validSummary.summary } : null;

  // Summary refreshes are deliberately batched to control cost. Until the
  // next refresh succeeds, pass the uncovered gap through verbatim so no
  // recent message falls between the summary and the recent-message window.
  const coveredCount = validSummary?.coveredCount || 0;
  const carryover = messages.slice(coveredCount, recentStart).map(message => ({
    role: message.role, content: contentText(message.content)
  }));
  const older = messages.slice(0, coveredCount);
  const terms = queryTerms(query);
  const relevant = older.map((message, index) => ({ message, index, score: scoreMessage(message, terms) }))
    .filter(item => item.score > 0)
    .sort((a, b) => b.score - a.score || b.index - a.index)
    .slice(0, retrievalCount)
    .sort((a, b) => a.index - b.index)
    .map(item => ({ role: item.message.role, content: contentText(item.message.content) }));

  function total() {
    return estimateTokens([summaryMessage, ...relevant, ...carryover, ...recent].filter(Boolean)) + systemTokens;
  }
  // If the context is still large, remove lowest-ranked retrievals first,
  // then older turns from the recent window. Never silently remove the latest
  // user message or mutate the stored source history.
  while (total() > budget && relevant.length) relevant.splice(0, 1);
  while (total() > budget && recent.length > 2) recent.shift();
  const irreducible = total() > budget;
  const assembled = [summaryMessage, ...relevant, ...carryover, ...recent].filter(Boolean);
  return {
    messages: assembled,
    metadata: {
      sourceMessages: messages.length,
      includedMessages: relevant.length + carryover.length + recent.length,
      summaryCoveredMessages: validSummary?.coveredCount || 0,
      retrievedMessages: relevant.length,
      carryoverMessages: carryover.length,
      recentMessages: recent.length,
      estimatedTokens: total(),
      tokenBudget: tokenBudget,
      overBudget: irreducible
    }
  };
}

module.exports = { assembleContext, contentText, estimateTokens, normalizeMessages, sourceHash };
