// Anaconda és Amőba — valós idejű kapcsolat ingyenes, nyilvános MQTT relékkel (WebSocket-en).
// Egyszerre több relére kapcsolódunk; az üzenetek ismétlődését a játék szűri ki
// (sorszám és azonosító alapján), így amelyik relé gyorsabb, az nyer.
(function () {
  const DEFAULT_BROKERS = [
    'wss://broker.emqx.io:8084/mqtt',
    'wss://broker.hivemq.com:8884/mqtt',
    'wss://test.mosquitto.org:8081/mqtt',
  ];
  const NS = 'anaconda-k3p9/v1';

  function brokers() {
    const p = new URLSearchParams(location.search).getAll('broker');
    return p.length ? p : DEFAULT_BROKERS;
  }

  class AnaNet {
    constructor(code, { onMsg, onStatus, onConnect, ns }) {
      this.base = `${ns || NS}/${code}`;
      this.onMsg = onMsg;
      this.onStatus = onStatus || (() => {});
      this.onConnect = onConnect || (() => {});
      this.clients = [];
      this.dec = new TextDecoder();
    }
    start() {
      if (typeof mqtt === 'undefined') { this.onStatus(0, 0); return; }
      for (const url of brokers()) {
        const e = { url, ok: false, client: null };
        try {
          const c = mqtt.connect(url, {
            clientId: 'ana_' + Math.random().toString(36).slice(2, 12),
            clean: true, keepalive: 20, connectTimeout: 8000, reconnectPeriod: 2000, resubscribe: true,
          });
          e.client = c;
          c.on('connect', () => {
            e.ok = true;
            c.subscribe(this.base + '/#', { qos: 0 });
            this.status();
            this.onConnect(e);
          });
          c.on('message', (topic, payload) => {
            let o;
            try { o = JSON.parse(this.dec.decode(payload)); } catch (err) { return; }
            if (!o || typeof o !== 'object') return;
            this.onMsg(topic.slice(this.base.length + 1), o);
          });
          const down = () => { if (e.ok) { e.ok = false; this.status(); } };
          c.on('close', down);
          c.on('offline', down);
          c.on('error', () => {});
        } catch (err) { /* a többi relé még működhet */ }
        this.clients.push(e);
      }
      this.status();
    }
    status() { this.onStatus(this.online(), this.clients.length); }
    online() { return this.clients.filter((c) => c.ok).length; }
    pub(sub, obj, opts) {
      const s = JSON.stringify(obj);
      for (const e of this.clients) {
        if (!e.ok) continue;
        try { e.client.publish(this.base + '/' + sub, s, { qos: (opts && opts.qos) || 0, retain: !!(opts && opts.retain) }); } catch (err) {}
      }
    }
    pubTo(e, sub, obj, opts) {
      if (!e || !e.ok) return;
      try { e.client.publish(this.base + '/' + sub, JSON.stringify(obj), { qos: (opts && opts.qos) || 0, retain: !!(opts && opts.retain) }); } catch (err) {}
    }
    stop() {
      for (const e of this.clients) { try { e.client && e.client.end(false); } catch (err) {} }
      this.clients = [];
    }
  }
  window.AnaNet = AnaNet;
})();
