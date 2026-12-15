(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.GrokBotTaskIntent = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const timePattern = /(?:(今天|明天|后天)\s*)?(上午|下午|晚上|早上|中午)?\s*(\d{1,2})(?:[:：](\d{2})|点(?:(\d{1,2})分?)?)/;

  function parseScheduledRequest(text, now = Date.now()) {
    const source = String(text || '').trim();
    const match = timePattern.exec(source);
    if (!match) return null;
    const before = source.slice(0, match.index);
    const after = source.slice(match.index + match[0].length);
    const cue = /(等下|等一下|稍后|到时候|届时|到点|提醒我|定时|安排在|计划在|schedule|remind me|later)/i.test(source)
      || /^(?:\s*[，,:：]?\s*)(给我|帮我|提醒我|通知我|播报|发送|执行)/.test(after)
      || /(?:at|by)\s*$/i.test(before);
    if (!cue) return null;

    let hour = Number(match[3]);
    const minute = Number(match[4] || match[5] || 0);
    const period = match[2] || '';
    if (hour > 23 || minute > 59) return { matched: true, error: '时间格式无效，请重新指定时间。' };
    if (/下午|晚上|中午/.test(period) && hour < 12) hour += 12;
    if (/上午|早上/.test(period) && hour === 12) hour = 0;

    const nowDate = new Date(now);
    const date = new Date(nowDate.getFullYear(), nowDate.getMonth(), nowDate.getDate());
    if (match[1] === '明天') date.setDate(date.getDate() + 1);
    if (match[1] === '后天') date.setDate(date.getDate() + 2);
    const runAt = new Date(date.getFullYear(), date.getMonth(), date.getDate(), hour, minute, 0, 0);
    if (runAt.getTime() <= now) return { matched: true, error: '指定时间已经过去了，请给我一个未来的时间；我没有立即执行这个任务。' };

    let task = source.replace(match[0], ' ')
      .replace(/你好[，,。]?/g, ' ')
      .replace(/我(?:需要|希望)你|麻烦你|请你|请帮我|请|等一下|等下|稍后|到时候|届时|今天|明天|后天|提醒我|通知我|安排在|计划在|schedule|remind me/gi, ' ')
      .replace(/^[\s，,。；;]*(?:给我一个|给我一份|给我一条|给我|帮我一个|帮我一份|帮我|在|于)?\s*/i, '')
      .replace(/[\s，,。；;]+$/g, '')
      .replace(/\s+/g, ' ')
      .trim();
    if (!task) return { matched: true, error: '请补充到点后要执行的具体内容；我不会现在就执行。' };

    const yyyy = String(runAt.getFullYear()).padStart(4, '0');
    const mm = String(runAt.getMonth() + 1).padStart(2, '0');
    const dd = String(runAt.getDate()).padStart(2, '0');
    const hh = String(hour).padStart(2, '0');
    const min = String(minute).padStart(2, '0');
    return {
      matched: true,
      task,
      name: task.slice(0, 60) || 'One-time task',
      time: hh + ':' + min,
      date: yyyy + '-' + mm + '-' + dd,
      timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Shanghai',
      runAt: runAt.getTime()
    };
  }

  return { parseScheduledRequest };
});
