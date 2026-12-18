'use strict';

const { spawn } = require('node:child_process');
const WebSocket = require('ws');

const REALTIME_URL = 'wss://openspeech.bytedance.com/api/v3/speech-to-text/realtime';
const MAX_PCM_BYTES = 32 * 1024 * 1024;

function toPcm16(input, contentType = 'audio/webm', { spawnImpl = spawn } = {}) {
  return new Promise((resolve, reject) => {
    const inputFormat = contentType.includes('mp4') ? 'mov' : contentType.includes('ogg') ? 'ogg' : 'webm';
    const args = ['-nostdin', '-hide_banner', '-loglevel', 'error', '-f', inputFormat, '-i', 'pipe:0', '-vn', '-ac', '1', '-ar', '16000', '-acodec', 'pcm_s16le', '-f', 's16le', 'pipe:1'];
    const child = spawnImpl('ffmpeg', args, { stdio: ['pipe', 'pipe', 'pipe'] });
    const chunks = [];
    let size = 0;
    let errorText = '';
    child.stdout.on('data', chunk => {
      size += chunk.length;
      if (size > MAX_PCM_BYTES) {
        child.kill();
        reject(new Error('语音过长，请分段后重试。'));
        return;
      }
      chunks.push(chunk);
    });
    child.stderr.on('data', chunk => { errorText = (errorText + chunk.toString()).slice(-2000); });
    child.once('error', error => reject(new Error('无法启动 FFmpeg 语音转换：' + error.message)));
    child.once('close', code => {
      if (code !== 0) return reject(new Error('语音格式转换失败。' + errorText));
      const pcm = Buffer.concat(chunks);
      if (!pcm.length || pcm.length % 2) return reject(new Error('没有从录音中取得有效语音。'));
      resolve(pcm);
    });
    child.stdin.end(input);
  });
}

function transcribePcm(pcm, apiKey, { WebSocketImpl = WebSocket, timeoutMs = 75000 } = {}) {
  if (!apiKey) return Promise.reject(new Error('服务端尚未配置 SAUC_API_KEY。'));
  return new Promise((resolve, reject) => {
    const socket = new WebSocketImpl(REALTIME_URL, { headers: { 'X-Api-Key': apiKey }, handshakeTimeout: 15000 });
    const timer = setTimeout(() => finish(new Error('语音识别超时，请稍后重试。')), timeoutMs);
    const transcripts = new Map();
    let opened = false;
    let settled = false;

    function finish(error, result) {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (socket.readyState === WebSocketImpl.OPEN || socket.readyState === WebSocketImpl.CONNECTING) socket.close();
      if (error) reject(error);
      else resolve(result);
    }

    socket.once('open', () => {
      socket.send(JSON.stringify({
        type: 'session.create',
        event_id: 'evt_' + crypto.randomUUID().replace(/-/g, ''),
        session: { type: 'transcription', audio: { input: {
          format: { type: 'pcm', rate: 16000 },
          transcription: { model: 'seed-asr-realtime-2.0', delay: 'high' },
          turn_detection: { type: 'server_vad', silence_duration_ms: 800 }
        } } },
        extension: { request: { enable_itn: true, enable_punc: true } }
      }));
    });

    socket.on('message', async raw => {
      let event;
      try { event = JSON.parse(raw.toString()); }
      catch { return finish(new Error('语音服务返回了无效响应。')); }
      if (event.type === 'session.created' && !opened) {
        opened = true;
        const chunkBytes = 16000 * 2 / 10;
        const started = Date.now();
        for (let offset = 0; offset < pcm.length; offset += chunkBytes) {
          const expectedTime = started + offset * 1000 / (16000 * 2);
          await new Promise(resolveDelay => setTimeout(resolveDelay, Math.max(0, expectedTime - Date.now())));
          if (settled) return;
          socket.send(JSON.stringify({
            type: 'input_audio_buffer.append',
            event_id: 'evt_' + crypto.randomUUID().replace(/-/g, ''),
            audio: pcm.subarray(offset, Math.min(offset + chunkBytes, pcm.length)).toString('base64')
          }));
        }
        socket.send(JSON.stringify({ type: 'session.close', event_id: 'evt_' + crypto.randomUUID().replace(/-/g, '') }));
      } else if (event.type === 'conversation.item.input_audio_transcription.completed') {
        transcripts.set(event.item_id || String(transcripts.size), event.transcript || '');
      } else if (event.type === 'session.failed') {
        finish(new Error(event.error?.message || '语音识别失败。'));
      } else if (event.type === 'error') {
        finish(new Error(event.error?.message || '语音识别请求被拒绝。'));
      } else if (event.type === 'session.closed') {
        finish(null, [...transcripts.values()].join('').trim());
      }
    });
    socket.once('error', error => finish(new Error('语音服务连接失败：' + error.message)));
    socket.once('unexpected-response', (_request, response) => finish(new Error('语音服务拒绝连接（HTTP ' + response.statusCode + '）。')));
    socket.once('close', () => { if (!settled) finish(new Error('语音服务提前关闭了连接。')); });
  });
}

async function transcribeAudio(input, contentType, apiKey, options) {
  const pcm = await toPcm16(input, contentType, options);
  return transcribePcm(pcm, apiKey, options);
}

function createRealtimeProxy(client, apiKey, { WebSocketImpl = WebSocket } = {}) {
  if (!apiKey) {
    client.send(JSON.stringify({ type: 'error', message: '服务端尚未配置 SAUC_API_KEY。' }));
    client.close();
    return;
  }
  const upstream = new WebSocketImpl(REALTIME_URL, { headers: { 'X-Api-Key': apiKey }, handshakeTimeout: 15000 });
  let opened = false;
  let closing = false;
  let clientRequestedClose = false;
  const pendingAudio = [];

  function appendAudio(pcm) {
    upstream.send(JSON.stringify({ type: 'input_audio_buffer.append', event_id: 'evt_' + crypto.randomUUID().replace(/-/g, ''), audio: pcm.toString('base64') }));
  }
  function requestClose() {
    if (closing || upstream.readyState !== WebSocketImpl.OPEN) return;
    closing = true;
    upstream.send(JSON.stringify({ type: 'session.close', event_id: 'evt_' + crypto.randomUUID().replace(/-/g, '') }));
  }

  function sendClient(event) {
    if (client.readyState === WebSocketImpl.OPEN) client.send(JSON.stringify(event));
  }
  function closeUpstream() {
    if (closing) return;
    closing = true;
    if (upstream.readyState === WebSocketImpl.OPEN || upstream.readyState === WebSocketImpl.CONNECTING) upstream.close();
  }
  upstream.once('open', () => {
    upstream.send(JSON.stringify({
      type: 'session.create',
      event_id: 'evt_' + crypto.randomUUID().replace(/-/g, ''),
      session: { type: 'transcription', audio: { input: {
        format: { type: 'pcm', rate: 16000 },
        transcription: { model: 'seed-asr-realtime-2.0', delay: 'low' },
        turn_detection: null
      } } },
      extension: { request: { enable_itn: true, enable_punc: true } }
    }));
  });
  upstream.on('message', raw => {
    let event;
    try { event = JSON.parse(raw.toString()); }
    catch { sendClient({ type: 'error', message: '语音服务返回了无效响应。' }); return; }
    if (event.type === 'session.created') {
      opened = true;
      while (pendingAudio.length) appendAudio(pendingAudio.shift());
      if (clientRequestedClose) requestClose();
    }
    sendClient({ type: 'volc_event', event });
    if (event.type === 'session.failed' || event.type === 'session.closed') client.close();
  });
  upstream.once('error', error => { sendClient({ type: 'error', message: '语音服务连接失败：' + error.message }); client.close(); });
  upstream.once('close', () => { if (client.readyState === WebSocketImpl.OPEN) client.close(); });
  client.on('message', (data, isBinary) => {
    if (isBinary) {
      const pcm = Buffer.from(data);
      if (!pcm.length || pcm.length % 2) return;
      if (!opened) {
        if (pendingAudio.length < 30) pendingAudio.push(pcm);
      } else if (upstream.readyState === WebSocketImpl.OPEN) appendAudio(pcm);
      return;
    }
    let command;
    try { command = JSON.parse(data.toString()); } catch { return; }
    if (command.type === 'close') {
      clientRequestedClose = true;
      if (opened) requestClose();
    }
  });
  client.once('close', closeUpstream);
}

module.exports = { toPcm16, transcribePcm, transcribeAudio, createRealtimeProxy };
