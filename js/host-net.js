// MAYDAY MODE static build — runs the authoritative game hub inside the facilitator's browser tab.
// Phones and the projector connect to this tab over PeerJS. Keep this tab open for the whole session.
(function () {
  const { PREFIX, peerOptions, Emitter, withTimeout } = window.MaydayNet;
  const CH = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  const rand = (n) => Array.from(crypto.getRandomValues(new Uint8Array(n)), (b) => CH[b % CH.length]).join('');
  let room = sessionStorage.getItem('mm_host_room') || rand(3); sessionStorage.setItem('mm_host_room', room);
  const secret = rand(24);

  const storage = {
    read: (k, d) => { try { const v = localStorage.getItem('mayday_' + k); return v ? JSON.parse(v) : d; } catch { return d; } },
    write: (k, v) => { try { localStorage.setItem('mayday_' + k, JSON.stringify(v)); } catch { /* storage full */ } },
  };
  // Timers in a worker keep the game ticking when this tab is in the background.
  const every = (fn, ms) => { try { const w = new Worker(URL.createObjectURL(new Blob([`setInterval(()=>postMessage(0),${ms})`], { type: 'text/javascript' }))); w.onmessage = fn; return w; } catch { return setInterval(fn, ms); } };
  const hub = MaydayCore.createHub({
    storage, every, isFac: (t) => t === secret,
    displayCode: (c) => `${room}-${c}`,
    parseCode: (c) => { c = String(c || '').toUpperCase().replace(/[^A-Z0-9]/g, ''); return c.length > 4 ? c.slice(-4) : c; },
  });

  // Socket handed to the hub for each connection (it calls on/emit).
  function hubSocket(send) {
    const e = new Emitter();
    return { on: (ev, fn) => e.on(ev, fn), emit: (ev, d) => send(ev, d), fire: (...a) => e.fire(...a) };
  }

  const H = window.MaydayHost = {
    room, secret, status: 'connecting', peers: 0, hub,
    get screenUrl() { return new URL(`screen.html?room=${room}`, location.href).href; },
    loopback() {
      const ui = new Emitter(); ui.connected = true;
      const side = hubSocket((ev, d) => ui.fire(ev, d));
      hub.attach(side);
      ui.emit = (ev, d, cb) => side.fire(ev, d ?? {}, cb);
      ui.timeout = (ms) => withTimeout(ui, ms);
      setTimeout(() => ui.fire('connect'), 0);
      return ui;
    },
    downloadCsv() {
      const ev = hub.game.event; if (!ev) return;
      const blob = new Blob([hub.csv()], { type: 'text/csv' }); const a = document.createElement('a');
      a.href = URL.createObjectURL(blob); a.download = `mayday-results-${ev.id}.csv`; document.body.appendChild(a); a.click(); a.remove();
    },
  };

  let peer = null; let tries = 0;
  function start() {
    peer = new Peer(PREFIX + room, peerOptions());
    peer.on('open', () => { tries = 0; H.status = 'online'; });
    peer.on('disconnected', () => { H.status = 'reconnecting'; setTimeout(() => { try { peer.reconnect(); } catch { /* next */ } }, 1500); });
    peer.on('close', () => { H.status = 'offline'; });
    peer.on('error', (e) => {
      if (e.type === 'unavailable-id') {
        // The room id is still held (e.g. right after a refresh). Retry a few times, then take a fresh room if no event has started.
        tries += 1; peer.destroy();
        if (tries > 4 && !hub.game.event) { room = rand(3); H.room = room; sessionStorage.setItem('mm_host_room', room); tries = 0; }
        H.status = 'claiming room'; setTimeout(start, 2500);
      } else if (['network', 'server-error', 'socket-error', 'socket-closed'].includes(e.type)) { H.status = 'no signal · retrying'; setTimeout(() => { if (peer.disconnected && !peer.destroyed) try { peer.reconnect(); } catch { /* */ } }, 3000); }
    });
    peer.on('connection', (conn) => {
      let sock = null;
      conn.on('open', () => {
        H.peers += 1;
        sock = hubSocket((ev, d) => { if (conn.open) conn.send({ t: 'e', ev, d }); });
        hub.attach(sock);
      });
      conn.on('data', (m) => {
        if (!sock || !m || m.t !== 'e' || typeof m.ev !== 'string') return;
        sock.fire(m.ev, m.d ?? {}, m.id ? (r) => { if (conn.open) conn.send({ t: 'a', id: m.id, d: r }); } : undefined);
      });
      const gone = () => { if (!sock) return; H.peers = Math.max(0, H.peers - 1); sock.fire('disconnect'); sock = null; };
      conn.on('close', gone); conn.on('error', gone);
    });
  }
  start();
  window.addEventListener('beforeunload', (e) => { if (hub.game.event) { e.preventDefault(); e.returnValue = ''; } });
})();
