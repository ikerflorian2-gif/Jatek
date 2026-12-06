# Játékok

**Oldal:** https://ikerflorian2-gif.github.io/Jatek/ — a nyitóoldalon választod ki, melyik játékkal játszol.

- **Active!** (`active/`) — Activity-szerű társasjáték telefonra: a tábla és a kártyák a weboldalon vannak,
  a rajzolás, a magyarázás és a mutogatás pedig ott, az asztalnál történik.
- **Anaconda** (`anaconda/`) — kígyós ügyességi játék egy nagy kör alakú arénában: egyél színes pöttyöket,
  nőj nagyra, és ne menj neki más kígyó testének (különben meghalsz, és a tested étellé válik).
  Játszható egyedül (gépi kígyók ellen) vagy barátokkal: az „Új játék” kódot és QR-kódot ad, a többiek a „Csatlakozás”
  gombbal lépnek be. Mindenki a saját kígyóját küldi a nyilvános MQTT reléken át, a gépi kígyókat a házigazda futtatja
  (ha kilép, valaki más automatikusan átveszi), az étel helye közös magból számolódik.
  Irányítás: bal alsó kör (húzd arra, amerre a fej menjen), jobb lent ⚡ gyorsítás.
  Számítógépen egérrel / nyilakkal és szóközzel is megy.
- **Amőba** (`amoeba/`) — sejtfaló játék egy kerek Petri-csészében: egyél pöttyöket, hízz meg, és nyeld le a nálad
  legalább 25%-kal kisebbeket. Osztódás (kettéválsz, a fele előrelő), kilövés (egy darabot lősz ki magadból), a tüskés
  gömbök a nagy amőbákat szétrobbantják, a darabok egy idő után újra összeolvadnak. Egyedül vagy kóddal barátokkal,
  ugyanazzal a hálózati megoldással, mint az Anaconda (ki kit evett meg: mindig az áldozat telefonja dönti el).
  Számítógépen: egér az irány, szóköz osztódás, W kilövés.

További játékok (mind a saját mappájában, telefonra, gép ellen; néhány két fővel egy telefonon is):

- **Ügyességi:** Csillagraj (`csillagraj/`, űrhajós lövölde rajokkal), Kígyó (`kigyo/`), Ütőpárbaj (`utoparbaj/`, retró ütős labdajáték),
  Léghoki (`leghoki/`), Darts (`darts/`, 501 / körbe), Íjpárbaj (`ijparbaj/`, körökre osztott íjászpárbaj).
- **Lövöldözős:** Nyílzápor (`nyilzapor/`, felülnézetes íjászaréna, kóddal barátokkal is), Kockalövő (`kockaloevo/`, 3D kockás aréna, three.js).
- **Stratégia:** Aranyháború (`aranyhaboru/`, bányászás és seregirányítás), Erődharc (`erodharc/`, korszakokon át fejlődő erőd).
- **Kártya:** Utolsó lap (`utolsolap/`), Snapszer (`snapszer/`), Kanászta (`kanaszta/`), Römi (`romi/`), Omaha póker (`omaha/`, Hold'em is).

Új játék hozzáadása: saját mappa `index.html`-lel és `tile.svg`-vel, majd egy sor a nyitóoldal `GAMES` listájába.

# Active!

## Hogyan működik

- **Új játék** — csapatok (2–6), pálya hossza (6 × 5 vagy 6 × 10 mező), idő körönként. Kapsz egy 5 karakteres kódot és QR-kódot.
- **Csatlakozás és csapatválasztás** — mindenki a saját telefonjával lép be a kóddal, beírja a nevét és csapatot választ.
  A csapatok létszáma között legfeljebb 1 fő lehet a különbség (pl. 2-2-2, 3-2-2-2, 1-1-2-1): mindig csak a legkisebb csapat(ok)ba lehet belépni.
  Akinek nincs telefonja, azt a házigazda „Új játékos”-ként felveheti — neki a házigazda telefonja mutatja a kártyát.
- **Ki jön?** — a csapatok felváltva jönnek, a csapaton belül minden körben a következő játékos (belépési sorrendben, körbe).
  A játék kiírja, kinek kell teljesíteni, és csak az ő telefonján jelenik meg a kártyahúzás.
- **Pálya** — 12 oszlop × 5 sor kis kocka (Rövid pályán 6 × 5), kígyózva: a bal felső sarokból 5 kocka lefelé,
  a következő oszlopban fel, majd megint le, és így tovább jobbra. 2-2 oszlop (10 kocka) egy szakasz:
  kék Rajz (ceruza), piros Mutogatás (kéz), zöld Beszéd (száj), Rajz, Mutogatás, Beszéd.
  Bal felül a START, a kígyó végén (jobb felül) a FINISH, két összevont kockában. A bábuk fekete körök a csapat színével körbe.
  A bábu szakasza dönti el, a kártya melyik sorát kell teljesíteni. A 3–5 pontos feladatoknál időn belül a soron lévő csapat tippel (Sikerült → automatikusan ők lépnek), lejárat után bárki tippelhet; a 6 pontos feladat nyílt kör: nincs idő, bárki tippelhet. Aki elsőként beér a FINISH-be, nyer.
- **Kártyák** — 6 sor, ugyanebben a sorrendben: Rajz · Mutogatás · Beszéd · Rajz · Mutogatás · Beszéd. Minden szó 3–6 pontot ér a nehézsége szerint; a kártyák véletlenszerűen állnak össze 1500 szóból (kategóriánként 500).
- **Idő** — ha lejár, hajókürt szól (a soron lévő játékos és a házigazda telefonján).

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
