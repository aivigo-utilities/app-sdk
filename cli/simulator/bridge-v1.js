/**
 * Aivigo App Bridge v1. A utility's page loads it from its own origin (/_aivigo/bridge-v1.js) and talks to Aivigo with it:
 *
 *   const { theme, language, platform, view } = await aivigo.getContext();
 *   aivigo.onContextChange((context) => …);
 *   aivigo.toast('Đã lưu');
 *   aivigo.openChat('So giá vàng SJC và nhẫn trơn giúp tôi');   // fills the message box; the person sends it
 *   aivigo.resize(320);                                          // height of the card in chat
 *   const { token } = await aivigo.getSessionToken();            // needs "scopes" in aivigo-app.json
 *   const { text } = await aivigo.ai.complete({ prompt: 'Tóm tắt: …' });        // scope "ai.user_quota"
 *   await aivigo.storage.set('notes', [{ text: 'Mua sữa' }]);                    // scope "storage"
 *   const notes = await aivigo.storage.get('notes');                             // null when there is none
 *   await aivigo.storage.remove('notes');
 *
 * ai.complete also takes { messages: [{ role, content }], model: 'aivigo-fast' | 'aivigo-smart', max_tokens }. Storage holds
 * JSON per person: 100 keys, 32 KB each, 512 KB in all, deleted when they remove the utility.
 *
 * getSessionToken, ai and storage ask the person first, in Aivigo's own dialog, the first time and whenever the scopes
 * grow. The token lives 5 minutes: ask again for each use, send it only to your own server, and check its signature there.
 * "denied" means the person said no; do not ask again until they press something that needs it.
 *
 * Every call returns a promise. A refused call rejects with an error whose `code` says why: "not_supported" (this
 * version of Aivigo does not have it), "invalid_arguments", "timeout", and for ai and storage also "token_limit_reached",
 * "utility_daily_limit_reached", "content_blocked", "storage_full", "value_too_large", "rate_limited", "unavailable".
 */
(() => {
  'use strict';
  const VERSION = 1;
  const waiting = new Map();
  const listeners = new Set();
  let next = 1;

  // Mobile: the app adds a channel. Web: the page is in Aivigo's frame, which only Aivigo may do (frame-ancestors).
  const mobile = window.AivigoHost;
  const post = (message) => {
    if (mobile) mobile.postMessage(JSON.stringify(message));
    else if (window.parent !== window) window.parent.postMessage(message, '*');
    else throw Object.assign(new Error('This page is not open inside Aivigo'), { code: 'no_host' });
  };

  const receive = (message) => {
    if (!message || message.aivigo !== VERSION) return;
    if (message.event === 'context') {
      for (const fn of listeners) fn(message.context);
      return;
    }
    const call = waiting.get(message.id);
    if (!call) return;
    waiting.delete(message.id);
    clearTimeout(call.timer);
    if (message.error) call.reject(Object.assign(new Error(message.error.message), { code: message.error.code }));
    else call.resolve(message.result);
  };
  window.addEventListener('message', (event) => {
    if (!mobile && event.source === window.parent) receive(event.data);
  });

  const call = (method, params, timeoutMs = 10_000) =>
    new Promise((resolve, reject) => {
      const id = next++;
      const timer = setTimeout(() => {
        waiting.delete(id);
        reject(Object.assign(new Error('Aivigo did not answer'), { code: 'timeout' }));
      }, timeoutMs);
      waiting.set(id, { resolve, reject, timer });
      try {
        post({ aivigo: VERSION, id, method, params: params || {} });
      } catch (err) {
        clearTimeout(timer);
        waiting.delete(id);
        reject(err);
      }
    });

  window.aivigo = Object.freeze({
    version: VERSION,
    getContext: () => call('getContext'),
    onContextChange: (fn) => {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    toast: (text) => call('toast', { text }),
    openChat: (prompt) => call('openChat', { prompt }),
    resize: (height) => call('resize', { height }),
    getSessionToken: () => call('getSessionToken', {}, 300_000),
    ai: Object.freeze({
      complete: (request) => call('ai.complete', request, 300_000),
    }),
    storage: Object.freeze({
      get: (key) => call('storage.get', { key }, 300_000).then((answer) => answer.value),
      set: (key, value) => call('storage.set', { key, value }, 300_000),
      remove: (key) => call('storage.remove', { key }, 300_000),
    }),
    /** Used by the mobile app to answer. */
    _receive: mobile ? receive : undefined,
  });
})();
