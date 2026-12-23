(function () {
  'use strict';
  var root = document.getElementById('report');
  var timer;
  var reportId = new URLSearchParams(location.search).get('id');
  function askParent(action) {
    if (!reportId || window.parent === window) { alert('请从 StellaSmartBot 主界面继续或暂停这次讨论。'); return; }
    window.parent.postMessage({ type: 'annual-report-action', id: reportId, action: action }, location.origin);
  }
  document.getElementById('pause-report').onclick = function () { askParent('pause'); };
  document.getElementById('resume-report').onclick = function () { askParent('resume'); };
  document.getElementById('export-pdf').onclick = function () { document.title = (document.title || 'StellaSmartBot') + ' · 年度报告'; window.print(); };
  window.addEventListener('message', function (event) {
    if (event.source === window.parent && event.data?.type === 'annual-report-action-error') alert(event.data.message);
    if (event.source === window.parent && event.data?.type === 'annual-report-action-complete') { clearTimeout(timer); poll(); }
  });
  function node(tag, className, text) {
    var element = document.createElement(tag);
    if (className) element.className = className;
    if (text !== undefined) element.textContent = text;
    return element;
  }
  function section(title) {
    var element = node('section', 'section');
    element.append(node('h2', '', title)); root.append(element); return element;
  }
  function fireworks() {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    var canvas = document.getElementById('fireworks');
    var ctx = canvas.getContext('2d');
    var width = canvas.width = innerWidth;
    var height = canvas.height = innerHeight;
    var particles = [];
    var started = performance.now();
    var lastBurst = 0;
    function frame(now) {
      ctx.clearRect(0, 0, width, height);
      if (now - started < 4500 && now - lastBurst > 500) {
        lastBurst = now;
        var x = width * (.15 + Math.random() * .7);
        var y = height * (.15 + Math.random() * .4);
        var color = ['#d6a64f', '#d08095', '#9676bb'][Math.floor(Math.random() * 3)];
        for (var i = 0; i < 65; i++) {
          var angle = i * Math.PI * 2 / 65;
          var speed = 1 + Math.random() * 3;
          particles.push({ x: x, y: y, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed, life: 1, color: color });
        }
      }
      particles.forEach(function (p) {
        p.x += p.vx; p.y += p.vy; p.vy += .025; p.life -= .012;
        ctx.globalAlpha = Math.max(0, p.life); ctx.fillStyle = p.color;
        ctx.beginPath(); ctx.arc(p.x, p.y, 2, 0, Math.PI * 2); ctx.fill();
      });
      particles = particles.filter(function (p) { return p.life > 0; });
      if (now - started < 4500 || particles.length) requestAnimationFrame(frame);
      else { ctx.clearRect(0, 0, width, height); canvas.hidden = true; }
    }
    requestAnimationFrame(frame);
  }
  function portrait(name, role, color, boss) {
    var person = node('div', 'person' + (boss ? ' boss' : ''));
    person.style.setProperty('--coat', /^#[0-9a-f]{6}$/i.test(color) ? color : '#675273');
    var figure = node('div', 'portrait');
    ['hair', 'face', 'jacket'].forEach(function (part) { figure.append(node('div', part)); });
    person.append(figure, node('strong', '', name), node('small', '', role)); return person;
  }
  function render(report) {
    root.replaceChildren();
    document.title = report.year + ' · ' + report.title + ' · StellaSmartBot';
    var hero = node('section', 'hero');
    hero.append(node('p', 'eyebrow', report.year + ' · FROM YOUR AI TEAM'), node('h1', '', report.title), node('p', '', report.introduction), node('small', '', '基于所选小队 ' + report.observations.length + ' 位 Bot 与 ' + report.conversationCount + ' 条年度用户消息。长期记忆作为跨年背景。'));
    root.append(hero);
    var letters = node('div', 'letters');
    report.observations.forEach(function (view) {
      var letter = node('article', 'letter');
      letter.append(node('h3', '', view.name + ' 眼中的你'), node('p', '', view.impression), node('blockquote', '', '“' + view.message + '”'), node('p', '', '未来，我期待与你一起' + view.expectation), node('small', '', view.evidence), node('p', 'signature', view.name + ' · ' + view.role));
      letters.append(letter);
    });
    section('有些温柔，藏在一起走过的日常里').append(letters);
    [['你最常追问的事', report.questions], ['我们眼中的你', report.traits]].forEach(function (pair) {
      var wall = node('div', 'wordwall');
      pair[1].forEach(function (word) { var item = node('span', '', word.text); item.style.fontSize = (16 + word.weight * 2.4) + 'px'; wall.append(item); });
      var container = section(pair[0]); container.append(wall, node('small', '', '字号表示团队归纳的主题显著度，供回顾参考。'));
    });
    var abilitySection = section('你的能力版图，与下一年的生长方向');
    abilitySection.append(node('div', 'ability-root', '老板 · 决策与成长'));
    var graph = node('div', 'abilities');
    report.abilities.forEach(function (ability) {
      var branch = node('article', 'ability');
      branch.append(node('h3', '', ability.name), node('p', '', ability.strength), node('small', '', ability.evidence));
      var improvement = node('div', 'improve'); improvement.append(node('strong', '', '下一步成长'), node('p', '', ability.improvement)); branch.append(improvement); graph.append(branch);
    });
    abilitySection.append(graph);
    var scoreSection = section('如果给这一年的你写一张成绩单');
    var score = node('div', 'score'); score.append(node('div', 'score-number', report.score + '/100'));
    var deductions = node('div', 'deductions');
    report.deductions.forEach(function (item) { var row = node('div', 'deduction'); row.append(node('strong', '', '−' + item.points + ' 分 · ' + item.reason), node('p', '', item.evidence)); deductions.append(row); });
    score.append(deductions); scoreSection.append(score, node('p', 'muted', '这是 AI 小队基于现有互动给出的主观协作评价。资料覆盖有限，经营成果与人格判断仍需你结合真实情况核对。'));
    var family = section('留一张合影，纪念我们并肩的这一年');
    var group = node('div', 'group'); group.append(portrait('老板', '我们的同行者', '#414d67', true));
    report.observations.forEach(function (view) { group.append(portrait(view.name, view.role, view.color, false)); });
    family.append(group, node('p', 'muted', 'AI 团队角色插画 · 老板外貌为示意。'));
    var birthday = node('div', 'cake-scene');
    var cake = node('div', 'cake'); cake.setAttribute('role', 'img'); cake.setAttribute('aria-label', '点着生日蜡烛的粉色生日蛋糕'); cake.append(node('div', 'candle'));
    birthday.append(cake, node('h2', '', '1 月 3 日，生日快乐。'), node('p', '', '愿下一岁的你，仍然有探索的勇气，也有被温柔接住的片刻。'), node('small', '', '来自 StellaSmartBot 的全体 AI 同事'));
    family.append(birthday);
    var discussion = document.createElement('details'); discussion.append(node('summary', '', '看看她们筹备这份报告时说了什么'));
    (report.discussion || report.observations).forEach(function (view) { var line = node('div', 'discussion'); line.append(node('strong', '', view.name), node('p', '', view.text || view.discussion)); discussion.append(line); }); root.append(discussion);
    document.getElementById('download').hidden = false;
    document.getElementById('export-pdf').hidden = false;
    fireworks();
  }
  async function poll() {
    try {
      var response = await fetch('/api/annual-reports/' + encodeURIComponent(reportId));
      var record = await response.json();
      if (!response.ok) throw new Error(record.error?.message || '无法读取报告');
      var pauseButton = document.getElementById('pause-report');
      var resumeButton = document.getElementById('resume-report');
      pauseButton.hidden = record.status !== 'generating';
      resumeButton.hidden = !['paused', 'failed'].includes(record.status);
      if (record.status === 'completed') { render(record.data); return; }
      if (record.status === 'failed') {
        root.replaceChildren(node('h1', '', '这次共创尚未完成'), node('p', '', record.error || '请返回聊天重新安排。'));
        (record.discussion || []).forEach(function (entry) {
          var line = node('article', 'discussion');
          line.append(node('strong', '', entry.name), node('p', '', entry.text)); root.append(line);
        });
        return;
      }
      document.getElementById('progress').textContent = record.progress;
      var live = document.getElementById('live-discussion');
      if (live) {
        live.hidden = !(record.discussion || []).length;
        live.replaceChildren(node('h2', '', record.status === 'paused' ? '小队讨论已暂停' : record.status === 'pause_requested' ? '正在安全暂停' : '小队正在一起准备'), node('p', 'muted', '当前：' + record.progress));
        (record.discussion || []).forEach(function (entry) {
          var line = node('article', 'discussion');
          line.append(node('strong', '', entry.name + (entry.role ? ' · ' + entry.role : '')), node('p', '', entry.text));
          live.append(line);
        });
      }
      if (record.status !== 'paused') timer = setTimeout(poll, 1800);
    } catch (error) { root.replaceChildren(node('h1', '', '这份心意，还需要一点时间。'), node('p', '', error.message)); }
  }
  async function history() {
    clearTimeout(timer);
    try {
      var response = await fetch('/api/annual-reports');
      if (!response.ok) throw new Error('无法读取报告列表');
      var result = await response.json(); root.replaceChildren(node('h1', '', '我们一起走过的年份'));
      if (result.nextTrigger && result.nextTrigger.status !== 'completed') {
        var due = new Intl.DateTimeFormat('zh-CN', { timeZone: 'Asia/Shanghai', year: 'numeric', month: 'long', day: 'numeric', hour: '2-digit', minute: '2-digit' }).format(new Date(result.nextTrigger.dueAt));
        root.append(node('p', 'annual-trigger-note', '跨年自动生成：计划于 ' + due + ' 生成 ' + result.nextTrigger.year + ' 年度报告。需要服务端持续运行，并已配置模型 API Key 与总监机器人。'));
      }
      result.reports.forEach(function (report) { var link = node('a', 'report-link', report.year + ' 年度总结 · ' + ({ generating: report.progress, completed: '打开惊喜', failed: '生成未完成' })[report.status]); link.href = '/annual-report.html?id=' + encodeURIComponent(report.id); root.append(link); });
      if (!result.reports.length) root.append(node('p', '', '向总监说“给我一份年度总结”，让小队准备第一份报告。'));
    } catch (error) { root.replaceChildren(node('p', '', error.message)); }
  }
  document.getElementById('history').onclick = history;
  document.getElementById('download').onclick = async function () {
    try {
      var css = await fetch('/annual-report.css').then(function (response) { if (!response.ok) throw new Error('无法读取报告样式'); return response.text(); });
      var html = '<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>' + document.title.replace(/&/g, '&amp;').replace(/</g, '&lt;') + '</title><style>' + css.replace(/@import[^;]+;/g, '') + '</style></head><body><canvas id="fireworks" aria-hidden="true"></canvas><main>' + root.innerHTML + '</main><script>(' + fireworks.toString() + ')();</script></body></html>';
      var url = URL.createObjectURL(new Blob([html], { type: 'text/html;charset=utf-8' }));
      var link = node('a'); link.href = url; link.download = 'StellaSmartBot-年度报告.html'; link.click(); setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
    } catch (error) { alert(error.message); }
  };
  if (reportId) poll(); else history();
})();
