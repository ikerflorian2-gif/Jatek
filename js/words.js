// Think it · Play it — szókészlet
// Kategóriák: draw = Rajz, talk = Beszéd (körülírás), mime = Mutogatás
// Minden kategórián belül a szavak nehézség szerint 3–6 pontosak.

export const CATS = {
  draw: { label: 'Rajz', short: 'Rajz' },
  talk: { label: 'Beszéd', short: 'Beszéd' },
  mime: { label: 'Mutogatás', short: 'Mutogatás' },
};

// A tábla és a kártyák sorrendje: 1. rajz, 2. beszéd, 3. mutogatás, 4. beszéd, 5. mutogatás, 6. rajz
export const PATTERN = ['draw', 'talk', 'mime', 'talk', 'mime', 'draw'];

const list = (s) => s.split(',').map((w) => w.trim()).filter(Boolean);

export const WORDS = {
  draw: {
    3: list(`alma, ház, nap, autó, fa, hal, cica, kutya, virág, hajó, labda, esernyő, szemüveg, kulcs,
      csillag, felhő, hold, pohár, szív, kalap, cipő, bicikli, gomba, hóember, ágy, szék, asztal, kígyó,
      csiga, banán, körte, létra, óra, telefon, gitár, ceruza, könyv, vonat, repülő, lufi, tojás, híd,
      sátor, korona, horgony, olló, kanál, ablak, egér, fagylalt`),
    4: list(`világítótorony, kenguru, zsiráf, vulkán, szivárvány, tűzoltóautó, kaktusz, pingvin,
      tengeralattjáró, helikopter, piramis, cseresznye, ananász, porszívó, hűtőszekrény, hamburger,
      fogkefe, akvárium, varrógép, mikroszkóp, homokóra, iránytű, teknős, polip, cápa, pillangó,
      szélmalom, kastély, iglu, hintaszék, gőzmozdony, villanykörte, méhkas, rakéta, trombita,
      dinoszaurusz, papagáj, sün, karácsonyfa, babakocsi, lakat, hangya, pók, elefánt, tehén, bagoly`),
    5: list(`fogorvos, vízesés, cirkusz, hullámvasút, óriáskerék, Eiffel-torony, Szabadság-szobor,
      kórház, fodrász, vasútállomás, horgász, búvár, űrhajós, kalóz, lovag, varázsló, sellő, tűzijáték,
      villám, tornádó, strand, piknik, esküvő, születésnap, focimeccs, sakk, könyvtár, állatkert,
      bűvész, építkezés, szakács, festő, karmester, robot, kincsesláda, lakatlan sziget, hóvihar,
      meteor, Parlament, ejtőernyő, kemping, piac, mentőautó, napozás`),
    6: list(`időgép, gravitáció, földrengés, álom, visszhang, szél, barátság, féltékenység, szerelem,
      árnyék, tükörkép, internet, wifi, evolúció, demokrácia, nyugdíj, hétfő reggel, nyári szünet,
      fejfájás, csend, éhség, kánikula, gyorshajtás, közlekedési dugó, honvágy, lustaság, szabadság,
      rémálom, meglepetésbuli, ősz, tavasz, influenza, fotoszintézis, mágnes, napelem, másnaposság,
      ébredés, unalom, sötétség, hála`),
  },
  talk: {
    3: list(`iskola, kenyér, tanár, orvos, tenger, nyaralás, karácsony, hűtő, televízió, mozi, nagymama,
      pizza, csokoládé, kávé, bolt, posta, rendőr, fagyi, tél, nyár, hétvége, reggeli, foci, zene,
      gyertya, park, kert, tej, vasárnap, ébresztőóra, szappan, tükör, város, falu, autópálya,
      pénztárca, térkép, ajándék, buli, strand, bicikli, vonat, eső, hó, cukor, só, palacsinta, lecke`),
    4: list(`lottó, horoszkóp, recept, útlevél, blokk, villamos, könyvelő, albérlet, szomszéd, esküvő,
      menyasszony, unoka, keresztapa, játékvezető, edző, sztrájk, határidő, vizsga, bizonyítvány,
      ballagás, érettségi, mentő, gyógyszer, oltás, kemping, szálloda, repülőtér, csomagtartó,
      benzinkút, parkolójegy, okostelefon, jelszó, letöltés, szelfi, influenszer, podcast, reklám,
      híradó, menetrend, bérlet, sorban állás, akció, kupon, házibuli, kölcsön`),
    5: list(`demokrácia, választás, infláció, adóbevallás, nyugdíj, költségvetés, önéletrajz,
      állásinterjú, hitelkártya, tőzsde, biztosítás, garancia, örökség, végrendelet, szerződés,
      közvélemény-kutatás, mesterséges intelligencia, klímaváltozás, újrahasznosítás, vegetáriánus,
      allergia, horkolás, alvajárás, kapuzárási pánik, kamaszkor, nosztalgia, babona, lelkiismeret,
      türelem, irigység, önbizalom, udvariasság, humor, hazugság, pletyka, bürokrácia,
      ügyfélszolgálat, kötelesség, hírnév, szokás, tekintély`),
    6: list(`déjà vu, paradoxon, ellentmondás, irónia, szarkazmus, metafora, illúzió, intuíció, empátia,
      képmutatás, kompromisszum, nézőpont, prioritás, végtelen, véletlen, sors, karma,
      örökkévalóság, filozófia, relativitáselmélet, hagyomány, identitás, tisztelet, megbocsátás,
      kíváncsiság, szégyen, büszkeség, szabad akarat, közhely, nyelvtörő, közmondás, anekdota,
      önirónia, csúsztatás, elvárás, megszokás, mértékletesség, összefüggés, bizalom, felelősség`),
  },
  mime: {
    3: list(`úszik, fut, alszik, eszik, iszik, fogat mos, telefonál, táncol, sír, nevet, ugrál, olvas,
      ír, főz, porszívózik, autót vezet, biciklizik, focizik, fésülködik, borotválkozik, tapsol,
      integet, kopogtat, tüsszent, ásít, fütyül, mosogat, vasal, söpör, kutyát sétáltat, fényképez,
      zongorázik, gitározik, dobol, kezet mos, öltözködik, fagyit nyal, esernyőt nyit, ajtót nyit, kiabál`),
    4: list(`síel, korcsolyázik, kosarazik, teniszezik, bokszol, birkózik, lovagol, evez, horgászik,
      gördeszkázik, jógázik, köt, varr, fát vág, virágot locsol, autót mos, ablakot pucol, sátrat ver,
      tüzet rak, palacsintát forgat, tojást ver, rágógumit fúj, buborékot fúj, ajándékot csomagol,
      ajándékot bont, zsonglőrködik, kötelet ugrik, hulahoppozik, szelfit készít, bevásárol, sminkel,
      nyakkendőt köt, cipőt köt, fekvőtámaszozik, súlyt emel, hógolyózik, hóembert épít, pizzát szel`),
    5: list(`búvárkodik, sziklát mászik, szörfözik, golfozik, bowlingozik, íjászkodik, vív, karatézik,
      balettozik, tangózik, robottáncot jár, bűvésztrükköt mutat, lufiállatot hajtogat, kereket cserél,
      villanykörtét cserél, pelenkáz, babát altat, tehenet fej, falat fest, tapétáz, tortát díszít,
      pálcikával eszik, sört csapol, koktélt kever, liftben ragad, csúszdázik, hintázik, eltéved,
      vízisízik, kenuzik, citromba harap, szúnyogot csap, gólt ünnepel, autót tol, dugóhúzóval nyit`),
    6: list(`ejtőernyővel ugrik, holdra lép, űrsétát tesz, tengeribeteg, szerelmet vall, megkéri a kezét,
      megnyeri a lottót, lekési a vonatot, bankot rabol, elveszíti a kulcsát, elfogyott a WC-papír,
      áramszünet, zombi, vámpír, múmia, cowboy párbaj, szumóbirkózás, rodeó, bikaviadal,
      macskát ment a fáról, pingvinként jár, kenguruként ugrál, tűzoltó, sebész operál, időjós,
      hipnotizőr, vízvezeték-szerelő, láthatatlan falat tapogat, rossz hírt közöl, kirúgják az állásából,
      elsőként ér célba, hangyák a nadrágban, karmester vezényel, hajótörött, gumicsizmában sétál a sárban`),
  },
};
