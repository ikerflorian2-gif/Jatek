// Titkosítás a játékosonkénti (rejtett) adatokhoz online módban.
// A közös relén mindenki minden üzenetet megkap (a téma-előfizetés a szoba egészére szól),
// ezért a kézben lévő lapokat a házigazda játékosonként AES-GCM-mel titkosítja.
// A kulcs ECDH-val (P-256) jön létre: csak a nyilvános kulcsok mennek át a relén.
'use strict';
(function (root) {
  const subtle = root.crypto && root.crypto.subtle;
  const ok = !!subtle && (root.isSecureContext !== false);
  const b64 = (buf) => { const a = new Uint8Array(buf); let s = ''; for (let i = 0; i < a.length; i++) s += String.fromCharCode(a[i]); return btoa(s); };
  const unb64 = (s) => { const b = atob(s); const a = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) a[i] = b.charCodeAt(i); return a; };
  const enc = new TextEncoder(), dec = new TextDecoder();

  // storeKey: ha meg van adva, a kulcspár megmarad (pl. oldal-újratöltés után is ugyanaz)
  async function keyPair(storeKey) {
    if (storeKey) {
      try {
        const sv = JSON.parse(localStorage.getItem(storeKey) || 'null');
        if (sv && sv.jwk && sv.pub) {
          const priv = await subtle.importKey('jwk', sv.jwk, { name: 'ECDH', namedCurve: 'P-256' }, false, ['deriveKey']);
          return { priv, pub: sv.pub };
        }
      } catch (e) { /* új kulcs */ }
    }
    const kp = await subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveKey']);
    const raw = await subtle.exportKey('raw', kp.publicKey);
    const pub = b64(raw);
    if (storeKey) {
      try { localStorage.setItem(storeKey, JSON.stringify({ jwk: await subtle.exportKey('jwk', kp.privateKey), pub, t: Date.now() })); } catch (e) { /* */ }
    }
    return { priv: kp.privateKey, pub };
  }
  // régi (1 napnál idősebb) mentett kulcsok törlése
  function cleanup(prefix) {
    try {
      for (let i = localStorage.length - 1; i >= 0; i--) {
        const k = localStorage.key(i);
        if (!k || k.indexOf(prefix) !== 0) continue;
        const o = JSON.parse(localStorage.getItem(k) || 'null');
        if (!o || !o.t || Date.now() - o.t > 86400000) localStorage.removeItem(k);
      }
    } catch (e) { /* */ }
  }
  async function derive(priv, otherPub) {
    const pk = await subtle.importKey('raw', unb64(otherPub), { name: 'ECDH', namedCurve: 'P-256' }, false, []);
    return subtle.deriveKey({ name: 'ECDH', public: pk }, priv, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
  }
  async function seal(key, obj) {
    const iv = root.crypto.getRandomValues(new Uint8Array(12));
    const ct = await subtle.encrypt({ name: 'AES-GCM', iv }, key, enc.encode(JSON.stringify(obj)));
    return { e: b64(ct), iv: b64(iv) };
  }
  async function open(key, msg) {
    const pt = await subtle.decrypt({ name: 'AES-GCM', iv: unb64(msg.iv) }, key, unb64(msg.e));
    return JSON.parse(dec.decode(pt));
  }
  root.Seal = { ok, keyPair, derive, seal, open, cleanup };
})(typeof window !== 'undefined' ? window : globalThis);
