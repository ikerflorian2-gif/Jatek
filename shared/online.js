// Közös online szoba a játékokhoz — nyilvános MQTT reléken át (lásd ../anaconda/net.js).
// Modell: a házigazda telefonja futtatja a játékot (szabálymotor, gépi játékosok),
// a többiek csak akciókat küldenek neki, ő pedig visszaküldi az állást.
//
// Betöltés (ebben a sorrendben):
//   <script src="../vendor/mqtt.min.js"></script>
//   <script src="../vendor/qrcode.js"></script>
//   <script src="../anaconda/net.js?v=3"></script>
//   <script src="../shared/online.js?v=1"></script>
//
// Használat röviden:
//   Online.menu(el, { ns: 'darts-x7/v1', title: 'Darts', max: 4, onRoom(room) { ... } })
//     -> név + „Új szoba” / „Csatlakozás kóddal” képernyő (a ?r=KÓD linket is kezeli).
//   Online.lobby(el, room, { min: 2, onStart(room) {...}, onLeave() {...} })
//     -> kód, QR, link, játékoslista, házigazdának „Indítás” gomb.
//
//   room.isHost, room.me (saját azonosító), room.code, room.players = [{pid, name, host, online}]
//   room.on('players', list => ...)        játékoslista / jelenlét változott
//   room.on('start', cfg => ...)           a házigazda elindította a játékot (mindenkinél, a házigazdánál is)
//   room.on('state', st => ...)            nyilvános állás (mindenkinél, a házigazdánál is)
//   room.on('private', data => ...)        csak nekem szóló adat (pl. a kezemben lévő lapok)
//   room.on('action', (pid, a) => ...)     CSAK a házigazdánál: valaki (akár ő maga) akciót küldött
//   room.on('fast', (pid, d) => ...)       gyors, nem garantált üzenet bárkitől (valós idejű játékokhoz)
//   room.on('host', ok => ...)             false: a házigazda nem elérhető (pl. háttérbe tette a telefont), true: újra itt van
//   room.on('status', (online, total) => ...) relékapcsolat állapota
//   room.on('kicked'/'closed', () => ...)  a szoba megszűnt / nem lehet belépni (tele van vagy már elindult)
//
//   room.act(a)              akció a házigazdának (megbízható: ismétli, amíg a házigazda nem nyugtázza)
//   room.setState(st)        házigazda: nyilvános állás küldése (megmarad, így az újracsatlakozók is megkapják)
//   room.setPrivate(pid, d)  házigazda: egy játékosnak szóló adat
//   room.fast(d)             gyors üzenet mindenkinek (pozíciók stb.), ~10–30/s-ig rendben
//   room.startGame(cfg)      házigazda: játék indítása
//   room.leave()             kilépés (házigazdánál a szoba bezárása)
//
// Újracsatlakozás: ugyanazon a telefonon a kód ugyanazt az azonosítót kapja vissza (localStorage),
// így frissítés vagy háttérből visszatérés után a játékos a helyén marad.
(function () {
  const CODE_CHARS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  const HB_MS = 2500;          // jelenlét-jel gyakorisága
  const GONE_MS = 9000;        // ennyi csend után „nem elérhető”
  const RESEND_MS = 1200;      // akció ismétlése nyugtáig
  const META_MAX_AGE = 12 * 3600 * 1000;

  const rid = () => Math.random().toString(36).slice(2, 10);
  const newCode = () => { let s = ''; for (let i = 0; i < 5; i++) s += CODE_CHARS[(Math.random() * CODE_CHARS.length) | 0]; return s; };
  const normCode = (s) => String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, '').replace(/[O]/g, '0').replace(/[I]/g, '1').slice(0, 5);
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  // ---- Titkosítás a rejtett adatokhoz (pl. a kézben lévő lapok) ----
  // A relén mindenki minden üzenetet lát, ezért a setPrivate() adatát a házigazda és az adott
  // játékos közös kulcsával (ECDH P-256 → AES-GCM) titkosítjuk. Ha a böngésző nem tud titkosítani
  // (nem https oldal), sima szövegként megy.
  const SUB = (typeof crypto !== 'undefined' && crypto.subtle && (typeof isSecureContext === 'undefined' || isSecureContext)) ? crypto.subtle : null;
  const b64 = (buf) => { const a = new Uint8Array(buf); let s = ''; for (let i = 0; i < a.length; i++) s += String.fromCharCode(a[i]); return btoa(s); };
  const unb64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
  const EC = { name: 'ECDH', namedCurve: 'P-256' };
  async function loadKeys(store) {
    try {
      const j = JSON.parse(localStorage.getItem(store) || 'null');
      if (j && j.priv && j.pub) return { priv: await SUB.importKey('jwk', j.priv, EC, false, ['deriveKey']), pub: j.pub };
    } catch (e) {}
    const kp = await SUB.generateKey(EC, true, ['deriveKey']);
    const pub = b64(await SUB.exportKey('raw', kp.publicKey));
    try { localStorage.setItem(store, JSON.stringify({ priv: await SUB.exportKey('jwk', kp.privateKey), pub })); } catch (e) {}
    return { priv: kp.privateKey, pub };
  }
  async function deriveAes(priv, pub) {
    const pk = await SUB.importKey('raw', unb64(pub), EC, false, []);
    return SUB.deriveKey({ name: 'ECDH', public: pk }, priv, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
  }
  async function encJ(key, obj) {
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const ct = await SUB.encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode(JSON.stringify(obj)));
    return { iv: b64(iv), ct: b64(ct) };
  }
  async function decJ(key, e) {
    const pt = await SUB.decrypt({ name: 'AES-GCM', iv: unb64(e.iv) }, key, unb64(e.ct));
    return JSON.parse(new TextDecoder().decode(pt));
  }

  class Room {
    constructor(opts) {
      this.ns = opts.ns;
      this.isHost = !!opts.host;
      this.code = opts.code || newCode();
      this.name = (opts.name || 'Játékos').slice(0, 16);
      this.max = opts.max || 8;
      this.allowLate = !!opts.allowLate;
      const key = 'online:' + this.ns + ':' + this.code;
      let saved = null;
      try { saved = JSON.parse(localStorage.getItem(key) || 'null'); } catch (e) {}
      this.me = (saved && saved.pid) || rid();
      if (saved && saved.host) this.isHost = true;
      this._key = key;
      this._born = Date.now();
      this.sid = rid();            // munkamenet-azonosító (házigazda újratöltése után a verziók újraindulnak)
      this._gsid = null;
      this.players = [];
      this.started = false;
      this.cfg = null;
      this._save();
      this.hostPid = this.isHost ? this.me : null;
      this.hostOk = this.isHost;
      this._h = {};
      this._seq = 1;
      this._seen = new Map();      // pid -> Set(seq)
      this._pending = new Map();   // aid -> {a, t}
      this._done = new Map();      // host: pid -> Set(aid) feldolgozott akciók
      this._lastSeen = new Map();  // pid -> ms
      this._stateV = 0; this._privV = 0;
      this._state = null; this._priv = {};
      this._closed = false;
      this.online = 0;
      if (this.isHost) {
        this.players = [{ pid: this.me, name: this.name, host: true, online: true }];
        // házigazda újratöltése: a szoba adatai visszajönnek (a játék állását a játéknak kell elmentenie)
        if (saved && saved.host && saved.players) {
          for (const p of saved.players) if (p.pid !== this.me) this.players.push({ pid: p.pid, name: p.name, host: false, online: false });
          this.started = !!saved.started; this.cfg = saved.cfg || null;
        }
      }
      // kulcsok
      this._kp = null; this._gk = {}; this._aes = {}; this._chain = {}; this._plain = {};
      this._hostPub = null; this._hostAes = null; this._encQ = []; this._decChain = Promise.resolve();
      this._kstore = 'onlinekey:' + this.ns + ':' + this.code;
      this._kready = SUB ? loadKeys(this._kstore).then((k) => { this._kp = k; this._keysReady(); }).catch(() => { this._kp = null; }) : Promise.resolve();
      this.net = new AnaNet(this.code, {
        ns: this.ns,
        onMsg: (t, o) => this._onMsg(t, o),
        onStatus: (on, tot) => { this.online = on; this._emit('status', on, tot); },
        onConnect: (e) => this._onConnect(e),
      });
      this.net.start();
      this._timer = setInterval(() => this._tick(), 500);
      this._hbT = 0;
    }
    on(ev, fn) { (this._h[ev] = this._h[ev] || []).push(fn); return this; }
    _emit(ev, ...a) { for (const f of this._h[ev] || []) { try { f(...a); } catch (e) { console.error(e); } } }

    _pub(sub, obj, opts) { obj._f = this.me; obj._i = this.sid; obj._s = this._seq++; this.net.pub(sub, obj, opts); }
    _dup(o) {
      if (!o || !o._f || !o._s) return false;
      const dk = o._f + ':' + (o._i || '');   // újratöltés után új _i, így a sorszám újrakezdése nem gond
      let s = this._seen.get(dk);
      if (!s) { s = new Set(); this._seen.set(dk, s); }
      if (s.has(o._s)) return true;
      s.add(o._s);
      if (s.size > 400) { const it = s.values(); for (let i = 0; i < 200; i++) s.delete(it.next().value); }
      return false;
    }

    _onConnect(e) {
      if (this.isHost) {
        // a friss relé is kapja meg a megmaradó üzeneteket
        const meta = { host: this.me, hk: this._kp ? this._kp.pub : undefined, ts: Date.now(), max: this.max, started: this.started, _f: this.me, _i: this.sid, _s: this._seq++ };
        this.net.pubTo(e, 'm', meta, { retain: true, qos: 1 });
        this._pubLobby(e);
        if (this._state) this.net.pubTo(e, 's', { v: this._stateV, sid: this.sid, st: this._state, _f: this.me, _i: this.sid, _s: this._seq++ }, { retain: true, qos: 1 });
        for (const pid in this._priv) this.net.pubTo(e, 'u/' + pid, this._priv[pid], { retain: true, qos: 1 });
      } else {
        this._hello();
      }
    }
    _hello() { this._pub('j', { name: this.name, k: this._kp ? this._kp.pub : undefined }, { qos: 1 }); }

    _keysReady() {
      if (this.isHost) {
        // a házigazda kulcsa a meta-ban és a váróban is megy
        this.net.pub('m', { host: this.me, hk: this._kp.pub, ts: Date.now(), max: this.max, started: this.started, _f: this.me, _i: this.sid, _s: this._seq++ }, { retain: true, qos: 1 });
        for (const pid in this._gk) this._guestKey(pid, this._gk[pid], true);
      } else {
        this._hello();
        if (this._hostPub) this._setHostPub(this._hostPub, true);
      }
    }
    // házigazda: egy játékos nyilvános kulcsa megjött / megváltozott
    _guestKey(pid, k, force) {
      if (!k || (!force && this._gk[pid] === k)) return;
      this._gk[pid] = k;
      if (!this._kp) return;
      this._aes[pid] = deriveAes(this._kp.priv, k).catch(() => null);
      if (this._plain[pid]) this._sendPriv(pid);
    }
    // játékos: a házigazda kulcsa
    _setHostPub(k, force) {
      if (!k || (!force && this._hostPub === k)) return;
      this._hostPub = k;
      if (!this._kp) return;
      this._hostAes = deriveAes(this._kp.priv, k).catch(() => null);
      const q = this._encQ; this._encQ = [];
      for (const o of q) this._gotPriv(o);
    }
    _sendPriv(pid) {
      const rec = this._plain[pid];
      if (!rec) return;
      const prev = this._chain[pid] || Promise.resolve();
      this._chain[pid] = prev.then(async () => {
        if (SUB) await this._kready;           // a kulcsok betöltése előtt soha nem megy ki sima szövegként
        const cur = this._plain[pid];
        if (!cur || cur.v !== rec.v) return;   // közben újabb jött, az majd megy
        let o;
        if (SUB && this._kp) {
          if (!this._aes[pid]) return;           // még nincs kulcsa: amint megjön, elküldjük
          const key = await this._aes[pid];
          if (!key) return;
          o = { v: rec.v, sid: this.sid, e: await encJ(key, rec.d), _f: this.me, _i: this.sid, _s: this._seq++ };
        } else {
          o = { v: rec.v, sid: this.sid, d: rec.d, _f: this.me, _i: this.sid, _s: this._seq++ };
        }
        if (this._closed) return;
        this._priv[pid] = o;
        this.net.pub('u/' + pid, o, { retain: true, qos: 1 });
      }).catch(() => {});
    }
    _gotPriv(o) {
      if (o.e) {
        if (!this._hostAes) { this._encQ.push(o); if (this._encQ.length > 5) this._encQ.shift(); return; }
        const hp = this._hostAes;
        this._decChain = this._decChain.then(async () => {
          const key = await hp; if (!key) return;
          let d; try { d = await decJ(key, o.e); } catch (e) { return; }
          this._applyPriv(o, d);
        });
      } else if ('d' in o) {
        this._applyPriv(o, o.d);
      }
    }
    _applyPriv(o, d) {
      if (o.sid !== this._gsid) { this._gsid = o.sid; this._stateV = 0; this._privV = 0; }
      if (typeof o.v === 'number' && o.v <= this._privV) return;
      this._privV = o.v; this._privD = d;
      if (this.started) this._emit('private', d);
    }

    _save() {
      try {
        localStorage.setItem(this._key, JSON.stringify({ pid: this.me, host: this.isHost, t: Date.now(),
          started: this.isHost ? this.started : undefined, cfg: this.isHost ? this.cfg : undefined,
          players: this.isHost ? this.players.map((p) => ({ pid: p.pid, name: p.name })) : undefined }));
      } catch (e) {}
    }
    _pubLobby(entry) {
      if (!entry) this._save();
      const o = { players: this.players.map((p) => ({ pid: p.pid, name: p.name, host: p.host, online: p.online })), hk: this._kp ? this._kp.pub : undefined, started: this.started, cfg: this.started ? this.cfg : null, _f: this.me, _i: this.sid, _s: this._seq++ };
      if (entry) this.net.pubTo(entry, 'l', o, { retain: true, qos: 1 });
      else this.net.pub('l', o, { retain: true, qos: 1 });
    }

    _onMsg(t, o) {
      if (this._closed) return;
      if (t === 'm') {
        if (!o.host) { if (!this.isHost) this._emit('closed'); return; }
        if (o.ts && Date.now() - o.ts > META_MAX_AGE && !this.isHost) return;
        if (!this.isHost) { this.hostPid = o.host; this.max = o.max || this.max; if (o.hk) this._setHostPub(o.hk); }
        return;
      }
      if (this._dup(o)) return;
      const from = o._f;
      if (from) this._lastSeen.set(from, Date.now());
      if (t === 'p/' + from || t.startsWith('p/')) { this._presence(from, o); return; }
      if (t === 'j') { if (this.isHost) { this._join(from, o.name); if (o.k) this._guestKey(from, o.k); } return; }
      if (t === 'b') { if (this.isHost) this._bye(from); return; }
      if (t === 'l') {
        if (this.isHost) return;
        if (o.closed) { this._emit('closed'); return; }
        if (o.hk) this._setHostPub(o.hk);
        this.players = o.players || [];
        const inList = this.players.some((p) => p.pid === this.me);
        this._emit('players', this.players);
        if (o.started && !this.started && inList) {
          this.started = true; this.cfg = o.cfg; this._emit('start', o.cfg);
          if (this._state) this._emit('state', this._state);
          if (this._privD !== undefined) this._emit('private', this._privD);
        }
        return;
      }
      if (t === 'x/' + this.me && o.reject) { this._emit('kicked', o.reason); return; }
      if (t === 's') {
        if (this.isHost) return;
        if (o.sid !== this._gsid) { this._gsid = o.sid; this._stateV = 0; this._privV = 0; }
        if (typeof o.v === 'number' && o.v <= this._stateV) return;
        this._stateV = o.v; this._state = o.st;
        if (this.started) this._emit('state', o.st);
        return;
      }
      if (t === 'u/' + this.me) {
        if (this.isHost) return;
        this._gotPriv(o);
        return;
      }
      if (t.startsWith('a/')) {
        if (!this.isHost) return;
        this._action(from, o.aid, o.a);
        return;
      }
      if (t === 'k') { if (!this.isHost && o.to === this.me) this._ackCheck([o.aid]); return; }
      if (t === 'f') { if (from !== this.me) this._emit('fast', from, o.d); return; }
    }

    _presence(pid, o) {
      if (this.isHost) {
        if (o.k && this.players.some((x) => x.pid === pid)) this._guestKey(pid, o.k);
        const p = this.players.find((x) => x.pid === pid);
        if (p && !p.online) { p.online = true; this._pubLobby(); this._emit('players', this.players); }
        else if (!p && o.name) { this._join(pid, o.name); if (o.k) this._guestKey(pid, o.k); }
      } else if (pid === this.hostPid) {
        if (!this.hostOk) { this.hostOk = true; this._emit('host', true); }
      }
    }

    _join(pid, name) {
      let p = this.players.find((x) => x.pid === pid);
      if (p) {
        p.online = true;
        if (name && p.name !== name) p.name = String(name).slice(0, 16);
      } else {
        if (this.started && !this.allowLate) { this.net.pub('x/' + pid, { reject: 1, reason: 'started', _f: this.me, _i: this.sid, _s: this._seq++ }, { qos: 1 }); return; }
        if (this.players.length >= this.max) { this.net.pub('x/' + pid, { reject: 1, reason: 'full', _f: this.me, _i: this.sid, _s: this._seq++ }, { qos: 1 }); return; }
        p = { pid, name: String(name || 'Játékos').slice(0, 16), host: false, online: true };
        this.players.push(p);
      }
      this._pubLobby();
      // újracsatlakozónak a saját adata újra
      if (this._priv[pid]) this.net.pub('u/' + pid, this._priv[pid], { retain: true, qos: 1 });
      this._emit('players', this.players);
    }

    _bye(pid) {
      const p = this.players.find((x) => x.pid === pid);
      if (p && p.online) { p.online = false; this._lastSeen.set(pid, 0); this._pubLobby(); this._emit('players', this.players); }
    }
    _action(from, aid, a) {
      if (!this.players.some((p) => p.pid === from)) return;
      let d = this._done.get(from);
      if (!d) { d = new Set(); this._done.set(from, d); }
      if (aid) {
        if (from !== this.me) this.net.pub('k', { to: from, aid, _f: this.me, _i: this.sid, _s: this._seq++ }, { qos: 0 });
        if (d.has(aid)) return;
        d.add(aid);
        if (d.size > 300) { const it = d.values(); for (let i = 0; i < 150; i++) d.delete(it.next().value); }
      }
      this._emit('action', from, a);
    }
    _ackCheck(list) { if (list) for (const id of list) this._pending.delete(id); }

    _tick() {
      if (this._closed) return;
      const now = Date.now();
      if (now - this._hbT >= HB_MS) {
        this._hbT = now;
        this._pub('p/' + this.me, { name: this.name, k: (!this.isHost && this._kp) ? this._kp.pub : undefined }, { qos: 0 });
        if (now - (this._svT || 0) > 60000) { this._svT = now; this._save(); }
        if (!this.isHost && !this.players.some((p) => p.pid === this.me)) this._hello();
      }
      // akciók ismétlése
      for (const [aid, it] of this._pending) {
        if (now - it.t >= RESEND_MS) { it.t = now; it.n++; this.net.pub('a/' + this.me, { aid, a: it.a, _f: this.me, _i: this.sid, _s: this._seq++ }, { qos: 1 }); }
        if (it.n > 60) this._pending.delete(aid);
      }
      if (this.isHost) {
        let ch = false;
        for (const p of this.players) {
          if (p.pid === this.me) continue;
          const seen = this._lastSeen.get(p.pid) || 0;
          const on = now - seen < GONE_MS;
          if (p.online !== on) { p.online = on; ch = true; }
        }
        if (ch) { this._pubLobby(); this._emit('players', this.players); }
      } else if (this.hostPid) {
        const seen = this._lastSeen.get(this.hostPid) || 0;
        const ok = now - seen < GONE_MS;
        if (ok !== this.hostOk && (seen || now - this._born > GONE_MS)) { this.hostOk = ok; this._emit('host', ok); }
      }
    }

    act(a) {
      if (this.isHost) { this._emit('action', this.me, a); return; }
      const aid = rid();
      this._pending.set(aid, { a, t: Date.now(), n: 0 });
      this.net.pub('a/' + this.me, { aid, a, _f: this.me, _i: this.sid, _s: this._seq++ }, { qos: 1 });
    }
    setState(st) {
      if (!this.isHost) return;
      this._stateV++;
      this._state = st;
      this.net.pub('s', { v: this._stateV, sid: this.sid, st, _f: this.me, _i: this.sid, _s: this._seq++ }, { retain: true, qos: 1 });
      this._emit('state', st);
    }
    setPrivate(pid, d) {
      if (!this.isHost) return;
      if (pid === this.me) { this._emit('private', d); return; }   // a házigazda saját adata nem megy ki a relére
      this._privV++;
      this._plain[pid] = { v: this._privV, d };
      this._sendPriv(pid);
    }
    fast(d) { this._pub('f', { d }, { qos: 0 }); }
    startGame(cfg) {
      if (!this.isHost) return;
      this.started = true; this.cfg = cfg || {};
      this.net.pub('m', { host: this.me, hk: this._kp ? this._kp.pub : undefined, ts: Date.now(), max: this.max, started: true, _f: this.me, _i: this.sid, _s: this._seq++ }, { retain: true, qos: 1 });
      this._pubLobby();
      this._emit('start', this.cfg);
    }
    removePlayer(pid) {
      if (!this.isHost || pid === this.me) return;
      this.players = this.players.filter((p) => p.pid !== pid);
      this.net.pub('x/' + pid, { reject: 1, reason: 'removed', _f: this.me, _i: this.sid, _s: this._seq++ }, { qos: 1 });
      this._pubLobby(); this._emit('players', this.players);
    }
    get humans() { return this.players.slice(); }
    leave() {
      if (this._closed) return;
      if (this.isHost) {
        // megmaradó üzenetek törlése a reléken, és jelzés a többieknek
        try { this.net.pub('l', { closed: 1, players: [], _f: this.me, _i: this.sid, _s: this._seq++ }, { qos: 1 }); } catch (e) {}
        for (const e of this.net.clients) {
          if (!e.ok) continue;
          const base = this.net.base + '/';
          try {
            e.client.publish(base + 'm', '', { retain: true, qos: 1 });
            e.client.publish(base + 's', '', { retain: true, qos: 1 });
            e.client.publish(base + 'l', '', { retain: true, qos: 1 });
            for (const pid in this._priv) e.client.publish(base + 'u/' + pid, '', { retain: true, qos: 1 });
          } catch (err) {}
        }
      }
      else { try { this._pub('b', {}, { qos: 1 }); } catch (e) {} }
      try { localStorage.removeItem(this._key); localStorage.removeItem(this._kstore); } catch (e) {}
      this._closed = true;
      clearInterval(this._timer);
      setTimeout(() => this.net.stop(), 400);
    }
    link() { return location.origin + location.pathname + '?r=' + this.code; }
  }

  // ---------- Felület ----------
  const CSS = `
  .onl { color:#F4F4F5; font-family:-apple-system,BlinkMacSystemFont,"SF Pro Text","Inter","Segoe UI",Roboto,sans-serif; text-align:center; }
  .onl h2 { margin:0 0 4px; font-size:24px; font-weight:800; letter-spacing:-.02em; }
  .onl p.sub { margin:0 0 16px; color:#A1A1AA; font-size:14px; line-height:1.4; }
  .onl label { display:block; text-align:left; font-size:12px; font-weight:700; letter-spacing:.08em; text-transform:uppercase; color:#6E6E78; margin:12px 2px 6px; }
  .onl input { width:100%; box-sizing:border-box; font:inherit; font-size:17px; padding:13px 14px; border-radius:14px; border:0; background:#25252E; color:#F4F4F5; outline:none; box-shadow: inset 0 0 0 1px #33333D; -webkit-user-select:text; user-select:text; }
  .onl input:focus { box-shadow: inset 0 0 0 2px var(--onl-acc,#7C5CFF); }
  .onl input.code { text-transform:uppercase; letter-spacing:.3em; font-weight:800; text-align:center; font-size:22px; }
  .onl .b { display:flex; width:100%; align-items:center; justify-content:center; gap:8px; border:0; font:inherit; font-weight:700; font-size:17px; padding:14px; border-radius:16px; cursor:pointer; margin-top:10px; background:#25252E; color:#F4F4F5; text-decoration:none; box-sizing:border-box; }
  .onl .b.p { background:var(--onl-acc,#7C5CFF); color:var(--onl-on,#fff); }
  .onl .b:disabled { opacity:.45; }
  .onl .b.ghost { background:transparent; color:#A1A1AA; }
  .onl .row { display:flex; gap:10px; } .onl .row > * { flex:1; }
  .onl .err { color:#F87171; font-size:14px; min-height:18px; margin-top:8px; }
  .onl .or { color:#6E6E78; font-size:13px; margin:14px 0 2px; }
  .onl .codebig { font-size:40px; font-weight:900; letter-spacing:.18em; margin:2px 0 8px; padding-left:.18em; }
  .onl .qr { width:150px; height:150px; margin:0 auto 10px; background:#fff; padding:9px; border-radius:16px; box-sizing:content-box; }
  .onl .qr svg { width:100%; height:100%; display:block; }
  .onl .plist { list-style:none; margin:12px 0 4px; padding:0; text-align:left; }
  .onl .plist li { display:flex; align-items:center; gap:10px; padding:10px 12px; background:#1F1F27; border-radius:14px; margin-bottom:6px; font-weight:600; }
  .onl .plist .dot { width:9px; height:9px; border-radius:50%; background:#22C55E; flex:none; }
  .onl .plist .off .dot { background:#52525B; }
  .onl .plist .off { color:#71717A; }
  .onl .plist .tag { margin-left:auto; font-size:12px; color:#A1A1AA; font-weight:700; }
  .onl .plist .x { margin-left:6px; border:0; background:none; color:#71717A; font-size:18px; padding:0 4px; cursor:pointer; }
  .onl .wait { color:#A1A1AA; font-size:14px; margin-top:10px; }
  .onl .net { font-size:12px; color:#6E6E78; margin-top:10px; }
  .onl-banner { position:fixed; left:50%; top:calc(10px + env(safe-area-inset-top,0px)); transform:translateX(-50%); z-index:9999; background:rgba(26,26,33,.95); color:#F4F4F5; padding:9px 14px; border-radius:999px; font:600 13px -apple-system,BlinkMacSystemFont,"Inter",sans-serif; box-shadow:0 6px 24px rgba(0,0,0,.4), inset 0 0 0 1px #33333D; pointer-events:none; white-space:nowrap; }
  `;
  let cssDone = false;
  function css() { if (cssDone) return; cssDone = true; const s = document.createElement('style'); s.textContent = CSS; document.head.appendChild(s); }

  function qrSvg(url) {
    try { const q = qrcode(0, 'M'); q.addData(url); q.make(); return q.createSvgTag({ cellSize: 4, margin: 0, scalable: true }); } catch (e) { return ''; }
  }

  // A legutóbbi (6 órán belüli) szoba ezen a telefonon ehhez a játékhoz: { code, host, t } vagy null.
  function saved(ns) {
    let best = null;
    try {
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (!k || k.indexOf('online:' + ns + ':') !== 0) continue;
        const o = JSON.parse(localStorage.getItem(k) || 'null');
        if (!o || !o.t) continue;
        if (Date.now() - o.t > 6 * 3600 * 1000) { localStorage.removeItem(k); i--; continue; }
        if (!best || o.t > best.t) best = { code: k.slice(('online:' + ns + ':').length), host: !!o.host, t: o.t };
      }
    } catch (e) {}
    return best;
  }
  function forget(ns, code) { try { localStorage.removeItem('online:' + ns + ':' + code); } catch (e) {} }

  function urlCode() { return normCode(new URLSearchParams(location.search).get('r')); }
  function clearUrlCode() {
    try { const u = new URL(location.href); u.searchParams.delete('r'); history.replaceState(null, '', u.pathname + (u.search ? u.search : '') + u.hash); } catch (e) {}
  }

  // Név + új szoba / csatlakozás. opts: { ns, title, max, accent, onText, allowLate, onRoom(room), onBack() , nameKey }
  function menu(el, opts) {
    css();
    const nameKey = opts.nameKey || 'online:name';
    const code0 = opts.code || urlCode();
    el.innerHTML = `<div class="onl" style="${opts.accent ? '--onl-acc:' + opts.accent + ';' : ''}${opts.onText ? '--onl-on:' + opts.onText + ';' : ''}">
      <h2>${esc(opts.title || 'Online játék')}</h2>
      <p class="sub">Játssz a barátaiddal a saját telefonjukon. Az egyik telefon a házigazda, a többiek a kóddal lépnek be.</p>
      <div class="resume"></div>
      <label>A neved</label>
      <input class="nm" maxlength="16" autocomplete="nickname" placeholder="Név">
      <button class="b p host">Új szoba</button>
      <div class="or">vagy csatlakozz egy meglévőhöz</div>
      <div class="row"><input class="code" maxlength="5" placeholder="KÓD" autocapitalize="characters" autocomplete="off"></div>
      <button class="b join">Csatlakozás</button>
      <div class="err"></div>
      ${opts.onBack ? '<button class="b ghost back">Vissza</button>' : ''}
    </div>`;
    const $ = (s) => el.querySelector(s);
    const nm = $('.nm'), cd = $('.code'), err = $('.err');
    nm.value = localStorage.getItem(nameKey) || '';
    if (code0) cd.value = code0;
    const getName = () => {
      const n = nm.value.trim();
      if (!n) { err.textContent = 'Írd be a neved!'; nm.focus(); return null; }
      localStorage.setItem(nameKey, n);
      return n;
    };
    $('.host').onclick = () => {
      const n = getName(); if (!n) return;
      clearUrlCode();
      opts.onRoom(new Room({ ns: opts.ns, host: true, name: n, max: opts.max, allowLate: opts.allowLate }));
    };
    $('.join').onclick = () => {
      const n = getName(); if (!n) return;
      const c = normCode(cd.value);
      if (c.length !== 5) { err.textContent = 'A kód 5 karakter.'; cd.focus(); return; }
      clearUrlCode();
      opts.onRoom(new Room({ ns: opts.ns, host: false, code: c, name: n, max: opts.max }));
    };
    cd.addEventListener('input', () => { cd.value = normCode(cd.value); err.textContent = ''; });
    nm.addEventListener('input', () => { err.textContent = ''; });
    if (opts.onBack) $('.back').onclick = () => opts.onBack();
    const sv = saved(opts.ns);
    if (sv && (!code0 || code0 === sv.code)) {
      $('.resume').innerHTML = `<button class="b p rs">Vissza a szobába (${sv.code})</button><button class="b ghost fg" style="margin-top:2px;padding:8px;font-size:14px">Elfelejt</button>`;
      $('.rs').onclick = () => { const n = getName(); if (!n) return; clearUrlCode(); opts.onRoom(new Room({ ns: opts.ns, host: sv.host, code: sv.code, name: n, max: opts.max, allowLate: opts.allowLate })); };
      $('.fg').onclick = () => { forget(opts.ns, sv.code); $('.resume').innerHTML = ''; };
    }
    if (code0 && nm.value) setTimeout(() => cd.focus(), 50);
  }

  // Váró. opts: { min, max, title, accent, onStart(room) [házigazda: Indítás gomb], onLeave(), startLabel, note(room)->html }
  function lobby(el, room, opts) {
    css();
    opts = opts || {};
    const min = opts.min || 2;
    const url = room.link();
    el.innerHTML = `<div class="onl" style="${opts.accent ? '--onl-acc:' + opts.accent + ';' : ''}${opts.onText ? '--onl-on:' + opts.onText + ';' : ''}">
      <h2>${esc(opts.title || 'Szoba')}</h2>
      <p class="sub">${room.isHost ? 'Mondd meg a kódot, vagy mutasd a QR-kódot a többieknek.' : 'Bent vagy! Várjuk, hogy a házigazda elindítsa.'}</p>
      <div class="codebig">${room.code}</div>
      ${room.isHost ? `<div class="qr">${qrSvg(url)}</div><button class="b share">Link megosztása</button>` : ''}
      <ul class="plist"></ul>
      <div class="note"></div>
      ${room.isHost ? `<button class="b p start" disabled>${esc(opts.startLabel || 'Indítás')}</button>` : '<div class="wait">Várakozás a házigazdára…</div>'}
      <div class="err"></div>
      <button class="b ghost leave">Kilépés</button>
      <div class="net"></div>
    </div>`;
    const $ = (s) => el.querySelector(s);
    const render = () => {
      if (!el.isConnected) return;
      const list = room.players;
      $('.plist').innerHTML = list.map((p) => `<li class="${p.online ? '' : 'off'}"><span class="dot"></span>${esc(p.name)}${p.pid === room.me ? ' (te)' : ''}<span class="tag">${p.host ? 'házigazda' : (p.online ? '' : 'nem elérhető')}</span>${room.isHost && !p.host ? `<button class="x" data-k="${p.pid}" aria-label="Eltávolítás">×</button>` : ''}</li>`).join('') ||
        '<li class="off"><span class="dot"></span>Csatlakozás…</li>';
      if (room.isHost) {
        const n = list.length;
        const b = $('.start');
        b.disabled = n < min;
        b.textContent = n < min ? `Várakozás játékosokra (${n}/${min})` : (opts.startLabel || 'Indítás') + ` (${n} fő)`;
      }
      if (opts.note) $('.note').innerHTML = opts.note(room) || '';
    };
    const st = (on, tot) => { if (el.isConnected) $('.net').textContent = on ? `Kapcsolat: ${on}/${tot} relé` : 'Kapcsolódás…'; };
    room.on('players', render);
    room.on('status', st);
    room.on('kicked', (why) => { if (el.isConnected) $('.err').textContent = why === 'full' ? 'A szoba megtelt.' : why === 'started' ? 'A játék már elindult ebben a szobában.' : 'Nem sikerült belépni.'; });
    room.on('closed', () => { if (el.isConnected) $('.err').textContent = 'Ez a szoba már nem létezik.'; });
    st(room.online, room.net.clients.length);
    render();
    if (room.isHost) {
      $('.start').onclick = () => { if (opts.onStart) opts.onStart(room); else room.startGame({}); };
      $('.share').onclick = async () => {
        try { if (navigator.share) { await navigator.share({ title: opts.title || 'Játék', text: 'Gyere játszani! Kód: ' + room.code, url }); return; } } catch (e) { return; }
        try { await navigator.clipboard.writeText(url); $('.share').textContent = 'Link kimásolva ✓'; } catch (e) { prompt('Link:', url); }
      };
      $('.plist').addEventListener('click', (e) => { const b = e.target.closest('[data-k]'); if (b) room.removePlayer(b.getAttribute('data-k')); });
    }
    $('.leave').onclick = () => { room.leave(); if (opts.onLeave) opts.onLeave(); };
  }

  // Kis felirat a képernyő tetején (pl. „A házigazda nem elérhető…”). Üres szöveggel eltűnik.
  let bannerEl = null;
  function banner(text) {
    if (!text) { if (bannerEl) { bannerEl.remove(); bannerEl = null; } return; }
    css();
    if (!bannerEl) { bannerEl = document.createElement('div'); bannerEl.className = 'onl-banner'; document.body.appendChild(bannerEl); }
    bannerEl.textContent = text;
  }

  // Alapértelmezett figyelmeztetések bekapcsolása egy szobához (házigazda-kiesés, kapcsolat).
  function autoBanner(room) {
    const upd = () => {
      if (room._closed) { banner(''); return; }
      if (!room.online) banner('Kapcsolódás a szerverhez…');
      else if (!room.isHost && !room.hostOk && room.started) banner('A házigazda nem elérhető — várakozás…');
      else banner('');
    };
    room.on('host', upd); room.on('status', upd);
    return upd;
  }

  window.Online = { Room, menu, lobby, banner, autoBanner, urlCode, normCode, newCode, saved, forget,
    create: (o) => new Room(o) };
})();
