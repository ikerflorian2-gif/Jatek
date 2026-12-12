// Filmpillanat — kis fejlesztői minta-pakli (akkor töltődik be, ha a deck.js hiányzik, vagy nincs benne képkockás film).
// f = magyar cím, fo = eredeti cím, y = bemutató éve, hu = magyar film, yt = hivatalos előzetes YouTube-azonosítója,
// fr = 5–6 képkocka: https://i.ytimg.com/vi/<fr>.jpg (az előzetes és még egy hivatalos videó 1/2/3. automatikus képe).
window.FP_DECK = [
  {"f": "Titanic", "fo": "Titanic", "y": 1997, "hu": false, "yt": "2e-eXJ6HgkQ", "fr": ["2e-eXJ6HgkQ/maxres1", "2e-eXJ6HgkQ/maxres2", "2e-eXJ6HgkQ/maxres3", "CHekzSiZjrY/maxres1", "CHekzSiZjrY/maxres2", "CHekzSiZjrY/maxres3"]},
  {"f": "Mátrix", "fo": "The Matrix", "y": 1999, "hu": false, "yt": "vKQi3bBA1y8", "fr": ["vKQi3bBA1y8/maxres1", "vKQi3bBA1y8/maxres2", "vKQi3bBA1y8/maxres3", "tGgCqGm_6Hs/hq1", "tGgCqGm_6Hs/hq2"]},
  {"f": "Eredet", "fo": "Inception", "y": 2010, "hu": false, "yt": "Qwe6qXFTdgc", "fr": ["Qwe6qXFTdgc/sd1", "Qwe6qXFTdgc/sd2", "Qwe6qXFTdgc/sd3", "FiM51gvvW_s/maxres1", "FiM51gvvW_s/maxres2", "FiM51gvvW_s/maxres3"]},
  {"f": "Jurassic Park", "fo": "Jurassic Park", "y": 1993, "hu": false, "yt": "g24fYA3pXKI", "fr": ["g24fYA3pXKI/sd1", "g24fYA3pXKI/sd2", "g24fYA3pXKI/sd3", "QWBKEmWWL38/hq2", "QWBKEmWWL38/hq3"]},
  {"f": "Forrest Gump", "fo": "Forrest Gump", "y": 1994, "hu": false, "yt": "bLvqoHBptjg", "fr": ["XHhAG-YLdk8/maxres1", "XHhAG-YLdk8/maxres2", "XHhAG-YLdk8/maxres3", "Mj9IA9tTfio/maxres1", "Mj9IA9tTfio/maxres2"]},
  {"f": "Csillagok között", "fo": "Interstellar", "y": 2014, "hu": false, "yt": "zSWdZVtXT7E", "fr": ["zSWdZVtXT7E/maxres1", "zSWdZVtXT7E/maxres2", "zSWdZVtXT7E/maxres3", "Lm8p5rlrSkY/maxres1", "Lm8p5rlrSkY/maxres2", "Lm8p5rlrSkY/maxres3"]},
  {"f": "Vissza a jövőbe", "fo": "Back to the Future", "y": 1985, "hu": false, "yt": "WRrCVyT09ow", "fr": ["WRrCVyT09ow/maxres1", "WRrCVyT09ow/maxres2", "WRrCVyT09ow/maxres3", "qvsgGtivCgs/maxres1", "qvsgGtivCgs/maxres2", "qvsgGtivCgs/maxres3"]},
  {"f": "Az oroszlánkirály", "fo": "The Lion King", "y": 1994, "hu": false, "yt": "lFzVJEksoDY", "fr": ["lFzVJEksoDY/maxres1", "lFzVJEksoDY/maxres2", "lFzVJEksoDY/maxres3", "eHcZlPpNt0Q/maxres2", "eHcZlPpNt0Q/maxres3"]},
  {"f": "Avatar", "fo": "Avatar", "y": 2009, "hu": false, "yt": "5PSNL1qE6VY", "fr": ["5PSNL1qE6VY/maxres1", "5PSNL1qE6VY/maxres2", "5PSNL1qE6VY/maxres3", "J9LWETZi2L8/maxres2", "J9LWETZi2L8/maxres3"]},
  {"f": "Saul fia", "fo": "Saul fia", "y": 2015, "hu": true, "yt": "q2kzIn8nuvI", "fr": ["q2kzIn8nuvI/maxres1", "q2kzIn8nuvI/maxres2", "q2kzIn8nuvI/maxres3", "PSabBa9IWYs/maxres1", "PSabBa9IWYs/maxres2"]},
  {"f": "Testről és lélekről", "fo": "Testről és lélekről", "y": 2017, "hu": true, "yt": "pnYts52GaiA", "fr": ["pnYts52GaiA/maxres1", "pnYts52GaiA/maxres2", "pnYts52GaiA/maxres3", "0UE6IU2mhU8/maxres1", "0UE6IU2mhU8/maxres2", "0UE6IU2mhU8/maxres3"]},
  {"f": "Kontroll", "fo": "Kontroll", "y": 2003, "hu": true, "yt": "LMkkJbRJdiA", "fr": ["LMkkJbRJdiA/sd1", "LMkkJbRJdiA/sd2", "LMkkJbRJdiA/sd3", "GFHQGR39ud8/maxres1", "GFHQGR39ud8/maxres2", "GFHQGR39ud8/maxres3"]},
  {"f": "A tanú", "fo": "A tanú", "y": 1969, "hu": true, "yt": "SySeq4ro6uI", "fr": ["SySeq4ro6uI/maxres1", "SySeq4ro6uI/maxres2", "SySeq4ro6uI/maxres3", "DRP1wlD2-n0/maxres2", "DRP1wlD2-n0/maxres3"]}
];
