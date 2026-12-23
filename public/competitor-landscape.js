(() => {
  const products = [
    { id: 1, name: 'Grok', type: '海外商业 · 多模态个人 AI', overlap: 4, maturity: 4, scores: [4, 4, 3, 3, 3], note: '多模态、实时信息与对话体验接近；显式 Bot 小队和本体知识不是主形态。' },
    { id: 2, name: 'OpenClaw', type: '开源 · 个人 AI 助手 / Agent', overlap: 5, maturity: 3, scores: [4, 5, 4, 3, 5], note: '本地执行、工具和 Skills 方向接近；产品化成熟度需按部署形态核验。' },
    { id: 3, name: 'ChatGPT', type: '海外商业 · 多模态个人 AI', overlap: 4, maturity: 5, scores: [5, 4, 3, 4, 2], note: '模型、文件、图像、代码和交互打磨完整；显式多 Bot 团队不是中心形态。' },
    { id: 4, name: 'Claude', type: '海外商业 · 研究与代码助手', overlap: 3, maturity: 5, scores: [4, 5, 2, 4, 2], note: '长文本、代码和 Artifacts 强；个人 Bot 组合与本体知识治理较弱。' },
    { id: 5, name: 'Gemini', type: '海外商业 · 多模态工作助手', overlap: 3, maturity: 5, scores: [5, 4, 2, 4, 3], note: '多模态与工作空间连接强；独立 Bot 团队和本地控制不是核心卖点。' },
    { id: 6, name: 'Manus', type: '商业 · 自主任务 Agent', overlap: 4, maturity: 3, scores: [4, 5, 2, 3, 2], note: '自主执行和复杂任务交付接近；长期 Bot 关系与用户可控知识层仍有差异。' },
    { id: 7, name: 'Kimi', type: '国内商业 · 长上下文多模态助手', overlap: 3, maturity: 4, scores: [4, 4, 2, 4, 2], note: '长上下文、文件和研究能力接近；多 Bot 组合及本体化知识不是主要形态。' },
    { id: 8, name: 'StellaSmartBot', type: '当前产品 · 个人长期多 Bot 工作台', overlap: 5, maturity: 2, scores: [3, 3, 5, 3, 5], note: '把图片、代码、知识本体化、记忆和 Bot 小队组合到同一工作台；可靠性与生态仍需补强。', self: true },
  ].map(product => ({ ...product, overall: product.scores.reduce((sum, score, index) => sum + score * [0.25, 0.25, 0.2, 0.2, 0.1][index], 0) }));
  const select = document.getElementById('whole-rank-sort');
  const ranking = document.getElementById('whole-product-ranking');
  const points = document.getElementById('whole-product-points');
  if (!select || !ranking || !points) return;
  const ns = 'http://www.w3.org/2000/svg';
  const offsets = [[0, 0], [-10, 10], [9, -8], [11, 12], [-11, -10], [0, 14], [14, 0], [0, 0]];
  products.forEach(product => {
    const x = 65 + (product.overlap - 1) * 126; const y = 415 - (product.maturity - 1) * 95; const [dx, dy] = offsets[product.id - 1];
    const group = document.createElementNS(ns, 'g'); const title = document.createElementNS(ns, 'title'); title.textContent = `${product.name}：场景重合度 ${product.overlap}/5，产品成熟度 ${product.maturity}/5，综合 ${product.overall.toFixed(2)}/5`;
    const circle = document.createElementNS(ns, 'circle'); circle.setAttribute('cx', x + dx); circle.setAttribute('cy', y + dy); circle.setAttribute('r', product.self ? '13' : '11'); circle.setAttribute('class', product.self ? 'self-point' : 'competitor-point');
    const text = document.createElementNS(ns, 'text'); text.setAttribute('x', x + dx); text.setAttribute('y', y + dy + 4); text.setAttribute('text-anchor', 'middle'); text.textContent = product.id; group.append(title, circle, text); points.append(group);
  });
  function render() {
    const sort = select.value; const sorted = [...products].sort((a, b) => sort === 'overlap' ? b.overlap - a.overlap || b.maturity - a.maturity || b.overall - a.overall : sort === 'maturity' ? b.maturity - a.maturity || b.overall - a.overall : b.overall - a.overall || b.overlap - a.overlap);
    ranking.replaceChildren(...sorted.map((product, index) => { const item = document.createElement('li'); item.className = product.self ? 'whole-self-row' : ''; item.innerHTML = `<span class="whole-rank-no">${index + 1}</span><span class="whole-point-no">${product.id}</span><div class="whole-rank-copy"><strong>${product.name}${product.self ? ' · 我们' : ''}</strong><small>${product.type}</small><p>${product.note}</p><div class="whole-dimensions"><span>场景重合度 <b>${product.overlap}/5</b></span><span>产品成熟度 <b>${product.maturity}/5</b></span></div></div><b class="whole-score">${product.overall.toFixed(2)}<small>/ 5</small></b>`; return item; }));
  }
  select.addEventListener('change', render); render();
})();
