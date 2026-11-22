'use strict';
// G4V1N world record: the highest score anyone has reached, shared through a tiny
// Google Apps Script web app (see server/highscore.gs for the server side and setup).
//
// - On load the game asks the server for the current record (and caches it in this browser).
// - When a game ends with a score above the record, it sends the score; the server stores it
//   and emails the game's owner.
// - With no URL set, or offline, everything still works: the record shown is the last one
//   this browser saw, or RECORD_FALLBACK.

window.HIGHSCORE = (() => {
  // Paste your Apps Script web app URL here (ends in /exec). Empty = feature off.
  const URL = 'https://script.google.com/macros/s/AKfycbzGBXC7rYLIdm3xxEB-4hhTCCAYD5E-rxVLQpQWM_B1sxYCNS4UuocIw1uQ5u4MxG0SxQ/exec';
  // Shown until the server has answered at least once (e.g. offline, or before setup)
  const RECORD_FALLBACK = 0;

  const CACHE_KEY = 'g4v1n.worldRecord.v2';
  let record = RECORD_FALLBACK;
  try { record = Math.max(record, +localStorage.getItem(CACHE_KEY) || 0); } catch { /* ignore */ }

  function remember(n) {
    if (!(n > record)) return;
    record = n;
    try { localStorage.setItem(CACHE_KEY, String(n)); } catch { /* ignore */ }
  }

  function refresh() {
    if (!URL) return;
    fetch(URL)
      .then(r => r.json())
      .then(d => remember(+d.best || 0))
      .catch(() => { /* offline or blocked: keep the cached record */ });
  }

  // Returns true when this score beats the record (the game shows "NEW WORLD RECORD!").
  function submit(score) {
    if (!(score > record)) return false;
    remember(score);
    if (URL) {
      // text/plain keeps this a "simple" request, so no CORS preflight is needed
      fetch(URL, { method: 'POST', headers: { 'Content-Type': 'text/plain' },
        body: JSON.stringify({ score }) })
        .then(r => r.json())
        .then(d => remember(+d.best || 0))
        .catch(() => { /* ignore */ });
    }
    return true;
  }

  refresh();
  return {
    get record() { return record; },
    get online() { return !!URL; },
    refresh,
    submit,
  };
})();
