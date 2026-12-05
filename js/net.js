// Valós idejű szinkron ingyenes, nyilvános MQTT relékkel (WebSocket-en).
// Nincs saját szerver: a játékállapot "retained" üzenetként a reléken marad,
// így bárki, aki csatlakozik a kóddal, azonnal megkapja a legfrissebb állást.
// Egyszerre több relére is kapcsolódunk — ha az egyik nem elérhető, a többi viszi.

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
  constructor(code, { onState, onStatus, getLocal }) {
    this.code = code;
    this.topic = `${NS}/${code}/state`;
    this.onState = onState;
    this.onStatus = onStatus || (() => {});
    this.getLocal = getLocal;
    this.clients = [];
    this.closed = false;
  }

  start() {
    if (typeof mqtt === 'undefined') {
      this.onStatus({ online: 0, total: 0 });
      return;
    }
    for (const url of brokers()) {
      const entry = { url, seen: null, ok: false, client: null, timer: null };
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
          client.subscribe(this.topic, { qos: 1 });
          this.status();
          // Ha ez a relé nem ismeri a legfrissebb állapotot, feltöltjük rá.
          clearTimeout(entry.timer);
          entry.timer = setTimeout(() => {
            const local = this.getLocal();
            if (local && newer(local, entry.seen)) this.sendTo(entry, local);
          }, 2500);
        });
        client.on('message', (topic, payload) => {
          if (topic !== this.topic) return;
          let s;
          try { s = JSON.parse(new TextDecoder().decode(payload)); } catch { return; }
          if (!s || typeof s.v !== 'number') return;
          if (newer(s, entry.seen)) entry.seen = s;
          this.onState(s);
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

  get online() {
    return this.clients.some((c) => c.ok);
  }

  sendTo(entry, state) {
    if (!entry.client || !entry.ok) return;
    entry.client.publish(this.topic, JSON.stringify(state), { qos: 1, retain: true });
    if (newer(state, entry.seen)) entry.seen = state;
  }

  publish(state) {
    for (const e of this.clients) this.sendTo(e, state);
  }

  stop() {
    this.closed = true;
    for (const e of this.clients) {
      clearTimeout(e.timer);
      try { e.client && e.client.end(true); } catch {}
    }
    this.clients = [];
  }
}
