'use strict';

const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const { transcribePcm } = require('../voice-service');

class FakeSocket extends EventEmitter {
  static CONNECTING = 0;
  static OPEN = 1;
  constructor(url, options) {
    super();
    this.url = url;
    this.options = options;
    this.readyState = FakeSocket.CONNECTING;
    this.sent = [];
    process.nextTick(() => { this.readyState = FakeSocket.OPEN; this.emit('open'); });
  }
  send(raw) {
    const event = JSON.parse(raw);
    this.sent.push(event);
    if (event.type === 'session.create') {
      process.nextTick(() => this.emit('message', Buffer.from(JSON.stringify({ type: 'session.created' }))));
    }
    if (event.type === 'session.close') {
      process.nextTick(() => {
        this.emit('message', Buffer.from(JSON.stringify({ type: 'conversation.item.input_audio_transcription.completed', item_id: 'item-1', transcript: '你好，世界。' })));
        this.emit('message', Buffer.from(JSON.stringify({ type: 'session.closed' })));
      });
    }
  }
  close() { this.readyState = 3; }
}

async function main() {
  const pcm = Buffer.alloc(3200); // 100 ms at 16 kHz mono PCM16.
  let socket;
  const text = await transcribePcm(pcm, 'test-api-key', {
    WebSocketImpl: class extends FakeSocket { constructor(url, options) { super(url, options); socket = this; } },
    timeoutMs: 2000
  });
  assert.equal(text, '你好，世界。');
  assert.equal(socket.url, 'wss://openspeech.bytedance.com/api/v3/speech-to-text/realtime');
  assert.equal(socket.options.headers['X-Api-Key'], 'test-api-key');
  assert.deepEqual(socket.sent.map(event => event.type), ['session.create', 'input_audio_buffer.append', 'session.close']);
  assert.equal(socket.sent[0].session.audio.input.format.rate, 16000);
  assert.equal(socket.sent[0].session.audio.input.transcription.model, 'seed-asr-realtime-2.0');
  console.log('Realtime speech protocol tests passed');
}

main().catch(error => { console.error(error); process.exitCode = 1; });
