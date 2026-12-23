(() => {
  const $ = selector => document.querySelector(selector);
  const number = value => new Intl.NumberFormat('zh-CN', { maximumFractionDigits: 0 }).format(value || 0);
  const ratioText = value => value == null ? '—' : `${value.toFixed(2)} : 1`;
  const anomalyAt = item => item.input + item.output >= 100 && (item.input === 0 || item.output / item.input < 0.25 || item.output / item.input > 4);
  const charts = [];
  const optionFor = series => {
    const anomaly = series.filter(anomalyAt);
    return {
      color: ['#9ab7e8', '#71a58a'], animation: false,
      tooltip: { trigger: 'axis', backgroundColor: '#fff', borderColor: '#dce2ea', textStyle: { color: '#202631' }, formatter(params) { const item = series[params[0]?.dataIndex]; if (!item) return ''; const ratio = item.input ? (item.output / item.input).toFixed(2) : '—'; return `${item.day}<br/>输入：${number(item.input)}（估算）<br/>输出：${number(item.output)}（估算）<br/>输出 / 输入：${ratio}${anomalyAt(item) ? '<br/><span style="color:#c9343d">异常点：偏离预警阈值</span>' : ''}`; } },
      legend: { top: 0, data: ['输入量（柱）', '输出量（柱）', '输入趋势', '输出趋势'], textStyle: { color: '#66707d', fontSize: 11 } },
      grid: { left: 48, right: 18, top: 47, bottom: 50 },
      xAxis: { type: 'category', data: series.map(item => item.day.slice(5)), axisLabel: { color: '#737d89', fontSize: 10, interval: 4 }, axisLine: { lineStyle: { color: '#dce2ea' } }, axisTick: { show: false } },
      yAxis: { type: 'value', name: '估算 token', nameTextStyle: { color: '#77818d', fontSize: 10 }, axisLabel: { color: '#77818d', fontSize: 10 }, splitLine: { lineStyle: { color: '#edf0f4' } } },
      dataZoom: [{ type: 'inside', start: 0, end: 100, zoomOnMouseWheel: true }, { type: 'slider', height: 17, bottom: 8, borderColor: '#e3e8ef', fillerColor: 'rgba(37,99,235,.12)', textStyle: { color: '#77818d', fontSize: 9 } }],
      series: [
        { name: '输入量（柱）', type: 'bar', data: series.map(item => item.input), barMaxWidth: 10, itemStyle: { borderRadius: [3, 3, 0, 0] }, emphasis: { focus: 'series' } },
        { name: '输出量（柱）', type: 'bar', data: series.map(item => item.output), barMaxWidth: 10, itemStyle: { borderRadius: [3, 3, 0, 0] }, emphasis: { focus: 'series' } },
        { name: '输入趋势', type: 'line', data: series.map(item => item.input), showSymbol: false, smooth: 0.22, lineStyle: { width: 2, color: '#2563eb' } },
        { name: '输出趋势', type: 'line', data: series.map(item => item.output), showSymbol: false, smooth: 0.22, lineStyle: { width: 2, color: '#168353' }, markPoint: { symbol: 'pin', symbolSize: 39, label: { formatter: '异常', color: '#fff', fontSize: 8 }, itemStyle: { color: '#c9343d' }, data: anomaly.map(item => ({ coord: [item.day.slice(5), item.output], name: '异常点' })) } }
      ]
    };
  };
  function makeChart(node, series) { if (!window.echarts || !node) return; const chart = echarts.init(node); chart.setOption(optionFor(series)); charts.push(chart); }
  function render(data) {
    $('#monitor-basis').textContent = data.basis;
    const summary = data.summary;
    const cards = [
      ['输入估算', number(summary.inputTokens), '近 30 天 · 估算 token'],
      ['输出估算', number(summary.outputTokens), '近 30 天 · 估算 token'],
      ['全队输出 / 输入', ratioText(summary.ratio), '输出估算量 ÷ 输入估算量'],
      ['触发告警', `${summary.anomalyBots} 个 Bot`, '基于最低样本量与比例阈值']
    ];
    $('#monitor-kpis').innerHTML = cards.map(([label, value, hint]) => `<article class="monitor-kpi"><span>${label}</span><strong>${value}</strong><small>${hint}</small></article>`).join('');
    const alerts = data.bots.filter(bot => bot.anomaly);
    $('#alert-count').textContent = `${alerts.length} 项`;
    $('#alert-list').innerHTML = alerts.length ? alerts.map(bot => {
      const reason = bot.ratio == null ? '存在输入，但近 30 天没有已保存的 Bot 输出' : bot.ratio < 0.25 ? `输出 / 输入比为 ${bot.ratio.toFixed(2)}，低于 0.25 预警线` : `输出 / 输入比为 ${bot.ratio.toFixed(2)}，高于 4.00 预警线`;
      return `<article class="monitor-alert-card"><span class="alert-mark" aria-hidden="true">!</span><div><strong>${bot.name} · 比例异常</strong><p>${reason}。输入 ${number(bot.inputTokens)}、输出 ${number(bot.outputTokens)}。建议检查保存记录、回答是否被截断及该 Bot 的任务类型。</p><a href="#bot-${encodeURIComponent(bot.id)}">查看趋势图 →</a></div></article>`;
    }).join('') : '<div class="monitor-empty">当前没有达到阈值的异常。没有告警不等于已经验证输出质量。</div>';
    makeChart($('#total-chart'), data.daily);
    $('#bot-chart-list').innerHTML = data.bots.map(bot => `<article class="bot-chart-card" id="bot-${encodeURIComponent(bot.id)}"><div class="bot-chart-head"><div><h3>${bot.name}</h3><p>${bot.role || '团队成员'} · 用户 ${number(bot.inputMessages)} 条 / Bot ${number(bot.outputMessages)} 条</p></div><span class="ratio-badge ${bot.anomaly ? 'alert' : ''}">输出 / 输入 ${ratioText(bot.ratio)}${bot.anomaly ? ' · 异常' : ''}</span></div><div class="bot-mini-chart" role="img" aria-label="${bot.name} 最近 30 天输入输出柱状量、趋势及异常点"></div></article>`).join('') || '<div class="monitor-empty">数据库中尚无 Bot 对话。</div>';
    data.bots.forEach((bot, index) => makeChart(document.querySelectorAll('.bot-mini-chart')[index], bot.series));
    requestAnimationFrame(() => charts.forEach(chart => chart.resize()));
  }
  async function load() {
    $('#refresh-monitor').disabled = true; $('#refresh-monitor').textContent = '正在刷新…';
    charts.forEach(chart => chart.dispose()); charts.length = 0;
    try { const response = await fetch('/api/bot-io-metrics'); const data = await response.json(); if (!response.ok) throw new Error(data.error?.message || '读取监控数据失败'); render(data); }
    catch (error) { $('#monitor-kpis').innerHTML = `<div class="monitor-empty">${error.message} <button type="button" id="retry-monitor">重试</button></div>`; $('#retry-monitor')?.addEventListener('click', load); }
    finally { $('#refresh-monitor').disabled = false; $('#refresh-monitor').textContent = '刷新数据'; }
  }
  $('#refresh-monitor').addEventListener('click', load);
  let resizeTimer; window.addEventListener('resize', () => { clearTimeout(resizeTimer); resizeTimer = setTimeout(() => charts.forEach(chart => chart.resize()), 120); });
  load();
})();
