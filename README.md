# Debrecen Játékoskövető

A Debrecen és az U19 játékosainak, valamint a magyar tehetségeknek a fejlődése egy Football Manager 27-mentésben.
Telefonra tehető, net nélkül is működő webapp: **https://szabooadaam.github.io/fm27-jatekoskoveto/**

Nem hivatalos rajongói projekt, nem áll kapcsolatban a Sports Interactive-val vagy a SEGA-val.

## iPhone-ra telepítés

1. Nyisd meg a fenti címet Safariban.
2. Megosztás → Főképernyőhöz adás.
3. Nyisd meg egyszer az ikonról, nettel. Utána offline is megy.

## Új mérés

1. Mentsd el a játékot, és nyisd meg az FM27 Scoutot (vagy válts rá vissza), hogy beolvassa a friss mentést.
2. `python forras/scout.py` – a Scout adatbázisából (csak olvasva) új mérést készít.
3. Ha kiírja, hogy egy személyiség nem egyértelmű vagy megváltozott, azt a játékban kell ellenőrizni.

Amit ír:

- `data/meresek.json` – mérésenként új elem, a régiek maradnak. Egy sor: név, CA, PA, kor, poszt. A játékost a neve köti össze
  a mérések között. A régi mérések `debrecen2` listáját az app a Debrecen fülhöz számolja.
- `talents` lista (Tehetségek fül): minden legfeljebb 24 éves, legalább 120-as PA-jú magyar férfi játékos, a végén a klubbal.
- `data/scout.json` – a legfrissebb állás részletei: képességek havi előzménnyel (1–100-as skálán, `[kezdőérték, hónapindex,
  új érték, …]`), rejtett tulajdonságok, érték és heti fizetés euróban, szerződés, kölcsön, idei tétmeccsek
  (`[meccs, perc, gól, gólpassz, átlag]`). A havi előzményt a játék csak a saját csapat játékosairól tárolja.
- `data/szemelyisegek.json` – mérésenként új elem. A mentésben a felirat nincs benne, a szkript a rejtett számokból számolja;
  a `"forras": "játék"` jelű leolvasás a játékból való. A szabályokat a 2030.09.01-én a játékból leolvasott feliratokhoz igazítottuk.

A Kezdőlap a legutóbbi mérésből és a `scout.json` `klub` részéből (havi zárások, euróban) áll össze; az idény júliustól számít.

- `data/rejtett.json` – mérésenként új elem: a 13 rejtett tulajdonság, az Eltökéltség és a Vezetői készség a `nevek` sorrendjében.
  A szkript frissítéskor kiírja a Debrecen és az U19 összes változását, és megáll, ha a Scout olyan személyiségértéket ad, amit nem követünk.

A harang csak a két utolsó mérés közötti változást jelzi, a mértékével együtt: személyiség, rejtett és személyiségértékek, és friss
CA-fejlődés (legalább 110-es PA mellett, ha az üteme eléri a fél évre vetített 10 CA-t, de legalább 2 CA, vagy ha a játékos fél éve kiugró).
Az értesítés balra húzva törölhető. A törlést és a csillaggal jelölt kedvenceket a telefon jegyzi meg.

Ellenőrzés feltöltés előtt: `python forras/ellenorzes.py`
