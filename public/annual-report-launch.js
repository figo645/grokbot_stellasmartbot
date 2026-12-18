(function () {
  'use strict';
  var dialog = document.createElement('dialog');
  dialog.setAttribute('aria-label', '年度惊喜报告');
  dialog.style.cssText = 'width:min(1200px,96vw);height:94vh;padding:0;border:1px solid #bca58b;border-radius:16px;background:#fbf5eb;';
  var close = document.createElement('button'); close.textContent = '关闭报告';
  close.style.cssText = 'position:absolute;right:18px;top:12px;z-index:2;padding:8px 18px;border:1px solid #bca58b;border-radius:20px;background:#fbf5eb;color:#392f35;cursor:pointer';
  var frame = document.createElement('iframe'); frame.title = '年度总结惊喜';
  frame.style.cssText = 'width:100%;height:100%;border:0;padding-top:48px;box-sizing:border-box;';
  dialog.append(close, frame); document.body.append(dialog);
  close.onclick = function () { dialog.close(); };
  function open(id) {
    frame.src = '/annual-report.html' + (id ? '?id=' + encodeURIComponent(id) : '');
    if (!dialog.open) dialog.showModal();
  }
  var requestHeaders = {};
  var modelSettings = {};
  async function reportAction(id, action) {
    var response = await fetch('/api/annual-reports/' + encodeURIComponent(id) + '/' + action, {
      method: 'POST', headers: Object.assign({ 'Content-Type': 'application/json' }, requestHeaders),
      body: action === 'resume' ? JSON.stringify({ model: modelSettings.model, base_url: modelSettings.baseUrl || undefined }) : '{}'
    });
    var data = await response.json();
    if (!response.ok) throw new Error(data.error?.message || '操作年度讨论失败');
  }
  window.addEventListener('message', function (event) {
    if (event.source !== frame.contentWindow || !event.data || event.data.type !== 'annual-report-action') return;
    reportAction(event.data.id, event.data.action)
      .then(function () { frame.contentWindow.postMessage({ type: 'annual-report-action-complete', action: event.data.action }, location.origin); })
      .catch(function (error) { frame.contentWindow.postMessage({ type: 'annual-report-action-error', message: error.message }, location.origin); });
  });
  document.getElementById('btn-annual-report').onclick = function () { open(); };
  window.StellaAnnualReport = {
    open: open,
    configure: function (headers, settings) { requestHeaders = headers || {}; modelSettings = settings || {}; },
    generate: async function (directorId, year, headers, modelSettings) {
      window.StellaAnnualReport.configure(headers, modelSettings);
      var response = await fetch('/api/annual-reports', { method: 'POST', headers: Object.assign({ 'Content-Type': 'application/json' }, headers), body: JSON.stringify({ directorId: directorId, year: year, model: modelSettings.model, base_url: modelSettings.baseUrl || undefined }) });
      var data = await response.json();
      if (!response.ok) throw new Error(data.error?.message || '无法发起年度报告');
      open(data.id); return data.id;
    }
  };
})();
