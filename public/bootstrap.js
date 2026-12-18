(async function () {
  const toast = document.getElementById('toast');
  try {
    const response = await fetch('/api/state');
    if (!response.ok) throw new Error('HTTP ' + response.status);
    const remote = await response.json();
    let state = remote.state;
    // IDs from the development/test fixtures must never be imported into a real sidebar.
    const sampleBotIds = new Set(['bot-one', 'bot-two']);
    const sampleRoutineIds = new Set(['routine-1', 'routine-live', 'demo-routine']);
    const withoutSamples = value => ({
      bots: (value.bots || []).filter(bot => bot && !sampleBotIds.has(bot.id)),
      routines: (value.routines || []).filter(routine => routine && !sampleRoutineIds.has(routine.id) && !sampleBotIds.has(routine.botId))
    });
    const readLegacy = key => { try { const value = localStorage.getItem(key); return value ? JSON.parse(value) : null; } catch { return null; } };
    const oldBots = readLegacy('gb:bots');
    if (!remote.initialized) {
      const oldSettings = readLegacy('gb:settings') || {};
      const oldRoutines = readLegacy('gb:routines');
      const oldActive = readLegacy('gb:active');
      const onboarded = readLegacy('gb:onboarded');
      const legacyApiKey = oldSettings.apiKey || sessionStorage.getItem('gb:apiKey') || '';
      if (legacyApiKey) sessionStorage.setItem('gb:apiKey', legacyApiKey);
      state = {
        bots: Array.isArray(oldBots) ? withoutSamples({ bots: oldBots }).bots : [],
        routines: Array.isArray(oldRoutines) ? withoutSamples({ routines: oldRoutines }).routines : [],
        active: oldActive || null,
        settings: Object.fromEntries(Object.entries(oldSettings).filter(([key]) => key !== 'apiKey')),
        onboarded: !!onboarded
      };
      if (oldBots || oldRoutines || oldSettings.model) {
        const saved = await fetch('/api/state', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(state) });
        if (!saved.ok) throw new Error('Could not migrate browser data');
        ['gb:settings', 'gb:bots', 'gb:routines', 'gb:active', 'gb:onboarded'].forEach(key => localStorage.removeItem(key));
      }
    } else if (Array.isArray(oldBots)) {
      const known = new Set((state.bots || []).map(bot => bot.id));
      const additions = withoutSamples({ bots: oldBots }).bots.filter(bot => !known.has(bot.id));
      const importQuestion = window.GrokBotI18n && window.GrokBotI18n.locale === 'en'
        ? 'Found ' + additions.length + ' Bot(s) saved by this browser but not in SQLite. Add them without replacing existing Bots?'
        : '发现此浏览器保存了 ' + additions.length + ' 个 SQLite 中没有的机器人。要在保留现有机器人的前提下导入吗？';
      if (additions.length && window.confirm(importQuestion)) {
        state.bots = (state.bots || []).concat(additions);
        const oldRoutines = readLegacy('gb:routines') || [];
        const knownRoutines = new Set((state.routines || []).map(routine => routine.id));
        state.routines = (state.routines || []).concat(withoutSamples({ routines: oldRoutines }).routines.filter(routine => !knownRoutines.has(routine.id)));
        const saved = await fetch('/api/state', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(state) });
        if (!saved.ok) throw new Error('Could not import browser-saved Bots');
        ['gb:settings', 'gb:bots', 'gb:routines', 'gb:active', 'gb:onboarded'].forEach(key => localStorage.removeItem(key));
      }
    }
    state = state || { bots: [], routines: [], settings: {} };
    state.settings = Object.assign({ language: 'zh-CN' }, state.settings || {});
    if (window.GrokBotI18n) window.GrokBotI18n.setLocale(state.settings.language);
    window.serverState = state;
    window.sessionApiKey = sessionStorage.getItem('gb:apiKey') || '';
    const app = document.createElement('script');
    // Avoid a stale cached frontend after a server-side bug fix. The server
    // remains the source of truth; this only versions the static script URL.
    app.src = '/app.js?v=' + encodeURIComponent(Date.now().toString(36));
    document.body.appendChild(app);
  } catch (error) {
    toast.textContent = 'Could not load server data: ' + error.message + '. Check that StellaSmartBot is running, then refresh.';
    toast.classList.remove('hidden');
  }
})();
