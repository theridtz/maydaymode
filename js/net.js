// MAYDAY MODE static build — socket-like connection to the facilitator's browser over PeerJS (WebRTC).
// Exposes window.io() with the same small API the pages use with socket.io: on, emit(ev, data, ack), timeout(ms).emit, connected.
(function () {
  window.MAYDAY_STATIC = window.MAYDAY_STATIC || {};
  const PREFIX = 'mayday-mode-v1-';
  function peerOptions() {
    // Testing / self-hosted signalling: add ?peer=host:port to any page once (remembered for this tab).
    const q = new URLSearchParams(location.search).get('peer'); if (q) sessionStorage.setItem('mm_peer', q);
    const p = sessionStorage.getItem('mm_peer');
    if (!p) return { debug: 1 };
    const [host, port] = p.split(':');
    return { host, port: Number(port) || 443, path: '/', secure: location.protocol === 'https:' && host !== 'localhost', debug: 1 };
  }

  class Emitter {
    constructor() { this.h = {}; }
    on(ev, fn) { (this.h[ev] = this.h[ev] || []).push(fn); return this; }
    fire(ev, ...a) { for (const fn of this.h[ev] || []) { try { fn(...a); } catch (e) { console.error(e); } } }
  }
  function withTimeout(sock, ms) {
    return { emit(ev, data, cb) { let done = false; const t = setTimeout(() => { done = true; cb(new Error('timeout')); }, ms); sock.emit(ev, data, (r) => { if (done) return; clearTimeout(t); cb(null, r); }); } };
  }

  // ---------- client side (phones, projector) ----------
  class PeerSocket extends Emitter {
    constructor() { super(); this.connected = false; this.room = null; this.queue = []; this.acks = {}; this.n = 0; this.peer = null; this.conn = null; this.retryT = null; }
    connectRoom(room) {
      room = String(room || '').toUpperCase(); if (!room) return;
      if (room === this.room && (this.connected || this.conn)) return;
      this.room = room; this.closeConn(); this.ensurePeer();
    }
    ensurePeer() {
      if (this.peer && !this.peer.destroyed) { if (this.peer.open) this.dial(); return; }
      this.peer = new Peer(undefined, peerOptions());
      this.peer.on('open', () => this.dial());
      this.peer.on('disconnected', () => { try { this.peer.reconnect(); } catch { /* retry below */ } });
      this.peer.on('error', (e) => {
        if (e.type === 'peer-unavailable') { this.fire('room-missing'); this.conn = null; this.retry(4000); }
        else if (['network', 'server-error', 'socket-error', 'socket-closed'].includes(e.type)) { this.markDown(); this.retry(3000); }
      });
    }
    dial() {
      if (!this.room || !this.peer?.open) return;
      const c = this.peer.connect(PREFIX + this.room, { reliable: true, serialization: 'json' }); this.conn = c;
      c.on('open', () => { if (this.conn !== c) return; this.connected = true; const q = this.queue; this.queue = []; for (const m of q) c.send(m); this.fire('connect'); });
      c.on('data', (m) => { if (!m) return; if (m.t === 'a') { const cb = this.acks[m.id]; delete this.acks[m.id]; cb?.(m.d); } else if (m.t === 'e') this.fire(m.ev, m.d); });
      const down = () => { if (this.conn !== c) return; this.conn = null; this.markDown(); this.retry(2000); };
      c.on('close', down); c.on('error', down);
    }
    markDown() { if (this.connected) { this.connected = false; this.fire('disconnect'); } }
    retry(ms) { clearTimeout(this.retryT); this.retryT = setTimeout(() => { if (!this.connected) { if (!this.peer || this.peer.destroyed) this.ensurePeer(); else if (this.peer.disconnected) { try { this.peer.reconnect(); } catch { this.peer = null; this.ensurePeer(); } } else this.dial(); } }, ms); }
    closeConn() { try { this.conn?.close(); } catch { /* ignore */ } this.conn = null; this.connected = false; }
    emit(ev, data, cb) {
      const id = cb ? ++this.n : 0; if (cb) this.acks[id] = cb;
      const m = { t: 'e', ev, d: data ?? {}, id };
      if (this.connected && this.conn?.open) this.conn.send(m); else this.queue.push(m);
    }
    timeout(ms) { return withTimeout(this, ms); }
  }

  window.MaydayNet = { PREFIX, peerOptions, Emitter, withTimeout };
  window.io = function () {
    if (window.MaydayHost) return window.MaydayHost.loopback();
    const s = new PeerSocket();
    const q = new URLSearchParams(location.search);
    if (q.get('room')) s.connectRoom(q.get('room')); // projector
    else if (localStorage.getItem('mayday_token') && localStorage.getItem('mm_room')) s.connectRoom(localStorage.getItem('mm_room')); // returning player
    return s;
  };
})();
