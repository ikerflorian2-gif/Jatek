// Valós idejű szinkron ingyenes, nyilvános MQTT relékkel (WebSocket-en).
// Nincs saját szerver: a játékállapot és a játékosok "retained" üzenetként a reléken
// maradnak, így aki a kóddal csatlakozik, azonnal megkapja a legfrissebb állást.
// Egyszerre több relére kapcsolódunk — ha az egyik nem elérhető, a többi viszi.
//
// Témák:
//   <NS>/<KÓD>/state      — a közös játékállapot (verziózott, a frissebb nyer)
//   <NS>/<KÓD>/p/<id>     — egy-egy játékos adatlapja (név, csapat) — mindenki a sajátját írja,
//                           így egyszerre csatlakozók sem írják felül egymást

const DEFAULT_BROKERS = [
  'wss://broker.emqx.io:8084/mqtt',
  'wss://broker.hivemq.com:8884/mqtt',
  'wss://test.mosquitto.org:8081/mqtt',
];

const NS = 'thinkitplayit-q7x2/v1';

function brokers() {
  const p = new URLSearchParams(location.search).getAll('broker');
  return p.length ? p : DEFAULT_BROKERS;
}

export function newer(a, b) {
  // igaz, ha "a" frissebb, mint "b"
  if (!b) return true;
  if (!a) return false;
  if (a.v !== b.v) return a.v > b.v;
  if (a.ts !== b.ts) return a.ts > b.ts;
  return String(a.by) > String(b.by);
}

export class Net {
  constructor(code, { onState, onPlayer, onStatus, getLocal, getPlayers }) {
    this.code = code;
    this.base = `${NS}/${code}`;
    this.onState = onState;
    this.onPlayer = onPlayer;
    this.onStatus = onStatus || (() => {});
    this.getLocal = getLocal;
    this.getPlayers = getPlayers;
    this.clients = [];
  }

  start() {
    if (typeof mqtt === 'undefined') {
      this.onStatus({ online: 0, total: 0 });
      return;
    }
    for (const url of brokers()) {
      const entry = { url, seen: null, seenP: {}, ok: false, client: null, timer: null };
      try {
        const client = mqtt.connect(url, {
          clientId: 'tipi_' + Math.random().toString(36).slice(2, 12),
          clean: true,
          keepalive: 30,
          connectTimeout: 8000,
          reconnectPeriod: 2500,
          resubscribe: true,
        });
        entry.client = client;
        client.on('connect', () => {
          entry.ok = true;
          entry.seen = null;
          entry.seenP = {};
          client.subscribe(this.base + '/#', { qos: 1 });
          this.status();
          // Ha ez a relé nem ismeri a legfrissebb adatokat, feltöltjük rá.
          clearTimeout(entry.timer);
          entry.timer = setTimeout(() => {
            const local = this.getLocal();
            if (local && newer(local, entry.seen)) this.sendTo(entry, local);
            for (const p of Object.values(this.getPlayers() || {})) {
              if (!entry.seenP[p.id] || entry.seenP[p.id] < p.ts) this.sendPlayerTo(entry, p);
            }
          }, 2500);
        });
        client.on('message', (topic, payload) => {
          let s;
          try { s = JSON.parse(new TextDecoder().decode(payload)); } catch { return; }
          if (!s) return;
          if (topic === this.base + '/state') {
            if (typeof s.v !== 'number') return;
            if (newer(s, entry.seen)) entry.seen = s;
            this.onState(s);
          } else if (topic.startsWith(this.base + '/p/')) {
            if (!s.id || typeof s.ts !== 'number') return;
            if (!entry.seenP[s.id] || entry.seenP[s.id] < s.ts) entry.seenP[s.id] = s.ts;
            this.onPlayer(s);
          }
        });
        const down = () => { if (entry.ok) { entry.ok = false; this.status(); } };
        client.on('close', down);
        client.on('offline', down);
        client.on('error', () => {});
      } catch (e) {
        // érvénytelen URL vagy blokkolt kapcsolat — a többi relé még működhet
      }
      this.clients.push(entry);
    }
    this.status();
  }

  status() {
    this.onStatus({ online: this.clients.filter((c) => c.ok).length, total: this.clients.length });
  }

  sendTo(entry, state) {
    if (!entry.client || !entry.ok) return;
    entry.client.publish(this.base + '/state', JSON.stringify(state), { qos: 1, retain: true });
    if (newer(state, entry.seen)) entry.seen = state;
  }

  sendPlayerTo(entry, p) {
    if (!entry.client || !entry.ok) return;
    entry.client.publish(`${this.base}/p/${p.id}`, JSON.stringify(p), { qos: 1, retain: true });
    if (!entry.seenP[p.id] || entry.seenP[p.id] < p.ts) entry.seenP[p.id] = p.ts;
  }

  publish(state) {
    for (const e of this.clients) this.sendTo(e, state);
  }

  publishPlayer(p) {
    for (const e of this.clients) this.sendPlayerTo(e, p);
  }

  stop() {
    for (const e of this.clients) {
      clearTimeout(e.timer);
      try { e.client && e.client.end(true); } catch {}
    }
    this.clients = [];
  }
}
