/* Editorial assessment, not runtime telemetry or a market benchmark. */
(() => {
  const capabilities = [
    { id: 1, name: '多 Bot 团队协作', maturity: 3, difference: 5, gap: '补强长任务恢复、协作成功率和稳定性验证。' },
    { id: 2, name: '文件读取与 Office 交付', maturity: 3, difference: 3, gap: '补强复杂版式、长文件与交付质量回归。' },
    { id: 3, name: '定时任务与持久化', maturity: 3, difference: 3, gap: '补强重启恢复、错过触发和备份恢复验证。' },
    { id: 4, name: 'Skills 管理与沉淀', maturity: 3, difference: 5, gap: '补强复用效果评测；工作流目前仍是摘要级记录。' },
    { id: 5, name: 'Bot 独立记忆', maturity: 3, difference: 5, gap: '补强长期召回准确率、隔离与授权交换回归。' },
    { id: 6, name: '多模型任务路由', maturity: 3, difference: 4, gap: '补强路由准确率、成本和模型故障降级评测。' },
    { id: 7, name: '本体知识空间', maturity: 2, difference: 4, gap: '实体—关系—原文证据的检索闭环仍需完成。' },
    { id: 8, name: '语音、视觉与图像生成', maturity: 2, difference: 3, gap: '依赖实际模型配置；需逐项验证端到端可用性。' },
  ];
  const list = document.getElementById('capability-ranking');
  const select = document.getElementById('capability-sort');
  const points = document.getElementById('capability-points');
  if (!list || !select || !points) return;
  function render() {
    const key = select.value === 'difference' ? 'difference' : 'maturity';
    const direction = select.value === 'gap' ? 1 : -1;
    const sorted = [...capabilities].sort((a, b) => direction * (a[key] - b[key]) || a.id - b.id);
    list.replaceChildren(...sorted.map((item, index) => {
      const row = document.createElement('li');
      row.id = `capability-${item.id}`;
      row.tabIndex = -1;
      const rank = sorted.findIndex(entry => entry[key] === item[key]) + 1;
      row.innerHTML = `<span class="cap-rank">${rank}</span><div><h4><span class="cap-number">#${item.id}</span> ${item.name}</h4><p>${item.gap}</p></div><strong class="cap-score" aria-label="成熟度 ${item.maturity}，差异化 ${item.difference}">${item.maturity} / ${item.difference}</strong>`;
      row.value = rank;
      return row;
    }));
  }
  const groups = new Map();
  capabilities.forEach(item => {
    const key = `${item.difference},${item.maturity}`;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(item);
  });
  const ns = 'http://www.w3.org/2000/svg';
  groups.forEach(items => {
    const { difference, maturity } = items[0];
    const x = 90 + (difference - 1) * 115;
    const y = 435 - (maturity - 1) * 90;
    const group = document.createElementNS(ns, 'g');
    const title = document.createElementNS(ns, 'title');
    title.textContent = `${items.map(item => item.name).join('、')}：成熟度 ${maturity}，差异化 ${difference}`;
    const circle = document.createElementNS(ns, 'circle');
    circle.setAttribute('cx', x); circle.setAttribute('cy', y); circle.setAttribute('r', '7');
    const text = document.createElementNS(ns, 'text');
    text.setAttribute('x', x); text.setAttribute('y', y - 17); text.setAttribute('text-anchor', 'middle');
    text.textContent = items.map(item => `#${item.id}`).join(' ');
    group.append(title, circle, text); points.append(group);
  });
  select.addEventListener('change', render);
  render();
})();
