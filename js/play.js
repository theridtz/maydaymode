// Player console
const STATION_CONTROLS = {
  propulsion: ['Port Ignition', 'Starboard Ignition', 'Thrust', 'Jump Ignition'],
  power: ['Battery Feed', 'Auxiliary Power', 'Circuit Reset', 'Jump Charge'],
  navigation: ['Heading', 'Stabiliser', 'Course Lock'],
  lifesupport: ['Vent Seal', 'Cabin Pressure', 'Pressure Release'],
  cooling: ['Coolant Pump', 'Flow'],
  comms: ['Antenna Alignment', 'Signal Band'],
};
const OPTIONAL_NOTE = { lifesupport: 'With 3 players, Propulsion runs these', cooling: 'Takes Coolant Pump and Flow from Power', comms: 'Takes Antenna and Signal Band from Navigation' };
const ORDER = ['propulsion', 'power', 'navigation', 'lifesupport', 'cooling', 'comms'];

const socket = io({ transports: ['websocket', 'polling'] });
let view = null; let token = localStorage.getItem('mayday_token');
const practice = {};
let lastPhase = null;

// ---------- setup ----------
$('#join-form button[type=submit]').insertAdjacentHTML('beforeend', icon('arrow'));
const params = new URLSearchParams(location.search);
const CODE_LEN = STATIC ? 7 : 4;
const normCode = (c) => String(c || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
if (STATIC) { $('#f-code').maxLength = 8; $('#f-code').placeholder = 'ABC-DEFG'; }
if (params.get('code')) { const c = normCode(params.get('code')).slice(0, CODE_LEN); $('#f-code').value = STATIC && c.length > 3 ? `${c.slice(0, 3)}-${c.slice(3)}` : c; if (STATIC && c.length === CODE_LEN && !token) socket.connectRoom(c.slice(0, 3)); }
$('#f-name').value = localStorage.getItem('mayday_name') || '';
const soundBtn = $('#sound-btn');
const paintSound = () => { soundBtn.innerHTML = icon(Sound.on ? 'volume' : 'mute'); soundBtn.setAttribute('aria-pressed', Sound.on); };
soundBtn.addEventListener('click', () => { Sound.toggle(); paintSound(); }); paintSound();

$('#join-form').addEventListener('submit', (e) => {
  e.preventDefault(); const code = normCode($('#f-code').value); const name = $('#f-name').value.trim();
  $('#join-err').textContent = '';
  if (code.length !== CODE_LEN) { $('#join-err').textContent = `Crew codes are ${CODE_LEN} characters. Check the screen.`; $('#f-code').focus(); return; }
  if (!name) { $('#join-err').textContent = 'Add a display name so your crew knows who is talking.'; $('#f-name').focus(); return; }
  const btn = $('#join-form button[type=submit]'); btn.disabled = true;
  if (STATIC) { socket.connectRoom(code.slice(0, 3)); localStorage.setItem('mm_room', code.slice(0, 3)); }
  socket.emit('player:join', { code, name }, (r) => {
    btn.disabled = false;
    if (!r.ok) { $('#join-err').textContent = r.msg; return; }
    token = r.token; localStorage.setItem('mayday_token', token); localStorage.setItem('mayday_name', name);
  });
});
$('#ready-btn').addEventListener('click', () => socket.emit('player:ready', { ready: !view?.me?.ready }, (r) => { if (!r.ok) toast('bad', r.msg); }));
$('#leave-btn').addEventListener('click', () => socket.emit('player:leave', {}, (r) => { if (!r.ok) return toast('bad', r.msg); localStorage.removeItem('mayday_token'); token = null; view = null; show('join'); }));

// ---------- socket ----------
const setLink = (ok) => { const l = $('#hud-link'); l.className = `link ${ok ? 'ok' : 'bad'}`; l.innerHTML = `${icon(ok ? 'wifi' : 'wifiOff')}${ok ? 'Linked' : 'Reconnecting'}`; };
socket.on('connect', () => {
  setLink(true);
  if (token) socket.emit('player:resume', { token }, (r) => { if (!r.ok) { localStorage.removeItem('mayday_token'); token = null; show('join'); } });
  else show('join');
});
socket.on('disconnect', () => setLink(false));
socket.on('room-missing', () => { $('#join-form button[type=submit]').disabled = false; if (!view) { show('join'); $('#join-err').textContent = 'No live game with that code. Check the code, and ask the facilitator to keep their dashboard open.'; } });
if (!token) show('join');
socket.on('kicked', () => { localStorage.removeItem('mayday_token'); localStorage.removeItem('mm_room'); token = null; view = null; show('join'); $('#join-err').textContent = 'The facilitator removed you from that crew. Join again with a code.'; });
socket.on('state', (v) => { if (v.phase === 'join') { if (v.ended) { localStorage.removeItem('mayday_token'); token = null; } view = null; show('join'); return; } view = v; Clock.set(v.clock); render(); });
socket.on('flash', (f) => { toast(f.kind, f.text, f.kind === 'alarm' ? 2200 : 3200); Sound.beep(f.kind); if (f.kind === 'bad' || f.kind === 'alarm') haptic(f.kind); });

function show(which) {
  for (const id of ['join', 'lobby', 'game', 'results']) $(`#v-${id}`).classList.toggle('hidden', id !== which);
  $('#hud').classList.toggle('hidden', which === 'join' || which === 'lobby');
}

const act = (control, value) => new Promise((res) => {
  const actionId = `${view.me.id}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
  socket.timeout(5000).emit('player:action', { actionId, control, value }, (err, r) => {
    if (err) return res({ ok: false, msg: 'No answer from the ship. Check your connection.' });
    if (!r.ok) { Sound.beep('bad'); if (r.penalty) haptic('bad'); } res(r);
  });
});
const practiseAct = async (control, value) => {
  const d = view.controls.find((c) => c.id === control);
  if (d.type !== 'button') practice[control] = value;
  renderPractice();
  const fmt = d.type === 'switch' ? (value ? d.on : d.off) : d.type === 'dial' ? `${value}${d.unit}` : d.type === 'select' ? value : 'pressed';
  return { ok: true, msg: `Practice: ${d.label} ${fmt}` };
};

// ---------- render ----------
function render() {
  const v = view; if (!v) return;
  const ph = v.phase;
  if (ph === 'lobby') { show('lobby'); renderLobby(); }
  else if (['countdown', 'running', 'paused'].includes(ph)) { show('game'); renderHud(); renderGame(); }
  else if (['results', 'final'].includes(ph)) { show('results'); renderHud(); renderResults(); }
  renderOverlay();
  lastPhase = ph;
}

function renderLobby() {
  const v = view; const t = v.team; const me = v.me;
  $('#lobby-event').textContent = v.eventName;
  $('#lobby-h').textContent = t.name; $('#lobby-code').textContent = t.code;
  $('#lobby-count').textContent = `${t.players.length}/6 aboard · ${t.players.length >= 3 ? 'enough to launch' : `${3 - t.players.length} more to launch`}`;
  const takenBy = Object.fromEntries(t.players.filter((p) => p.station).map((p) => [p.station, p]));
  const coreFull = ['propulsion', 'power', 'navigation', 'lifesupport'].every((s) => takenBy[s]);
  $('#st-grid').innerHTML = ORDER.map((s) => {
    const by = takenBy[s]; const mine = by && by.id === me.id; const core = v.stations[s].core;
    const lockedOpt = !core && !coreFull && !mine;
    const dis = (by && !mine) || lockedOpt;
    return `<button type="button" class="st-card ${mine ? 'mine' : ''} ${by ? 'taken' : ''}" data-station="${s}" data-pick="${s}" ${dis ? 'disabled' : ''} aria-pressed="${!!mine}">
      ${s === 'lifesupport' ? '<span class="chip opt">4th player</span>' : core ? '' : `<span class="chip opt">${lockedOpt ? icon('lock') : ''}Crew 5–6</span>`}
      <span class="ic">${icon(STATION_ICON[s])}</span>
      <h3>${esc(STATION_NAME[s])}</h3>
      <span class="ctls">${esc(STATION_CONTROLS[s].join(' · '))}${OPTIONAL_NOTE[s] ? `<br><em>${esc(OPTIONAL_NOTE[s])}</em>` : ''}</span>
      <span class="by">${by ? `${mine ? icon('check') + 'You' : esc(by.name)}${mine ? ' · tap to release' : ''}` : lockedOpt ? 'Opens when the core is full' : 'Open · tap to take'}</span>
    </button>`;
  }).join('');
  $$('#st-grid [data-pick]').forEach((b) => b.addEventListener('click', () => {
    const s = b.dataset.pick; const release = view.me.station === s;
    socket.emit('player:station', { station: release ? null : s }, (r) => { if (!r.ok) toast('bad', r.msg); });
  }));
  // practice
  const has = !!me.station && v.controls.length;
  $('#practice-empty').classList.toggle('hidden', has);
  if (!has) $('#practice-grid').innerHTML = '';
  else renderPractice();
  // roster
  $('#roster').innerHTML = t.players.map((p) => `<li data-station="${p.station || ''}"><span class="dot ${p.connected ? 'on' : 'off'}" aria-hidden="true"></span><span class="grow">${esc(p.name)}${p.id === me.id ? ' <span class="muted">(you)</span>' : ''}</span>${p.station ? stChip(p.station) : '<span class="muted">No station</span>'}<span class="chip" style="${p.ready ? 'color:var(--green);border-color:rgba(63,224,139,.5)' : ''}">${p.ready ? icon('check') + 'Ready' : 'Not ready'}</span><span class="sr-only">${p.connected ? 'connected' : 'disconnected'}</span></li>`).join('');
  const rb = $('#ready-btn'); rb.classList.toggle('is-ready', me.ready); rb.innerHTML = me.ready ? `${icon('check')} Ready · tap to undo` : me.station ? "I'm ready" : 'Take a station first';
  rb.disabled = !me.station;
}
function renderPractice() {
  const defs = view.controls.map((c) => ({ ...c, value: practice[c.id] ?? c.value, locked: null, temp: null }));
  syncControls($('#practice-grid'), defs, practiseAct);
}

function renderHud() {
  const v = view; const hud = $('#hud'); hud.dataset.station = v.me.station || '';
  $('#hud-station').innerHTML = v.me.station ? stChip(v.me.station) : '';
  $('#hud-team').textContent = v.team.name;
  $('#hud-round').textContent = v.round ? `R${v.round.n} · ${v.round.name}` : '';
}

function renderGame() {
  const v = view; const run = v.run || {}; const r = v.round;
  // objective strip
  const obj = [];
  if (r.routineTarget) obj.push(`<span class="stat"><span class="muted">Routine</span><b>${run.routineDone}/${r.routineTarget}</b></span>`);
  else obj.push(`<span class="stat"><span class="muted">Routine</span><b>${run.routineDone}</b></span>`);
  obj.push(`<span class="stat"><span class="muted">Stabilised</span><b>${run.resolved}</b></span>`);
  if (r.jump) obj.push(`<span class="stat"><span class="muted">Jump</span><b style="color:${run.jumpOpen ? 'var(--cyan)' : 'var(--muted)'}">${run.jumpOpen ? 'OPEN' : 'LOCKED'}</b></span>`);
  obj.push(`<span class="stat pen"><span class="muted">Penalty</span><b>${run.penalty ? '−' + run.penalty + 's' : '0s'}</b></span>`);
  $('#objective').innerHTML = `<span class="sr-only">Objective: ${esc(r.objective)}</span>${obj.join('')}`;
  $('#objective').title = r.objective;

  // replaced
  $('#replaced-slot').innerHTML = v.replaced ? `<div class="replaced"><span class="chip">Replaced</span><span><s>${esc(v.replaced.text)}</s> — ${esc(v.replaced.by)} took priority. Ignore it.</span></div>` : '';
  // order
  const slot = $('#order-slot'); const o = v.order;
  const key = o ? `${o.id}:${o.mine}:${o.ownerStation}` : `none:${!!run.finished}`;
  if (slot.dataset.key !== key) {
    slot.dataset.key = key;
    if (!o) slot.innerHTML = `<div class="order empty">${run.finished ? 'Round complete for your crew.' : 'Stand by for the next order.'}</div>`;
    else {
      const mine = o.mine; const st = v.me.station;
      const who = mine ? `${icon('check')} This is on your panel. Do it.` : o.terse ? `${icon('megaphone')} Shout it out. Whoever has <b>${esc(o.text.split(' ')[0])}</b> on their panel acts.` : `${icon('megaphone')} Tell ${stChip(o.ownerStation)}`;
      slot.innerHTML = `<article class="order" data-station="${mine ? st : o.ownerStation || ''}" aria-live="polite">
        <span class="tag ${mine ? 'mine' : 'relay'}">${mine ? 'Your control' : 'Relay to crew'}</span>
        <p class="text">${esc(o.text)}</p>
        <div class="who">${who}</div></article>`;
    }
  }
  $('#order-hint').textContent = o && !o.mine ? 'Someone else operates this' : '';

  // emergencies
  renderEmergencies();
  // controls
  $('#my-station').innerHTML = v.me.station ? stChip(v.me.station) : '';
  syncControls($('#ctl-grid'), v.controls, act);
  $('#lent').innerHTML = (v.lent || []).map((l) => `<div class="lent">${icon('swap')}<span><b>${esc(l.label)}</b> is temporarily on ${stChip(l.to)}'s panel.</span></div>`).join('');
}

function stepHtml(s) {
  const st = s.station; const ic = s.done ? icon('check') : s.current ? icon('arrow') : icon('clock');
  const tag = s.mine ? `<span class="mine-tag" data-station="${st}">Your control</span>` : `<span class="relay-tag">Relay</span> ${stChip(st)}`;
  return `<li class="step ${s.done ? 'done' : ''} ${s.current && !s.done ? 'current' : ''}">${ic}<div><div class="t">${esc(s.text)}</div><div class="sub">${tag}</div></div></li>`;
}

function renderEmergencies() {
  const v = view; const host = $('#ems'); const list = v.emergencies || [];
  const active = list.filter((e) => e.status === 'active');
  $('#em-count').textContent = active.length ? `${active.length} active` : '';
  if (!list.length) { if (!host.querySelector('.none')) host.innerHTML = '<p class="none">All systems nominal. Keep clearing orders.</p>'; return; }
  host.querySelector('.none')?.remove();
  const want = new Set(list.map((e) => e.uid));
  $$('.em', host).forEach((el) => { if (!want.has(el.dataset.uid)) el.remove(); });
  list.forEach((e, i) => {
    let el = host.querySelector(`.em[data-uid="${e.uid}"]`);
    const sig = JSON.stringify([e.status, e.isRecipient, e.paths, e.updated, e.reissues, e.holder]);
    if (!el) { el = document.createElement('article'); el.className = 'em'; el.dataset.uid = e.uid; el.setAttribute('aria-label', `Emergency: ${e.name}`); }
    if (el.dataset.sig !== sig) {
      el.dataset.sig = sig; el.classList.toggle('resolved', e.status === 'resolved'); el.classList.toggle('jump', e.key === 'JUMP');
      el.dataset.deadline = e.deadlineAt ?? ''; el.dataset.dur = e.deadline ?? '';
      let body = '';
      if (e.status === 'resolved') body = `<p style="margin:0;color:var(--green);font-weight:600">${e.key === 'JUMP' ? 'Jump executed.' : 'Stabilised.'}</p>`;
      else if (e.key === 'JUMP') {
        const steps = e.paths[0].steps;
        body = `<p style="margin:0;font-size:1.05rem">Press <b>Course Lock</b> and <b>Jump Ignition</b> within <b>${v.round?.jumpWindow || 3} seconds</b> of each other. Count down out loud: 3 · 2 · 1 · GO.</p><ul class="em-steps">${steps.map((s) => stepHtml({ ...s, current: !s.done })).join('')}</ul><p class="muted" style="margin:0;font-size:.85rem">A miss resets both inputs. The clock keeps running.</p>`;
      } else if (e.isRecipient && e.paths) {
        const upd = e.updated ? `<div class="em-update"><span><span class="chip" style="color:var(--amber);border-color:rgba(255,178,36,.6)">Updated order</span></span><span>Old instruction <s>${esc(e.updated.oldText)}</s> is replaced. Use the new one below.</span></div>` : '';
        const routes = e.paths.map((p) => {
          const steps = `<ul class="em-steps">${p.steps.map((s) => stepHtml({ ...s, current: p.kind === 'seq' ? s.current : !s.done })).join('')}</ul>`;
          const note = p.kind === 'sync' ? `<p class="muted" style="margin:0;font-size:.85rem">Both inputs within ${p.window}s of each other.</p>` : p.kind === 'hold' ? `<p class="hold" data-hold-since="${p.holding ? p.holding.since : ''}" data-hold-need="${p.steps[0] ? (p.holding?.need || '') : ''}">${p.holding ? 'Holding…' : 'Hold the setting once applied.'}</p>` : '';
          return e.paths.length > 1 ? `<section class="em-route"><h4>${esc(p.label)}</h4>${steps}${note}</section>` : steps + note;
        }).join(e.paths.length > 1 ? '<div class="em-or">or</div>' : '');
        body = `${upd}<p style="margin:0" class="label">${e.paths.length > 1 ? 'Choose one route' : 'You hold the instruction'}</p>${routes}`;
      } else {
        body = `<div class="em-holder">${icon('megaphone')}<span>Instruction is on <b>${esc(e.holder?.name || 'a crewmate')}</b>'s screen${e.holder?.station ? ' · ' + stChip(e.holder.station) : ''}. Listen for it.</span></div>`;
      }
      el.innerHTML = `<div class="em-in"><div class="em-top"><div><div class="em-name">${icon(e.status === 'resolved' ? 'check' : e.key === 'JUMP' ? 'rocket' : 'alert')}${esc(e.name)}</div><div class="em-sys">${esc(e.system)}${e.reissues ? ` · <b style="color:var(--amber)">Reissued ×${e.reissues}</b>` : ''}</div></div>
        ${e.deadlineAt != null && e.status === 'active' ? `<div class="em-clock" role="timer"><span class="num em-left">--</span><span class="label">sec left</span></div>` : ''}</div>
        ${e.deadlineAt != null && e.status === 'active' ? '<div class="em-bar" aria-hidden="true"><i></i></div>' : ''}${body}</div>`;
    }
    if (host.children[i] !== el) host.insertBefore(el, host.children[i] || null);
  });
}

function renderResults() {
  const v = view; const n = v.round?.n; const res = v.results?.[n]; const final = v.phase === 'final';
  const me = v.standings?.find((s) => s.id === v.team.id);
  const total = me?.points ?? 0;
  const bd = res ? `<dl class="breakdown">
    <div><dt>Routine orders · ${res.routine}</dt><dd>+${res.pts.routine}</dd></div>
    <div><dt>Emergencies stabilised · ${res.emergencies}</dt><dd>+${res.pts.emergency}</dd></div>
    <div><dt>Round objective</dt><dd>${res.objective ? '+' + res.pts.objective : 'Missed'}</dd></div>
    <div><dt>Time bonus · ${res.timeLeft}s left</dt><dd>+${res.pts.time}</dd></div>
    <div><dt>Penalties · ${res.wrong} wrong · ${res.missed} missed</dt><dd>−${res.penalty}s</dd></div>
    <div><dt><b>Round total</b></dt><dd>${res.pts.total}</dd></div></dl>` : '';
  const board = (v.standings || []).map((s) => `<div class="row ${s.id === v.team.id ? 'me' : ''}"><span class="num" style="font-weight:600">#${s.rank}</span><span>${esc(s.name)} <span class="muted">· ${s.size} crew</span></span><span class="num">${s.objectives}/${v.round?.of || 4} obj</span><span class="num" style="font-weight:600">${s.points}</span></div>`).join('');
  $('#v-results').innerHTML = `<div class="panel res-card">
    <span class="label">${final ? 'Mission complete' : `Round ${n} · ${esc(v.round?.name || '')}`}</span>
    <h1>${final ? (me?.rank === 1 ? 'Your crew won' : `Final place #${me?.rank}`) : res?.objective ? 'Objective complete' : 'Round over'}</h1>
    <div style="display:flex;gap:18px;align-items:flex-end;flex-wrap:wrap"><div><span class="label">${final ? 'Final rank' : 'Rank now'}</span><div class="rank-big">#${me?.rank ?? '–'}</div></div><div><span class="label">Total points</span><div class="rank-big" style="color:var(--ink)">${total}</div></div></div>
    ${bd}
    <p class="muted" style="margin:0">${final ? 'Look up at the big screen for the full standings.' : 'Waiting for the facilitator to launch the next round. Talk about what slowed you down.'}</p>
  </div>
  <div class="sec"><div class="sec-h"><h2>Standings</h2></div><div class="mini-board">${board}</div></div>`;
}

function renderOverlay() {
  const v = view; const o = $('#overlay'); const ph = v.phase;
  if (ph === 'countdown') { o.classList.remove('hidden'); if (!o.querySelector('.big')) o.innerHTML = `<div><span class="label">Round ${v.round.n} · ${esc(v.round.name)}</span><div class="big num" id="cd">5</div><h2>${esc(v.round.objective)}</h2><p>Stay at your station. Orders will land on the wrong screens. Talk.</p></div>`; }
  else if (ph === 'paused') { o.classList.remove('hidden'); o.innerHTML = `<div>${icon('pause', '')}<h2 style="margin-top:12px">Paused</h2><p>The facilitator froze the clock. Every countdown is frozen too.</p></div>`; }
  else { o.classList.add('hidden'); o.innerHTML = ''; }
}

// ---------- animation frame: clocks & bars ----------
function frame() {
  if (view && view.round && ['countdown', 'running', 'paused', 'results', 'final'].includes(view.phase)) {
    const el = Clock.elapsed(); const run = view.run || {};
    const left = run.finished ? run.timeLeft : Math.max(0, view.round.duration - el - (run.penalty || 0));
    const hc = $('#hud-clock'); const txt = mmss(left); if (hc.textContent !== txt) hc.textContent = txt; hc.classList.toggle('low', left <= 15 && !run.finished);
    if (view.phase === 'countdown') { const cd = $('#cd'); if (cd) cd.textContent = Math.max(1, Math.ceil(Clock.countdown())); }
    for (const card of $$('.em')) {
      const dl = Number(card.dataset.deadline); const dur = Number(card.dataset.dur); if (!card.dataset.deadline) continue;
      const rem = Math.max(0, dl - el); const n = card.querySelector('.em-left'); if (n) { const t = String(Math.ceil(rem)); if (n.textContent !== t) n.textContent = t; }
      const bar = card.querySelector('.em-bar i'); if (bar) bar.style.transform = `scaleX(${Math.min(1, rem / dur)})`;
    }
    for (const h of $$('.hold[data-hold-since]')) { if (!h.dataset.holdSince) continue; const held = Math.min(Number(h.dataset.holdNeed), el - Number(h.dataset.holdSince)); h.textContent = `Holding ${held.toFixed(1)} / ${h.dataset.holdNeed}s — don't touch it`; }
    for (const t of $$('#ctl-grid .ctl')) t.tickTemp?.(el);
  }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
setLink(socket.connected);
