# Think it · Play it

Activity-szerű társasjáték telefonra: a tábla és a kártyák a weboldalon vannak,
a rajzolás, a magyarázás és a mutogatás pedig ott, az asztalnál történik.

**Játék:** https://ikerflorian2-gif.github.io/Jatek/

## Hogyan működik

- **Új játék** — csapatok (2–6), tábla hossza, idő körönként. Kapsz egy 5 karakteres kódot és egy QR-kódot.
- **Csatlakozás** — a többi telefon a kóddal (vagy a QR-kóddal) lép be, és mindenki ugyanazt a táblát látja élőben.
  Egy telefonnal is lehet játszani, körbeadva.
- **Kártyák** — minden kártyán 6 feladat, mindig ebben a sorrendben:
  1. Rajz · 2. Beszéd · 3. Mutogatás · 4. Beszéd · 5. Mutogatás · 6. Rajz.
  Minden szó 3–6 pontot ér a nehézségétől függően; a kártyák véletlenszerűen állnak össze kb. 500 szóból.
- **Tábla** — a mezők ugyanebben a 6-os ritmusban ismétlődnek; a bábu mezője dönti el, melyik sort kell eljátszani.
  ★ mezőn mindenki játszik. Aki elsőként beér a CÉL-ba, nyer.
- A kártyát csak az a telefon mutatja, amelyik húzta. Időzítő indítása után nyomva tartással lehet belenézni.

## Technika

- Sima statikus oldal (HTML/CSS/JS, build nélkül) — GitHub Pages-en fut ingyen.
- A telefonok közti szinkron ingyenes, nyilvános MQTT reléken megy WebSocketen keresztül
  (`broker.emqx.io`, `broker.hivemq.com`, `test.mosquitto.org` — egyszerre mindhárommal, ha egyik kiesik, a többi viszi).
  Saját szerver nem kell. A játékállás minden telefonon el is mentődik, így frissítés után is folytatható.
- Szólista: `js/words.js` — szabadon bővíthető (vesszővel elválasztva, nehézség szerint 3–6).

## Közzététel (egyszeri beállítás)

Settings → Pages → *Build and deployment* → Source: **Deploy from a branch**, Branch: **main**, mappa: **/ (root)** → Save.
(Ingyenes GitHub fióknál a Pages csak nyilvános repóval működik: Settings → General → Danger Zone → Change visibility → Public.)

## Helyi futtatás

```
python3 -m http.server 8000
```
majd http://localhost:8000
