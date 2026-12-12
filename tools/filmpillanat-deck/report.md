# Filmpillanat pakli – jelentés

Generálta: `resolve.py` + `frames.py` a `films.csv` alapján. Jelöltlista: 327 film; a pakliban **237** film (**57 magyar**, 180 külföldi, a magyar arány 24%).

Minden `yt` azonosítót oEmbeddel ellenőriztünk (HTTP 200 = beágyazható).

## Évtizedek szerint

| Évtized | Magyar | Külföldi | Összesen |
|---|---:|---:|---:|
| 1930-as évek | 1 | 0 | 1 |
| 1960-as évek | 3 | 15 | 18 |
| 1970-as évek | 6 | 14 | 20 |
| 1980-as évek | 7 | 26 | 33 |
| 1990-as évek | 4 | 44 | 48 |
| 2000-as évek | 12 | 35 | 47 |
| 2010-as évek | 20 | 32 | 52 |
| 2020-as évek | 4 | 14 | 18 |
| **Összesen** | **57** | **180** | **237** |

## Forrás-szintek

- **A** – hivatalos stúdió / forgalmazó / archívum csatornája (pl. Movieclips/Rotten Tomatoes Classic Trailers, Warner Bros., Paramount, Disney, Netflix, Nemzeti Filmintézet, InterCom, Vertigo Média, Fórum Hungary, Mozinet)
- **B** – ellenőrzött (verified) vagy ismert előzetes-gyűjtő csatorna, hivatalos előzetes hiányában
- **C** – egyéb feltöltés; csak az eredeti előzetes (helyes év, nem fan-edit) esetén, hivatalos hiányában
- **manual** – kézzel választott és ellenőrzött azonosító (indoklás a `films.csv` note oszlopában)

- A: 224
- B: 2
- C: 1
- manual: 10

### Nem hivatalos csatornás (B/C) tételek

- Volt egyszer egy Vadnyugat (1968) – `c8CJ6L0I6W8` – HD Retro Trailers: „Once Upon a Time in the West (1968) ORIGINAL TRAILER [FHD]”
- Ace Ventura – Állati nyomozó (1994) – `qjBb1CKLpzE` – FT Depot: „Ace Ventura Pet Detective (1994) Original Theatrical Trailer [4K] [FTD-0508]”
- Kincsem (2017) – `0cWOFc3MuAU` – IGN Hungary: „Kincsem - előzetes #2”

### Kézi választások

- Lúdas Matyi (1977) – `myH_Q3g4OxU` – Nemzeti Filmintézet: „Lúdas Matyi (Dargay Attila, 1977, részlet)” – az NFI „Új előzetes” nem jelöli, melyik Lúdas Matyi; kézzel: NFI-részlet (Dargay Attila, 1977)
- Akit Bulldózernek hívtak (1978) – `I_ZzYawvoa8` – TOBIS: „SIE NANNTEN IHN MÜCKE Offizieller Deutscher Trailer (1978) Bud Spencer | Jetzt auf DVD & Blu-Ray!” – TOBIS (német forgalmazó) hivatalos német előzetese; hivatalos angol nincs
- Halloween – A rémület éjszakája (1978) – `oVgtguYmNBg` – Rotten Tomatoes Classic Trailers: „Halloween (1978) Trailer #1 | Movieclips Classic Trailers” – a Universal "Halloween" előzetese a 2018-as filmé; kézzel: Movieclips Classic Trailers 1978-as előzetese
- Aladdin (1992) – `eTjHiQKJUDY` – Rotten Tomatoes Classic Trailers: „Aladdin (1992) Trailer #1 | Movieclips Classic Trailers” – kézzel: Movieclips Classic Trailers (a "Disney Adventures" nem hivatalos csatorna)
- Az oroszlánkirály (1994) – `eHcZlPpNt0Q` – Rotten Tomatoes Classic Trailers: „The Lion King (1994) Trailer #1 | Movieclips Classic Trailers” – a Disney-csatorna "The Lion King" előzetese a 2019-es remake-é; kézzel: Movieclips Classic Trailers 1994-es előzetese
- Zimmer Feri (1998) – `pifa-9xxkW0` – MEGA FILM Kft: „Zimmer Feri - a kávéfőzés rejtelmei [magyar film][HD][földet rá]” – MEGA FILM Kft. (gyártó) részlete
- Valami Amerika (2002) – `Y39C330r5io` – RTL Műsorok: „Valami amerika | RTL+” – hivatalos előzetes csak rajongói feltöltésben (Nontikó) vagy VHS-rögzítésben (CRT Magyarország) van; kézzel: az RTL hivatalos csatornájának 30 mp-es RTL+ filmajánlója (filmrészletek)
- Kaméleon (2008) – `xom7Y0gjfes` – Krisztina Goda: „Chameleon - trailer” – a rendező, Goda Krisztina csatornája ("Chameleon - trailer")
- Valami Amerika 2. (2008) – `Hj5ioLjEofE` – SKYFILM2008: „Valami Amerika 2 Trailer” – SKYFILM2008 = Herendi Gábor gyártócége (Skyfilm)
- Az ember tragédiája (2011) – `5B0HqbHfcBg` – Mozinet: „Jankovics Marcell Az ember tragédiája (2011) mozielőzetes” – Mozinet (forgalmazó) mozielőzetese

### Előzetes helyett hivatalos archív részlet (magyar filmek)

- Az aranyember (1962) – `ucVV81uWkHE` – Nemzeti Filmintézet: „Az aranyember (Gertler Viktor, 1962, részlet)”
- Az ötödik pecsét (1976) – `6Nhn6qo-_rU` – Nemzeti Filmintézet: „Az ötödik pecsét (Fábri Zoltán, 1976, részlet)”
- Csapd le csacsi! (1991) – `La39XTn_P-k` – Nemzeti Filmintézet: „Csapd le csacsi! (r: Tímár Péter, 1991, részlet)”
- Hukkle (2002) – `bl1-o9Z03wg` – Nemzeti Filmintézet: „Hukkle (Pálfi György, 2002, részlet)”
- Sorstalanság (2005) – `GItJOk1C7ik` – Nemzeti Filmintézet: „Sorstalanság (Koltai Lajos, 2005, részlet)”

## Kiesett filmek (26)

A felkérésben említett, de fel sem vett címek: **Mátyás király** és **Ahogy te akarod** – ilyen címmel ismert, moziban bemutatott magyar játékfilm (előzetessel) nem található, ezért nem kerültek a listára.

- A kőszívű ember fiai (1965, magyar) – kevés jó képkocka (3 jó / 6 letöltött, 2 videó)
- A koppányi aga testamentuma (1967, magyar) – csak színházi előadások előzetesei és rajongói részletek; NFI-anyag nincs
- A Pál utcai fiúk (1969, magyar) – kevés jó képkocka (3 jó / 3 letöltött, 1 videó)
- A kenguru (1975, magyar) – kevés jó képkocka (2 jó / 3 letöltött, 1 videó)
- Indul a bakterház (1980, magyar) – kevés jó képkocka (2 jó / 3 letöltött, 1 videó)
- Kojak Budapesten (1980, magyar) – csak nem hivatalos feltöltés (The Duke Mitchell Film Club); NFI/MTVA-anyag nincs
- A Pogány Madonna (1981, magyar) – kevés jó képkocka (4 jó / 9 letöltött, 3 videó)
- Csak semmi pánik (1982, magyar) – csak nem hivatalos feltöltés (FPortal) és rajongói jelenetek; NFI/MTVA-anyag nincs
- Te rongyos élet (1984, magyar) – kevés jó képkocka (2 jó / 3 letöltött, 1 videó)
- Az elvarázsolt dollár (1985, magyar) – csak rajongói jelenetfeltöltések (Magyar Humor stb.), előzetes és hivatalos részlet nincs
- Ámbár tanár úr (1998, magyar) – kevés jó képkocka (1 jó / 3 letöltött, 1 videó)
- Magyar vándor (2004, magyar) – csak rajongói feltöltések (Andor, mvandors); a Skyfilm csatornáján nincs előzetes
- Nyócker! (2004, magyar) – kevés jó képkocka (4 jó / 6 letöltött, 2 videó)
- Állítsátok meg Terézanyut! (2004, magyar) – kevés jó képkocka (3 jó / 6 letöltött, 2 videó)
- Üvegtigris 2. (2006, magyar) – kevés jó képkocka (3 jó / 3 letöltött, 1 videó)
- Szabadság, szerelem (2006, magyar) – kevés jó képkocka (2 jó / 6 letöltött, 2 videó)
- Rokonok (2006, magyar) – csak színházi előadások előzetesei (Szabó István 2006-os filmjéhez nincs hivatalos előzetes)
- Konyec – Az utolsó csekk a pohárban (2007, magyar) – csak rajongói jelenetfeltöltések, előzetes nincs
- Csak a szél (2012, magyar) – kevés jó képkocka (4 jó / 9 letöltött, 3 videó)
- Coming Out (2013, magyar) – kevés jó képkocka (2 jó / 3 letöltött, 1 videó)
- Testről és lélekről (2017, magyar) – kevés jó képkocka (4 jó / 15 letöltött, 5 videó)
- Akik maradtak (2019, magyar) – kevés jó képkocka (3 jó / 9 letöltött, 3 videó)
- Elk*rtuk (2021, magyar) – kevés jó képkocka (3 jó / 3 letöltött, 1 videó)
- A feleségem története (2021, magyar) – kevés jó képkocka (2 jó / 3 letöltött, 1 videó)
- Semmelweis (2023, magyar) – kevés jó képkocka (2 jó / 12 letöltött, 4 videó)
- A Grand Budapest Hotel (2014) – kevés jó képkocka (4 jó / 15 letöltött, 5 videó)

## Tartalék (64)

Működő, ellenőrzött tételek, amelyek a pakliméret és a magyar arány miatt most kimaradtak (`films.csv` x oszlop = reserve; törölve bekerülnek).

- Madarak (1963) – `lCxR7dlavwg`
- Doktor Zsivágó (1965) – `CGGr21PilKY`
- Diploma előtt (1967) – `6KnSucVko1s`
- 2001: Űrodüsszeia (1968) – `UgGCScAV7qU`
- Butch Cassidy és a Sundance kölyök (1969) – `YdJW2UxvSFQ`
- Love Story (1970) – `eprwTDVTEb8`
- Az Arisztokaták (1970) – `vzo5dEtC98I`
- Mechanikus narancs (1971) – `T54uZPI4Z8A`
- Piszkos Harry (1971) – `0wN-KnYUaOc`
- Az ördögűző (1973) – `PjD42P7BAaA`
- A nagy balhé (1973) – `_nAIb_J9T5M`
- A Keresztapa II. (1974) – `tF_v4ZZkQWE`
- Gyalog galopp (1975) – `z-RVzax5tqY`
- The Rocky Horror Picture Show (1975) – `4plqh6obZW4`
- Taxisofőr (1976) – `T5IligQP7Fo`
- Ómen (1976) – `sS-sXcx30O4`
- Szombat esti láz (1977) – `RZTP586-Y9E`
- Harmadik típusú találkozások (1977) – `dSpQ3G08k48`
- Apokalipszis most (1979) – `FTjG-Aux_yQ`
- Airplane! – Röptében röhögni (1980) – `07pPmCfKi3U`
- A dolog (1982) – `brPRW-_OcdE`
- A Jedi visszatér (1983) – `p4vIFhk621Q`
- Volt egyszer egy Amerika (1984) – `LcpCRyNo8T8`
- Rémálom az Elm utcában (1984) – `dCVh4lBfW-c`
- Nulladik óra (1985) – `BSXBvor47Zs`
- Hegylakó (1986) – `mbkF2CBaWgI`
- Krokodil Dundee (1986) – `qvA5VyAShXw`
- Esőember (1988) – `mlNwXuHUA8I`
- Vissza a jövőbe II. (1989) – `MdENmefJRpw`
- Holt költők társasága (1989) – `ye4KFyWu2do`
- Harry és Sally (1989) – `k7utaa1Ify4`
- Thelma és Louise (1991) – `9VUdc-8WDyo`
- Elemi ösztön (1992) – `4f96x3UpoaQ`
- Szemtől szemben (1995) – `14oNcFxiVaQ`
- Trainspotting (1996) – `8LuxOYIpu-I`
- Sikoly (1996) – `tV4PTwciTuQ`
- Fargo (1996) – `ju75Sd4yAZw`
- A nagy Lebowski (1998) – `GiwMMziJdqg`
- A Ravasz, az Agy és két füstölgő puskacső (1998) – `HY7mRdQuUSw`
- Bridget Jones naplója (2001) – `xjlKnDWZYzc`
- A Gyűrűk Ura: A király visszatér (2003) – `r5X-hFf6Bwo`
- Szerelmünk lapjai (2004) – `BjJcYdEOI0k`
- Az ördög Pradát visel (2006) – `6ZOZwUQKu3E`
- 300 (2007) – `UrIbxk7idYA`
- Gettómilliomos (2008) – `vI-lAIY2Iok`
- Toy Story 3. (2010) – `2BlMNH1QTeE`
- Harry Potter és a Halál ereklyéi 2. rész (2011) – `ll1H-9Qm1UM`
- Gru 2. (2013) – `AuzyODgWRp4`
- Gravitáció (2013) – `k0ijEEivCbg`
- Whiplash (2014) – `7d_jQycdQGo`
- Tűnj el! (2017) – `DzfpyUB60YY`
- Dunkirk (2017) – `T7O7BtBnsG4`
- Bosszúállók: Végtelen háború (2018) – `6ZfuNTqbHE8`
- Csillag születik (2018) – `nSbzyEJ8X9E`
- Jégvarázs 2. (2019) – `TAVPOhE9pHQ`
- Tenet (2020) – `LdOM0x0XDMo`
- Minden, mindenhol, mindenkor (2022) – `wxN1T1uxQ2g`
- Agymanók 2. (2024) – `LEjhY15eCx0`
- Vaiana 2. (2024) – `hDZ7y8RP5HE`
- Minecraft – A film (2025) – `wJO_vIDZn-I`
- Superman (2025) – `Ox8ZLF6cGM0`
- Jurassic World: Újjászületés (2025) – `jan5CFWs9ic`
- F1 – A film (2025) – `CT2_P2DZBR0`
- Mission: Impossible – A végső leszámolás (2025) – `N6WcenYCgkk`

## Képkockák (frames.py)

A játék videó helyett 5–6 állóképet mutat. Forrás: a YouTube automatikus kockái (a videó kb. 25/50/75%-ánál), `https://i.ytimg.com/vi/<ID>/{maxres,sd,hq}{1,2,3}.jpg`; az egyedi bélyegképet nem használjuk. A fő előzetes mellé filmenként 1–4 (többnyire 1–2) további videó (második / nemzetközi / évfordulós előzetes, teaser, hivatalos jelenet/részlet) került, oEmbed-ellenőrzéssel; a választás szabályai a frames.py fejlécében.

- vizsgált film: 320, letöltött kocka: 2760
- a pakliban: **237** film, **57 magyar** (24%)
- videók száma filmenként (pakli): 2: 78, 3: 108, 4: 47, 5: 4
- tárolt kockák filmenként: 5: 21, 6: 216
- felbontás: maxres: 1247, sd: 114, hq: 40

### Szűrés

- fekete sávok levágása után: átlagos fényesség < 22, szórás < 14 vagy > 80% közel fekete pixel → *sötét/lapos*
- fényesség-szórás > 105 (szinte csak fekete és fehér pixel) → *kártya* (felirat-/logókártya)
- RapidOCR szövegfelismerés (a Movieclips/Fandango stb. vízjelek nem számítanak): a film címének szava (1 betű OCR-tűréssel) → *cím a képen*; bármilyen olvasható szöveg (≥ 3 betű 0,7 vagy ≥ 4 betű 0,55 megbízhatósággal: név, szlogen, stúdiólogó, feliratozás, végkártya) → *felirat*
- dHash Hamming-távolság ≤ 12 vagy a 12×12-es kicsinyítések korrelációja ≥ 0.78 egy már megtartott kockával → *duplikátum*
- gyűjtőcsatornás (pl. JoBlo) jelenetklip 3. kockája → *végkártya*; szemrevételezéssel kizárt kockák (`frames_exclude.txt`) → *kézi kizárás*
- sorrend: a kevésbé árulkodó (sötétebb, kontrasztszegényebb, színtelenebb) kockák elöl

Elvetett kockák okai: duplikátum: 270, felirat: 269, sötét/lapos: 79, cím a képen: 72, fekete: 27, gyűjtőcsatornás klip vége: 23, kézi kizárás: 16, kártya: 6

### Kevés jó kocka miatt kiesett filmek (19)

- A kőszívű ember fiai (1965, magyar) – kevés jó képkocka (3 jó / 6 letöltött, 2 videó)
- A Pál utcai fiúk (1969, magyar) – kevés jó képkocka (3 jó / 3 letöltött, 1 videó)
- A kenguru (1975, magyar) – kevés jó képkocka (2 jó / 3 letöltött, 1 videó)
- Indul a bakterház (1980, magyar) – kevés jó képkocka (2 jó / 3 letöltött, 1 videó)
- A Pogány Madonna (1981, magyar) – kevés jó képkocka (4 jó / 9 letöltött, 3 videó)
- Te rongyos élet (1984, magyar) – kevés jó képkocka (2 jó / 3 letöltött, 1 videó)
- Ámbár tanár úr (1998, magyar) – kevés jó képkocka (1 jó / 3 letöltött, 1 videó)
- Nyócker! (2004, magyar) – kevés jó képkocka (4 jó / 6 letöltött, 2 videó)
- Állítsátok meg Terézanyut! (2004, magyar) – kevés jó képkocka (3 jó / 6 letöltött, 2 videó)
- Üvegtigris 2. (2006, magyar) – kevés jó képkocka (3 jó / 3 letöltött, 1 videó)
- Szabadság, szerelem (2006, magyar) – kevés jó képkocka (2 jó / 6 letöltött, 2 videó)
- Csak a szél (2012, magyar) – kevés jó képkocka (4 jó / 9 letöltött, 3 videó)
- Coming Out (2013, magyar) – kevés jó képkocka (2 jó / 3 letöltött, 1 videó)
- Testről és lélekről (2017, magyar) – kevés jó képkocka (4 jó / 15 letöltött, 5 videó)
- Akik maradtak (2019, magyar) – kevés jó képkocka (3 jó / 9 letöltött, 3 videó)
- Elk*rtuk (2021, magyar) – kevés jó képkocka (3 jó / 3 letöltött, 1 videó)
- A feleségem története (2021, magyar) – kevés jó képkocka (2 jó / 3 letöltött, 1 videó)
- Semmelweis (2023, magyar) – kevés jó képkocka (2 jó / 12 letöltött, 4 videó)
- A Grand Budapest Hotel (2014) – kevés jó képkocka (4 jó / 15 letöltött, 5 videó)

### Tartalékból a pakliba (12)

- Arábiai Lawrence (1962)
- Szindbád (1971, magyar)
- Hukkle (2002, magyar)
- Sorstalanság (2005, magyar)
- Taxidermia (2006, magyar)
- Kaméleon (2008, magyar)
- Megdönteni Hajnal Tímeát (2014, magyar)
- Jupiter holdja (2017, magyar)
- Kojot (2017, magyar)
- Rossz versek (2018, magyar)
- Ruben Brandt, a gyűjtő (2018, magyar)
- Napszállta (2018, magyar)
