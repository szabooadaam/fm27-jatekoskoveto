# Debrecen Játékoskövető

A Debrecen, a Debrecen II és az U19 játékosainak CA- és PA-fejlődése egy Football Manager 27-mentésben.
Telefonra tehető, net nélkül is működő webapp: **https://szabooadaam.github.io/fm27-jatekoskoveto/**

Nem hivatalos rajongói projekt, nem áll kapcsolatban a Sports Interactive-val vagy a SEGA-val.

## iPhone-ra telepítés

1. Nyisd meg a fenti címet Safariban.
2. Megosztás → Főképernyőhöz adás.
3. Nyisd meg egyszer az ikonról, nettel. Utána offline is megy.

## Új mérés

A `data/meresek.json` fájl `meresek` listájába kerül egy új elem, a régiek maradnak:

```json
{ "datum": "2030-09-14", "csapatok": { "debrecen": [["Név", 128, 135, 32, "GK"]], "debrecen2": [], "u19": [] } }
```

A sorrend: név, CA, PA, kor, poszt. A dátum a játékbeli nap. A játékost a neve köti össze a mérések között,
ezért mindig ugyanúgy kell írni; csapatváltáskor is megmarad az előzménye.

A Hungarian Talents fül a `talents` lista: ugyanez a sor, a végén hatodik elemként a klubbal. Debreceni játékos itt is
szerepelhet, de a CA, a PA és a kor egyezzen a csapatánál megadottal. Ha egy mérésből kimarad, a legutóbbi lista látszik.

## Képességek

A `data/kepessegek.json` tárolja játékosonként a leolvasott képességeket, csoportokra bontva.
Egy sor: képesség, mostani érték (1–20), változás a játék „Minden idők” beállítása szerint. Ha a játék más időszakot mutat, azt a játékos `idoszak` mezője tárolja (pl. „12 hónappal ezelőtt”). A „nincs” érték azt jelenti,
hogy a játék még nem mutat fejlődést; ilyenkor a változás `null`.
A sorok sorrendje mindig a játék Fejlődés → Tulajdonságok képernyőjét követi, az app nem rendezi át őket.

## Személyiség

A `data/szemelyisegek.json` minden leolvasáshoz egy új elemet kap, a régiek maradnak:

```json
{ "datum": "2030-12-01", "jatekosok": { "Név": "Határozott" } }
```

A szöveg a játékos Áttekintés oldaláról való, betűre pontosan. Ha két egymás utáni leolvasás eltér, az app magától
jelzi: a játékoslapon a régi és az új személyiséggel, a jobb felső harangnál pedig a még nem látott változások számával.

Ellenőrzés feltöltés előtt: `python forras/ellenorzes.py`
