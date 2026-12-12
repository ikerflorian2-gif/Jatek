# Filmpillanat pakli – jelentés

Generálta: `resolve.py` a `films.csv` alapján. Jelöltlista: 327 film; a pakliban **240** film (**60 magyar**, 180 külföldi, a magyar arány 25%).

Minden `yt` azonosítót oEmbeddel ellenőriztünk (HTTP 200 = beágyazható).

## Évtizedek szerint

| Évtized | Magyar | Külföldi | Összesen |
|---|---:|---:|---:|
| 1930-as évek | 1 | 0 | 1 |
| 1960-as évek | 5 | 14 | 19 |
| 1970-as évek | 5 | 14 | 19 |
| 1980-as évek | 10 | 26 | 36 |
| 1990-as évek | 5 | 44 | 49 |
| 2000-as évek | 12 | 35 | 47 |
| 2010-as évek | 15 | 33 | 48 |
| 2020-as évek | 7 | 14 | 21 |
| **Összesen** | **60** | **180** | **240** |

## Forrás-szintek

- **A** – hivatalos stúdió / forgalmazó / archívum csatornája (pl. Movieclips/Rotten Tomatoes Classic Trailers, Warner Bros., Paramount, Disney, Netflix, Nemzeti Filmintézet, InterCom, Vertigo Média, Fórum Hungary, Mozinet)
- **B** – ellenőrzött (verified) vagy ismert előzetes-gyűjtő csatorna, hivatalos előzetes hiányában
- **C** – egyéb feltöltés; csak az eredeti előzetes (helyes év, nem fan-edit) esetén, hivatalos hiányában
- **manual** – kézzel választott és ellenőrzött azonosító (indoklás a `films.csv` note oszlopában)

- A: 225
- B: 2
- C: 1
- manual: 12

### Nem hivatalos csatornás (B/C) tételek

- Volt egyszer egy Vadnyugat (1968) – `c8CJ6L0I6W8` – HD Retro Trailers: „Once Upon a Time in the West (1968) ORIGINAL TRAILER [FHD]”
- Ace Ventura – Állati nyomozó (1994) – `qjBb1CKLpzE` – FT Depot: „Ace Ventura Pet Detective (1994) Original Theatrical Trailer [4K] [FTD-0508]”
- Kincsem (2017) – `0cWOFc3MuAU` – IGN Hungary: „Kincsem - előzetes #2”

### Kézi választások

- A Pál utcai fiúk (1969) – `0IYuTaDJYEY` – Nemzeti Filmintézet: „A Pál utcai fiúk (Fábri Zoltán, 1968, részlet)” – NFI részlet; az NFI a forgatás évét (1968) írja, a bemutató 1969
- Lúdas Matyi (1977) – `myH_Q3g4OxU` – Nemzeti Filmintézet: „Lúdas Matyi (Dargay Attila, 1977, részlet)” – az NFI „Új előzetes” nem jelöli, melyik Lúdas Matyi; kézzel: NFI-részlet (Dargay Attila, 1977)
- Akit Bulldózernek hívtak (1978) – `I_ZzYawvoa8` – TOBIS: „SIE NANNTEN IHN MÜCKE Offizieller Deutscher Trailer (1978) Bud Spencer | Jetzt auf DVD & Blu-Ray!” – TOBIS (német forgalmazó) hivatalos német előzetese; hivatalos angol nincs
- Halloween – A rémület éjszakája (1978) – `oVgtguYmNBg` – Rotten Tomatoes Classic Trailers: „Halloween (1978) Trailer #1 | Movieclips Classic Trailers” – a Universal "Halloween" előzetese a 2018-as filmé; kézzel: Movieclips Classic Trailers 1978-as előzetese
- Aladdin (1992) – `eTjHiQKJUDY` – Rotten Tomatoes Classic Trailers: „Aladdin (1992) Trailer #1 | Movieclips Classic Trailers” – kézzel: Movieclips Classic Trailers (a "Disney Adventures" nem hivatalos csatorna)
- Az oroszlánkirály (1994) – `eHcZlPpNt0Q` – Rotten Tomatoes Classic Trailers: „The Lion King (1994) Trailer #1 | Movieclips Classic Trailers” – a Disney-csatorna "The Lion King" előzetese a 2019-es remake-é; kézzel: Movieclips Classic Trailers 1994-es előzetese
- Zimmer Feri (1998) – `pifa-9xxkW0` – MEGA FILM Kft: „Zimmer Feri - a kávéfőzés rejtelmei [magyar film][HD][földet rá]” – MEGA FILM Kft. (gyártó) részlete
- Ámbár tanár úr (1998) – `ppg8vUVmqoM` – Megafilm: „Ámbár tanár úr” – Megafilm (Kálomista Gábor gyártócége) feltöltése, 1:54 előzetes
- Valami Amerika (2002) – `Y39C330r5io` – RTL Műsorok: „Valami amerika | RTL+” – hivatalos előzetes csak rajongói feltöltésben (Nontikó) vagy VHS-rögzítésben (CRT Magyarország) van; kézzel: az RTL hivatalos csatornájának 30 mp-es RTL+ filmajánlója (filmrészletek)
- Valami Amerika 2. (2008) – `Hj5ioLjEofE` – SKYFILM2008: „Valami Amerika 2 Trailer” – SKYFILM2008 = Herendi Gábor gyártócége (Skyfilm)
- Az ember tragédiája (2011) – `5B0HqbHfcBg` – Mozinet: „Jankovics Marcell Az ember tragédiája (2011) mozielőzetes” – Mozinet (forgalmazó) mozielőzetese
- Elk*rtuk (2021) – `Ibr41M7rNTg` – Megafilm: „ELK*RTUK TRAILER” – Megafilm (gyártó) előzetese

### Előzetes helyett hivatalos archív részlet (magyar filmek)

- Az aranyember (1962) – `ucVV81uWkHE` – Nemzeti Filmintézet: „Az aranyember (Gertler Viktor, 1962, részlet)”
- Az ötödik pecsét (1976) – `6Nhn6qo-_rU` – Nemzeti Filmintézet: „Az ötödik pecsét (Fábri Zoltán, 1976, részlet)”
- Indul a bakterház (1980) – `iuqNWx2W_AM` – MTVA Archivum Superuser: „Indul a bakterház (részlet)”
- Csapd le csacsi! (1991) – `La39XTn_P-k` – Nemzeti Filmintézet: „Csapd le csacsi! (r: Tímár Péter, 1991, részlet)”
- Szabadság, szerelem (2006) – `n5ctmVgVL94` – Nemzeti Filmintézet: „Szabadság, szerelem (Goda Krisztina, 2006, részlet)”

## Kiesett filmek (7)

A felkérésben említett, de fel sem vett címek: **Mátyás király** és **Ahogy te akarod** – ilyen címmel ismert, moziban bemutatott magyar játékfilm (előzetessel) nem található, ezért nem kerültek a listára.

- A koppányi aga testamentuma (1967, magyar) – csak színházi előadások előzetesei és rajongói részletek; NFI-anyag nincs
- Kojak Budapesten (1980, magyar) – csak nem hivatalos feltöltés (The Duke Mitchell Film Club); NFI/MTVA-anyag nincs
- Csak semmi pánik (1982, magyar) – csak nem hivatalos feltöltés (FPortal) és rajongói jelenetek; NFI/MTVA-anyag nincs
- Az elvarázsolt dollár (1985, magyar) – csak rajongói jelenetfeltöltések (Magyar Humor stb.), előzetes és hivatalos részlet nincs
- Magyar vándor (2004, magyar) – csak rajongói feltöltések (Andor, mvandors); a Skyfilm csatornáján nincs előzetes
- Rokonok (2006, magyar) – csak színházi előadások előzetesei (Szabó István 2006-os filmjéhez nincs hivatalos előzetes)
- Konyec – Az utolsó csekk a pohárban (2007, magyar) – csak rajongói jelenetfeltöltések, előzetes nincs

## Tartalék (80)

Működő, ellenőrzött tételek, amelyek a pakliméret és a magyar arány miatt most kimaradtak (`films.csv` x oszlop = reserve; törölve bekerülnek).

- Arábiai Lawrence (1962) – `_AznzZAlwVA`
- Madarak (1963) – `lCxR7dlavwg`
- Doktor Zsivágó (1965) – `CGGr21PilKY`
- Diploma előtt (1967) – `6KnSucVko1s`
- 2001: Űrodüsszeia (1968) – `UgGCScAV7qU`
- Butch Cassidy és a Sundance kölyök (1969) – `YdJW2UxvSFQ`
- Love Story (1970) – `eprwTDVTEb8`
- Az Arisztokaták (1970) – `vzo5dEtC98I`
- Mechanikus narancs (1971) – `T54uZPI4Z8A`
- Piszkos Harry (1971) – `0wN-KnYUaOc`
- Szindbád (1971) – `U3jBz35d0gE`
- Az ördögűző (1973) – `PjD42P7BAaA`
- A nagy balhé (1973) – `_nAIb_J9T5M`
- A Keresztapa II. (1974) – `tF_v4ZZkQWE`
- Gyalog galopp (1975) – `z-RVzax5tqY`
- The Rocky Horror Picture Show (1975) – `4plqh6obZW4`
- A kenguru (1975) – `CT6LSqOU284`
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
- Hukkle (2002) – `bl1-o9Z03wg`
- A Gyűrűk Ura: A király visszatér (2003) – `r5X-hFf6Bwo`
- Szerelmünk lapjai (2004) – `BjJcYdEOI0k`
- Sorstalanság (2005) – `GItJOk1C7ik`
- Az ördög Pradát visel (2006) – `6ZOZwUQKu3E`
- Taxidermia (2006) – `XB5cemLYa7U`
- 300 (2007) – `UrIbxk7idYA`
- Gettómilliomos (2008) – `vI-lAIY2Iok`
- Kaméleon (2008) – `xom7Y0gjfes`
- Toy Story 3. (2010) – `2BlMNH1QTeE`
- Harry Potter és a Halál ereklyéi 2. rész (2011) – `ll1H-9Qm1UM`
- Csak a szél (2012) – `txNuAsYEF94`
- Gru 2. (2013) – `AuzyODgWRp4`
- Gravitáció (2013) – `k0ijEEivCbg`
- Coming Out (2013) – `ObMz7uH6jas`
- Whiplash (2014) – `7d_jQycdQGo`
- Megdönteni Hajnal Tímeát (2014) – `VeyQJnU-_-o`
- Tűnj el! (2017) – `DzfpyUB60YY`
- Dunkirk (2017) – `T7O7BtBnsG4`
- Jupiter holdja (2017) – `9q9-SHACoiY`
- Kojot (2017) – `d3kMnc9ToVs`
- Bosszúállók: Végtelen háború (2018) – `6ZfuNTqbHE8`
- Csillag születik (2018) – `nSbzyEJ8X9E`
- Rossz versek (2018) – `433HjeDWvMg`
- Ruben Brandt, a gyűjtő (2018) – `V6IP1wAUARY`
- Napszállta (2018) – `s6SjPfnlm5Q`
- Jégvarázs 2. (2019) – `TAVPOhE9pHQ`
- Akik maradtak (2019) – `fU3ig1uztzE`
- Tenet (2020) – `LdOM0x0XDMo`
- Minden, mindenhol, mindenkor (2022) – `wxN1T1uxQ2g`
- Agymanók 2. (2024) – `LEjhY15eCx0`
- Vaiana 2. (2024) – `hDZ7y8RP5HE`
- Minecraft – A film (2025) – `wJO_vIDZn-I`
- Superman (2025) – `Ox8ZLF6cGM0`
- Jurassic World: Újjászületés (2025) – `jan5CFWs9ic`
- F1 – A film (2025) – `CT2_P2DZBR0`
- Mission: Impossible – A végső leszámolás (2025) – `N6WcenYCgkk`
