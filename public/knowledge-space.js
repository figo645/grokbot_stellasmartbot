(function () {
  'use strict';
  var state = { data: null, scope: 'collective', tab: 'ontology', run: null, poll: null, graphLimit: 30, graphChart: null, graphResize: null, graphSelection: null, graphZoom: 1, graphMode: 'entities', entityFocus: null };
  var $ = function (s) { return document.querySelector(s); };
  function esc(value) { return String(value == null ? '' : value).replace(/[&<>"']/g, function (c) { return ({ '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;' })[c]; }); }
  function time(value) { return value ? new Intl.DateTimeFormat('zh-CN', { dateStyle:'medium', timeStyle:'short', timeZone:'Asia/Shanghai' }).format(new Date(value)) : ''; }
  function settings() { try { return JSON.parse(localStorage.getItem('gb:settings') || '{}'); } catch (e) { return {}; } }
  function headers() { var s = settings(), h = { 'Content-Type':'application/json' }; if (s.apiKey) h['x-api-key'] = s.apiKey; return h; }
  function nodeForScope() { var all = state.data ? state.data.ontology : []; if (state.scope === 'collective') return all.filter(function (n) { return n.scope === 'collective'; }); return all.filter(function (n) { return n.scope === 'bot' && n.botId === state.scope; }); }
  function title() { if (state.scope === 'collective') return '集体智慧'; var bot = state.data.bots.find(function (b) { return b.id === state.scope; }); return bot ? bot.name + ' 的知识图谱' : '知识图谱'; }
  function renderScopes() { var bots = state.data.bots || [], html = '<button class="scope ' + (state.scope === 'collective' ? 'active' : '') + '" data-scope="collective"><span class="avatar" style="--bot:var(--collective)"></span><span>集体智慧</span><small class="scope-role">全员协作整理</small></button>';
    html += bots.map(function (bot) { return '<button class="scope ' + (state.scope === bot.id ? 'active':'') + '" data-scope="' + esc(bot.id) + '"><span class="avatar" style="--bot:' + esc(bot.color || '#899') + '"></span><span>' + esc(bot.name) + '</span><small class="scope-role">' + esc(bot.role || '') + '</small></button>'; }).join('');
    $('#scope-list').innerHTML = html; document.querySelectorAll('[data-scope]').forEach(function (button) { button.addEventListener('click', function () { state.scope = this.dataset.scope; state.entityFocus = null; state.graphSelection = null; render(); }); }); }
  function normalizedLabel(value) { return String(value || '').trim().toLocaleLowerCase(); }
  function entityCandidates(nodes) {
    // 只有本体同步显式标记为 entity_* 的节点才是实体；不能将高关联的陈述句冒充实体。
    return nodes.filter(function (node) { return /^entity_/.test(String(node.kind || '')); }).map(function (node) {
      var links = nodes.reduce(function (count, candidate) { return count + (candidate.relations || []).filter(function (relation) { return normalizedLabel(relation.label) === normalizedLabel(node.label); }).length; }, 0) + (node.relations || []).length;
      return { node:node, links:links };
    }).sort(function (a, b) { return b.links - a.links || Number(b.node.confidence || 0) - Number(a.node.confidence || 0); });
  }
  function expandEntity(nodes, label) {
    var key = normalizedLabel(label), selected = new Map();
    nodes.forEach(function (node) { if (normalizedLabel(node.label) === key) selected.set(key, node); });
    nodes.forEach(function (node) { var relates = (node.relations || []).some(function (relation) { return normalizedLabel(relation.label) === key; }); if (relates || normalizedLabel(node.label) === key) selected.set(normalizedLabel(node.label), node); });
    var firstPass = Array.from(selected.values());
    firstPass.forEach(function (node) { (node.relations || []).forEach(function (relation) { var related = nodes.find(function (candidate) { return normalizedLabel(candidate.label) === normalizedLabel(relation.label); }); if (related && selected.size < 18) selected.set(normalizedLabel(related.label), related); }); });
    return Array.from(selected.values());
  }
  function renderGraph(nodes) {
    var graph = $('#graph');
    if (state.graphResize) { state.graphResize.disconnect(); state.graphResize = null; }
    if (state.graphChart) { state.graphChart.dispose(); state.graphChart = null; }
    if (!nodes.length) { graph.innerHTML = $('#empty-template').innerHTML; return; }
    var ranked = nodes.map(function (node, index) { return { node:node, index:index, score:(Array.isArray(node.relations) ? node.relations.length * 1000000 : 0) + Math.round(Number(node.confidence || 0) * 1000) }; }).sort(function (a, b) { return b.score - a.score || a.index - b.index; });
    var entities = entityCandidates(nodes), visible;
    if (state.graphMode === 'entities') visible = entities.map(function (item) { return item.node; });
    else if (state.graphMode === 'focus' && state.entityFocus) visible = expandEntity(nodes, state.entityFocus);
    else visible = ranked.slice(0, state.graphLimit).map(function (item) { return item.node; });
    if (state.graphMode === 'entities' && !visible.length) {
      graph.innerHTML = '<div class="graph-toolbar" role="group" aria-label="图谱视图控制"><div class="graph-modes"><button type="button" class="active" data-graph-mode="entities">实体总览</button><button type="button" data-graph-mode="all">知识声明图</button></div><span class="entity-count">已识别 <strong>0</strong> 个核心实体</span></div><div class="entity-empty"><strong>当前这轮知识中尚未抽取实体层</strong><p>现有节点是结论、规则和协作声明，不会再被误当作实体。下一轮本体同步会显式抽取人、Bot、项目、能力、目标、规则、文档和工具等实体，并将声明连接到这些实体。</p><button type="button" class="graph-more" data-graph-mode="all">查看当前知识声明图</button></div>';
      graph.querySelectorAll('[data-graph-mode]').forEach(function (button) { button.addEventListener('click', function () { state.graphMode = this.dataset.graphMode; state.entityFocus = null; state.graphSelection = null; renderGraph(nodes); }); });
      return;
    }
    // 固定正方形栅格与正方形画布：ECharts 在同一 x/y 像素尺度中渲染，
    // 因此任意相邻节点的横向、纵向中心距始终都是 gridGap，不会因容器宽高比不同而被拉伸。
    var hiddenCount = nodes.length - visible.length,
      gridGap = 220,
      gridCells = Math.max(3, Math.ceil(Math.sqrt(visible.length))),
      columns = gridCells,
      canvasSize = gridCells * gridGap + gridGap;
    var byLabel = new Map(); visible.forEach(function (node, index) { byLabel.set(String(node.label || '').trim().toLocaleLowerCase(), index); });
    var links = [];
    visible.forEach(function (node, from) { (node.relations || []).forEach(function (relation) { var to = byLabel.get(String(relation.label || '').trim().toLocaleLowerCase()), key; if (to == null || to === from) return; key = Math.min(from, to) + ':' + Math.max(from, to); if (!links.some(function (edge) { return edge.key === key; })) links.push({ key:key, source:String(from), target:String(to), type:relation.type || '相关' }); }); });
    var canvas = $('#graph-canvas'), selected = state.graphSelection, related = new Set(selected == null ? [] : [selected]);
    links.forEach(function (edge) { if (Number(edge.source) === selected) related.add(Number(edge.target)); if (Number(edge.target) === selected) related.add(Number(edge.source)); });
    var positions = visible.map(function (_, index) { return { x:gridGap + (index % columns) * gridGap, y:gridGap + Math.floor(index / columns) * gridGap }; });
    var edgeHtml = links.map(function (edge) { var from = positions[Number(edge.source)], to = positions[Number(edge.target)], dx = to.x - from.x, dy = to.y - from.y, trim = Math.min(76 / Math.max(1, Math.abs(dx)), 42 / Math.max(1, Math.abs(dy)), .38), x1 = from.x + dx * trim, y1 = from.y + dy * trim, x2 = to.x - dx * trim, y2 = to.y - dy * trim, active = selected == null || Number(edge.source) === selected || Number(edge.target) === selected; return '<g class="graph-edge ' + (active ? (selected != null ? 'selected' : '') : 'muted') + '"><path d="M ' + x1 + ' ' + y1 + ' L ' + x2 + ' ' + y2 + '" marker-end="url(#graph-arrow)"/>' + (active && selected != null ? '<text x="' + ((x1 + x2) / 2) + '" y="' + ((y1 + y2) / 2 - 7) + '" text-anchor="middle">' + esc(edge.type) + '</text>' : '') + '</g>'; }).join('');
    var nodeHtml = visible.map(function (node, index) { var point = positions[index], active = selected == null || related.has(index), cls = 'graph-node' + (index === selected ? ' selected' : '') + (selected != null && related.has(index) && index !== selected ? ' connected' : '') + (!active ? ' muted' : ''); return '<button type="button" class="' + cls + '" data-node-index="' + index + '" style="--node:' + esc(node.scope === 'collective' ? '#1f9d55' : '#5b8fc7') + ';left:' + (point.x - 89) + 'px;top:' + (point.y - 51) + 'px" aria-label="' + esc(node.label) + '"><span class="node-kind">' + esc(node.kind) + '</span><strong>' + esc(node.label) + '</strong><span class="node-preview">' + esc(node.content) + '</span><span class="node-open-hint">' + (state.graphMode === 'entities' ? '展开关联知识' : '点击聚焦 / 再次查看') + '</span></button>'; }).join('');
    var scaledSize = Math.round(canvasSize * state.graphZoom);
    graph.innerHTML = '<div class="graph-toolbar" role="group" aria-label="图谱视图控制"><div class="graph-modes"><button type="button" class="' + (state.graphMode === 'entities' ? 'active' : '') + '" data-graph-mode="entities">实体总览</button><button type="button" class="' + (state.graphMode === 'all' ? 'active' : '') + '" data-graph-mode="all">图谱全览</button>' + (state.graphMode === 'focus' ? '<button type="button" class="active" data-graph-mode="entities">返回实体总览</button>' : '') + '</div>' + (state.graphMode === 'entities' ? '<span class="entity-count">已识别 <strong>' + entities.length + '</strong> 个核心实体</span>' : '') + '<span>SVG 等距布局 · 滚轮缩放 · 拖动空白处平移</span><button type="button" data-zoom="out" aria-label="缩小图谱">−</button><button type="button" data-zoom="reset">复位</button><button type="button" data-zoom="in" aria-label="放大图谱">＋</button></div><div class="graph-viewport" data-graph-viewport><div class="graph-stage" style="width:' + scaledSize + 'px;height:' + scaledSize + 'px"><div class="graph-world" style="width:' + canvasSize + 'px;height:' + canvasSize + 'px;transform:scale(' + state.graphZoom + ')"><svg class="graph-links" viewBox="0 0 ' + canvasSize + ' ' + canvasSize + '" aria-hidden="true"><defs><marker id="graph-arrow" markerWidth="8" markerHeight="8" refX="7" refY="4" orient="auto"><path d="M0,0 L8,4 L0,8 Z"/></marker></defs>' + edgeHtml + '</svg>' + nodeHtml + '</div></div></div><p class="graph-help">' + (state.graphMode === 'entities' ? '这里显示关联度最高的核心实体；点击任一实体，展开观察其属性、关系和依赖。' : state.graphMode === 'focus' ? '正在观察实体“' + esc(state.entityFocus) + '”的关联知识；再次点击节点查看右侧详情。' : '点击节点聚焦关联通路；再次点击已选节点查看右侧详情。') + (links.length ? ' · ' + links.length + ' 条关联' : '') + '</p>' + (state.graphMode === 'all' && hiddenCount ? '<button class="graph-more" type="button" data-graph-more>显示更多（当前 ' + visible.length + ' / ' + nodes.length + '）</button>' : (state.graphMode === 'all' && state.graphLimit > 30 && visible.length > 30 ? '<button class="graph-more" type="button" data-graph-collapse>收起为精选 30 个节点</button>' : ''));
    graph.querySelectorAll('[data-node-index]').forEach(function (button) { button.addEventListener('click', function () { var index = Number(this.dataset.nodeIndex); if (state.graphMode === 'entities') { state.entityFocus = visible[index].label; state.graphMode = 'focus'; state.graphSelection = null; renderGraph(nodes); } else if (state.graphSelection === index) openNodeDetail(visible[index]); else { state.graphSelection = index; renderGraph(nodes); } }); });
    graph.querySelectorAll('[data-zoom]').forEach(function (button) { button.addEventListener('click', function () { var action = this.dataset.zoom; state.graphZoom = action === 'reset' ? 1 : Math.max(.45, Math.min(2.6, state.graphZoom * (action === 'in' ? 1.2 : 1 / 1.2))); renderGraph(nodes); }); });
    var viewport = graph.querySelector('[data-graph-viewport]'), drag = null;
    viewport.addEventListener('pointerdown', function (event) { if (event.target.closest('.graph-node')) return; drag = { x:event.clientX, y:event.clientY, left:viewport.scrollLeft, top:viewport.scrollTop }; viewport.setPointerCapture(event.pointerId); viewport.classList.add('is-panning'); });
    viewport.addEventListener('pointermove', function (event) { if (!drag) return; viewport.scrollLeft = drag.left - (event.clientX - drag.x); viewport.scrollTop = drag.top - (event.clientY - drag.y); });
    viewport.addEventListener('pointerup', function () { drag = null; viewport.classList.remove('is-panning'); });
    viewport.addEventListener('wheel', function (event) { event.preventDefault(); state.graphZoom = Math.max(.45, Math.min(2.6, state.graphZoom * (event.deltaY < 0 ? 1.12 : 1 / 1.12))); renderGraph(nodes); }, { passive:false });
    graph.querySelectorAll('[data-graph-mode]').forEach(function (button) { button.addEventListener('click', function () { state.graphMode = this.dataset.graphMode; state.entityFocus = null; state.graphSelection = null; state.graphZoom = 1; renderGraph(nodes); }); });
    var more = graph.querySelector('[data-graph-more]'); if (more) more.addEventListener('click', function () { state.graphLimit += 30; state.graphSelection = null; render(); });
    var collapse = graph.querySelector('[data-graph-collapse]'); if (collapse) collapse.addEventListener('click', function () { state.graphLimit = 30; state.graphSelection = null; render(); });
  }
  function openNodeDetail(node) {
    if (!node) return;
    $('#detail-kind').textContent = node.scope === 'collective' ? '集体智慧 · ' + node.kind : 'Bot 本体 · ' + node.kind;
    $('#node-detail-title').textContent = node.label;
    $('#detail-content').textContent = node.content;
    var bot = state.data.bots.find(function (item) { return item.id === node.botId; });
    $('#detail-meta').innerHTML = '<span>来源范围</span><strong>' + esc(node.scope === 'collective' ? '团队协作蒸馏' : (bot ? bot.name : '独立 Bot')) + '</strong>'
      + (node.confidence != null ? '<span>置信度</span><strong>' + Math.round(node.confidence * 100) + '%</strong>' : '')
      + '<span>更新时间</span><strong>' + time(node.updatedAt) + '</strong>'
      + (node.sourceSummary ? '<span>来源概述</span><strong>' + esc(node.sourceSummary) + '</strong>' : '');
    var related = (node.relations || []).map(function (relation) { return '<li><span>' + esc(relation.type || '相关') + '</span><strong>' + esc(relation.label) + '</strong></li>'; }).join('');
    $('#detail-relations').innerHTML = related ? '<h3>关联知识</h3><ul>' + related + '</ul>' : '<p class="no-relations">当前节点没有显式关联节点</p>';
    $('#node-detail-modal').classList.remove('hidden');
    $('#node-detail-modal').querySelector('.detail-close').focus();
  }
  function closeNodeDetail() { $('#node-detail-modal').classList.add('hidden'); }
  function rawMemories() { if (state.scope === 'collective') return []; var list = state.raw || []; return list.filter(function (m) { return m.botId === state.scope; }); }
  function renderList(nodes) { var items = state.tab === 'raw' ? rawMemories() : nodes; var list = $('#memory-list'); if (!items.length) { list.innerHTML = '<div class="empty"><strong>' + (state.tab === 'raw' ? '暂无长期记忆' : '暂无本体化节点') + '</strong><p>' + (state.tab === 'raw' ? 'Bot 的独立长期记忆会在这里显示。' : '开始同步后会在这里形成可维护的知识节点。') + '</p></div>'; return; }
    list.innerHTML = items.map(function (item) { var isRaw = state.tab === 'raw'; return '<article class="memory"><div class="memory-head"><strong>' + esc(isRaw ? item.category : item.label) + '</strong><span class="badge">' + esc(isRaw ? '原始记忆' : item.kind) + '</span>' + (!isRaw && item.confidence != null ? '<span class="confidence">置信度 ' + Math.round(item.confidence * 100) + '%</span>' : '') + '</div><p>' + esc(item.content) + '</p>' + (!isRaw && item.sourceSummary ? '<small>来源：' + esc(item.sourceSummary) + '</small>' : '') + '<small>更新于 ' + time(item.updatedAt) + '</small></article>'; }).join(''); }
  function render() { if (!state.data) return; var nodes = nodeForScope(); $('#view-title').textContent = title(); $('#view-kicker').textContent = state.scope === 'collective' ? '全体 Bot 共同整理的可共享本体' : '每位 Bot 的独立本体'; $('#node-count').textContent = nodes.length + ' 个节点'; renderScopes(); renderGraph(nodes); renderList(nodes); document.querySelectorAll('.tab').forEach(function (tab) { var active = tab.dataset.tab === state.tab; tab.classList.toggle('active', active); tab.setAttribute('aria-selected', String(active)); }); }
  function renderRun(run) { state.run = run; var visible = run && (run.status === 'queued' || run.status === 'running'); $('#sync-panel').classList.toggle('hidden', !visible); $('#sync-status').textContent = run ? (run.status === 'completed' ? '上次同步 ' + time(run.updatedAt) : run.detail) : '尚未同步'; if (!visible) return; $('#sync-title').textContent = run.detail || '正在同步知识'; $('#sync-detail').textContent = (run.phase || '') + ' · ' + (run.progress || 0) + '%'; $('#sync-bar').style.width = (run.progress || 0) + '%'; $('#sync-events').innerHTML = (run.events || []).slice(-12).reverse().map(function (event) { return '<li><strong>' + esc(event.title || event.type) + '</strong><small>' + esc(event.detail || '') + ' · ' + time(event.at) + '</small></li>'; }).join(''); }
  function load() { return Promise.all([fetch('/api/knowledge-space').then(function (r) { return r.json(); }), fetch('/api/bot-memories').then(function (r) { return r.json(); })]).then(function (values) { state.data = values[0]; state.raw = values[1].memories || []; var run = (state.data.runs || [])[0] || null; renderRun(run); render(); if (run && (run.status === 'queued' || run.status === 'running')) poll(run.id); }); }
  function poll(id) { clearInterval(state.poll); var tick = function () { fetch('/api/knowledge-space/sync/' + encodeURIComponent(id)).then(function (r) { return r.json(); }).then(function (data) { if (!data.run) return; renderRun(data.run); if (['completed','failed','cancelled'].includes(data.run.status)) { clearInterval(state.poll); state.poll = null; load(); } }); }; tick(); state.poll = setInterval(tick, 1500); }
  $('#sync-button').addEventListener('click', function () { var button = this; button.disabled = true; fetch('/api/knowledge-space/sync', { method:'POST', headers:headers(), body:JSON.stringify({ base_url: settings().baseUrl, model: settings().model }) }).then(function (r) { return r.json().then(function (data) { if (!r.ok) throw new Error(data.error && data.error.message || '同步无法启动'); return data; }); }).then(function (data) { renderRun(data.run); poll(data.run.id); }).catch(function (error) { $('#sync-status').textContent = error.message; }).finally(function () { button.disabled = false; }); });
  $('#cancel-sync').addEventListener('click', function () { if (!state.run) return; fetch('/api/knowledge-space/sync/' + encodeURIComponent(state.run.id) + '/cancel', { method:'POST' }); });
  document.querySelectorAll('.tab').forEach(function (tab) { tab.addEventListener('click', function () { state.tab = this.dataset.tab; render(); }); });
  document.querySelectorAll('[data-close-detail]').forEach(function (button) { button.addEventListener('click', closeNodeDetail); });
  document.addEventListener('keydown', function (event) { if (event.key === 'Escape' && !$('#node-detail-modal').classList.contains('hidden')) closeNodeDetail(); });
  // 知识空间是面向维护与审阅的白色工作台，固定使用与 Home 白色态一致的主题，
  // 不因浏览器残留的深色偏好而变成另一套产品视觉。
  document.documentElement.dataset.theme = 'light';
  load().catch(function (error) { $('#graph').innerHTML = '<div class="empty"><strong>知识空间暂时无法加载</strong><p>' + esc(error.message) + '</p></div>'; });
}());
