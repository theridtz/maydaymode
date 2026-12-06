// Control tiles: button, switch, select, dial. Same component for lobby practice and live play.
function createControlTile(def, onSubmit) {
  const el = document.createElement('div');
  el.className = `ctl ctl-${def.type}`; el.dataset.id = def.id; el.dataset.station = def.home;
  let pending = def.value; let touched = false; let busy = false; let current = def;
  const fmt = (v) => def.type === 'switch' ? (v ? def.on : def.off) : def.type === 'dial' ? `${v}${def.unit}` : def.type === 'select' ? v : 'READY';
  const head = `<div class="ctl-head"><span class="ctl-name">${esc(def.label)}</span><span class="ctl-temp hidden"></span></div>`;
  let body = '';
  if (def.type === 'button') body = `<button class="ctl-press" type="button" data-act="press"><span>${esc(def.label)}</span><small>Press</small></button>`;
  if (def.type === 'switch') body = `<div class="seg" role="group" aria-label="${esc(def.label)}"><button type="button" data-val="true">${esc(def.on)}</button><button type="button" data-val="false">${esc(def.off)}</button></div>`;
  if (def.type === 'select') body = `<div class="seg seg-grid" role="group" aria-label="${esc(def.label)}">${def.options.map((o) => `<button type="button" data-val="${esc(o)}">${esc(o)}</button>`).join('')}</div>`;
  if (def.type === 'dial') body = `
    <div class="dial-read"><output class="dial-val num" aria-live="off"></output><span class="dial-set muted"></span></div>
    <div class="dial-row">
      <button type="button" class="dial-step" data-step="-1" aria-label="Decrease ${esc(def.label)}">−</button>
      <input type="range" min="${def.min}" max="${def.max}" step="${def.step}" aria-label="${esc(def.label)} setting">
      <button type="button" class="dial-step" data-step="1" aria-label="Increase ${esc(def.label)}">+</button>
    </div>
    <button type="button" class="btn btn-primary dial-apply" data-act="apply">Apply</button>`;
  el.innerHTML = `${head}<div class="ctl-state"><span class="label">Now</span><span class="ctl-now num"></span></div>${body}<div class="ctl-lock hidden">${icon('lock')}<span></span></div><div class="ctl-fb" aria-live="polite"></div>`;

  const send = async (value) => {
    if (busy || current.locked) return; busy = true; el.classList.add('sending');
    const res = await onSubmit(def.id, value);
    busy = false; el.classList.remove('sending');
    feedback(res);
    if (def.type === 'dial' && res && res.ok) touched = false;
  };
  const feedback = (res) => {
    if (!res) return;
    const fb = $('.ctl-fb', el); fb.textContent = res.msg || ''; el.classList.remove('fb-ok', 'fb-bad'); void el.offsetWidth; el.classList.add(res.ok ? 'fb-ok' : 'fb-bad');
    clearTimeout(el._fbT); el._fbT = setTimeout(() => { el.classList.remove('fb-ok', 'fb-bad'); fb.textContent = ''; }, 2600);
  };
  el.addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b || !el.contains(b)) return;
    if (b.dataset.act === 'press') return send('press');
    if (b.dataset.act === 'apply') return send(Number(pending));
    if (b.dataset.step) { const r = $('input', el); const v = Math.min(def.max, Math.max(def.min, Number(pending) + Number(b.dataset.step) * def.step)); pending = v; touched = true; r.value = v; paintDial(); return; }
    if (b.dataset.val !== undefined) { const v = def.type === 'switch' ? b.dataset.val === 'true' : b.dataset.val; return send(v); }
  });
  if (def.type === 'dial') $('input', el).addEventListener('input', (e) => { pending = Number(e.target.value); touched = true; paintDial(); });
  const paintDial = () => {
    $('.dial-val', el).textContent = `${pending}${def.unit}`;
    $('.dial-set', el).textContent = Number(pending) === Number(current.value) ? 'matches current' : `current ${current.value}${def.unit}`;
    $('.dial-apply', el).textContent = `Apply ${pending}${def.unit}`;
  };

  el.update = (d) => {
    current = { ...def, ...d };
    $('.ctl-now', el).textContent = fmt(current.value);
    if (def.type === 'switch' || def.type === 'select') $$('.seg button', el).forEach((b) => { const on = String(current.value) === b.dataset.val; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); });
    if (def.type === 'dial') { if (!touched) { pending = current.value; $('input', el).value = pending; } paintDial(); }
    const lock = $('.ctl-lock', el); el.classList.toggle('locked', !!current.locked); lock.classList.toggle('hidden', !current.locked); $('span', lock).textContent = current.locked || '';
    $$('button, input', el).forEach((b) => { b.disabled = !!current.locked; });
    const t = $('.ctl-temp', el); t.classList.toggle('hidden', !current.temp); el.classList.toggle('temp', !!current.temp);
    el._temp = current.temp || null;
  };
  el.tickTemp = (elapsed) => {
    if (!el._temp) return; const left = Math.max(0, el._temp.until - elapsed);
    $('.ctl-temp', el).innerHTML = `${icon('swap')}Temp from ${esc(STATION_NAME[el._temp.from])} · ${Math.ceil(left)}s`;
  };
  el.update(def);
  return el;
}

// Keyed reconcile for a grid of control tiles
function syncControls(container, defs, onSubmit) {
  const want = new Set(defs.map((d) => d.id));
  for (const tile of $$('.ctl', container)) if (!want.has(tile.dataset.id)) tile.remove();
  defs.forEach((d, i) => {
    let tile = container.querySelector(`.ctl[data-id="${d.id}"]`);
    if (!tile) { tile = createControlTile(d, onSubmit); }
    else tile.update(d);
    if (container.children[i] !== tile) container.insertBefore(tile, container.children[i] || null);
  });
}
