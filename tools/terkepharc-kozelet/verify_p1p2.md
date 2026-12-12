# Fact-check log: p1_2006_2010.json + p2_2010_2014.json

Checked on 2026-12-12, using about 30 WebSearch calls. Each line gives the file, the item's original index (C = choice, T = tip), the old question, what was wrong, and the source.

## Known doubts, settled
- **2010 Fidesz–KDNP seat count:** 263 (Fidesz 227 + KDNP 36). valasztas.hu, Wikipedia and the AP all agree; the 262 is only a partial-tally row in one table. Kept as 263 in p1 T5 and p2 T4; the duplicate p2 T2 was removed.
- **Vizitdíj 82%:** correct. Tandíj and vizitdíj 82%, kórházi napidíj 84% (index.hu/belfold/ofgl080309).
- **Hagyó / Nokia box:** the prosecution withdrew the Nokia-box count in 2015 (origo). At first instance in 2016 he was acquitted of the 2×15 million handover for lack of proof. The final 2017 judgment of the Szegedi Ítélőtábla found him guilty only of hivatali visszaélés and hűtlen kezelés: 1.5 years, suspended. The question was fixed (p1 C60).
- **Hunvald:** the Központi Nyomozó Főügyészség took him into custody (őrizetbe vették) on 2009-02-10 over the Erzsébetváros property affairs (hvg, economx). The later proceedings went on for years (a retrial was ordered in 2016; a 2020 first-instance verdict was not final). The question states only the custody, so it was kept.
- **Zuschlag:** first instance (Bács-Kiskun Megyei Bíróság, Kecskemét, 2010-03-31) gave 8.5 years. The Szegedi Ítélőtábla made it final at 6 years fegyház on 2011-01-31 (index). Correct.
- **Simon Gábor:** on 2026-03-18 the Budai Központi Kerületi Bíróság acquitted him at first instance of költségvetési csalás. It found him guilty of hamis magánokirat felhasználása and fined him 30 million Ft, treated as already served. The verdict is not final: both sides appealed, and the Fővárosi Ítélőtábla has set the hearing for 2027-02-23. The questions (p2 C26, T44) ask only about the 2014 resignation and the account, so they were kept and their notes updated.
- **Sukoró / Tátrai:** first instance (Szolnok, 2015) gave 4 years, the second instance (Szeged, 2016) acquitted, and the Kúria in 2017 gave a final 3 years (Császy 2.5). T35 is correct. C29 was fixed because of its distractors.

## Fixed / dropped items
- **FIX** p1_2006_2010.json C29: „Melyik állami vagyonkezelő volt vezérigazgatóját ítélte végül a Kúria jogerősen börtönre a sukorói telekcsere ügyében?” — A rossz válaszok (Draskovics, Veres, Bajnai) nem MNV-vezérigazgatók voltak, és a sukorói ügyben elítéltként tüntették volna fel őket; a kérdés a cégre kérdez. A Kúria 2017-ben Tátrait 3, Császyt 2,5 évre ítélte (dailynewshungary, hvg 2017/24).
- **DROP** p1_2006_2010.json C36: „Melyik Balaton-parti településen hangzott el Gyurcsány Ferenc 2006. május 26-i beszéde?” — Redundáns: a válasz („Balatonőszöd”) benne van a beszéd nevében, amelyet C0 és C3 is használ.
- **DROP** p1_2006_2010.json C46: „Melyik lap vádolta meg Kóka Jánosékat azzal, hogy a 2007-es SZDSZ-küldöttgyűlés jelenléti ívét meghamisították?” — Bizonyítatlan, csak egy lap által felvetett okirat-hamisítási vád névvel; jogilag kockázatos és túl szűk téma.
- **FIX** p1_2006_2010.json C49: „Ki vezette az MDF országos listáját a 2010-es országgyűlési választáson?” — „Ki vezette az MDF listáját” félrevezető: az MDF miniszterelnök-jelöltje Bokros Lajos volt, így a Bokros-disztraktor vitathatóan helyes. Átírva a miniszterelnök-jelöltre.
- **FIX** p1_2006_2010.json C60: „A Hagyó-ügy egyik vádja szerint milyen dobozban adtak át neki pénzt? (Ezt a vádpontot a bíróság első fokon bizonyítottság hiányában elvetette.)” — „A bíróság első fokon elvetette” pontatlan: a Nokia-dobozos vádpontot az ügyészség 2015-ben visszavonta (origo), a másik 15 milliós pénzátadás vádja alól első fokon bizonyítottság hiányában mentették fel; jogerősen (2017) csak hivatali visszaélésben és hűtlen kezelésben mondták ki bűnösnek (444, infostart).
- **DROP** p1_2006_2010.json C65: „Az UD Zrt.-ügy vádja szerint kinek a telefonbeszélgetéséről szóló anyagot osztották ki a nemzetbiztonsági bizottság tagjainak? (A vádlottakat első fokon felmentették.)” — Nem ellenőrizhető (az UD-ügy vádjának részletei: kinek a beszélgetéséről szólt az anyag); a vádlottakat felmentették, szűk téma.
- **FIX** p1_2006_2010.json C66: „Ki volt az MSZP vezetője és miniszterelnök-jelöltje a 2010-es választáson?” — 2010 áprilisában az MSZP elnöke Lendvai Ildikó volt (Mesterházy csak júliustól), így a „vezetője” szó miatt a Lendvai-disztraktor is helyes lehetett. Átírva miniszterelnök-jelöltre.
- **FIX** p1_2006_2010.json C69: „Melyik hetilapban jelent meg 2009-ben Orbán kötcsei beszédének „Megőrizni a létezés magyar minőségét” című szerkesztett változata?” — A Nagyítás a szöveget nem 2009-ben, hanem 2010 elején közölte (Privátbankár/MTI-cikk 2010-ből); a megjelenés évét kivettem.
- **DROP** p1_2006_2010.json C71: „Melyik környezeti katasztrófa után alakult meg a Védegylet, amelynek köréből később az LMP is kinőtt?” — Nem igazolt, hogy a Védegylet a 2000-es ciánszennyezés után/miatt alakult; ráadásul a perióduson kívül (2000).
- **DROP** p1_2006_2010.json T0: „Hány képviselő szavazott bizalmat Gyurcsány Ferencnek a 2006. október 6-i bizalmi szavazáson?” — Szavazatszám-kérdés (207 igen) – a nehézségi szabály szerint kidobva.
- **DROP** p1_2006_2010.json T11: „Hány igen szavazatot kapott Bajnai Gordon miniszterelnökké választásakor 2009. április 14-én?” — Szavazatszám-kérdés (Bajnai 204 igen) – kidobva.
- **DROP** p1_2006_2010.json T14: „Hány tag tett esküt a Magyar Gárda 2007. augusztus 25-i megalakulásán?” — Források eltérnek: Infostart 55, illetve 56 esküt tevő gárdistát ír (Index: 56 újonc).
- **DROP** p1_2006_2010.json T16: „Hány egyéni választókerületben kellett második fordulót tartani a 2006-os országgyűlési választáson (a 176-ból)?” — Kitalálhatatlan részletadat (110 második fordulós körzet), nem ellenőrizve.
- **DROP** p1_2006_2010.json T21: „Hány szavazat volt egyenlő az első fordulóban Kóka János és Fodor Gábor között a 2007-es SZDSZ-elnökválasztáson?” — Szavazatszám-kérdés (377–377) – kidobva.
- **DROP** p1_2006_2010.json T26: „Hány hónapos készenléti hitelt hagyott jóvá az IMF Magyarországnak 2008 novemberében?” — Kitalálhatatlan részletadat (17 hónapos IMF-hitel).
- **DROP** p1_2006_2010.json T30: „Hány milliárd forint kártérítést követeltek a sukorói kaszinóprojekt izraeli befektetői a választottbírósági eljárásban?” — Egyetlen forrás, ellenőrizetlen összeg, és a megadott év (2008) is téves (a választottbírósági eljárás később volt).
- **DROP** p1_2006_2010.json T32: „Hány vádlott állt bíróság elé az MTV-székház 2006-os ostromáért az Index szerint?” — Magánszemélyek (vádlott tüntetők) száma, kitalálhatatlan részletadat.
- **FIX** p2_2010_2014.json C24: „Mire nevezték át 2014. március 6-án a baloldali pártszövetséget, amelyet addig Összefogásként emlegettek?” — A „2014. március 6-án átnevezték” állítást nem sikerült igazolni: a szövetség egy hír szerint cáfolta a névváltást, csak a kampányüzenet lett „Kormányváltás”. Átírva a kampánynévre.
- **FIX** p2_2010_2014.json C40: „Melyik hírportál birtokába került 2013-ban az a hangfelvétel, amely szerint helyi fideszesek egyenként vették végig, ki ismeri a dohányboltra pályázókat?” — Pontosítás: a hangfelvétel a szekszárdi fideszesekről szólt (Hadházy Ákos szivárogtatta ki, a hvg.hu közölte először; 444, 2013. május 9.). A kérdés most megnevezi a várost.
- **DROP** p2_2010_2014.json C50: „Ki vezette a rezsicsökkentés betartását ellenőrző fideszes munkacsoportot 2013 elején?” — Források eltérnek: a munkacsoportot Rogán Antal jelentette be fideszes frakciócsoportként, más forrás kormányzati, négytagú, Fónagy vezette bizottságról ír; a Rogán-disztraktor vitathatóan helyes.
- **FIX** p2_2010_2014.json C52: „Melyik Fidesz-alelnök kijelentése okozott forintesést 2010 júniusában, amikor azt mondta, szűk esély van egy másik ország helyzetének elkerülésére?” — Szijjártó Péter (akkori szóvivő) másnap megerősítette Kósa görög hasonlatát, így a Szijjártó-disztraktor félrevezető volt; kicserélve Navracsics Tiborra.
- **FIX** p2_2010_2014.json C74: „Melyik miniszter írta alá 2014. január 14-én Moszkvában a paksi bővítésről szóló megállapodást?” — A kérdés szövege („Moszkvában”) elárulta a C76-os kérdés válaszát; a helyszín kivéve.
- **DROP** p2_2010_2014.json C90: „Melyik párt kapott 2010-ben 59 mandátumot, ezzel a második legnagyobb frakciót alakítva?” — Duplikátum: a 2010-es MSZP-mandátumszám (59) a p1 fájlban tip-kérdésként szerepel.
- **DROP** p2_2010_2014.json T0: „Hány igen szavazattal fogadta el az Országgyűlés 2011. április 18-án az Alaptörvényt?” — Szavazatszám-kérdés (Alaptörvény: 262 igen).
- **DROP** p2_2010_2014.json T1: „Hány nem szavazat volt az Alaptörvény 2011. április 18-i elfogadásakor?” — Szavazatszám-kérdés (Alaptörvény: 44 nem).
- **DROP** p2_2010_2014.json T2: „Hány mandátumot szerzett a Fidesz–KDNP a 2010-es országgyűlési választáson (386-ból)?” — Duplikátum: a 2010-es Fidesz–KDNP-mandátumszám (263) a p1 fájlban marad.
- **DROP** p2_2010_2014.json T5: „Hány szenátor szavazott 2012. március 29-én a Semmelweis Egyetemen Schmitt Pál doktori címének visszavonása mellett?” — Szavazatszám-kérdés (33 szenátor).
- **DROP** p2_2010_2014.json T6: „Hány szavazatot kapott Áder János a 2012. május 2-i köztársasági elnök-választáson?” — Szavazatszám-kérdés (Áder 262 szavazat).
- **DROP** p2_2010_2014.json T7: „Hány szavazatot kapott Schmitt Pál a 2010. június 29-i köztársasági elnök-választáson?” — Szavazatszám-kérdés (Schmitt 263 szavazat).
- **FIX** p2_2010_2014.json T17: „Nagyjából hány ezer tag maradt a magánnyugdíjpénztárakban a 2011. január 31-i határidő után?” — Források eltérnek: a január 31-i ONYF-adat 97 422, a végleges szám 102 019 maradó tag. Átírva kerek „nagyjából 100 ezer”-re.
- **DROP** p2_2010_2014.json T21: „A Privátbankár szerint nagyjából hány milliárd forint vesztesége lett a bankoknak a 2012. január végéig teljesített végtörlesztéseken?” — Kitalálhatatlan, egyetlen forrásra épülő becslés (300 milliárd bankveszteség).
- **DROP** p2_2010_2014.json T23: „Nagyjából hány ezer gyűjtőszámlát nyitottak 2012 végéig az árfolyamgát keretében?” — Kitalálhatatlan részletadat (102 ezer gyűjtőszámla).
- **DROP** p2_2010_2014.json T25: „Hány milliárd forint éves bevételt vártak 2010-ben a távközlési válságadóból?” — Kitalálhatatlan részletadat (61 milliárd távközlési válságadó).
- **DROP** p2_2010_2014.json T30: „Hányan adtak be pályázatot a 2013-as trafikkoncessziós tenderen?” — Kitalálhatatlan részletadat (3589 trafikpályázó).
- **DROP** p2_2010_2014.json T31: „Legfeljebb hány pontot lehetett kapni a 2013-as trafikpályázaton?” — Kitalálhatatlan részletadat (120 pontos skála).
- **DROP** p2_2010_2014.json T41: „Hány igen szavazattal fogadta el az Európai Parlament 2013 júliusában a Tavares-jelentést?” — Szavazatszám-kérdés (Tavares-jelentés 370 igen).

## Duplicates between the two files
- The 2010 election facts stayed in p1: Fidesz–KDNP 263 (T5), MSZP 59 (T7), Jobbik, LMP, list percentages, Mesterházy, election date.
- From p2, these were removed: T2 (263, a duplicate) and C90 (MSZP 59, a duplicate). The unique p2 items about 2010 stayed: T3 (the 258 needed for two-thirds) and T4 (KDNP 36).

## Counts
- p1: 109 → 97 kept (69 choice, 28 tip): 86 ok, 5 fixed, 6 unverified-kept, **12 dropped**.
- p2: 136 → 122 kept (89 choice, 33 tip): 110 ok, 5 fixed, 7 unverified-kept, **14 dropped**.
- Together: 219 kept (196 ok, 10 fixed, 13 unverified-kept), 26 dropped.
