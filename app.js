'use strict';
/* Apollo Guitar — practice studio. Supabase backend, GitHub Pages frontend. */
{
const SB_URL = 'https://uribrxfyriycdzglzqyy.supabase.co';
const SB_KEY = 'sb_publishable_T4_gebK9GRKPRc5QZTGXvQ_sfQ5pacL';
const DOMAIN = 'apolloguitar.app';
const PUBLIC_URL = 'https://apollodevelopment.io/guitar';
{ const qp = new URLSearchParams(location.search), th = qp.get('theme');
  if (th === 'dark' || th === 'light') document.documentElement.dataset.theme = th;
  if (qp.get('embed') === '1') document.documentElement.classList.add('embed'); }
const sb = window.supabase.createClient(SB_URL, SB_KEY, { auth: { persistSession: true, autoRefreshToken: true } });

/* ---------------- utils ---------------- */
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const pad = n => String(n).padStart(2, '0');
const dayKey = d => { d = new Date(d); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
const keyDate = k => new Date(k + 'T12:00:00');
const startOfDay = d => { d = new Date(d); d.setHours(0, 0, 0, 0); return d; };
const addDays = (d, n) => { d = new Date(d); d.setDate(d.getDate() + n); return d; };
const weekStart = d => { d = startOfDay(d); return addDays(d, -((d.getDay() + 6) % 7)); };
const fmtMin = s => { const m = Math.round((s || 0) / 60); return m < 60 ? m + 'm' : Math.floor(m / 60) + 'h ' + pad(m % 60) + 'm'; };
const fmtClock = s => `${Math.floor(s / 3600)}:${pad(Math.floor(s / 60) % 60)}:${pad(s % 60)}`;
const fmtDate = d => new Date(d).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });
const fmtDT = d => new Date(d).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
const pct = (a, b) => b > 0 ? Math.round(100 * a / b) : 0;
const ago = d => {
  if (!d) return 'never';
  const s = (Date.now() - new Date(d)) / 1000;
  if (s < 90) return 'just now'; if (s < 3600) return Math.round(s / 60) + ' min ago';
  if (s < 86400) return Math.round(s / 3600) + ' h ago'; return Math.round(s / 86400) + ' d ago';
};
const q = async p => { const { data, error } = await p; if (error) throw error; return data; };
const errMsg = e => (e && (e.message || e.error_description)) || String(e);
const lsGet = (k, d) => { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch { return d; } };
const lsSet = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} };

function toast(msg, ms = 2800) {
  const t = document.createElement('div'); t.className = 'toast'; t.textContent = msg;
  document.body.appendChild(t); setTimeout(() => t.remove(), ms);
}
function modal(html, { wide = false, onClose } = {}) {
  const s = document.createElement('div'); s.className = 'scrim';
  s.innerHTML = `<div class="modal ${wide ? 'wide' : ''}" role="dialog" aria-modal="true">${html}</div>`;
  document.body.appendChild(s);
  const key = e => { if (e.key === 'Escape') close(); };
  const close = () => { if (!s.isConnected) return; s.remove(); document.removeEventListener('keydown', key); onClose && onClose(); };
  document.addEventListener('keydown', key);
  s.addEventListener('mousedown', e => { if (e.target === s) close(); });
  $$('[data-close]', s).forEach(b => b.onclick = close);
  const first = $('input,textarea,select', s); if (first) setTimeout(() => first.focus(), 30);
  return { el: s, close };
}
function confirmBox(text, ok = 'Delete', danger = true) {
  return new Promise(res => {
    let done = false;
    const m = modal(`<h2>${esc(text)}</h2><div class="row" style="justify-content:flex-end;margin-top:18px">
      <button class="btn" data-close>Cancel</button><button class="btn ${danger ? 'danger' : 'primary'}" id="cOk">${esc(ok)}</button></div>`,
      { onClose: () => { if (!done) res(false); } });
    $('#cOk', m.el).onclick = () => { done = true; m.close(); res(true); };
  });
}
async function copy(text) { try { await navigator.clipboard.writeText(text); toast('Copied'); } catch { toast('Copy failed — select and copy manually'); } }

/* ---------------- stats, XP, levels, badges ---------------- */
const PRACTICE_DAY_MIN = 15;
const credited = s => s.mic_ok ? s.active_s : Math.round(s.total_s * 0.5);
const emptyAgg = () => ({ total: 0, active: 0, playalong: 0, listen: 0, idle: 0, credited: 0, sessions: 0 });
const LEVELS = ['Open Strings', 'First Chords', 'Power Chord', 'Pentatonic', 'Riff Builder', 'Groove Machine', 'Lead Player', 'Shredder', 'Session Player', 'Headliner', 'Arena Rock', 'Legend'];
function levelFor(xp) {
  const n = Math.floor(Math.sqrt(xp / 100)) + 1;
  const cur = 100 * (n - 1) ** 2, next = 100 * n ** 2;
  const name = n <= LEVELS.length ? LEVELS[n - 1] : `Legend ${n - LEVELS.length + 1}`;
  return { n, name, cur, next, pct: (xp - cur) / (next - cur) };
}
function sessionXP(s) { return s.mic_ok ? (s.active_s + s.playalong_s) / 60 : s.total_s / 60 * 0.25; }
function computeStats(sessions, assignments, profile, views = []) {
  const goal = (profile?.daily_goal_min || 120) * 60;
  const days = new Map(), tot = emptyAgg();
  let xp = 0, maxSessionActive = 0, verified = 0, early = false, night = false, maxDayPA = 0;
  for (const s of sessions) {
    if (!s.total_s) continue;
    const k = dayKey(s.started_at);
    let d = days.get(k); if (!d) { d = emptyAgg(); days.set(k, d); }
    for (const a of [d, tot]) {
      a.total += s.total_s; a.active += s.active_s; a.playalong += s.playalong_s; a.listen += s.listen_s;
      a.idle += s.idle_s; a.credited += credited(s); a.sessions++;
    }
    xp += sessionXP(s);
    if (s.mic_ok) { verified++; maxSessionActive = Math.max(maxSessionActive, s.active_s); }
    const h = new Date(s.started_at).getHours();
    if (s.total_s >= 600 && h < 8) early = true;
    if (s.total_s >= 600 && h >= 22) night = true;
  }
  let goalDays = 0;
  for (const d of days.values()) { if (d.credited >= goal) { xp += 30; goalDays++; } maxDayPA = Math.max(maxDayPA, d.playalong); }
  const hwDone = assignments.filter(a => a.status !== 'assigned').length;
  const vodDays = new Set(views.filter(v => v.watched_s >= 60).map(v => v.day));
  xp = Math.floor(xp + hwDone * 20 + vodDays.size * 5);
  const isDay = k => (days.get(k)?.credited || 0) >= PRACTICE_DAY_MIN * 60;
  let streak = 0, d = startOfDay(new Date());
  if (!isDay(dayKey(d))) d = addDays(d, -1);
  while (isDay(dayKey(d))) { streak++; d = addDays(d, -1); }
  let best = 0, run = 0, prev = null;
  for (const k of [...days.keys()].filter(isDay).sort()) {
    run = prev && dayKey(addDays(keyDate(prev), 1)) === k ? run + 1 : 1; best = Math.max(best, run); prev = k;
  }
  const range = (from, n) => { const a = emptyAgg(); let practiced = 0, hit = 0;
    for (let i = 0; i < n; i++) { const x = days.get(dayKey(addDays(from, i))); if (!x) continue;
      for (const f in a) a[f] += x[f]; if (x.credited >= PRACTICE_DAY_MIN * 60) practiced++; if (x.credited >= goal) hit++; }
    return Object.assign(a, { practiced, hit }); };
  const ws = weekStart(new Date());
  let perfectWeek = false;
  const allKeys = [...days.keys()].sort();
  if (allKeys.length) for (let w = weekStart(keyDate(allKeys[0])); w <= ws; w = addDays(w, 7)) if (range(w, 7).hit === 7) { perfectWeek = true; break; }
  return {
    days, tot, xp, streak, best, vodDays, goal, goalDays, hwDone, verified, maxSessionActive, maxDayPA, early, night, perfectWeek, range,
    today: days.get(dayKey(new Date())) || emptyAgg(), week: range(ws, 7), last7: range(addDays(startOfDay(new Date()), -6), 7),
    level: levelFor(xp)
  };
}
const BADGES = [
  { g: '1', t: 'First Riff', m: 'Finish your first session', ok: S => S.tot.sessions >= 1 },
  { g: 'MIC', t: 'Plugged In', m: 'Finish a mic-verified session', ok: S => S.verified >= 1 },
  { g: '30', t: 'Locked In', m: '30 min of real playing in one session', ok: S => S.maxSessionActive >= 1800 },
  { g: 'GOAL', t: 'Goal Crusher', m: 'Hit your daily goal', ok: S => S.goalDays >= 1 },
  { g: 'x2', t: 'In the Pocket', m: '30 min playing along in one day', ok: S => S.maxDayPA >= 1800 },
  { g: '3', t: 'Warming Up', m: '3-day streak', ok: S => S.best >= 3 },
  { g: '7', t: 'Week Warrior', m: '7-day streak', ok: S => S.best >= 7 },
  { g: '14', t: 'Two Weeks Strong', m: '14-day streak', ok: S => S.best >= 14 },
  { g: '30d', t: 'Unstoppable', m: '30-day streak', ok: S => S.best >= 30 },
  { g: '10h', t: '10 Hours', m: '10 hours of practice', ok: S => S.tot.credited >= 36000 },
  { g: '25h', t: '25 Hours', m: '25 hours of practice', ok: S => S.tot.credited >= 90000 },
  { g: '50h', t: '50 Hours', m: '50 hours of practice', ok: S => S.tot.credited >= 180000 },
  { g: '100', t: 'Centurion', m: '100 hours of practice', ok: S => S.tot.credited >= 360000 },
  { g: 'HW', t: 'Homework Hero', m: 'Complete 5 assignments', ok: S => S.hwDone >= 5 },
  { g: 'AM', t: 'Early Bird', m: '10+ min session before 8 am', ok: S => S.early },
  { g: 'PM', t: 'Night Owl', m: '10+ min session after 10 pm', ok: S => S.night },
  { g: '7/7', t: 'Perfect Week', m: 'Daily goal every day, Mon–Sun', ok: S => S.perfectWeek },
];
const BCOL = ['--mint', '--violet', '--amber'];
const badgeSvg = (b, i) => `<svg viewBox="0 0 40 40" aria-hidden="true"><path d="M20 38C12 30 4 20 4 12 4 6 10 3 20 3s16 3 16 9c0 8-8 18-16 26z" fill="var(${BCOL[i % 3]})"/>
  <text x="20" y="${b.g.length > 2 ? 20 : 21}" text-anchor="middle" font-family="Sora,sans-serif" font-weight="800" font-size="${b.g.length > 2 ? 9 : 12}" fill="var(--bg)">${esc(b.g)}</text></svg>`;
function rewardProgress(r, st) {
  switch (r.kind) {
    case 'weekly_min': return { cur: st.week.credited / 60, unit: 'min this week' };
    case 'total_hours': return { cur: st.tot.credited / 3600, unit: 'hours total' };
    case 'streak': return { cur: st.streak, unit: 'day streak' };
    case 'playalong_week': return { cur: st.week.playalong / 60, unit: 'play-along min this week' };
  }
  return { cur: 0, unit: '' };
}
const REWARD_KINDS = { weekly_min: 'Practice minutes this week', playalong_week: 'Play-along minutes this week', streak: 'Day streak', total_hours: 'Total hours' };

/* ---------------- microphone: detects actual guitar playing ---------------- */
const Mic = {
  ok: false, stream: null, ctx: null, an: null, iv: null, floor: 0, mean: 0, vr: 0, prev: null,
  lastOnset: -1e9, lastPlay: -1e9, level: 0, deviceId: lsGet('ag_mic', ''),
  async start(deviceId = this.deviceId) {
    this.stop();
    const c = { echoCancellation: true, noiseSuppression: false, autoGainControl: false };
    if (deviceId) c.deviceId = { exact: deviceId };
    try { this.stream = await navigator.mediaDevices.getUserMedia({ audio: c }); }
    catch (e) { if (deviceId) { lsSet('ag_mic', ''); this.deviceId = ''; return this.start(''); } throw e; }
    this.ctx = new (window.AudioContext || window.webkitAudioContext)();
    try { await this.ctx.resume(); } catch {}
    const src = this.ctx.createMediaStreamSource(this.stream);
    this.an = this.ctx.createAnalyser(); this.an.fftSize = 2048; this.an.smoothingTimeConstant = 0; src.connect(this.an);
    this.td = new Float32Array(this.an.fftSize); this.fd = new Float32Array(this.an.frequencyBinCount);
    this.prev = null; this.floor = 0; this.mean = 0; this.vr = 0; this.ok = true;
    this.deviceId = deviceId; lsSet('ag_mic', deviceId);
    this.iv = setInterval(() => this.step(), 50);
  },
  stop() {
    clearInterval(this.iv);
    try { this.stream && this.stream.getTracks().forEach(t => t.stop()); } catch {}
    try { this.ctx && this.ctx.close(); } catch {}
    this.ok = false; this.stream = this.ctx = this.an = null; this.level = 0;
  },
  step() {
    const a = this.an; if (!a) return;
    a.getFloatTimeDomainData(this.td);
    let sum = 0; for (let i = 0; i < this.td.length; i++) sum += this.td[i] * this.td[i];
    const rms = Math.sqrt(sum / this.td.length);
    a.getFloatFrequencyData(this.fd);
    const bin = this.ctx.sampleRate / a.fftSize, lo = Math.floor(70 / bin), hi = Math.min(this.fd.length, Math.ceil(5000 / bin));
    const mag = new Float32Array(hi - lo);
    for (let i = lo; i < hi; i++) mag[i - lo] = Math.pow(10, this.fd[i] / 20);
    let flux = 0; if (this.prev) for (let i = 0; i < mag.length; i++) { const d = mag[i] - this.prev[i]; if (d > 0) flux += d; }
    this.prev = mag;
    // adaptive noise floor: drops fast to quiet moments, creeps up slowly
    if (!this.floor || rms < this.floor) this.floor = this.floor ? this.floor * 0.7 + rms * 0.3 : rms;
    else this.floor *= 1.0001;
    this.floor = Math.max(this.floor, 0.0002);
    const ratio = rms / this.floor, now = performance.now();
    const k = 0.05, dl = flux - this.mean; this.mean += k * dl; this.vr = (1 - k) * (this.vr + k * dl * dl);
    if (flux > this.mean + 2.2 * Math.sqrt(this.vr) && ratio > 2 && now - this.lastOnset > 90) this.lastOnset = now;
    if (ratio > 3.2 && now - this.lastOnset < 2500) this.lastPlay = now;
    this.level = Math.max(0, Math.min(1, 20 * Math.log10(Math.max(ratio, 1)) / 36));
  },
  isPlaying() { return this.ok && performance.now() - this.lastPlay < 1500; },
};

/* ---------------- track player: YouTube + Spotify embeds with play-state ---------------- */
function parseTrack(url) {
  url = String(url || '').trim();
  let m = url.match(/(?:youtube\.com\/(?:watch\?(?:.*&)?v=|shorts\/|embed\/|live\/)|youtu\.be\/)([\w-]{11})/);
  if (m) { const t = url.match(/[?&]t=(\d+)/); return { kind: 'youtube', id: m[1], start: t ? +t[1] : 0 }; }
  m = url.match(/open\.spotify\.com\/(?:intl-[a-z-]+\/)?(track|album|playlist|episode)\/([A-Za-z0-9]+)/);
  if (m) return { kind: 'spotify', type: m[1], uri: `spotify:${m[1]}:${m[2]}` };
  m = url.match(/^spotify:(track|album|playlist|episode):([A-Za-z0-9]+)$/);
  if (m) return { kind: 'spotify', type: m[1], uri: url };
  return { kind: 'other' };
}
let ytP, spP;
const loadYT = () => ytP || (ytP = new Promise(res => {
  if (window.YT && window.YT.Player) return res();
  window.onYouTubeIframeAPIReady = () => res();
  const s = document.createElement('script'); s.src = 'https://www.youtube.com/iframe_api'; document.head.appendChild(s);
}));
const loadSP = () => spP || (spP = new Promise(res => {
  window.onSpotifyIframeApiReady = api => res(api);
  const s = document.createElement('script'); s.src = 'https://open.spotify.com/embed/iframe-api/v1'; s.async = true; document.head.appendChild(s);
}));
function makePlayer(pfx) {
  return {
    kind: null, playing: false, yt: null, sp: null, trackId: null, start: 0, ready: null, onChange: () => {}, onEnded: () => {},
    async load(track, el, emptyMsg = 'Pick a track to play along with.<br>Playing along earns double XP.') {
      this.destroy(); this.trackId = track ? track.id : null;
      if (!track) { el.innerHTML = `<div class="empty">${emptyMsg}</div>`; this.kind = null; return; }
      const p = parseTrack(track.url); this.kind = p.kind; this.start = p.start || 0;
      let ok; this.ready = new Promise(r => ok = r);
      if (p.kind === 'youtube') {
        el.innerHTML = `<div class="yt"><div id="${pfx}yt"></div></div>`;
        await loadYT(); if (this.trackId !== track.id) return;
        this.yt = new YT.Player(pfx + 'yt', { videoId: p.id, width: '100%', height: '100%',
          playerVars: { playsinline: 1, rel: 0, modestbranding: 1, start: p.start || 0 },
          events: { onReady: () => ok(), onStateChange: e => { this.playing = e.data === 1; this.onChange(); if (e.data === 0) this.onEnded(); } } });
      } else if (p.kind === 'spotify') {
        el.innerHTML = `<div id="${pfx}sp" style="width:100%"></div>`;
        const api = await loadSP(); if (this.trackId !== track.id) return;
        api.createController($('#' + pfx + 'sp'), { uri: p.uri, width: '100%', height: p.type === 'track' ? 152 : 352 }, c => {
          this.sp = c; c.addListener('ready', () => ok());
          c.addListener('playback_update', e => { this.playing = !e.data.isPaused && !e.data.isBuffering; this.onChange(); });
        });
      } else {
        ok();
        el.innerHTML = `<div class="empty">This track plays outside the app.<br>
          ${/^https:\/\//.test(track.url) ? `<a href="${esc(track.url)}" target="_blank" rel="noopener">Open track</a>` : esc(track.url)}<br><br>
          <button class="btn sm" id="${pfx}manual">Track playing: off</button></div>`;
        $('#' + pfx + 'manual', el).onclick = e => { this.playing = !this.playing; e.target.textContent = 'Track playing: ' + (this.playing ? 'on' : 'off'); this.onChange(); };
      }
    },
    /* start the track from the top; returns false if it can't be controlled from here */
    async playFromStart() {
      try {
        await Promise.race([this.ready, new Promise(r => setTimeout(r, 4000))]);
        if (this.yt) { this.yt.seekTo(this.start, true); this.yt.playVideo(); return true; }
        if (this.sp) { this.sp.seek(0); this.sp.resume(); return true; }
      } catch {}
      return false;
    },
    pause() { try { this.yt && this.yt.pauseVideo(); } catch {} try { this.sp && this.sp.pause(); } catch {} },
    destroy() {
      try { this.yt && this.yt.destroy(); } catch {} try { this.sp && this.sp.destroy(); } catch {}
      this.yt = this.sp = null; this.playing = false;
    },
    setRate(r) { try { this.yt && this.yt.setPlaybackRate(r); } catch {} },
  };
}
const Player = makePlayer('main');

/* ---------------- session tracker ---------------- */
const Sess = {
  row: null, running: false, paused: false, c: null, idleRun: 0, iv: null, beat: null, last: 0, micEver: false, wake: null,
  async start(trackId, asgId) {
    const row = await q(sb.from('sessions').insert({ student_id: S.me.id, track_id: trackId || null, assignment_id: asgId || null, mic_ok: Mic.ok }).select().single());
    Object.assign(this, { row, running: true, paused: false, idleRun: 0, micEver: Mic.ok, last: performance.now(),
      c: { total: 0, active: 0, listen: 0, playalong: 0, idle: 0 } });
    this.iv = setInterval(() => this.tick(), 1000);
    this.beat = setInterval(() => this.save(), 15000);
    try { this.wake = await navigator.wakeLock.request('screen'); } catch {}
  },
  tick() {
    const now = performance.now(); let dt = Math.round((now - this.last) / 1000);
    if (dt < 1) return; this.last = now; if (dt > 10) dt = 1;
    if (!this.running || this.paused) return;
    const p = Mic.isPlaying(), t = Player.playing, c = this.c;
    if (Mic.ok) this.micEver = true;
    c.total += dt; if (t) c.listen += dt; if (p) c.active += dt; if (p && t) c.playalong += dt;
    const idle = Mic.ok ? (!p && !t) : document.hidden;
    if (idle) { c.idle += dt; this.idleRun += dt; } else this.idleRun = 0;
    if (this.idleRun >= 300) { this.paused = true; this.idleRun = 0; this.save(); toast('Paused — nothing heard for 5 minutes'); }
    renderLive();
  },
  async save(extra) {
    if (!this.row) return;
    const c = this.c;
    const { error } = await sb.from('sessions').update({ total_s: c.total, active_s: c.active, listen_s: c.listen, playalong_s: c.playalong,
      idle_s: c.idle, mic_ok: this.micEver, last_beat: new Date().toISOString(), ...(extra || {}) }).eq('id', this.row.id);
    if (error) console.warn('save failed', error);
  },
  async end(extra) {
    clearInterval(this.iv); clearInterval(this.beat); this.running = false;
    try { this.wake && this.wake.release(); } catch {}
    await this.save({ ended_at: new Date().toISOString(), ...(extra || {}) });
    const r = { ...this.row, total_s: this.c.total, active_s: this.c.active, playalong_s: this.c.playalong, listen_s: this.c.listen, idle_s: this.c.idle, mic_ok: this.micEver };
    this.row = null; return r;
  },
};
window.addEventListener('pagehide', () => { if (Sess.running) Sess.save(); });
document.addEventListener('visibilitychange', () => { if (Sess.running) Sess.save(); });

/* ---------------- charts ---------------- */
function drawBars(fig, rows, goal) {
  const svg = $('svg', fig);
  const draw = () => {
    const W = fig.clientWidth, H = fig.clientHeight; if (!W) return;
    const L = 40, B = 24, T = 12, iw = W - L, ih = H - B - T;
    const max = Math.max(goal * 1.15, ...rows.map(r => r.solo + r.pa + r.other), 1800);
    const stepMin = max > 4 * 3600 ? 60 : max > 2 * 3600 ? 30 : 15;
    const y = v => T + ih - (v / max) * ih, bw = iw / rows.length, gap = Math.min(6, bw * 0.25);
    let g = '';
    for (let m = 0; m * 60 <= max; m += stepMin) {
      g += `<line x1="${L}" x2="${W}" y1="${y(m * 60)}" y2="${y(m * 60)}" stroke="var(--line)" stroke-width="1"/>
        <text x="${L - 6}" y="${y(m * 60) + 4}" text-anchor="end" font-size="10.5" fill="var(--faint)" font-family="IBM Plex Mono,monospace">${m >= 60 ? (m / 60) + 'h' : m + 'm'}</text>`;
    }
    const every = W < 520 ? Math.ceil(rows.length / 7) : Math.ceil(rows.length / 14);
    rows.forEach((r, i) => {
      const x = L + i * bw + gap / 2, w = Math.max(1, bw - gap); let base = 0;
      for (const [v, c] of [[r.solo, 'var(--mint)'], [r.pa, 'var(--violet)'], [r.other, 'color-mix(in srgb, var(--faint) 55%, transparent)']]) {
        if (v > 0) g += `<rect x="${x}" y="${y(base + v)}" width="${w}" height="${y(base) - y(base + v)}" fill="${c}" rx="1.5"><title>${esc(r.label)}: ${fmtMin(v)}</title></rect>`;
        base += v;
      }
      if (i % every === 0 || i === rows.length - 1) g += `<text x="${x + w / 2}" y="${H - 6}" text-anchor="middle" font-size="10.5" fill="var(--faint)" font-family="IBM Plex Mono,monospace">${esc(r.short)}</text>`;
    });
    if (goal) g += `<line x1="${L}" x2="${W}" y1="${y(goal)}" y2="${y(goal)}" stroke="var(--amber)" stroke-width="1.5" stroke-dasharray="5 4"/>
      <text x="${W - 4}" y="${y(goal) - 5}" text-anchor="end" font-size="10.5" fill="var(--amber)" font-family="IBM Plex Mono,monospace">goal ${fmtMin(goal)}</text>`;
    svg.innerHTML = g;
  };
  fig._ro && fig._ro.disconnect(); fig._ro = new ResizeObserver(draw); fig._ro.observe(fig); draw();
}
function dayRows(st, n) {
  const out = [], t = startOfDay(new Date());
  for (let i = n - 1; i >= 0; i--) {
    const d = addDays(t, -i), x = st.days.get(dayKey(d)) || emptyAgg();
    const solo = Math.max(0, x.credited - Math.min(x.playalong, x.credited));
    out.push({ label: fmtDate(d), short: n > 20 ? `${d.getMonth() + 1}/${d.getDate()}` : d.toLocaleDateString(undefined, { weekday: 'narrow' }) + d.getDate(),
      pa: Math.min(x.playalong, x.credited), solo, other: Math.max(0, x.total - x.credited) });
  }
  return out;
}
const chartHTML = (id, h = 240) => `<div class="fig" id="${id}" style="min-height:${h}px"><svg></svg></div>
  <div class="legend"><span><i style="background:var(--mint)"></i>Playing solo</span><span><i style="background:var(--violet)"></i>Playing along with track</span>
  <span><i style="background:color-mix(in srgb, var(--faint) 55%, transparent)"></i>Not playing (listening / idle)</span><span><i style="background:var(--amber)"></i>Daily goal</span></div>`;
function heatHTML(st) {
  const start = addDays(weekStart(new Date()), -7 * 15), today = startOfDay(new Date()); let h = '';
  for (let d = start; d <= today; d = addDays(d, 1)) {
    const x = st.days.get(dayKey(d)), r = x ? Math.min(1, x.credited / st.goal) : 0;
    h += `<i title="${esc(fmtDate(d))}: ${x ? fmtMin(x.credited) : '0m'}" style="${r ? `background:color-mix(in srgb, var(--mint) ${Math.round(20 + 80 * r)}%, var(--surface-2))` : ''}"></i>`;
  }
  return `<div class="heat">${h}</div><div class="note" style="margin-top:6px">Last 16 weeks · each square is a day · brighter = closer to goal</div>`;
}
function sessionsTable(list, tracks, limit = 60) {
  const tn = id => (tracks.find(t => t.id === id) || {}).title || '';
  const rows = list.filter(s => s.total_s > 0).slice(0, limit).map(s => `<tr>
    <td data-l="Started">${esc(fmtDT(s.started_at))}</td><td class="n" data-l="Length">${fmtMin(s.total_s)}</td>
    <td class="n" data-l="Playing">${s.mic_ok ? fmtMin(s.active_s) : '—'}</td><td class="n" data-l="With track">${s.mic_ok ? fmtMin(s.playalong_s) : '—'}</td>
    <td class="n" data-l="Listening">${fmtMin(s.listen_s)}</td><td class="n" data-l="Idle">${fmtMin(s.idle_s)}</td>
    <td data-l="Mic">${s.mic_ok ? '<span class="chip mint">verified</span>' : '<span class="chip amber">mic off</span>'}${!s.ended_at && Date.now() - new Date(s.last_beat) < 45000 ? ' <span class="chip violet"><span class="dot live"></span>live</span>' : ''}</td>
    <td data-l="Track">${esc(tn(s.track_id))}</td><td data-l="Rating">${s.rating ? s.rating + '/5' : ''}</td><td data-l="Note">${esc(s.note || '')}</td></tr>`).join('');
  return rows ? `<div class="scroll"><table class="stack"><thead><tr><th>Started</th><th class="n">Length</th><th class="n">Playing</th><th class="n">With track</th>
    <th class="n">Listening</th><th class="n">Idle</th><th>Mic</th><th>Track</th><th>Rating</th><th>Note</th></tr></thead><tbody>${rows}</tbody></table></div>`
    : '<div class="empty-state">No sessions yet.</div>';
}

/* ---------------- state ---------------- */
const S = { me: null, profile: null, d: null, st: null, tab: lsGet('ag_tab', 'practice'), students: [], allSess: [], allLogins: [], sel: lsGet('ag_sel', null), ttab: lsGet('ag_ttab', 'overview'), signed: {} };
const root = () => $('#root');

async function signedUrls(mats) {
  const need = mats.filter(m => m.storage_path && !S.signed[m.storage_path]).map(m => m.storage_path);
  if (!need.length) return;
  const { data } = await sb.storage.from('materials').createSignedUrls(need, 3600 * 6);
  (data || []).forEach(x => { if (x.signedUrl) S.signed[x.path] = x.signedUrl; });
}
async function loadStudentData(id) {
  const shared = `student_id.is.null,student_id.eq.${id}`;
  const [tracks, mats, asg, sess, notes, rewards, logins, subs, views] = await Promise.all([
    q(sb.from('tracks').select('*').eq('archived', false).or(shared).order('created_at', { ascending: false })),
    q(sb.from('materials').select('*').or(shared).order('created_at', { ascending: false })),
    q(sb.from('assignments').select('*').eq('student_id', id).order('created_at', { ascending: false })),
    q(sb.from('sessions').select('*').eq('student_id', id).order('started_at', { ascending: false }).limit(3000)),
    q(sb.from('notes').select('*').eq('student_id', id).order('created_at').limit(500)),
    q(sb.from('rewards').select('*').or(shared).order('sort_order').order('created_at')),
    q(sb.from('logins').select('*').eq('user_id', id).order('at', { ascending: false }).limit(1000)),
    q(sb.from('submissions').select('*').eq('student_id', id).order('created_at', { ascending: false })),
    q(sb.from('video_views').select('*').eq('student_id', id).order('day', { ascending: false }).limit(400)),
  ]);
  await signedUrls(mats);
  return { tracks, mats, asg, sess, notes, rewards, logins, subs, views };
}

/* ---------------- material viewer ---------------- */
const matKind = m => m.kind === 'link' ? 'link' : (m.mime || '').startsWith('image/') ? 'image' : (m.mime || '') === 'application/pdf' ? 'pdf'
  : (m.mime || '').startsWith('audio/') ? 'audio' : (m.mime || '').startsWith('video/') ? 'video' : 'file';
const matUrl = m => m.storage_path ? S.signed[m.storage_path] : m.url;
function matCard(m, teacher) {
  const k = matKind(m), u = matUrl(m);
  return `<div class="mat"><button class="thumb" style="border:0;width:100%;cursor:pointer" data-act="openmat" data-id="${m.id}">
    ${k === 'image' && u ? `<img src="${esc(u)}" alt="">` : esc(k.toUpperCase())}</button>
    <div class="b"><div class="t">${esc(m.title)}</div><div class="m">${m.student_id ? '' : 'All students · '}${esc(fmtDate(m.created_at))}</div>
    ${m.notes ? `<div class="m">${esc(m.notes)}</div>` : ''}
    ${teacher ? `<div class="row" style="margin-top:8px"><button class="btn sm danger" data-act="delmat" data-id="${m.id}">Delete</button></div>` : ''}</div></div>`;
}
function openMat(m) {
  const k = matKind(m), u = matUrl(m);
  if (!u) return toast('File not available');
  const safe = /^https:\/\//.test(u);
  if (k === 'link') { modal(`<h2>${esc(m.title)}</h2>${m.notes ? `<p class="note">${esc(m.notes)}</p>` : ''}
    ${safe ? `<a class="btn primary" href="${esc(u)}" target="_blank" rel="noopener">Open link</a>` : `<p>${esc(u)}</p>`} <button class="btn" data-close>Close</button>`); return; }
  const body = k === 'image' ? `<img src="${esc(u)}" alt="">` : k === 'pdf' ? `<iframe src="${esc(u)}" title="${esc(m.title)}"></iframe>`
    : k === 'audio' ? `<audio controls src="${esc(u)}" style="width:100%"></audio>` : k === 'video' ? `<video controls src="${esc(u)}"></video>`
    : `<div class="empty-state">Preview not available for this file type.</div>`;
  modal(`<div class="row between" style="margin-bottom:12px"><h2 style="margin:0">${esc(m.title)}</h2>
    <div class="row"><a class="btn sm" href="${esc(u)}" target="_blank" rel="noopener">Open in new tab</a><button class="btn sm" data-close>Close</button></div></div>
    ${m.notes ? `<p class="note">${esc(m.notes)}</p>` : ''}<div class="viewer">${body}</div>`, { wide: true });
}

/* ================= AUTH ================= */
function topActions(html) { $('#topActions').innerHTML = html; }
async function renderAuth() {
  topActions('');
  let setup = false; try { setup = await q(sb.rpc('setup_needed')); } catch {}
  $('#tagline').textContent = 'Practice studio';
  root().innerHTML = `<div class="auth"><div class="panel">
    <div class="eyebrow">${setup ? 'First-time setup' : 'Sign in'}</div>
    <h2>${setup ? 'Create the teacher account' : 'Plug in and play.'}</h2>
    <div class="hero-strings" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i><i></i></div>
    <form id="authF" class="stackv">
      ${setup ? '<label class="f">Your name<input name="display" required autocomplete="name"></label>' : ''}
      <label class="f">Username<input name="u" required autocapitalize="none" autocomplete="username" spellcheck="false"></label>
      <label class="f">${setup ? 'Password (8+ characters)' : 'PIN or password'}<input name="p" type="password" required autocomplete="${setup ? 'new-password' : 'current-password'}" ${setup ? 'minlength="8"' : ''}></label>
      <div id="authErr"></div>
      <button class="btn primary big" type="submit">${setup ? 'Create teacher account' : 'Sign in'}</button>
    </form>
    ${setup ? '' : '<p class="note" style="margin-top:14px">No account? Your teacher creates it and gives you a username and PIN.</p>'}
  </div></div>`;
  $('#authF').onsubmit = async e => {
    e.preventDefault(); const f = e.target, btn = $('button[type=submit]', f); btn.disabled = true; $('#authErr').innerHTML = '';
    const u = f.u.value.trim().toLowerCase(), p = f.p.value;
    try {
      if (setup) await q(sb.rpc('create_account', { p_username: u, p_pin: p, p_display: f.display.value, p_role: 'teacher' }));
      const { error } = await sb.auth.signInWithPassword({ email: `${u}@${DOMAIN}`, password: p });
      if (error) throw new Error(error.message === 'Invalid login credentials' ? 'Wrong username or PIN.' : error.message);
      sessionStorage.removeItem('ag_logged'); await boot();
    } catch (err) { $('#authErr').innerHTML = `<div class="err">${esc(errMsg(err))}</div>`; btn.disabled = false; }
  };
}
async function signOut() {
  if (Sess.running && !(await confirmBox('End your practice session and sign out?', 'Sign out'))) return;
  if (Sess.running) await Sess.end();
  Mic.stop(); Player.destroy(); await sb.auth.signOut(); sessionStorage.removeItem('ag_logged'); location.reload();
}


/* ---------------- video of the day ---------------- */
const ytThumb = id => `https://i.ytimg.com/vi/${encodeURIComponent(id)}/hqdefault.jpg`;
const VOD = { video: null, day: null, player: makePlayer('vod'), watched: 0, saved: 0, iv: 0, open: false };
async function vodRender() {
  const box = $('#vodBox'); if (!box) return;
  const day = dayKey(new Date());
  if (VOD.day !== day || !VOD.video) {
    try { const r = await q(sb.rpc('video_of_the_day', { p_day: day })); VOD.video = (r || [])[0] || null; } catch { VOD.video = null; }
    VOD.day = day; VOD.open = false; VOD.player.destroy();
    const v = VOD.video && S.d.views.find(x => x.video_id === VOD.video.id && x.day === day);
    VOD.watched = VOD.saved = v ? v.watched_s : 0;
  }
  const v = VOD.video;
  if (!v) { box.innerHTML = ''; return; }
  if (VOD.open) return vodStat();
  box.innerHTML = `<div class="panel vod"><button class="vodthumb" id="vodPlay" aria-label="Play video of the day">
      <img src="${esc(ytThumb(v.yt_id))}" alt=""><span class="vodplay"></span></button>
    <div class="stackv" style="gap:6px"><div class="eyebrow" style="margin:0">Video of the day <b id="vodStat"></b></div>
      <h3 style="font-size:18px;line-height:1.25">${esc(v.title || 'Today’s video')}</h3>
      ${v.channel ? `<div class="note">${esc(v.channel)}</div>` : ''}
      <div class="note">Watch at least a minute today for +5 XP.</div>
      <div><button class="btn primary" id="vodPlay2">Watch now</button></div></div></div>`;
  $('#vodPlay').onclick = $('#vodPlay2').onclick = vodOpen;
  vodStat();
}
function vodStat() { const e = $('#vodStat'); if (e) e.textContent = VOD.watched >= 60 ? '✓ watched · +5 XP' : VOD.watched ? fmtMin(VOD.watched) + ' watched' : ''; }
async function vodOpen() {
  const v = VOD.video, box = $('#vodBox'); VOD.open = true;
  if (Sess.running && Player.playing) Player.pause();
  box.innerHTML = `<div class="panel stackv"><div class="eyebrow">Video of the day <b id="vodStat"></b></div>
    <div class="row between"><div><h3 style="font-size:18px">${esc(v.title || 'Today’s video')}</h3>${v.channel ? `<div class="note">${esc(v.channel)}</div>` : ''}</div>
      <button class="btn sm" id="vodClose">Close</button></div><div class="player" id="vodPlayer"></div></div>`;
  $('#vodClose').onclick = () => { vodSave(); VOD.player.destroy(); VOD.open = false; vodRender(); };
  await VOD.player.load({ id: v.id, url: v.url }, $('#vodPlayer'));
  VOD.player.onChange = () => { if (!VOD.player.playing) vodSave(); };
  VOD.player.playFromStart();
  clearInterval(VOD.iv);
  VOD.iv = setInterval(() => {
    if (!VOD.open) return clearInterval(VOD.iv);
    if (VOD.player.playing) { VOD.watched++; vodStat(); if (VOD.watched - VOD.saved >= 10 || VOD.watched === 60) vodSave(); }
  }, 1000);
  vodStat();
}
async function vodSave() {
  const v = VOD.video; if (!v || VOD.watched === VOD.saved) return;
  const w = VOD.watched; VOD.saved = w;
  const { error } = await sb.from('video_views').upsert({ student_id: S.me.id, video_id: v.id, day: VOD.day, watched_s: w, updated_at: new Date().toISOString() });
  if (error) console.warn(error);
  if (w >= 60 && !S.st.vodDays.has(VOD.day)) { S.d.views = [{ video_id: v.id, day: VOD.day, watched_s: w }, ...S.d.views.filter(x => !(x.video_id === v.id && x.day === VOD.day))];
    S.st = computeStats(S.d.sess, S.d.asg, S.profile, S.d.views); studentChrome(); studentTodayBox(); toast('+5 XP — video of the day'); }
}
window.addEventListener('pagehide', () => { if (VOD.open) vodSave(); });

/* ---------------- video library (teacher) ---------------- */
async function ytMeta(url) {
  try { const r = await fetch('https://noembed.com/embed?url=' + encodeURIComponent(url)); const j = await r.json(); return { title: j.title || null, channel: j.author_name || null }; }
  catch { return { title: null, channel: null }; }
}
async function libraryModal() {
  const m = modal(`<div class="row between" style="margin-bottom:12px"><h2 style="margin:0">Video of the day</h2><button class="btn sm" data-close>Close</button></div>
    <p class="note" style="margin-top:0">One video a day for all students. Never-shown videos go first (oldest upload first), then whichever was shown longest ago.</p>
    <div class="grid g2" style="align-items:start"><form id="libF" class="stackv"><label class="f">YouTube links — one per line<textarea name="urls" style="min-height:130px" placeholder="https://www.youtube.com/watch?v=…&#10;https://youtu.be/…"></textarea></label>
      <button class="btn primary" type="submit">Add to library</button><div id="libMsg" class="note"></div></form>
      <div id="libList" class="stackv"></div></div>`, { wide: true });
  const today = dayKey(new Date());
  async function draw() {
    const [vids, picks] = await Promise.all([q(sb.from('daily_videos').select('*')), q(sb.from('daily_picks').select('*').eq('day', today))]);
    const todayId = picks[0] && picks[0].video_id;
    const queue = vids.filter(v => v.id !== todayId).sort((a, b) => (a.last_shown_on ? 1 : 0) - (b.last_shown_on ? 1 : 0)
      || String(a.last_shown_on || '').localeCompare(String(b.last_shown_on || '')) || a.created_at.localeCompare(b.created_at));
    const cur = vids.find(v => v.id === todayId);
    const row = (v, label) => `<div class="item" style="flex-wrap:nowrap;gap:10px"><img src="${esc(ytThumb(v.yt_id))}" alt="" style="width:88px;aspect-ratio:16/9;object-fit:cover;border-radius:4px;flex-shrink:0">
      <div style="flex:1"><div class="t" style="font-size:13.5px;line-height:1.3">${esc(v.title || v.url)}</div><div class="m">${label} · ${v.last_shown_on ? 'last shown ' + esc(fmtDate(keyDate(v.last_shown_on))) : 'never shown'}${v.channel ? ' · ' + esc(v.channel) : ''}</div></div>
      <button class="btn sm danger" data-del="${v.id}" aria-label="Remove">✕</button></div>`;
    $('#libList', m.el).innerHTML = `<div class="eyebrow" style="margin:0">Library <b>${vids.length}</b>${cur ? '<button class="btn sm" id="libSkip">Skip today’s</button>' : ''}</div>
      ${cur ? row(cur, '<b style="color:var(--mint)">Today</b>') : ''}
      ${queue.length ? `<div class="list" style="max-height:52vh;overflow:auto">${queue.map((v, i) => row(v, i === 0 ? '<b>Up next</b>' : `#${i + 1} in queue`)).join('')}</div>` : (cur ? '' : '<div class="empty-state">No videos yet.</div>')}`;
    $$('[data-del]', m.el).forEach(b => b.onclick = async () => { if (!(await confirmBox('Remove this video from the library?', 'Remove'))) return;
      await q(sb.from('daily_videos').delete().eq('id', b.dataset.del)); draw(); });
    const sk = $('#libSkip', m.el); if (sk) sk.onclick = async () => { await q(sb.from('daily_picks').delete().eq('day', today)); await q(sb.rpc('video_of_the_day', { p_day: today })); toast('Skipped — next video is up'); draw(); };
  }
  $('#libF', m.el).onsubmit = async e => {
    e.preventDefault(); const lines = e.target.urls.value.split(/\s+/).map(x => x.trim()).filter(Boolean);
    const yt = lines.map(u => ({ u, p: parseTrack(u) })).filter(x => x.p.kind === 'youtube'), bad = lines.length - yt.length;
    const have = new Set((await q(sb.from('daily_videos').select('yt_id'))).map(v => v.yt_id)), seen = new Set();
    let dupes = 0;
    const ok = yt.filter(x => { if (have.has(x.p.id) || seen.has(x.p.id)) { dupes++; return false; } seen.add(x.p.id); return true; });
    const note = [dupes ? `skipped ${dupes} already in the library` : '', bad ? `skipped ${bad} non-YouTube line${bad > 1 ? 's' : ''}` : ''].filter(Boolean).join(' · ');
    if (!ok.length) { $('#libMsg', m.el).innerHTML = `<div class="err">${yt.length ? 'Nothing new to add' + (note ? ' — ' + esc(note) : '') : 'No YouTube links found.'}</div>`; return; }
    $('#libMsg', m.el).textContent = `Adding ${ok.length}…`;
    const metas = await Promise.all(ok.map(x => ytMeta(x.u)));
    try { await q(sb.from('daily_videos').upsert(ok.map((x, i) => ({ url: x.u, yt_id: x.p.id, title: metas[i].title, channel: metas[i].channel })), { onConflict: 'yt_id', ignoreDuplicates: true })); }
    catch (err) { $('#libMsg', m.el).innerHTML = `<div class="err">${esc(errMsg(err))}</div>`; return; }
    e.target.reset(); $('#libMsg', m.el).textContent = `Added ${ok.length}${note ? ' · ' + note : ''}`; draw();
  };
  draw();
}

/* ================= STUDENT ================= */
const unreadFor = (notes, me, key) => { const t = lsGet(key, 0); return notes.filter(n => n.author_id !== me && new Date(n.created_at) > t).length; };
async function studentRefresh() {
  S.d = await loadStudentData(S.me.id);
  S.st = computeStats(S.d.sess, S.d.asg, S.profile, S.d.views);
  studentChrome(); studentTodayBox(); studentSelects(); studentTabs(); vodRender();
}
function studentChrome() {
  const st = S.st;
  topActions(`<span class="chip violet">Lvl ${st.level.n}</span><span class="chip amber">${st.streak}-day streak</span>
    <span class="chip">${esc(S.profile.display_name)}</span><button class="btn sm ghost" id="signOut">Sign out</button>`);
  $('#signOut').onclick = signOut;
  const open = S.d.asg.filter(a => a.status === 'assigned').length, unread = unreadFor(S.d.notes, S.me.id, 'ag_read_' + S.me.id);
  const tabs = [['practice', 'Practice'], ['homework', 'Homework', open], ['tracks', 'Tracks'], ['materials', 'Materials'], ['progress', 'Progress'], ['messages', 'Messages', unread]];
  $('#stuTabs').innerHTML = tabs.map(([k, l, n]) => `<button class="tab ${S.tab === k ? 'on' : ''}" data-tab="${k}">${l}${n ? `<span class="badge">${n}</span>` : ''}</button>`).join('');
}
function renderStudentShell() {
  $('#tagline').textContent = 'Practice studio';
  root().innerHTML = `<nav class="tabs" id="stuTabs"></nav>
  <section id="t-practice" class="stackv" style="gap:16px">
    <div class="panel today" id="todayBox"></div>
    <div id="shoutBox"></div>
    <div id="vodBox"></div>
    <div class="session">
      <div class="panel stackv">
        <div class="eyebrow">Practice session <span id="sState" class="state faint">ready</span></div>
        <div class="clock" id="sClock">0:00:00</div>
        <div class="combo" id="combo"><div><div class="mono" style="font-size:11px;letter-spacing:.1em;text-transform:uppercase;color:var(--faint)">Play-along bonus</div>
          <div style="font-size:13.5px;color:var(--soft)" id="comboTxt">Play while the track runs to earn double XP</div></div><div class="x">x2</div></div>
        <div><div class="row between" style="margin-bottom:6px"><span class="mono" style="font-size:11px;color:var(--faint);letter-spacing:.1em;text-transform:uppercase">Input</span><span id="micState" class="chip amber">mic off</span></div>
          <div class="vu" id="vu">${'<i></i>'.repeat(24)}</div></div>
        <div class="counters">
          <div class="kpi mint"><div class="v" id="cActive">0m</div><div class="l">Playing</div></div>
          <div class="kpi violet"><div class="v" id="cPA">0m</div><div class="l">With track</div></div>
          <div class="kpi"><div class="v" id="cListen">0m</div><div class="l">Track on</div></div>
          <div class="kpi"><div class="v" id="cXP">+0</div><div class="l">XP earned</div></div>
        </div>
        <div id="sSetup" class="stackv">
          <div class="grid g2" style="gap:10px">
            <label class="f">Track<select id="selTrack"></select></label>
            <label class="f">Homework<select id="selAsg"></select></label>
          </div>
          <label class="f">Input device<select id="selMic"><option value="">Default microphone</option></select></label>
          <div class="row"><button class="btn" id="micBtn">Turn on mic</button><button class="btn primary big" id="startBtn" style="flex:1">Start practice</button></div>
          <div class="note">The mic listens for your guitar so real playing time counts (nothing is recorded or uploaded). Headphones or a guitar interface give the most accurate count.</div>
        </div>
        <div id="sRun" class="row" hidden><button class="btn big" id="pauseBtn" style="flex:1">Pause</button><button class="btn violet big" id="endBtn" style="flex:1">End session</button></div>
      </div>
      <div class="panel stackv">
        <div class="eyebrow"><span id="trackTitle">Track</span><span class="row" id="rates" hidden style="gap:4px">
          ${[0.5, 0.75, 1].map(r => `<button class="btn sm ${r === 1 ? 'primary' : ''}" data-rate="${r}">${r}x</button>`).join('')}</span></div>
        <div class="player" id="playerBox"></div>
        <div id="trackNotes" class="note"></div>
      </div>
    </div>
  </section>
  <section id="t-homework" hidden></section><section id="t-tracks" hidden></section><section id="t-materials" hidden></section>
  <section id="t-progress" hidden></section><section id="t-messages" hidden></section>`;
  bindStudent();
}
function studentTodayBox() {
  const st = S.st, goal = st.goal, done = st.today.credited, r = Math.min(1, done / goal), C = 2 * Math.PI * 88;
  const wGoal = (S.profile.weekly_goal_min || S.profile.daily_goal_min * 7) * 60;
  const nextR = S.d.rewards.filter(x => !x.claimed_at).map(x => ({ x, p: rewardProgress(x, st) })).find(o => o.p.cur < o.x.target);
  $('#todayBox').innerHTML = `<div class="ring"><svg viewBox="0 0 200 200"><defs><linearGradient id="rg" x1="0" x2="1"><stop offset="0" stop-color="var(--mint)"/><stop offset="1" stop-color="var(--violet)"/></linearGradient></defs>
      <circle cx="100" cy="100" r="88" fill="none" stroke="var(--surface-2)" stroke-width="14"/>
      <circle cx="100" cy="100" r="88" fill="none" stroke="url(#rg)" stroke-width="14" stroke-linecap="round" stroke-dasharray="${C}" stroke-dashoffset="${C * (1 - r)}" style="transition:stroke-dashoffset .6s"/></svg>
      <div class="c"><div class="v">${fmtMin(done)}</div><div class="l">of ${fmtMin(goal)} today</div>${r >= 1 ? '<span class="chip mint" style="margin-top:8px">Goal hit</span>' : ''}</div></div>
    <div class="stackv">
      <div><div class="mono faint" style="font-size:11px;letter-spacing:.1em;text-transform:uppercase">Level ${st.level.n}</div><div class="lvl">${esc(st.level.name)}</div></div>
      <div><div class="xprow"><span><b>${st.xp}</b> XP</span><span>${st.level.next - st.xp} XP to level ${st.level.n + 1}</span></div><div class="meter"><span style="width:${Math.round(st.level.pct * 100)}%"></span></div></div>
      <div class="kpis">
        <div class="kpi amber"><div class="v">${st.streak}</div><div class="l">Day streak</div><div class="s">best ${st.best}</div></div>
        <div class="kpi"><div class="v">${fmtMin(st.week.credited)}</div><div class="l">This week</div><div class="s">${pct(st.week.credited, wGoal)}% of ${fmtMin(wGoal)}</div></div>
        <div class="kpi violet"><div class="v">${fmtMin(st.week.playalong)}</div><div class="l">With track</div><div class="s">this week</div></div>
      </div>
      ${nextR ? `<div><div class="xprow"><span>Next reward: <b>${esc(nextR.x.title)}</b></span><span>${Math.floor(nextR.p.cur)}/${nextR.x.target} ${esc(nextR.p.unit)}</span></div>
        <div class="meter amber"><span style="width:${Math.min(100, pct(nextR.p.cur, nextR.x.target))}%"></span></div></div>` : ''}
    </div>`;
  const last = [...S.d.notes].reverse().find(n => n.author_id !== S.me.id);
  $('#shoutBox').innerHTML = last && Date.now() - new Date(last.created_at) < 14 * 864e5
    ? `<div class="shout"><div class="mono faint" style="font-size:11px;letter-spacing:.1em;text-transform:uppercase;margin-bottom:4px">From your teacher · ${esc(ago(last.created_at))}</div>${esc(last.body)}</div>` : '';
}
function studentSelects() {
  const ts = $('#selTrack'), as = $('#selAsg'), tv = ts.value || lsGet('ag_track', ''), av = as.value;
  ts.innerHTML = '<option value="">No track (solo practice)</option>' + S.d.tracks.map(t => `<option value="${t.id}">${esc(t.title)}</option>`).join('');
  as.innerHTML = '<option value="">None</option>' + S.d.asg.filter(a => a.status === 'assigned').map(a => `<option value="${a.id}">${esc(a.title)}</option>`).join('');
  if (S.d.tracks.some(t => t.id === tv)) ts.value = tv; if (av) as.value = av;
  if ((ts.value || null) !== Player.trackId && !Sess.running) loadTrack(ts.value);
  else if (!Player.kind && !ts.value) loadTrack('');
}
function loadTrack(id) {
  const t = S.d.tracks.find(x => x.id === id) || null; lsSet('ag_track', id || '');
  $('#trackTitle').textContent = t ? t.title : 'Track';
  $('#trackNotes').innerHTML = t ? [t.bpm ? `<span class="chip">${t.bpm} BPM</span>` : '', t.notes ? esc(t.notes) : '', parseTrack(t.url).kind === 'spotify' ? '<div class="faint" style="margin-top:6px">Spotify plays 30-second previews unless you are logged in to Spotify in this browser.</div>' : ''].join(' ') : '';
  $('#rates').hidden = !(t && parseTrack(t.url).kind === 'youtube');
  Player.load(t, $('#playerBox'));
}
let vuRAF = 0;
function vuLoop() {
  cancelAnimationFrame(vuRAF);
  const bars = $$('#vu i'); if (!bars.length) return;
  const f = () => { const lv = Mic.level, n = Math.round(lv * 24);
    bars.forEach((b, i) => { b.className = i < n ? (i > 18 ? 'on hi' : 'on') : ''; });
    const ms = $('#micState');
    if (ms) { const p = Mic.isPlaying(); ms.className = 'chip ' + (!Mic.ok ? 'amber' : p ? 'mint' : ''); ms.textContent = !Mic.ok ? 'mic off' : p ? 'hearing you play' : 'listening…'; }
    vuRAF = requestAnimationFrame(f); };
  f();
}
function renderLive() {
  const c = Sess.c || { total: 0, active: 0, playalong: 0, listen: 0 };
  const set = (id, v) => { const e = $('#' + id); if (e) e.textContent = v; };
  set('sClock', fmtClock(c.total)); set('cActive', fmtMin(c.active)); set('cPA', fmtMin(c.playalong)); set('cListen', fmtMin(c.listen));
  set('cXP', '+' + Math.floor(Sess.running || Sess.c ? sessionXP({ mic_ok: Sess.micEver, active_s: c.active, playalong_s: c.playalong, total_s: c.total }) : 0));
  const combo = Mic.isPlaying() && Player.playing && Sess.running && !Sess.paused;
  const cb = $('#combo'); if (cb) cb.classList.toggle('on', combo);
  set('comboTxt', combo ? 'Locked in with the track — double XP' : Player.playing ? 'Track is on — start playing' : 'Play while the track runs to earn double XP');
  const stEl = $('#sState');
  if (stEl) { stEl.textContent = !Sess.running ? 'ready' : Sess.paused ? 'paused' : Mic.isPlaying() ? 'playing' : Player.playing ? 'track on' : 'waiting for you';
    stEl.style.color = Sess.running && !Sess.paused && Mic.isPlaying() ? 'var(--mint)' : ''; }
}
async function listMics() {
  try {
    const devs = (await navigator.mediaDevices.enumerateDevices()).filter(d => d.kind === 'audioinput' && d.deviceId !== 'default');
    $('#selMic').innerHTML = '<option value="">Default microphone</option>' + devs.map(d => `<option value="${esc(d.deviceId)}">${esc(d.label || 'Input ' + d.deviceId.slice(0, 6))}</option>`).join('');
    $('#selMic').value = Mic.deviceId || '';
  } catch {}
}
async function micOn(id) {
  try { await Mic.start(id); $('#micBtn').textContent = 'Mic on'; $('#micBtn').classList.add('primary'); await listMics(); vuLoop(); return true; }
  catch (e) { toast('Mic blocked — allow microphone access in your browser settings'); return false; }
}
function bindStudent() {
  $('#stuTabs').onclick = e => { const b = e.target.closest('[data-tab]'); if (b) { S.tab = b.dataset.tab; lsSet('ag_tab', S.tab); studentTabs(); studentChrome(); } };
  $('#selTrack').onchange = e => { if (!Sess.running) loadTrack(e.target.value); else { loadTrack(e.target.value); Sess.row && sb.from('sessions').update({ track_id: e.target.value || null }).eq('id', Sess.row.id); } };
  $('#selMic').onchange = e => micOn(e.target.value);
  $('#micBtn').onclick = () => Mic.ok ? (Mic.stop(), $('#micBtn').textContent = 'Turn on mic', $('#micBtn').classList.remove('primary')) : micOn();
  $('#rates').onclick = e => { const b = e.target.closest('[data-rate]'); if (!b) return; Player.setRate(+b.dataset.rate); $$('#rates .btn').forEach(x => x.classList.toggle('primary', x === b)); };
  Player.onChange = renderLive;
  $('#startBtn').onclick = async () => {
    if (!Mic.ok && !(await micOn())) {
      if (!(await confirmBox('Practice without the mic? Your time will count at half value and show as unverified.', 'Start anyway', false))) return;
    }
    try {
      await Sess.start($('#selTrack').value, $('#selAsg').value);
      $('#sSetup').hidden = true; $('#sRun').hidden = false; $('#pauseBtn').textContent = 'Pause'; renderLive();
    } catch (e) { toast('Could not start: ' + errMsg(e)); }
  };
  $('#pauseBtn').onclick = () => { Sess.paused = !Sess.paused; Sess.idleRun = 0; $('#pauseBtn').textContent = Sess.paused ? 'Resume' : 'Pause'; Sess.save(); renderLive(); };
  $('#endBtn').onclick = endFlow;
  root().addEventListener('click', studentClicks);
}
async function endFlow() {
  const before = new Set(BADGES.filter(b => b.ok(S.st)).map(b => b.t)), lvBefore = S.st.level.n;
  let rating = 0;
  const c = Sess.c, xp = Math.floor(sessionXP({ mic_ok: Sess.micEver, active_s: c.active, playalong_s: c.playalong, total_s: c.total }));
  const m = modal(`<div class="reward-pop"><div class="eyebrow" style="justify-content:center">Session complete</div><div class="big">+${xp} XP</div>
    <p class="note">${fmtClock(c.total)} total · ${Sess.micEver ? `${fmtMin(c.active)} playing · ${fmtMin(c.playalong)} with the track` : 'mic off — unverified time'}</p></div>
    <div class="stackv"><div class="f note" style="text-align:center">How did it go?</div><div class="stars" id="stars">${[1, 2, 3, 4, 5].map(n => `<button data-n="${n}">${n}</button>`).join('')}</div>
    <label class="f">What did you work on? (optional)<textarea id="sNote" placeholder="e.g. Verse riff at 80 BPM, clean now"></textarea></label>
    <div class="row" style="justify-content:flex-end"><button class="btn" id="keepGoing">Keep practicing</button><button class="btn primary" id="saveS">Save session</button></div></div>`);
  $('#stars', m.el).onclick = e => { const b = e.target.closest('[data-n]'); if (!b) return; rating = +b.dataset.n; $$('#stars button', m.el).forEach(x => x.classList.toggle('on', +x.dataset.n <= rating)); };
  $('#keepGoing', m.el).onclick = () => m.close();
  $('#saveS', m.el).onclick = async () => {
    $('#saveS', m.el).disabled = true;
    await Sess.end({ rating: rating || null, note: $('#sNote', m.el).value.trim() || null });
    m.close(); Sess.c = null; $('#sSetup').hidden = false; $('#sRun').hidden = true; renderLive();
    await studentRefresh();
    const fresh = BADGES.filter(b => b.ok(S.st) && !before.has(b.t));
    if (fresh.length || S.st.level.n > lvBefore) {
      modal(`<div class="reward-pop">${S.st.level.n > lvBefore ? `<div class="eyebrow" style="justify-content:center">Level up</div><div class="big">Level ${S.st.level.n}</div><h2>${esc(S.st.level.name)}</h2>` : ''}
        ${fresh.length ? `<div class="eyebrow" style="justify-content:center;margin-top:14px">New badge${fresh.length > 1 ? 's' : ''}</div><div class="badges">${fresh.map(b => `<div class="bdg">${badgeSvg(b, BADGES.indexOf(b))}<div><div class="t">${esc(b.t)}</div><div class="m">${esc(b.m)}</div></div></div>`).join('')}</div>` : ''}
        <button class="btn primary" data-close style="margin-top:16px">Nice</button></div>`);
    } else toast('Session saved');
  };
}
async function studentClicks(e) {
  const b = e.target.closest('[data-act]'); if (!b) return;
  const id = b.dataset.id, a = b.dataset.act;
  if (a === 'openmat') openMat([...S.d.mats].find(m => m.id === id));
  if (a === 'playtrack' || a === 'dohw') {
    if (Sess.running && a === 'dohw') return toast('End your current session first');
    S.tab = 'practice'; lsSet('ag_tab', 'practice');
    if (a === 'dohw') { const as = S.d.asg.find(x => x.id === id); $('#selAsg').value = id; if (as.track_id) { $('#selTrack').value = as.track_id; loadTrack(as.track_id); } }
    else { $('#selTrack').value = id; loadTrack(id); }
    studentTabs(); studentChrome(); window.scrollTo({ top: 0, behavior: 'smooth' });
  }
  if (a === 'record') openRecorder(S.d.asg.find(x => x.id === id));
  if (a === 'watch') watchSub(S.d.subs.find(x => x.id === id));
  if (a === 'delsub') delSub(S.d.subs.find(x => x.id === id), studentRefresh);
  if (a === 'markdone') {
    const as = S.d.asg.find(x => x.id === id);
    const m = modal(`<h2>Hand in: ${esc(as.title)}</h2><label class="f">Note for your teacher (optional)<textarea id="hwNote" placeholder="How did it go? What's still hard?"></textarea></label>
      <div class="row" style="justify-content:flex-end;margin-top:14px"><button class="btn" data-close>Cancel</button><button class="btn primary" id="hwOk">Mark done · +20 XP</button></div>`);
    $('#hwOk', m.el).onclick = async () => {
      try { await q(sb.from('assignments').update({ status: 'done', student_note: $('#hwNote', m.el).value.trim() || null, completed_at: new Date().toISOString() }).eq('id', id));
        m.close(); toast('Handed in — +20 XP'); studentRefresh(); } catch (err) { toast(errMsg(err)); }
    };
  }
  if (a === 'sendmsg') sendMsg(S.me.id, $('#msgBody'), studentRefresh);
}
function studentTabs() {
  if (!['practice', 'homework', 'tracks', 'materials', 'progress', 'messages'].includes(S.tab)) S.tab = 'practice';
  for (const k of ['practice', 'homework', 'tracks', 'materials', 'progress', 'messages']) $('#t-' + k).hidden = S.tab !== k;
  const st = S.st, d = S.d;
  if (S.tab === 'homework') $('#t-homework').innerHTML = `<div class="panel">${hwList(d, false)}</div>`;
  if (S.tab === 'tracks') $('#t-tracks').innerHTML = `<div class="panel"><div class="eyebrow">Backing tracks <b>${d.tracks.length}</b></div>${d.tracks.length ? `<div class="list">${d.tracks.map(t => `<div class="item">
      <div><div class="t">${esc(t.title)}</div><div class="m">${providerChip(t)} ${t.bpm ? `· ${t.bpm} BPM` : ''} ${t.notes ? '· ' + esc(t.notes) : ''}</div></div>
      <button class="btn primary sm" data-act="playtrack" data-id="${t.id}">Play along</button></div>`).join('')}</div>` : '<div class="empty-state">No tracks yet. Your teacher will add them here.</div>'}</div>`;
  if (S.tab === 'materials') $('#t-materials').innerHTML = `<div class="panel"><div class="eyebrow">Lesson materials <b>${d.mats.length}</b></div>${d.mats.length ? `<div class="mats">${d.mats.map(m => matCard(m, false)).join('')}</div>` : '<div class="empty-state">No materials yet.</div>'}</div>`;
  if (S.tab === 'progress') {
    const earned = BADGES.filter(b => b.ok(st)).length;
    $('#t-progress').innerHTML = `<div class="stackv" style="gap:16px">
      <div class="kpis"><div class="kpi mint"><div class="v">${fmtMin(st.tot.credited)}</div><div class="l">All-time practice</div></div>
        <div class="kpi violet"><div class="v">${fmtMin(st.tot.playalong)}</div><div class="l">With tracks</div></div>
        <div class="kpi amber"><div class="v">${st.best}</div><div class="l">Best streak</div></div>
        <div class="kpi"><div class="v">${st.goalDays}</div><div class="l">Goal days</div></div>
        <div class="kpi"><div class="v">${st.tot.sessions}</div><div class="l">Sessions</div></div></div>
      <div class="panel"><div class="eyebrow">Last 14 days</div>${chartHTML('stuChart')}</div>
      <div class="panel"><div class="eyebrow">Practice calendar</div>${heatHTML(st)}</div>
      ${d.rewards.length ? `<div class="panel"><div class="eyebrow">Rewards from your teacher</div><div class="list">${d.rewards.map(r => rewardRow(r, st, false)).join('')}</div></div>` : ''}
      <div class="panel"><div class="eyebrow">Badges <b>${earned}/${BADGES.length}</b></div><div class="badges">${BADGES.map((b, i) => `<div class="bdg ${b.ok(st) ? '' : 'lock'}">${badgeSvg(b, i)}<div><div class="t">${esc(b.t)}</div><div class="m">${esc(b.m)}</div></div></div>`).join('')}</div></div>
      <div class="panel"><div class="eyebrow">Recent sessions</div>${sessionsTable(d.sess, d.tracks, 12)}</div></div>`;
    drawBars($('#stuChart'), dayRows(st, 14), st.goal);
  }
  if (S.tab === 'messages') { $('#t-messages').innerHTML = msgPanel(d.notes, S.me.id); lsSet('ag_read_' + S.me.id, Date.now()); scrollThread(); }
}
const providerChip = t => { const k = parseTrack(t.url).kind; return `<span class="chip ${k === 'youtube' ? 'red' : k === 'spotify' ? 'mint' : ''}">${k === 'other' ? 'link' : k}</span>`; };
const asgMinutes = (d, id) => Math.floor(d.sess.filter(s => s.assignment_id === id).reduce((a, s) => a + (s.mic_ok ? s.active_s : Math.floor(s.total_s / 2)), 0) / 60);
function asgState(d, a) {
  const mins = asgMinutes(d, a.id), subs = (d.subs || []).filter(x => x.assignment_id === a.id);
  const timeOk = mins >= (a.target_minutes || 0), recOk = !a.requires_recording || subs.length > 0;
  return { mins, subs, timeOk, recOk, ready: timeOk && recOk };
}
const tick = ok => `<span style="display:inline-flex;width:18px;height:18px;border-radius:50%;align-items:center;justify-content:center;font-size:11px;font-weight:800;flex-shrink:0;${ok ? 'background:var(--mint);color:var(--bg)' : 'border:1.5px solid var(--faint)'}">${ok ? '✓' : ''}</span>`;
function hwList(d, teacher) {
  if (!d.asg.length) return `<div class="empty-state">${teacher ? 'No homework assigned yet.' : 'No homework right now. Free practice!'}</div>`;
  const order = [...d.asg].sort((a, b) => (a.status === 'assigned' ? 0 : 1) - (b.status === 'assigned' ? 0 : 1) || String(a.due_date || '9').localeCompare(String(b.due_date || '9')));
  return `<div class="list">${order.map(a => {
    const over = a.status === 'assigned' && a.due_date && keyDate(a.due_date) < startOfDay(new Date());
    const tr = d.tracks.find(t => t.id === a.track_id), mt = d.mats.find(m => m.id === a.material_id), k = asgState(d, a);
    const open = a.status === 'assigned';
    return `<div class="item ${a.status === 'reviewed' ? 'done' : ''} ${over ? 'over' : ''}" style="align-items:flex-start">
      <div class="stackv" style="gap:8px;flex:1 1 320px">
        <div class="row"><span class="t">${esc(a.title)}</span>
          <span class="chip ${open ? (over ? 'red' : 'amber') : a.status === 'done' ? 'mint' : 'violet'}">${open ? (over ? 'overdue' : 'to do') : a.status === 'done' ? (teacher ? 'needs review' : 'handed in') : 'approved'}</span>
          ${a.due_date ? `<span class="chip">due ${esc(fmtDate(keyDate(a.due_date)))}</span>` : ''}</div>
        ${a.details ? `<div class="m" style="white-space:pre-wrap">${esc(a.details)}</div>` : ''}
        <div class="row">${tr ? `<span class="chip violet">song: ${esc(tr.title)}</span>` : ''}${mt ? `<button class="btn sm" data-act="openmat" data-id="${mt.id}">Open ${esc(mt.title)}</button>` : ''}</div>
        <div class="stackv" style="gap:8px;max-width:420px;border:1px solid var(--line);border-radius:6px;padding:10px 12px">
          <div class="mono faint" style="font-size:10.5px;letter-spacing:.1em;text-transform:uppercase">To complete</div>
          ${a.target_minutes ? `<div class="row" style="gap:8px;flex-wrap:nowrap">${tick(k.timeOk)}<div style="flex:1"><div class="xprow" style="font-size:12.5px;margin-bottom:4px"><span>Practice time</span><span>${k.mins} / ${a.target_minutes} min</span></div><div class="meter"><span style="width:${Math.min(100, pct(k.mins, a.target_minutes))}%"></span></div></div></div>` : ''}
          ${a.requires_recording ? `<div class="row" style="gap:8px;flex-wrap:nowrap">${tick(k.recOk)}<span style="font-size:12.5px">Video submission${tr ? ' with the song' : ''} — ${k.subs.length ? `${k.subs.length} take${k.subs.length > 1 ? 's' : ''} submitted` : 'not yet'}</span></div>` : ''}
          ${!a.target_minutes && !a.requires_recording ? '<div class="m">Just hand it in when you are done.</div>' : ''}
          ${k.subs.length ? `<div class="list" style="gap:6px">${k.subs.map((x, i) => `<div class="row between" style="font-size:12.5px;gap:6px"><span>Take ${k.subs.length - i} · ${esc(fmtDT(x.created_at))}${x.duration_s ? ' · ' + fmtClock(x.duration_s).replace(/^0:/, '') : ''}${x.with_track ? ' · with song' : ''}</span>
            <span class="row" style="gap:6px"><button class="btn sm" data-act="watch" data-id="${x.id}">Watch</button>${(teacher || open) ? `<button class="btn sm danger" data-act="delsub" data-id="${x.id}">Delete</button>` : ''}</span></div>`).join('')}</div>` : ''}
        </div>
        ${a.student_note ? `<div class="m"><b>${teacher ? 'Student' : 'You'}:</b> ${esc(a.student_note)}</div>` : ''}
        ${a.teacher_feedback ? `<div class="shout" style="font-size:13.5px"><b>Feedback:</b> ${esc(a.teacher_feedback)}</div>` : ''}
        ${teacher && a.status === 'done' ? `<div class="row"><input id="fb-${a.id}" placeholder="Feedback for the student" value="${esc(a.teacher_feedback || '')}" style="flex:1 1 220px">
          <button class="btn sm primary" data-act="review" data-id="${a.id}">Approve</button><button class="btn sm" data-act="redo" data-id="${a.id}">Request redo</button></div>` : ''}
      </div>
      <div class="row">${teacher ? `${a.status === 'reviewed' ? `<button class="btn sm" data-act="reopen" data-id="${a.id}">Reopen</button>` : ''}<button class="btn sm danger" data-act="delasg" data-id="${a.id}">Delete</button>`
        : open ? `<button class="btn sm" data-act="dohw" data-id="${a.id}">Practice this</button>
          ${a.requires_recording ? `<button class="btn sm violet" data-act="record" data-id="${a.id}">${k.subs.length ? 'Record again' : 'Record video'}</button>` : ''}
          <button class="btn sm primary" data-act="markdone" data-id="${a.id}" ${k.ready ? '' : 'disabled title="Finish the practice time and video first"'}>Hand in</button>` : ''}</div>
    </div>`; }).join('')}</div>`;
}
function rewardRow(r, st, teacher, i = 0, n = 1) {
  const p = rewardProgress(r, st), done = p.cur >= r.target;
  return `<div class="item" ${teacher ? `draggable="true" data-rid="${r.id}"` : ''}>${teacher ? `<div class="reorder"><button class="btn sm" data-act="rwup" data-id="${r.id}" ${i === 0 ? 'disabled' : ''} aria-label="Move up">↑</button><span class="mono faint">${i + 1}</span><button class="btn sm" data-act="rwdown" data-id="${r.id}" ${i === n - 1 ? 'disabled' : ''} aria-label="Move down">↓</button></div>` : ''}<div style="flex:1 1 260px"><div class="row"><span class="t">${esc(r.title)}</span>${r.claimed_at ? '<span class="chip violet">given</span>' : done ? '<span class="chip mint">unlocked</span>' : ''}${!r.student_id && teacher ? '<span class="chip">all students</span>' : ''}</div>
    <div class="xprow" style="font-size:12px;margin-top:6px"><span>${esc(REWARD_KINDS[r.kind])}</span><span>${Math.floor(p.cur)} / ${r.target}</span></div>
    <div class="meter amber"><span style="width:${Math.min(100, pct(p.cur, r.target))}%"></span></div>
    ${!teacher && done && !r.claimed_at ? '<div class="m" style="margin-top:6px">Unlocked — tell your teacher at your next lesson.</div>' : ''}</div>
    ${teacher ? `<div class="row">${!r.claimed_at ? `<button class="btn sm" data-act="claim" data-id="${r.id}">Mark given</button>` : ''}<button class="btn sm danger" data-act="delrew" data-id="${r.id}">Delete</button></div>` : ''}</div>`;
}
function msgPanel(notes, me) {
  return `<div class="panel stackv"><div class="eyebrow">Messages</div><div class="thread" id="thread">${notes.length ? notes.map(n => `<div class="msg ${n.author_id === me ? 'mine' : ''}">${esc(n.body)}<span class="when">${esc(fmtDT(n.created_at))}</span></div>`).join('') : '<div class="empty-state">No messages yet.</div>'}</div>
    <div class="row" style="align-items:stretch"><textarea id="msgBody" placeholder="Write a message…" style="flex:1 1 260px;min-height:56px"></textarea><button class="btn primary" data-act="sendmsg">Send</button></div></div>`;
}
const scrollThread = () => { const t = $('#thread'); if (t) t.scrollTop = t.scrollHeight; };
async function sendMsg(studentId, ta, after) {
  const body = ta.value.trim(); if (!body) return;
  try { await q(sb.from('notes').insert({ student_id: studentId, author_id: S.me.id, body })); ta.value = ''; await after(); }
  catch (e) { toast(errMsg(e)); }
}


/* ---------------- video submissions ---------------- */
const REC_MAX_S = 6 * 60;
async function watchSub(x) {
  if (!x) return;
  const { data, error } = await sb.storage.from('submissions').createSignedUrl(x.storage_path, 3600 * 3);
  if (error || !data) return toast('Could not load video');
  const a = (S.d.asg || []).find(y => y.id === x.assignment_id);
  modal(`<div class="row between" style="margin-bottom:12px"><h2 style="margin:0">${esc(a ? a.title : 'Submission')}</h2>
    <div class="row"><a class="btn sm" href="${esc(data.signedUrl)}" target="_blank" rel="noopener">Open in new tab</a><button class="btn sm" data-close>Close</button></div></div>
    <div class="note" style="margin-bottom:10px">${esc(fmtDT(x.created_at))}${x.duration_s ? ' · ' + fmtClock(x.duration_s) : ''}${x.with_track ? ' · recorded with the song' : ''}</div>
    <div class="viewer"><video controls playsinline src="${esc(data.signedUrl)}" style="max-height:72vh"></video></div>`, { wide: true });
}
async function delSub(x, after) {
  if (!x || !(await confirmBox('Delete this video?'))) return;
  try { await sb.storage.from('submissions').remove([x.storage_path]); await q(sb.from('submissions').delete().eq('id', x.id)); toast('Deleted'); after(); }
  catch (e) { toast(errMsg(e)); }
}
function pickRecMime() {
  const c = ['video/mp4;codecs=avc1,mp4a', 'video/mp4', 'video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm'];
  return c.find(t => window.MediaRecorder && MediaRecorder.isTypeSupported(t)) || '';
}
function beep(ctx, hi) {
  const o = ctx.createOscillator(), g = ctx.createGain(), t = ctx.currentTime;
  o.frequency.value = hi ? 1320 : 880; o.connect(g); g.connect(ctx.destination);
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.5, t + 0.005); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.12);
  o.start(t); o.stop(t + 0.13);
}
async function openRecorder(asg) {
  if (!asg) return;
  if (!navigator.mediaDevices || !window.MediaRecorder) return toast('This browser can’t record video. Try Chrome or Safari.');
  const tr = asg.track_id ? S.d.tracks.find(t => t.id === asg.track_id) : null;
  Player.pause();
  const RP = makePlayer('rec');
  let stream = null, recorder = null, chunks = [], blob = null, mime = '', t0 = 0, iv = 0, cdTimer = 0, actx = null, an = null, raf = 0, state = 'idle', withTrack = false, dur = 0;
  const m = modal(`<div class="row between" style="margin-bottom:6px"><h2 style="margin:0">Record: ${esc(asg.title)}</h2><button class="btn sm" data-close>Close</button></div>
    <div class="note" style="margin-bottom:14px">${tr ? `5-second count-in, then <b>${esc(tr.title)}</b> starts and you play along. Play the song through speakers so it's in the video — headphones record just your guitar.` : 'Set up your camera, hit record, and play the exercise.'} Max ${REC_MAX_S / 60} minutes.</div>
    <div class="recgrid">
      <div class="stackv">
        <div class="recview"><video id="recLive" autoplay playsinline muted></video><video id="recPlay" controls playsinline hidden></video>
          <div class="cd" id="recCd" hidden></div><div class="recdot" id="recDot" hidden><span class="dot live"></span> REC <span id="recT">0:00</span></div></div>
        <div class="vu" id="recVu">${'<i></i>'.repeat(24)}</div>
        <div class="row" id="recBtns"><button class="btn primary big" id="recGo" style="flex:1">Start recording</button></div>
        <div id="recMsg" class="note"></div>
      </div>
      <div class="stackv">
        <div class="grid g2" style="gap:10px"><label class="f">Camera<select id="recCam"><option value="">Default camera</option></select></label>
          <label class="f">Audio input<select id="recMic"><option value="">Default microphone</option></select></label></div>
        ${tr ? `<div class="eyebrow" style="margin:6px 0 0">Song</div><div class="player" id="recPlayer"></div>` : ''}
      </div>
    </div>`, { wide: true, onClose: cleanup });
  const el = id => $('#' + id, m.el);
  function cleanup() {
    clearInterval(iv); clearInterval(cdTimer); cancelAnimationFrame(raf);
    try { recorder && recorder.state !== 'inactive' && recorder.stop(); } catch {}
    try { stream && stream.getTracks().forEach(t => t.stop()); } catch {}
    try { actx && actx.close(); } catch {}
    RP.destroy();
  }
  if (tr) { RP.load(tr, el('recPlayer'), ''); RP.onEnded = () => { if (state === 'rec') setTimeout(() => state === 'rec' && stop(), 1500); }; }
  async function openStream() {
    try { stream && stream.getTracks().forEach(t => t.stop()); } catch {}
    const cam = el('recCam').value, mic = el('recMic').value;
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        video: { ...(cam ? { deviceId: { exact: cam } } : { facingMode: 'user' }), width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 30 } },
        audio: { ...(mic ? { deviceId: { exact: mic } } : {}), echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
    } catch (e) { el('recMsg').innerHTML = `<div class="err">Camera or mic blocked — allow access in your browser settings. (${esc(errMsg(e))})</div>`; el('recGo').disabled = true; return; }
    el('recLive').srcObject = stream; el('recGo').disabled = false; el('recMsg').textContent = '';
    try { actx && actx.close(); } catch {}
    actx = new (window.AudioContext || window.webkitAudioContext)(); try { await actx.resume(); } catch {}
    an = actx.createAnalyser(); an.fftSize = 1024; actx.createMediaStreamSource(stream).connect(an);
    const buf = new Float32Array(an.fftSize), bars = $$('#recVu i', m.el);
    cancelAnimationFrame(raf);
    const f = () => { an.getFloatTimeDomainData(buf); let s = 0; for (const v of buf) s += v * v;
      const db = 20 * Math.log10(Math.sqrt(s / buf.length) + 1e-9), n = Math.max(0, Math.min(24, Math.round((db + 60) / 60 * 24)));
      bars.forEach((b, i) => b.className = i < n ? (i > 20 ? 'on hi' : 'on') : ''); raf = requestAnimationFrame(f); };
    f();
    const devs = await navigator.mediaDevices.enumerateDevices();
    const fill = (sel, kind, label) => { const v = sel.value; sel.innerHTML = `<option value="">Default ${label}</option>` + devs.filter(d => d.kind === kind && d.deviceId !== 'default')
      .map(d => `<option value="${esc(d.deviceId)}">${esc(d.label || label)}</option>`).join(''); sel.value = v; };
    fill(el('recCam'), 'videoinput', 'camera'); fill(el('recMic'), 'audioinput', 'microphone');
  }
  el('recCam').onchange = openStream; el('recMic').onchange = openStream;
  await openStream();
  if (Mic.deviceId && !el('recMic').value && [...el('recMic').options].some(o => o.value === Mic.deviceId)) { el('recMic').value = Mic.deviceId; await openStream(); }

  function start() {
    if (!stream) return;
    mime = pickRecMime(); chunks = []; blob = null; withTrack = false;
    recorder = new MediaRecorder(stream, { ...(mime ? { mimeType: mime } : {}), videoBitsPerSecond: 900000, audioBitsPerSecond: 128000 });
    recorder.ondataavailable = e => e.data && e.data.size && chunks.push(e.data);
    recorder.onstop = review;
    recorder.start(1000); t0 = performance.now(); state = 'count';
    el('recDot').hidden = false; el('recLive').hidden = false; el('recPlay').hidden = true;
    el('recBtns').innerHTML = '<button class="btn violet big" id="recStop" style="flex:1">Stop</button>'; el('recStop').onclick = stop;
    iv = setInterval(() => { const s = Math.floor((performance.now() - t0) / 1000); el('recT').textContent = fmtClock(s).replace(/^0:/, ''); if (s >= REC_MAX_S) stop(); }, 250);
    if (!tr) { state = 'rec'; return; }
    let n = 5; const cd = el('recCd'); cd.hidden = false; cd.textContent = n; beep(actx, true);
    cdTimer = setInterval(async () => {
      n--;
      if (n > 0) { cd.textContent = n; beep(actx, false); return; }
      clearInterval(cdTimer); cd.textContent = 'PLAY'; setTimeout(() => cd.hidden = true, 700); state = 'rec';
      const ok = await RP.playFromStart();
      setTimeout(() => { if (state !== 'rec') return; if (RP.playing) withTrack = true;
        else el('recMsg').innerHTML = `<div class="warn">${ok ? 'The song didn’t start on its own — press play on it now.' : 'Start the song now.'}</div>`; }, 2500);
    }, 1000);
  }
  function stop() {
    if (state === 'idle' || state === 'review') return;
    if (RP.playing) withTrack = true;
    clearInterval(iv); clearInterval(cdTimer); el('recCd').hidden = true; state = 'review';
    dur = Math.round((performance.now() - t0) / 1000);
    RP.pause(); try { recorder.stop(); } catch {}
  }
  function review() {
    const type = (recorder.mimeType || mime || 'video/webm').split(';')[0];
    blob = new Blob(chunks, { type });
    el('recDot').hidden = true; el('recLive').hidden = true;
    const pv = el('recPlay'); pv.hidden = false; pv.src = URL.createObjectURL(blob);
    const mb = blob.size / 1048576, tooBig = mb > 49;
    el('recMsg').innerHTML = tooBig ? `<div class="err">This take is ${mb.toFixed(0)} MB — the limit is 50 MB. Record a shorter take.</div>` : `${fmtClock(dur).replace(/^0:/, '')} · ${mb.toFixed(1)} MB${tr && !withTrack ? ' · song wasn’t detected playing' : ''}`;
    el('recBtns').innerHTML = `<button class="btn big" id="recRe" style="flex:1">Retake</button><button class="btn primary big" id="recUp" style="flex:1" ${tooBig ? 'disabled' : ''}>Submit</button>`;
    el('recRe').onclick = () => { pv.removeAttribute('src'); pv.hidden = true; el('recLive').hidden = false; state = 'idle'; el('recMsg').textContent = '';
      el('recBtns').innerHTML = '<button class="btn primary big" id="recGo" style="flex:1">Start recording</button>'; el('recGo').onclick = start; };
    el('recUp').onclick = upload;
  }
  async function upload() {
    el('recUp').disabled = true; el('recRe').disabled = true;
    el('recMsg').innerHTML = '<span class="mono" style="color:var(--amber)">Uploading… keep this open</span>';
    const ext = blob.type.includes('mp4') ? 'mp4' : 'webm';
    const path = `${S.me.id}/${asg.id}/${Date.now()}.${ext}`;
    const { error } = await sb.storage.from('submissions').upload(path, blob, { contentType: blob.type });
    if (error) { el('recMsg').innerHTML = `<div class="err">Upload failed: ${esc(error.message)}</div>`; el('recUp').disabled = false; el('recRe').disabled = false; return; }
    try {
      await q(sb.from('submissions').insert({ assignment_id: asg.id, student_id: S.me.id, storage_path: path, mime: blob.type, duration_s: dur, size_bytes: blob.size, with_track: withTrack }));
    } catch (e) { el('recMsg').innerHTML = `<div class="err">${esc(errMsg(e))}</div>`; return; }
    m.close(); toast('Video submitted'); await studentRefresh();
  }
  el('recGo').onclick = start;
}

/* ================= TEACHER ================= */
async function teacherLoad() {
  const since = addDays(startOfDay(new Date()), -60).toISOString();
  const [profiles, sess, logins, notes, toReview] = await Promise.all([
    q(sb.from('profiles').select('*').order('created_at')),
    q(sb.from('sessions').select('*').gte('started_at', since).order('started_at', { ascending: false }).limit(5000)),
    q(sb.from('logins').select('*').gte('at', since).order('at', { ascending: false }).limit(5000)),
    q(sb.from('notes').select('student_id,author_id,created_at').order('created_at', { ascending: false }).limit(1000)),
    q(sb.from('assignments').select('id,student_id').eq('status', 'done')),
  ]);
  S.toReview = toReview;
  S.students = profiles.filter(p => p.role === 'student');
  S.allSess = sess; S.allLogins = logins; S.allNotes = notes;
  if (!S.students.some(s => s.id === S.sel)) S.sel = S.students[0] ? S.students[0].id : null;
}
function renderTeacherShell() {
  $('#tagline').textContent = 'Teacher console';
  topActions(`<span class="chip">${esc(S.profile.display_name)}</span><button class="btn sm" id="refresh">Refresh</button><button class="btn sm" id="vodLib">Video of the day</button><button class="btn sm" id="acct">Account</button><button class="btn sm ghost" id="signOut">Sign out</button>`);
  $('#signOut').onclick = signOut; $('#acct').onclick = accountModal; $('#vodLib').onclick = libraryModal; $('#refresh').onclick = () => teacherRefresh(true);
  root().innerHTML = `<div class="teach"><aside class="panel stackv"><div class="eyebrow">Students <b id="stuCount"></b></div><div class="list" id="stuList"></div>
      <button class="btn primary" id="addStu">Add student</button></aside><section id="tMain" class="stackv" style="gap:16px"></section></div>`;
  $('#addStu').onclick = addStudentModal;
  $('#stuList').onclick = e => { const b = e.target.closest('[data-stu]'); if (b) { S.sel = b.dataset.stu; lsSet('ag_sel', S.sel); teacherRefresh(); } };
  $('#tMain').addEventListener('click', teacherClicks);
}
async function teacherRefresh(full) {
  if (full || !S.students.length) await teacherLoad();
  $('#stuCount').textContent = S.students.length;
  $('#stuList').innerHTML = S.students.length ? S.students.map(p => {
    const ss = S.allSess.filter(s => s.student_id === p.id), st = computeStats(ss, [], p);
    const live = ss.some(s => !s.ended_at && Date.now() - new Date(s.last_beat) < 45000);
    const rv = (S.toReview || []).filter(x => x.student_id === p.id).length;
    const unread = (S.allNotes || []).filter(n => n.student_id === p.id && n.author_id === p.id && new Date(n.created_at) > lsGet('ag_tread_' + p.id, 0)).length;
    return `<button class="stu ${p.id === S.sel ? 'on' : ''}" data-stu="${p.id}"><span class="nm">${esc(p.display_name)}
      <span class="row" style="gap:4px">${live ? '<span class="chip violet"><span class="dot live"></span>practicing</span>' : ''}${rv ? `<span class="chip mint">${rv} to review</span>` : ''}${unread ? `<span class="chip amber">${unread} msg</span>` : ''}</span></span>
      <div class="xprow" style="font-size:12px;margin:0"><span>Today ${fmtMin(st.today.credited)} / ${fmtMin(st.goal)}</span><span>${st.streak}-day streak</span></div>
      <div class="meter"><span style="width:${Math.min(100, pct(st.today.credited, st.goal))}%"></span></div>
      <span class="note" style="font-size:12px">Last seen ${esc(ago(p.last_seen))}</span></button>`;
  }).join('') : '<div class="note">No students yet.</div>';
  const main = $('#tMain');
  if (!S.sel) { main.innerHTML = `<div class="panel"><div class="empty-state"><h2 style="margin-bottom:8px">Add your first student</h2>Create their login, then add tracks, materials and homework.<br><br><button class="btn primary" onclick="document.getElementById('addStu').click()">Add student</button></div></div>`; return; }
  const p = S.students.find(s => s.id === S.sel);
  S.d = await loadStudentData(p.id); S.st = computeStats(S.d.sess, S.d.asg, p, S.d.views); S.selP = p;
  const tabs = [['overview', 'Overview'], ['homework', 'Homework'], ['tracks', 'Tracks'], ['materials', 'Materials'], ['rewards', 'Rewards'], ['messages', 'Messages'], ['settings', 'Settings']];
  const live = S.d.sess.find(s => !s.ended_at && Date.now() - new Date(s.last_beat) < 45000);
  main.innerHTML = `<div class="row between"><div><h2>${esc(p.display_name)}</h2><div class="note">@${esc(p.username)} · last seen ${esc(ago(p.last_seen))} · Level ${S.st.level.n} ${esc(S.st.level.name)} · ${S.st.xp} XP</div></div>
      ${live ? `<span class="chip violet"><span class="dot live"></span>Practicing now · ${fmtMin(live.total_s)} in</span>` : ''}</div>
    <nav class="tabs" id="tTabs">${tabs.map(([k, l]) => `<button class="tab ${S.ttab === k ? 'on' : ''}" data-ttab="${k}">${l}</button>`).join('')}</nav><div id="tBody"></div>`;
  $('#tTabs').onclick = e => { const b = e.target.closest('[data-ttab]'); if (b) { S.ttab = b.dataset.ttab; lsSet('ag_ttab', S.ttab); $$('#tTabs .tab').forEach(x => x.classList.toggle('on', x === b)); teacherTab(); } };
  teacherTab();
}
function teacherTab() {
  const p = S.selP, st = S.st, d = S.d, body = $('#tBody');
  const opts = (arr, sel) => '<option value="">None</option>' + arr.map(x => `<option value="${x.id}" ${x.id === sel ? 'selected' : ''}>${esc(x.title)}</option>`).join('');
  if (S.ttab === 'overview') {
    const l7 = st.last7, loginsWeek = d.logins.filter(l => new Date(l.at) > addDays(new Date(), -7)).length;
    const lastLogin = d.logins[0];
    let weeks = '';
    for (let i = 0; i < 8; i++) { const ws = addDays(weekStart(new Date()), -7 * i), w = st.range(ws, 7);
      const lg = d.logins.filter(l => new Date(l.at) >= ws && new Date(l.at) < addDays(ws, 7)).length;
      weeks += `<tr><td data-l="Week of">${esc(fmtDate(ws))}${i === 0 ? ' <span class="chip">now</span>' : ''}</td><td class="n" data-l="Session time">${fmtMin(w.total)}</td><td class="n" data-l="True practice">${fmtMin(w.credited)}</td>
        <td class="n" data-l="With track">${fmtMin(w.playalong)}</td><td class="n" data-l="Listening">${fmtMin(w.listen)}</td><td class="n" data-l="Idle">${fmtMin(w.idle)}</td>
        <td class="n" data-l="Days practiced">${w.practiced}/7</td><td class="n" data-l="Goal days">${w.hit}/7</td><td class="n" data-l="Logins">${lg}</td>
        <td class="n" data-l="Of weekly goal">${pct(w.credited, (p.weekly_goal_min || p.daily_goal_min * 7) * 60)}%</td></tr>`; }
    body.innerHTML = `<div class="stackv" style="gap:16px">
      <div class="kpis">
        <div class="kpi mint"><div class="v">${fmtMin(st.today.credited)}</div><div class="l">True practice today</div><div class="s">${pct(st.today.credited, st.goal)}% of ${fmtMin(st.goal)} goal</div></div>
        <div class="kpi"><div class="v">${fmtMin(st.week.credited)}</div><div class="l">This week</div><div class="s">${fmtMin(st.week.total)} in sessions</div></div>
        <div class="kpi"><div class="v">${fmtMin(l7.credited / 7)}</div><div class="l">Avg / day (7d)</div><div class="s">${l7.practiced}/7 days practiced</div></div>
        <div class="kpi violet"><div class="v">${pct(l7.playalong, l7.active)}%</div><div class="l">Played with track</div><div class="s">${fmtMin(l7.playalong)} of playing (7d)</div></div>
        <div class="kpi"><div class="v">${pct(l7.active, l7.total)}%</div><div class="l">Focus (7d)</div><div class="s">playing ÷ session time</div></div>
        <div class="kpi"><div class="v">${fmtMin(l7.listen)}</div><div class="l">Track listening (7d)</div><div class="s">${fmtMin(l7.idle)} idle</div></div>
        <div class="kpi amber"><div class="v">${st.streak}</div><div class="l">Day streak</div><div class="s">best ${st.best}</div></div>
        <div class="kpi"><div class="v">${[...Array(7)].filter((_, i) => st.vodDays.has(dayKey(addDays(new Date(), -i)))).length}/7</div><div class="l">Video of the day</div><div class="s">days watched (7d)</div></div>
        <div class="kpi"><div class="v">${loginsWeek}</div><div class="l">Logins (7d)</div><div class="s">last ${esc(lastLogin ? ago(lastLogin.at) : 'never')}</div></div>
      </div>
      <div class="panel"><div class="eyebrow">Daily practice <span class="row" style="gap:4px" id="rng">${[14, 30, 60].map(n => `<button class="btn sm ${n === (S.rng || 14) ? 'primary' : ''}" data-rng="${n}">${n}d</button>`).join('')}</span></div>${chartHTML('tChart', 260)}</div>
      <div class="panel"><div class="eyebrow">Week by week</div><div class="scroll"><table class="stack"><thead><tr><th>Week of</th><th class="n">Session time</th><th class="n">True practice</th><th class="n">With track</th><th class="n">Listening</th><th class="n">Idle</th><th class="n">Days practiced</th><th class="n">Goal days</th><th class="n">Logins</th><th class="n">Of weekly goal</th></tr></thead><tbody>${weeks}</tbody></table></div></div>
      <div class="grid g2"><div class="panel"><div class="eyebrow">Practice calendar</div>${heatHTML(st)}</div>
        <div class="panel"><div class="eyebrow">How it's measured</div><div class="note stackv" style="gap:6px">
          <div><b>True practice</b> — seconds the mic heard guitar being played. Sessions with the mic off count at half and are marked “mic off”.</div>
          <div><b>With track</b> — playing while the backing track was running (earns double XP).</div>
          <div><b>Listening</b> — track running. <b>Idle</b> — session open, nothing playing. Sessions auto-pause after 5 idle minutes.</div>
          <div><b>Logins</b> — every sign-in or app open.</div></div></div></div>
      <div class="panel"><div class="eyebrow">Sessions <b>${d.sess.filter(s => s.total_s > 0).length}</b></div>${sessionsTable(d.sess, d.tracks)}</div>
      <div class="panel"><div class="eyebrow">Login history</div>${d.logins.length ? `<div class="scroll"><table class="stack"><thead><tr><th>When</th><th>Device</th></tr></thead><tbody>${d.logins.slice(0, 30).map(l => `<tr><td data-l="When">${esc(fmtDT(l.at))}</td><td data-l="Device">${esc(device(l.user_agent))}</td></tr>`).join('')}</tbody></table></div>` : '<div class="empty-state">No logins yet.</div>'}</div>
    </div>`;
    drawBars($('#tChart'), dayRows(st, S.rng || 14), st.goal);
    $('#rng').onclick = e => { const b = e.target.closest('[data-rng]'); if (!b) return; S.rng = +b.dataset.rng; $$('#rng .btn').forEach(x => x.classList.toggle('primary', x === b)); drawBars($('#tChart'), dayRows(st, S.rng), st.goal); };
  }
  if (S.ttab === 'homework') {
    body.innerHTML = `<div class="grid g2" style="align-items:start"><form class="panel stackv" id="hwF"><div class="eyebrow">Assign homework</div>
      <label class="f">Title<input name="title" required placeholder="e.g. A minor pentatonic, box 1 & 2"></label>
      <label class="f">Details<textarea name="details" placeholder="What to practice, tempo targets, what you want to hear next lesson"></textarea></label>
      <div class="grid g2" style="gap:10px"><label class="f">Due<input name="due" type="date"></label><label class="f">Target minutes<input name="target" type="number" min="0" step="5" value="60"></label></div>
      <div class="grid g2" style="gap:10px"><label class="f">Song / track<select name="track">${opts(d.tracks)}</select></label><label class="f">Material<select name="mat">${opts(d.mats)}</select></label></div>
      <label class="check"><input type="checkbox" name="rec" checked> Requires a video submission</label>
      <div class="note">With a song picked, the recording gets a 5-second count-in and the song plays while they record. Without one it's a plain recording. Hand-in unlocks once the practice time and video are both done.</div>
      <button class="btn primary" type="submit">Assign to ${esc(p.display_name)}</button></form>
      <div class="panel"><div class="eyebrow">Homework <b>${d.asg.length}</b></div>${hwList(d, true)}</div></div>`;
    $('#hwF').onsubmit = async e => { e.preventDefault(); const f = e.target;
      try { await q(sb.from('assignments').insert({ student_id: p.id, title: f.title.value.trim(), details: f.details.value.trim() || null, due_date: f.due.value || null,
        target_minutes: +f.target.value || 0, track_id: f.track.value || null, material_id: f.mat.value || null, requires_recording: f.rec.checked })); toast('Assigned'); teacherRefresh(); } catch (err) { toast(errMsg(err)); } };
  }
  if (S.ttab === 'tracks') {
    body.innerHTML = `<div class="grid g2" style="align-items:start"><form class="panel stackv" id="trF"><div class="eyebrow">Add backing track</div>
      <label class="f">YouTube or Spotify link<input name="url" required placeholder="https://youtube.com/watch?v=… or https://open.spotify.com/track/…"></label>
      <label class="f">Title<input name="title" required placeholder="e.g. Slow blues jam in A — 70 BPM"></label>
      <div class="grid g2" style="gap:10px"><label class="f">BPM (optional)<input name="bpm" type="number" min="20" max="320"></label>
        <label class="check" style="margin-top:22px"><input type="checkbox" name="all"> Share with all students</label></div>
      <label class="f">Notes<input name="notes" placeholder="What to play over it"></label>
      <div id="trPrev" class="note"></div><button class="btn primary" type="submit">Add track</button></form>
      <div class="panel"><div class="eyebrow">Tracks <b>${d.tracks.length}</b></div>${d.tracks.length ? `<div class="list">${d.tracks.map(t => `<div class="item">
        <div><div class="t">${esc(t.title)}</div><div class="m">${providerChip(t)} ${t.student_id ? '' : '<span class="chip">all students</span>'} ${t.bpm ? `· ${t.bpm} BPM` : ''} ${t.notes ? '· ' + esc(t.notes) : ''}</div></div>
        <div class="row">${/^https:\/\//.test(t.url) ? `<a class="btn sm" href="${esc(t.url)}" target="_blank" rel="noopener">Open</a>` : ''}<button class="btn sm danger" data-act="deltrack" data-id="${t.id}">Remove</button></div></div>`).join('')}</div>` : '<div class="empty-state">No tracks yet.</div>'}</div></div>`;
    const f = $('#trF');
    f.url.oninput = () => { const k = parseTrack(f.url.value).kind; $('#trPrev').textContent = f.url.value ? (k === 'other' ? 'Not a YouTube/Spotify link — it will open externally and play-along can’t be auto-detected.' : `Detected ${k} — play state will be tracked.`) : ''; };
    f.onsubmit = async e => { e.preventDefault();
      try { await q(sb.from('tracks').insert({ student_id: f.all.checked ? null : p.id, title: f.title.value.trim(), url: f.url.value.trim(), provider: parseTrack(f.url.value).kind,
        bpm: +f.bpm.value || null, notes: f.notes.value.trim() || null })); toast('Track added'); teacherRefresh(); } catch (err) { toast(errMsg(err)); } };
  }
  if (S.ttab === 'materials') {
    body.innerHTML = `<div class="grid g2" style="align-items:start"><div class="panel stackv"><div class="eyebrow">Upload</div>
        <label class="drop" id="drop"><input type="file" id="fileIn" multiple hidden accept=".pdf,image/*,audio/*,video/*,.gp,.gp5,.gpx,.txt,.doc,.docx">
          <div class="big">Drop PDFs, photos, audio</div><div class="note">or click to choose · 50 MB max each</div></label>
        <label class="check"><input type="checkbox" id="mAll"> Share with all students</label><div id="upProg" class="note"></div>
        <div class="eyebrow" style="margin-top:8px">Or add a link</div>
        <form id="lkF" class="stackv"><input name="title" placeholder="Title" required><input name="url" placeholder="https://…" required pattern="https://.*"><button class="btn" type="submit">Add link</button></form></div>
      <div class="panel"><div class="eyebrow">Materials <b>${d.mats.length}</b></div>${d.mats.length ? `<div class="mats">${d.mats.map(m => matCard(m, true)).join('')}</div>` : '<div class="empty-state">Nothing uploaded yet.</div>'}</div></div>`;
    const drop = $('#drop');
    drop.ondragover = e => { e.preventDefault(); drop.classList.add('over'); }; drop.ondragleave = () => drop.classList.remove('over');
    drop.ondrop = e => { e.preventDefault(); drop.classList.remove('over'); upload([...e.dataTransfer.files]); };
    $('#fileIn').onchange = e => upload([...e.target.files]);
    $('#lkF').onsubmit = async e => { e.preventDefault(); const f = e.target;
      try { await q(sb.from('materials').insert({ student_id: $('#mAll').checked ? null : p.id, title: f.title.value.trim(), kind: 'link', url: f.url.value.trim() })); toast('Link added'); teacherRefresh(); } catch (err) { toast(errMsg(err)); } };
  }
  if (S.ttab === 'rewards') {
    body.innerHTML = `<div class="grid g2" style="align-items:start"><form class="panel stackv" id="rwF"><div class="eyebrow">Create a reward</div>
      <p class="note" style="margin:0">Real-world prizes they unlock by practicing — pick the next song, a jam session, a pick pack, a free lesson.</p>
      <label class="f">Reward<input name="title" required placeholder="e.g. You pick next week's song"></label>
      <div class="grid g2" style="gap:10px"><label class="f">Unlocks at<select name="kind">${Object.entries(REWARD_KINDS).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select></label>
        <label class="f">Target<input name="target" type="number" min="1" required value="840"></label></div>
      <label class="check"><input type="checkbox" name="all"> All students</label><button class="btn primary" type="submit">Add reward</button></form>
      <div class="panel"><div class="eyebrow">Rewards for ${esc(p.display_name)} <span class="faint" style="text-transform:none;letter-spacing:0">drag or use arrows · top unfinished one shows as "Next reward"</span></div>${d.rewards.length ? `<div class="list" id="rwList">${d.rewards.map((r, i, a) => rewardRow(r, st, true, i, a.length)).join('')}</div>` : '<div class="empty-state">No rewards yet.</div>'}</div></div>`;
    bindRewardDrag();
    $('#rwF').kind.onchange = e => { $('#rwF').target.value = { weekly_min: 840, playalong_week: 120, streak: 7, total_hours: 25 }[e.target.value]; };
    $('#rwF').onsubmit = async e => { e.preventDefault(); const f = e.target;
      try { await q(sb.from('rewards').insert({ student_id: f.all.checked ? null : p.id, title: f.title.value.trim(), kind: f.kind.value, target: +f.target.value, sort_order: Math.max(0, ...d.rewards.map(r => r.sort_order || 0)) + 1 })); toast('Reward added'); teacherRefresh(); } catch (err) { toast(errMsg(err)); } };
  }
  if (S.ttab === 'messages') { body.innerHTML = msgPanel(d.notes, S.me.id); lsSet('ag_tread_' + p.id, Date.now()); scrollThread(); }
  if (S.ttab === 'settings') {
    body.innerHTML = `<div class="grid g2" style="align-items:start"><form class="panel stackv" id="setF"><div class="eyebrow">Profile & goals</div>
      <label class="f">Display name<input name="name" value="${esc(p.display_name)}" required></label>
      <div class="grid g2" style="gap:10px"><label class="f">Daily goal (minutes)<input name="daily" type="number" min="5" value="${p.daily_goal_min}"></label>
        <label class="f">Weekly goal (minutes)<input name="weekly" type="number" min="5" value="${p.weekly_goal_min}"></label></div>
      <button class="btn primary" type="submit">Save</button></form>
      <div class="panel stackv"><div class="eyebrow">Login</div><div class="note">Username: <b class="mono">${esc(p.username)}</b><br>App link: <span class="mono">${esc(PUBLIC_URL)}</span></div>
        <form id="pinF" class="row"><input name="pin" placeholder="New PIN (4+ characters)" minlength="4" required style="flex:1 1 180px"><button class="btn" type="submit">Reset PIN</button></form>
        <div class="eyebrow" style="margin-top:14px">Danger zone</div><button class="btn danger" data-act="delstu" data-id="${p.id}">Delete student and all their data</button></div></div>`;
    $('#setF').onsubmit = async e => { e.preventDefault(); const f = e.target;
      try { await q(sb.from('profiles').update({ display_name: f.name.value.trim(), daily_goal_min: +f.daily.value, weekly_goal_min: +f.weekly.value }).eq('id', p.id)); toast('Saved'); teacherRefresh(true); } catch (err) { toast(errMsg(err)); } };
    $('#pinF').onsubmit = async e => { e.preventDefault();
      try { await q(sb.rpc('reset_pin', { p_user: p.id, p_pin: e.target.pin.value })); toast('PIN reset'); e.target.reset(); } catch (err) { toast(errMsg(err)); } };
  }
}
const device = ua => { ua = ua || ''; const os = /iPhone|iPad/.test(ua) ? 'iOS' : /Android/.test(ua) ? 'Android' : /Mac/.test(ua) ? 'Mac' : /Windows/.test(ua) ? 'Windows' : /CrOS/.test(ua) ? 'Chromebook' : 'Other';
  const br = /Edg\//.test(ua) ? 'Edge' : /Chrome\//.test(ua) ? 'Chrome' : /Firefox\//.test(ua) ? 'Firefox' : /Safari\//.test(ua) ? 'Safari' : ''; return `${os}${br ? ' · ' + br : ''}`; };
async function upload(files) {
  const p = S.selP, all = $('#mAll').checked, prog = $('#upProg');
  for (const [i, f] of files.entries()) {
    if (f.size > 50 * 1024 * 1024) { toast(`${f.name} is over 50 MB`); continue; }
    prog.textContent = `Uploading ${i + 1}/${files.length}: ${f.name}…`;
    const path = `${all ? 'shared' : p.id}/${Date.now()}-${f.name.replace(/[^\w.\-]+/g, '_')}`;
    const { error } = await sb.storage.from('materials').upload(path, f, { contentType: f.type || 'application/octet-stream' });
    if (error) { toast('Upload failed: ' + error.message); continue; }
    try { await q(sb.from('materials').insert({ student_id: all ? null : p.id, title: f.name.replace(/\.[^.]+$/, ''), kind: 'file', storage_path: path, mime: f.type || null })); }
    catch (err) { toast(errMsg(err)); }
  }
  prog.textContent = ''; toast('Upload complete'); teacherRefresh();
}
async function saveRewardOrder(ids) {
  const byId = Object.fromEntries(S.d.rewards.map(r => [r.id, r]));
  const changed = ids.map((id, i) => ({ id, i: i + 1 })).filter(x => byId[x.id].sort_order !== x.i);
  S.d.rewards = ids.map((id, i) => ({ ...byId[id], sort_order: i + 1 }));
  teacherTab();
  try { await Promise.all(changed.map(x => q(sb.from('rewards').update({ sort_order: x.i }).eq('id', x.id)))); }
  catch (e) { toast(errMsg(e)); teacherRefresh(); }
}
function bindRewardDrag() {
  const list = $('#rwList'); if (!list) return; let dragId = null;
  list.addEventListener('dragstart', e => { const it = e.target.closest('[data-rid]'); if (!it) return; dragId = it.dataset.rid; it.style.opacity = '.4'; e.dataTransfer.effectAllowed = 'move'; });
  list.addEventListener('dragend', e => { const it = e.target.closest('[data-rid]'); if (it) it.style.opacity = ''; });
  list.addEventListener('dragover', e => { e.preventDefault(); const it = e.target.closest('[data-rid]'); $$('[data-rid]', list).forEach(x => x.style.borderTopColor = ''); if (it && it.dataset.rid !== dragId) it.style.borderTopColor = 'var(--mint)'; });
  list.addEventListener('drop', e => { e.preventDefault(); const it = e.target.closest('[data-rid]'); if (!it || !dragId || it.dataset.rid === dragId) return;
    const ids = S.d.rewards.map(r => r.id).filter(x => x !== dragId); ids.splice(ids.indexOf(it.dataset.rid), 0, dragId); dragId = null; saveRewardOrder(ids); });
}
async function teacherClicks(e) {
  const b = e.target.closest('[data-act]'); if (!b) return;
  const id = b.dataset.id, a = b.dataset.act, d = S.d;
  try {
    if (a === 'openmat') openMat(d.mats.find(m => m.id === id));
    if (a === 'delmat') { const m = d.mats.find(x => x.id === id); if (!(await confirmBox(`Delete “${m.title}”?`))) return;
      if (m.storage_path) await sb.storage.from('materials').remove([m.storage_path]); await q(sb.from('materials').delete().eq('id', id)); teacherRefresh(); }
    if (a === 'deltrack') { if (!(await confirmBox('Remove this track?', 'Remove'))) return; await q(sb.from('tracks').update({ archived: true }).eq('id', id)); teacherRefresh(); }
    if (a === 'delasg') { if (!(await confirmBox('Delete this assignment?'))) return; await q(sb.from('assignments').delete().eq('id', id)); teacherRefresh(); }
    if (a === 'watch') watchSub(d.subs.find(x => x.id === id));
    if (a === 'delsub') delSub(d.subs.find(x => x.id === id), () => teacherRefresh());
    if (a === 'redo') { await q(sb.from('assignments').update({ teacher_feedback: $('#fb-' + id).value.trim() || null, status: 'assigned', completed_at: null }).eq('id', id)); toast('Sent back for a redo'); teacherRefresh(); }
    if (a === 'reopen') { await q(sb.from('assignments').update({ status: 'assigned', completed_at: null }).eq('id', id)); teacherRefresh(); }
    if (a === 'review') { await q(sb.from('assignments').update({ teacher_feedback: $('#fb-' + id).value.trim() || null, status: 'reviewed' }).eq('id', id)); toast('Approved'); teacherRefresh(); }
    if (a === 'claim') { await q(sb.from('rewards').update({ claimed_at: new Date().toISOString() }).eq('id', id)); teacherRefresh(); }
    if (a === 'rwup' || a === 'rwdown') { const ids = d.rewards.map(r => r.id), i = ids.indexOf(id), j = i + (a === 'rwup' ? -1 : 1);
      if (j < 0 || j >= ids.length) return; [ids[i], ids[j]] = [ids[j], ids[i]]; await saveRewardOrder(ids); }
    if (a === 'delrew') { if (!(await confirmBox('Delete this reward?'))) return; await q(sb.from('rewards').delete().eq('id', id)); teacherRefresh(); }
    if (a === 'sendmsg') sendMsg(S.selP.id, $('#msgBody'), () => teacherRefresh());
    if (a === 'delstu') { if (!(await confirmBox(`Delete ${S.selP.display_name}? This removes their login, sessions and homework.`))) return;
      await q(sb.rpc('delete_account', { p_user: id })); S.sel = null; toast('Student deleted'); teacherRefresh(true); }
  } catch (err) { toast(errMsg(err)); }
}
function addStudentModal() {
  const m = modal(`<h2>Add student</h2><form id="asF" class="stackv">
    <label class="f">Name<input name="name" required placeholder="e.g. Jake"></label>
    <div class="grid g2" style="gap:10px"><label class="f">Username<input name="u" required autocapitalize="none" spellcheck="false" placeholder="jake"></label>
      <label class="f">PIN (4+ characters)<input name="pin" required minlength="4" inputmode="numeric" value="${String(Math.floor(1000 + Math.random() * 9000))}"></label></div>
    <label class="f">Daily goal (minutes)<input name="goal" type="number" min="5" value="120"></label>
    <div id="asErr"></div><div class="row" style="justify-content:flex-end"><button class="btn" type="button" data-close>Cancel</button><button class="btn primary" type="submit">Create login</button></div></form>`);
  $('#asF', m.el).onsubmit = async e => { e.preventDefault(); const f = e.target;
    try {
      const u = f.u.value.trim().toLowerCase();
      const id = await q(sb.rpc('create_account', { p_username: u, p_pin: f.pin.value, p_display: f.name.value, p_role: 'student' }));
      await q(sb.from('profiles').update({ daily_goal_min: +f.goal.value, weekly_goal_min: +f.goal.value * 7 }).eq('id', id));
      const link = PUBLIC_URL, txt = `Your guitar practice app: ${link}\nUsername: ${u}\nPIN: ${f.pin.value}`;
      $('.modal', m.el).innerHTML = `<h2>${esc(f.name.value)} is set up</h2><p class="note">Send these to your student:</p>
        <pre class="panel mono" style="white-space:pre-wrap;font-size:13px">${esc(txt)}</pre>
        <div class="row" style="justify-content:flex-end"><button class="btn" id="cp">Copy</button><button class="btn primary" data-close>Done</button></div>`;
      $('#cp', m.el).onclick = () => copy(txt); $$('[data-close]', m.el).forEach(b => b.onclick = m.close);
      S.sel = id; lsSet('ag_sel', id); S.ttab = 'tracks'; lsSet('ag_ttab', 'tracks'); teacherRefresh(true);
    } catch (err) { $('#asErr', m.el).innerHTML = `<div class="err">${esc(errMsg(err))}</div>`; }
  };
}
function accountModal() {
  const m = modal(`<h2>Account</h2><form id="pwF" class="stackv"><label class="f">New password (8+ characters)<input name="pw" type="password" minlength="8" required autocomplete="new-password"></label>
    <div class="row" style="justify-content:flex-end"><button class="btn" type="button" data-close>Close</button><button class="btn primary" type="submit">Change password</button></div></form>`);
  $('#pwF', m.el).onsubmit = async e => { e.preventDefault();
    const { error } = await sb.auth.updateUser({ password: e.target.pw.value }); if (error) return toast(error.message); toast('Password changed'); m.close(); };
}

/* ================= BOOT ================= */
async function boot() {
  const { data: { session } } = await sb.auth.getSession();
  if (!session) return renderAuth();
  S.me = session.user;
  try {
    S.profile = await q(sb.from('profiles').select('*').eq('id', S.me.id).single());
  } catch { await sb.auth.signOut(); return renderAuth(); }
  if (!sessionStorage.getItem('ag_logged')) { sessionStorage.setItem('ag_logged', '1'); sb.rpc('log_login', { p_ua: navigator.userAgent }).then(() => {}); }
  else sb.rpc('touch').then(() => {});
  if (S.profile.role === 'teacher') { renderTeacherShell(); await teacherRefresh(true); setInterval(() => { if (!document.hidden && S.ttab === 'overview' && !$('.scrim')) teacherRefresh(true); }, 60000); }
  else { renderStudentShell(); await studentRefresh(); renderLive(); setInterval(() => { if (!Sess.running) sb.rpc('touch'); }, 120000); }
}
boot().catch(e => { root().innerHTML = `<div class="auth"><div class="err">Could not load: ${esc(errMsg(e))}</div></div>`; });
}
