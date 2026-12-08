// Facilitator dashboard
const socket = io({ transports: ['websocket', 'polling'] });
let S = null; let token = window.MaydayHost ? window.MaydayHost.secret : sessionStorage.getItem('mayday_fac');
let tab = sessionStorage.getItem('mayday_tab') || 'crews';
let selectedTeam = null; let standView = 'overall';
const em = (cb) => (r) => { if (!r?.ok) toast('bad', r?.msg || 'Something went wrong.'); else cb?.(r); };
const send = (ev, data = {}, cb) => socket.emit(ev, data, em(cb));
$('#mark1').innerHTML = icon('alert'); $('#mark2').innerHTML = icon('alert');

// ---------- auth ----------
$('#login-form').addEventListener('submit', async (e) => {
  e.preventDefault(); $('#login-err').textContent = '';
  const r = await fetch('/api/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ pin: $('#pin').value }) });
  const j = await r.json(); if (!r.ok) { $('#login-err').textContent = j.error; return; }
  token = j.token; sessionStorage.setItem('mayday_fac', token); auth();
});
function auth() { socket.emit('fac:auth', { token }, (r) => { if (!r.ok) { token = null; sessionStorage.removeItem('mayday_fac'); showLogin(); } else { $('#v-login').classList.add('hidden'); $('#v-app').classList.remove('hidden'); } }); }
function showLogin() { $('#v-login').classList.remove('hidden'); $('#v-app').classList.add('hidden'); $('#pin').focus(); }
socket.on('connect', () => (token ? auth() : showLogin()));
socket.on('fac:state', (s) => { const first = !S; S = s; Clock.set(s.clock || { status: 'none', elapsed: 0, scale: 1 }); if (first && s.event && s.event.roundIndex >= 0) tab = 'live'; render(); });

// ---------- modal ----------
function modal(html, onMount) {
  const root = $('#modal-root'); root.innerHTML = `<div class="modal" role="dialog" aria-modal="true"><div class="panel modal-card">${html}</div></div>`;
  const close = () => { root.innerHTML = ''; document.removeEventListener('keydown', esc_); };
  const esc_ = (e) => { if (e.key === 'Escape') close(); };
  document.addEventListener('keydown', esc_);
  $('.modal', root).addEventListener('click', (e) => { if (e.target.classList.contains('modal') || e.target.closest('[data-close]')) close(); });
  onMount?.(root, close); $('button, input, select', root)?.focus();
}
function confirmBox(title, body, okLabel, onOk, danger = false) {
  modal(`<h2 style="font-size:1.4rem">${esc(title)}</h2><p class="muted">${body}</p><div class="actions" style="justify-content:flex-end"><button class="btn btn-ghost" data-close>Cancel</button><button class="btn ${danger ? 'btn-danger' : 'btn-primary'}" id="m-ok">${esc(okLabel)}</button></div>`,
    (root, close) => $('#m-ok', root).addEventListener('click', () => { close(); onOk(); }));
}

// ---------- top bar ----------
const TABS = [['crews', 'Crews', 'users'], ['scenario', 'Scenario', 'route'], ['live', 'Live', 'monitor'], ['standings', 'Standings', 'trophy'], ['settings', 'Scoring', 'sliders']];
function renderTop() {
  const ev = S.event; const c = S.clock || {};
  $('#ev-name').textContent = ev ? ev.name : 'No event';
  $('#ev-label').textContent = ev ? (S.round ? `Round ${S.round.n} of ${S.round.of} · ${S.round.name}` : 'Setup') : 'Event';
  const st = !ev ? 'none' : c.status;
  const pill = $('#status-pill'); pill.className = `status-pill ${st}`;
  const rc = $('#room-chip'); if (rc && window.MaydayHost) { rc.classList.remove('hidden'); const on = MaydayHost.status === 'online'; rc.innerHTML = `<span class="dot ${on ? 'on' : 'off'}"></span>Room ${MaydayHost.room} · ${on ? `${MaydayHost.peers} linked` : esc(MaydayHost.status)}`; }
  pill.textContent = { none: 'No event', setup: 'Setup', countdown: 'Countdown', running: 'Live', paused: 'Paused', results: ev && S.scenario && ev.roundIndex >= S.scenario.rounds.length - 1 ? 'Event complete' : 'Between rounds' }[st] || st;
  const a = [];
  if (ev) {
    if (c.status === 'running' || c.status === 'countdown') a.push(`<button class="btn" data-act="pause">${icon('pause')}Pause all</button>`);
    else if (c.status === 'paused') a.push(`<button class="btn btn-primary" data-act="resume">${icon('play')}Resume all</button>`);
    else if (ev.roundIndex < (S.scenario ? S.scenario.rounds.length : 4) - 1) a.push(`<button class="btn btn-primary" data-act="start" ${!S.scenario ? 'disabled title="Generate a scenario first"' : ''}>${icon('play')}Start round ${ev.roundIndex + 2}</button>`);
    a.push(`<a class="btn" href="${window.MaydayHost ? MaydayHost.screenUrl : '/screen'}" target="_blank" rel="noopener">${icon('monitor')}Projector</a>`);
    if (ev.roundIndex >= 0) a.push(`<button class="btn" data-act="publish" aria-pressed="${ev.published}">${icon('trophy')}${ev.published ? 'Hide' : 'Show'} leaderboard</button>`);
    if (ev.roundIndex >= 0) a.push(window.MaydayHost ? `<button class="btn" data-act="csv">${icon('download')}CSV</button>` : `<a class="btn" href="/api/export.csv?token=${encodeURIComponent(token)}">${icon('download')}CSV</a>`);
  }
  const host = $('#top-actions'); const html = a.join(''); if (host.dataset.html !== html) { host.innerHTML = html; host.dataset.html = html; }
  const tabsHtml = TABS.map(([id, label, ic]) => {
    const count = id === 'crews' && ev ? S.teams.length : id === 'live' && ev ? S.teams.filter((t) => t.run && t.run.activeEmergencies).length || '' : '';
    return `<button role="tab" aria-selected="${tab === id}" data-tab="${id}" ${!ev ? 'disabled' : ''}>${icon(ic)}${label}${count !== '' && count !== 0 ? `<span class="count">${count}</span>` : ''}</button>`;
  }).join('');
  if ($('#tabs').dataset.html !== tabsHtml) { $('#tabs').innerHTML = tabsHtml; $('#tabs').dataset.html = tabsHtml; }
}
document.addEventListener('click', (e) => {
  const t = e.target.closest('[data-tab]'); if (t && !t.disabled) { tab = t.dataset.tab; sessionStorage.setItem('mayday_tab', tab); $('#page').dataset.view = ''; render(); return; }
  const b = e.target.closest('[data-act]'); if (!b) return;
  const act = b.dataset.act;
  if (act === 'pause') send('fac:pause');
  if (act === 'resume') send('fac:resume');
  if (act === 'publish') send('fac:publish', { on: !S.event.published });
  if (act === 'start') startRound();
  if (act === 'csv') MaydayHost.downloadCsv();
});
function startRound() {
  const ev = S.event; const n = ev.roundIndex + 2;
  const notReady = S.teams.flatMap((t) => t.players.filter((p) => !p.ready || !p.connected).map((p) => `${p.name} (${t.name})`));
  const go = () => send('fac:start', {}, () => { tab = 'live'; sessionStorage.setItem('mayday_tab', tab); $('#page').dataset.view = ''; render(); toast('ok', `Round ${n} launching for every crew.`); });
  if (n === 1 && notReady.length) confirmBox('Some players are not ready', `Not ready or offline: <b>${notReady.map(esc).join(', ')}</b>. Start anyway? The scenario locks when Round 1 starts.`, 'Start round 1', go);
  else if (n === 1) confirmBox('Start Round 1?', 'The scenario, stations and scoring lock for the whole event. Every crew gets the same 5-second countdown.', 'Start round 1', go);
  else go();
}

// ---------- render ----------
function busy(el) { const a = document.activeElement; return el && a && el.contains(a) && /INPUT|SELECT|TEXTAREA/.test(a.tagName); }
function render() {
  if (!S) return; renderTop();
  const page = $('#page');
  if (!S.event) { if (page.dataset.view !== 'create') { page.dataset.view = 'create'; page.innerHTML = createHtml(); bindCreate(); } return; }
  if (page.dataset.view !== tab) { page.dataset.view = tab; page.innerHTML = skeleton(tab); bindTab(tab); }
  ({ crews: updCrews, scenario: updScenario, live: updLive, standings: updStandings, settings: updSettings })[tab]();
}

function createHtml() {
  const saved = S.saved || [];
  return `<div class="panel empty-state"><div class="wordmark"><span class="mark">${icon('alert')}</span>MAYDAY MODE</div><h2>Create an event</h2><p>Name the session, add crews, then generate one four-round scenario that every crew will face.</p>
  <form id="create-form" class="row-form" style="width:min(520px,100%)"><div class="field"><label for="ev-in">Event name</label><input id="ev-in" class="input" maxlength="48" placeholder="e.g. Sec 3 Leadership Camp · Day 2" required></div><button class="btn btn-primary" type="submit">${icon('plus')}Create event</button></form>
  ${saved.length ? `<p class="muted" style="font-size:.9rem">${saved.length} saved scenario${saved.length > 1 ? 's' : ''} available for a rematch in the Scenario tab.</p>` : ''}</div>`;
}
function bindCreate() { $('#create-form').addEventListener('submit', (e) => { e.preventDefault(); send('fac:createEvent', { name: $('#ev-in').value }, () => { tab = 'crews'; }); }); }

function skeleton(t) {
  if (t === 'crews') return `<div class="panel card" style="margin-bottom:16px"><form id="team-form" class="row-form"><div class="field"><label for="team-in">Add a crew</label><input id="team-in" class="input" maxlength="32" placeholder="Crew name, e.g. Falcon"></div><button class="btn btn-primary" type="submit">${icon('plus')}Add crew</button></form>
    <p class="muted" style="margin:0;font-size:.9rem">Each crew gets one code. Everyone in that crew types the same code on their phone at <b class="mono" id="join-url"></b> or scans the QR.</p></div><div class="grid-cards" id="teams"></div>`;
  if (t === 'scenario') return `<div id="sc"></div>`;
  if (t === 'live') return `<div class="live-layout"><div class="panel" style="padding:6px 8px;overflow-x:auto"><table id="live-table"></table></div><aside class="panel detail" id="detail" aria-live="polite"></aside></div>`;
  if (t === 'standings') return `<div class="row-form" style="margin-bottom:14px;justify-content:space-between"><div class="seg-switch" role="group" aria-label="Standings filter" id="stand-switch"></div><span class="muted" style="font-size:.9rem">Crew size shown beside every score. Bigger crews split the controls further.</span></div><div id="stand"></div>`;
  if (t === 'settings') return `<div class="panel card"><h2 style="font-size:1.4rem">Pace and scoring</h2><p class="muted" style="margin:0">Edit before Round 1. Values lock when the event starts.</p><form id="score-form" class="score-grid"></form><div class="actions"><button class="btn btn-primary" id="score-save" type="button">Save scoring</button><button class="btn btn-ghost" id="score-reset" type="button">Reset to defaults</button></div></div>
    <div class="panel card" style="margin-top:16px"><h2 style="font-size:1.4rem">End event</h2><p class="muted" style="margin:0">Export the CSV first. Ending clears crews and scores from the server. Saved scenarios stay for rematches.</p><div><button class="btn btn-danger" id="end-ev" type="button">${icon('trash')}End event</button></div></div>`;
  return '';
}
function bindTab(t) {
  if (t === 'crews') {
    $('#join-url').textContent = joinBase();
    $('#team-form').addEventListener('submit', (e) => { e.preventDefault(); const v = $('#team-in').value.trim(); send('fac:addTeam', { name: v }, () => { $('#team-in').value = ''; $('#team-in').focus(); }); });
  }
  if (t === 'settings') {
    const labels = { routine: ['Routine repair', 'points'], emergency: ['Emergency resolved', 'points, once each'], objective: ['Round objective', 'points'], perSecond: ['Time left bonus', 'points per full second'], wrongPenalty: ['Wrong input', 'seconds lost'], missPenalty: ['Missed deadline', 'seconds lost'] };
    const paces = [[0.8, 'Tight · ×0.8'], [1, 'Standard'], [1.3, 'Relaxed · ×1.3'], [1.6, 'Very relaxed · ×1.6']];
    $('#score-form').innerHTML = `<div class="field" style="grid-column:1/-1"><label for="sc-pace">Emergency deadlines</label><select class="select" id="sc-pace" name="pace" style="min-height:52px;max-width:320px">${paces.map(([v, l]) => `<option value="${v}" ${S.event.scoring.pace === v ? 'selected' : ''}>${l}</option>`).join('')}</select><span class="muted" style="font-size:.82rem">Scales every emergency deadline for all crews equally. Relaxed suits first-timers and younger groups; Tight suits a rematch.</span></div>` + Object.entries(labels).map(([k, [l, u]]) => `<div class="field"><label for="sc-${k}">${l}</label><input class="input mono" id="sc-${k}" name="${k}" type="number" min="0" max="1000" step="1" value="${S.event.scoring[k]}"><span class="muted" style="font-size:.82rem">${u} · default ${S.defaults[k]}</span></div>`).join('');
    $('#score-save').addEventListener('click', () => { const v = Object.fromEntries($$('#score-form input, #score-form select').map((i) => [i.name, Number(i.value)])); send('fac:scoring', v, () => toast('ok', 'Scoring saved.')); });
    $('#score-reset').addEventListener('click', () => { for (const [k, v] of Object.entries(S.defaults)) { const el = $(`#sc-${k}`); if (el) el.value = v; } });
    $('#end-ev').addEventListener('click', () => confirmBox('End this event?', 'Crews, players and scores will be cleared. Download the CSV first if you need it.', 'End event', () => send('fac:endEvent', {}, () => { tab = 'crews'; }), true));
  }
}

// ---------- crews ----------
function updCrews() {
  const host = $('#teams'); if (busy(host)) return;
  const started = S.event.roundIndex >= 0;
  $('#team-form').classList.toggle('hidden', started);
  if (!S.teams.length) { host.innerHTML = `<div class="panel empty-state" style="grid-column:1/-1"><h2>No crews yet</h2><p>Add a crew above for each table or group. Three to six players per crew.</p></div>`; return; }
  host.innerHTML = S.teams.map((t) => {
    const link = joinLink(t.code);
    const rows = t.players.map((p) => `<tr data-station="${p.station || ''}"><td><span class="dot ${p.connected ? 'on' : 'off'}" title="${p.connected ? 'Connected' : 'Offline'}"></span><span class="sr-only">${p.connected ? 'connected' : 'offline'}</span></td><td>${esc(p.name)}</td>
      <td>${started ? (p.station ? stChip(p.station) : '–') : `<select class="select" data-assign="${p.id}" aria-label="Station for ${esc(p.name)}"><option value="">No station</option>${Object.values(S.stations).map((s) => `<option value="${s.id}" ${p.station === s.id ? 'selected' : ''}>${esc(s.name)}</option>`).join('')}</select>`}</td>
      <td>${p.ready ? '<span class="obj-yes">Ready</span>' : '<span class="muted">Not ready</span>'}</td>
      <td>${started ? '' : `<button class="btn btn-ghost btn-sm" data-kick="${p.id}" aria-label="Remove ${esc(p.name)}">${icon('x')}</button>`}</td></tr>`).join('');
    return `<article class="panel card"><div class="card-h"><div><span class="label">Crew · ${t.players.length}/6</span><h3>${esc(t.name)}</h3></div>${started ? '' : `<button class="btn btn-ghost btn-sm" data-remove="${t.id}" aria-label="Remove crew ${esc(t.name)}">${icon('trash')}</button>`}</div>
      <div style="display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap"><div><span class="label">Crew code</span><div class="code-big">${t.code}</div></div>
      <div class="actions"><button class="btn btn-sm" data-qr="${t.id}">${icon('qr')}QR</button><button class="btn btn-sm" data-copy="${esc(link)}">${icon('copy')}Link</button></div></div>
      ${t.issues.length ? `<ul class="issues">${t.issues.map((i) => `<li>${esc(i)}</li>`).join('')}</ul>` : started ? '' : `<span class="ok-line">${icon('check')}Ready to launch</span>`}
      ${t.players.length ? `<table><thead><tr><th><span class="sr-only">Link</span></th><th>Name</th><th>Station</th><th>Status</th><th><span class="sr-only">Remove</span></th></tr></thead><tbody>${rows}</tbody></table>` : '<p class="muted" style="margin:0">Waiting for the crew to join.</p>'}</article>`;
  }).join('');
}
document.addEventListener('change', (e) => { const s = e.target.closest('[data-assign]'); if (s) { send('fac:assign', { playerId: s.dataset.assign, station: s.value || null }); s.blur(); } });
document.addEventListener('click', (e) => {
  const q = e.target.closest('[data-qr]'); if (q) { const t = S.teams.find((x) => x.id === q.dataset.qr); const link = joinLink(t.code);
    modal(`<div style="display:grid;gap:14px;text-align:center"><span class="label">${esc(t.name)}</span><img class="qr-img" alt="QR code linking to ${esc(link)}" src="${qrSrc(link)}"><div class="code-big" style="font-size:3rem">${t.code}</div><p class="mono muted" style="margin:0;word-break:break-all">${esc(link)}</p><button class="btn" data-close>Close</button></div>`); }
  const c = e.target.closest('[data-copy]'); if (c) navigator.clipboard?.writeText(c.dataset.copy).then(() => toast('ok', 'Join link copied.'), () => toast('info', c.dataset.copy));
  const k = e.target.closest('[data-kick]'); if (k) send('fac:kick', { playerId: k.dataset.kick });
  const r = e.target.closest('[data-remove]'); if (r) confirmBox('Remove this crew?', 'Its players will need to join another crew.', 'Remove crew', () => send('fac:removeTeam', { teamId: r.dataset.remove }), true);
  const row = e.target.closest('[data-team-row]'); if (row) { selectedTeam = row.dataset.teamRow; updLive(); }
  const sv = e.target.closest('[data-stand]'); if (sv) { standView = sv.dataset.stand; updStandings(); }
  if (e.target.closest('#gen-btn')) send('fac:generate', {}, () => toast('ok', 'Scenario generated.'));
  if (e.target.closest('#reroll-btn')) send('fac:generate', {}, () => toast('ok', 'Rerolled. New lineup ready.'));
  if (e.target.closest('#replay-btn')) { const id = $('#replay-sel').value; if (id) send('fac:replay', { id }, () => toast('ok', 'Saved scenario loaded for a rematch.')); }
});

// ---------- scenario ----------
function updScenario() {
  const host = $('#sc'); if (busy(host)) return;
  const sc = S.scenario; const locked = S.event.scenarioLocked; const saved = S.saved || [];
  const sig = JSON.stringify([sc?.pace, sc?.seed, sc?.fingerprint, locked, saved.length, S.round?.n, S.clock.status, S.event.scenarioSource]);
  if (host.dataset.sig === sig) return; host.dataset.sig = sig;
  const replay = saved.length && !locked ? `<div class="row-form"><div class="field" style="min-width:260px"><label for="replay-sel">Rematch a saved scenario</label><select id="replay-sel" class="select" style="min-height:48px"><option value="">Choose…</option>${saved.map((s) => `<option value="${s.id}">${esc(s.name)} · ${esc(s.seed)}</option>`).join('')}</select></div><button class="btn" id="replay-btn" type="button">${icon('repeat')}Load</button></div>` : '';
  if (!sc) { host.innerHTML = `<div class="panel empty-state"><h2>Generate the scenario</h2><p>One seeded scenario for the whole event: four rounds of rising intensity, from 10 emergencies to 40. Every crew gets the same alerts at the same second; only who receives each instruction differs.</p><button class="btn btn-primary" id="gen-btn" type="button">${icon('shuffle')}Generate scenario</button>${replay}</div>`; return; }
  const now = Clock.elapsed();
  host.innerHTML = `<div class="panel card" style="margin-bottom:16px"><div class="card-h"><div><span class="label">${locked ? 'Locked for this event' : 'Private preview · players cannot see this'}</span><h2 style="font-size:1.5rem">Seed <span class="mono">${esc(sc.seed)}</span>${sc.pace !== 1 ? ` <span class="chip">Deadlines ×${sc.pace}</span>` : ''}${S.event.scenarioSource === 'replay' ? ' <span class="chip">Rematch</span>' : ''}</h2></div>
    ${locked ? `<span class="chip">${icon('lock')}Locked</span>` : `<button class="btn" id="reroll-btn" type="button">${icon('shuffle')}Reroll</button>`}</div>
    <p class="muted mono" style="margin:0;font-size:.82rem;word-break:break-word">Fingerprint ${esc(sc.fingerprint)}</p>${replay}</div>
  ${sc.rounds.map((r) => {
    const rows = []; // pack alerts that don't overlap onto the same row
    for (const e of r.emergencies.slice().sort((x, y) => x.onset - y.onset)) { let row = rows.find((rw) => rw.end <= e.onset); if (!row) { row = { end: 0, bars: [] }; rows.push(row); } row.end = e.onset + e.deadline; row.bars.push(e); }
    const lanes = rows.map((rw) => `<div class="tl-lane">${rw.bars.map((e) => `<div class="tl-bar" data-burst="${e.burst || ''}" style="left:${(e.onset / r.duration) * 100}%;width:${(e.deadline / r.duration) * 100}%" title="${esc(e.name)} · ${e.onset}s → ${e.onset + e.deadline}s">${esc(e.name)}</div>`).join('')}</div>`).join('');
    const ticks = Array.from({ length: 7 }, (_, i) => `<span style="left:${(i / 6) * 100}%">${Math.round((r.duration * i) / 6)}s</span>`).join('');
    const live = S.round?.n === r.n && ['running', 'paused'].includes(S.clock.status) ? `<div class="tl-now" id="tl-now" data-dur="${r.duration}" style="left:${(now / r.duration) * 100}%"></div>` : '';
    return `<section class="panel round-panel"><div class="card-h"><div><span class="label">Round ${r.n} · ${r.duration}s</span><h3>${esc(r.name)}</h3><p class="muted" style="margin:4px 0 0">${esc(r.objective)}</p></div>
      <div class="tagline"><span class="chip">${r.emergencies.length} emergencies</span><span class="chip">${r.routineTarget} routine to clear</span>${r.maxActive ? `<span class="chip">Up to ${r.maxActive} live at once</span>` : ''}<span class="chip">${r.relayShare}% relayed</span>${r.terseShare ? `<span class="chip">${r.terseShare}% name-only</span>` : ''}${r.jump ? `<span class="chip">Jump · ${r.jumpWindow}s window</span>` : ''}</div></div>
      <div class="tl"><div class="tl-axis">${ticks}</div><div class="tl-lanes">${lanes}${live}</div></div>
      <div style="overflow-x:auto"><table class="em-table"><thead><tr><th class="num">Onset</th><th class="num">Deadline</th><th>Emergency</th><th>Required actions</th><th>Notes</th></tr></thead><tbody>
      ${r.emergencies.map((e) => `<tr><td class="num">${e.onset}s</td><td class="num">${e.deadline}s</td><td><b>${esc(e.name)}</b><br><span class="muted" style="font-size:.82rem">${esc(e.system)}${e.burst ? ` · burst ${e.burst}` : ''}</span></td>
        <td class="steps">${e.paths.map((p) => `${p.label ? `<b>${esc(p.label)}</b>: ` : ''}${p.steps.map(esc).join(p.kind === 'sync' ? ' + ' : ' → ')}${p.kind === 'sync' ? ` (within ${p.window}s)` : ''}`).join('<br>')}</td>
        <td><div class="tagline">${e.relay ? '<span class="chip">Relay</span>' : '<span class="chip">Direct</span>'}${e.tag ? `<span class="chip">${esc(e.tag)}</span>` : ''}${e.supersede ? `<span class="chip" title="After ${e.supersede.after}s">Superseded → ${esc(e.supersede.to)}</span>` : ''}${e.reroute ? `<span class="chip">${esc(e.reroute.control)} → ${esc(e.reroute.to)} ${e.reroute.duration}s</span>` : ''}${e.dependsOn.length ? `<span class="chip">Needs ${esc(e.dependsOn.join(', '))}</span>` : ''}</div></td></tr>`).join('')}
      ${r.jump ? `<tr><td class="num">auto</td><td class="num">–</td><td><b>Jump Window</b><br><span class="muted" style="font-size:.82rem">Opens when every alert above and the routine target are cleared</span></td><td class="steps">Press Course Lock + Press Jump Ignition (within ${r.jumpWindow}s)</td><td><span class="chip">Miss resets inputs</span></td></tr>` : ''}
      </tbody></table></div></section>`;
  }).join('')}`;
}

// ---------- live ----------
function updLive() {
  const tbl = $('#live-table'); if (!tbl) return;
  const r = S.round; const teams = S.teams.slice().sort((a, b) => (a.rank || 99) - (b.rank || 99));
  if (!r) { tbl.innerHTML = `<tbody><tr><td><div class="empty-state"><h2>No round running</h2><p>Check the Crews tab, generate a scenario, then press Start round 1. Every crew starts on the same countdown.</p></div></td></tr></tbody>`; $('#detail').innerHTML = ''; return; }
  tbl.innerHTML = `<thead><tr><th>#</th><th>Crew</th><th class="num opt">Size</th><th class="num opt">Online</th><th class="num">Time left</th><th>Routine</th><th class="num">Active</th><th class="num opt">Missed</th><th class="num">Penalty</th><th>Objective</th><th class="num">Points</th></tr></thead><tbody>
  ${teams.map((t) => { const run = t.run || {}; const pts = Object.values(t.results || {}).reduce((a, x) => a + x.pts.total, 0); const on = t.players.filter((p) => p.connected).length;
    const target = r.routineTarget; const pct = target ? Math.min(100, (run.routineDone / target) * 100) : 0;
    return `<tr class="clickable ${selectedTeam === t.id ? 'selected' : ''}" data-team-row="${t.id}" tabindex="0"><td class="num">${t.rank ?? '–'}</td><td><b>${esc(t.name)}</b><span class="opt-inline muted" style="font-size:.8rem"> · ${t.size} crew · ${on}/${t.players.length} online</span></td><td class="num opt">${t.size}</td><td class="num opt" style="${on < t.players.length ? 'color:var(--red)' : ''}">${on}/${t.players.length}</td>
      <td class="num live-left" data-team="${t.id}">${mmss(run.timeLeft || 0)}</td><td><span class="num">${run.routineDone ?? 0}${target ? '/' + target : ''}</span>${target ? `<span class="bar-mini"><i style="width:${pct}%"></i></span>` : ''}</td>
      <td class="num" style="${run.activeEmergencies ? 'color:var(--red);font-weight:600' : ''}">${run.activeEmergencies ?? 0}</td><td class="num opt">${run.missed ?? 0}</td><td class="num">${run.penalty ? '−' + run.penalty + 's' : '0'}</td>
      <td>${run.finished ? (run.objective ? '<span class="obj-yes">Complete</span>' : '<span class="obj-no">Missed</span>') : r.jump ? (run.jumpOpen ? '<span style="color:var(--cyan)">Jump open</span>' : '<span class="muted">Clearing</span>') : '<span class="muted">In progress</span>'}</td><td class="num"><b>${pts}</b></td></tr>`; }).join('')}</tbody>`;
  const d = $('#detail'); const t = S.teams.find((x) => x.id === selectedTeam) || teams[0]; if (!t) return;
  selectedTeam = t.id;
  d.innerHTML = `<div class="card-h"><div><span class="label">Crew detail</span><h3 style="font-size:1.3rem">${esc(t.name)}</h3></div><span class="chip">${t.size} crew</span></div>
    <div><span class="label">Station activity</span><table style="margin-top:6px"><thead><tr><th>Station · player</th><th class="num">Inputs</th><th class="num">Wrong</th></tr></thead><tbody>
    ${t.activity.map((a) => `<tr data-station="${a.station || ''}"><td><div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap">${a.station ? stChip(a.station) : ''}<span><span class="dot ${a.connected ? 'on' : 'off'}"></span> ${esc(a.name)}</span></div><div class="muted" style="font-size:.8rem;margin-top:4px">Last input: ${a.last ? esc(a.last.text) : '–'}</div></td><td class="num">${a.actions}</td><td class="num">${a.wrong}</td></tr>`).join('')}</tbody></table></div>
    <div><span class="label">Event timeline · latest first</span><ul class="log" style="margin-top:6px">${t.log.slice().reverse().map((l) => `<li data-type="${l.type}"><span class="t">${mmss(l.t)}</span><span class="x">${esc(l.text)}</span></li>`).join('') || '<li><span></span><span class="muted">Nothing yet.</span></li>'}</ul></div>`;
}
document.addEventListener('keydown', (e) => { const row = e.target.closest?.('[data-team-row]'); if (row && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); selectedTeam = row.dataset.teamRow; updLive(); } });

// ---------- standings ----------
function updStandings() {
  const sizes = Object.keys(S.bySize || {});
  $('#stand-switch').innerHTML = [['overall', 'Overall'], ...sizes.map((s) => [s, `${s}-player crews`])].map(([k, l]) => `<button type="button" data-stand="${k}" aria-pressed="${standView === k}">${l}</button>`).join('');
  const rows = standView === 'overall' ? S.standings : (S.bySize[standView] || []);
  const cell = (r) => r ? `<b>${r.pts.total}</b><br><span class="muted" style="font-size:.78rem">${r.pts.routine}+${r.pts.emergency}+${r.pts.objective}+${r.pts.time}${r.penalty ? ` · −${r.penalty}s` : ''}</span>` : '<span class="muted">–</span>';
  $('#stand').innerHTML = rows.length ? `<div class="panel" style="padding:6px 8px;overflow-x:auto"><table><thead><tr><th>Rank</th><th>Crew</th><th class="num">Size</th><th class="num">R1</th><th class="num">R2</th><th class="num">R3</th><th class="num">R4</th><th class="num">Objectives</th><th class="num">Penalty</th><th class="num">Time left</th><th class="num">Total</th></tr></thead><tbody>
    ${rows.map((s) => `<tr><td class="num" style="font-size:1.2rem;font-weight:600">#${s.rank}</td><td><b>${esc(s.name)}</b></td><td class="num">${s.size}</td><td class="num">${cell(s.rounds[1])}</td><td class="num">${cell(s.rounds[2])}</td><td class="num">${cell(s.rounds[3])}</td><td class="num">${cell(s.rounds[4])}</td><td class="num">${s.objectives}/${S.scenario?.rounds.length || 4}</td><td class="num">${s.penalty}s</td><td class="num">${s.timeLeft}s</td><td class="num" style="font-size:1.25rem"><b>${s.points}</b></td></tr>`).join('')}</tbody></table>
    <p class="muted" style="padding:6px 10px;font-size:.82rem;margin:0">Round cells: routine + emergencies + objective + time bonus. Ties break on objectives, then fewest penalty seconds, then most time left.</p></div>` : '<div class="panel empty-state"><h2>No scores yet</h2><p>Standings fill in as soon as a round ends.</p></div>';
}
function updSettings() { $$('#score-form input, #score-form select').forEach((i) => { i.disabled = S.event.roundIndex >= 0; }); $('#score-save').disabled = S.event.roundIndex >= 0; }

// ---------- frame ----------
function frame() {
  if (S?.event) {
    const c = S.clock; const r = S.round; const el = Clock.elapsed();
    let txt = '--:--', lbl = 'Round clock';
    if (c.status === 'countdown' || (c.status === 'paused' && c.countdown > 0)) { txt = `00:0${Math.max(1, Math.ceil(Clock.countdown()))}`; lbl = 'Countdown'; }
    else if (r) { txt = mmss(r.duration - el); lbl = c.status === 'results' ? 'Round over' : 'Shared clock'; }
    if ($('#clock').textContent !== txt) $('#clock').textContent = txt; $('#clock-label').textContent = lbl;
    if (r && ['running', 'paused'].includes(c.status)) for (const cell of $$('.live-left')) { const t = S.teams.find((x) => x.id === cell.dataset.team); if (!t?.run) continue; const left = t.run.finished ? t.run.timeLeft : Math.max(0, r.duration - el - t.run.penalty); const s = mmss(left); if (cell.textContent !== s) cell.textContent = s; }
    const now = $('#tl-now'); if (now) now.style.left = `${Math.min(100, (el / Number(now.dataset.dur)) * 100)}%`;
  }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
