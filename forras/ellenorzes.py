"""A data/meresek.json ellenőrzése feltöltés előtt: python forras/ellenorzes.py"""
import json
import pathlib
from datetime import date

adat = json.loads((pathlib.Path(__file__).parent.parent / 'data' / 'meresek.json').read_text(encoding='utf-8'))
napok = [m['datum'] for m in adat['meresek']]
assert len(napok) == len(set(napok)), 'Két mérésnek azonos a dátuma'
for m in adat['meresek']:
    date.fromisoformat(m['datum'])
    nevek = {}
    for csapat, jatekosok in sorted(m['csapatok'].items(), key=lambda x: x[0] == 'talents'):
        assert csapat in ('debrecen', 'debrecen2', 'u19', 'talents'), f'Ismeretlen csapat: {csapat}'
        sajat = set()
        for nev, ca, pa, kor, poszt, *klub in jatekosok:
            assert nev not in sajat, f'{m["datum"]}: kétszer szerepel: {nev}'
            sajat.add(nev)
            if csapat == 'talents':
                assert len(klub) == 1 and klub[0], f'{m["datum"]}: hiányzó klub: {nev}'
                assert nev not in nevek or nevek[nev] == (ca, pa, kor), f'{m["datum"]}: eltér a csapatánál megadottól (vagy névrokon): {nev}'
            else:
                assert not klub and nev not in nevek, f'{m["datum"]}: hibás sor vagy két csapatban szerepel: {nev}'
                nevek[nev] = (ca, pa, kor)
            assert 0 < ca <= pa <= 200, f'{m["datum"]}: hibás CA/PA: {nev}'
            assert 13 < kor < 50 and poszt, f'{m["datum"]}: hibás kor vagy poszt: {nev}'
        atlag = sum(j[3] for j in jatekosok) / max(1, len(jatekosok))
        print(m['datum'], csapat, len(jatekosok), 'játékos, átlagkor', round(atlag, 1))
kep = json.loads((pathlib.Path(__file__).parent.parent / 'data' / 'kepessegek.json').read_text(encoding='utf-8'))
ismert = {j[0] for m in adat['meresek'] for cs in m['csapatok'].values() for j in cs}
for s in kep['leolvasasok']:
    date.fromisoformat(s['datum'])
    assert s['nev'] in ismert, f'Ismeretlen játékos: {s["nev"]}'
    assert s.get('idoszak', 'Minden idők') in ('Minden idők', '12 hónappal ezelőtt', '6 hónappal ezelőtt', 'nincs'), f'{s["nev"]}: ismeretlen időszak'
    sorok = [x for cs in s['kepessegek'].values() for x in cs]
    assert len({x[0] for x in sorok}) == len(sorok), f'{s["nev"]}: ismétlődő képesség'
    for n, ertek, valtozas in sorok:   # a játék 0-ról induló értéket is mutathat (pl. 2, +2)
        if s.get('idoszak') == 'nincs':
            assert valtozas is None, f'{s["nev"]}: ismeretlen változásnál null kell: {n}'
            valtozas = 0
        assert 1 <= ertek <= 20 and 0 <= ertek - valtozas <= 20, f'{s["nev"]}: hibás érték: {n}'
    print(s['datum'], s['nev'], len(sorok), 'képesség')
szem = json.loads((pathlib.Path(__file__).parent.parent / 'data' / 'szemelyisegek.json').read_text(encoding='utf-8'))
napok = [s['datum'] for s in szem['leolvasasok']]
assert len(set(napok)) == len(napok), 'Két személyiség-leolvasás ugyanazzal a dátummal'
elozo = {}
for s in sorted(szem['leolvasasok'], key=lambda s: date.fromisoformat(s['datum'])):
    valtozott = 0
    for nev, v in s['jatekosok'].items():
        assert nev in ismert, f'Személyiség ismeretlen játékosnál: {nev}'
        assert v and v == v.strip(), f'{nev}: hibás személyiség'
        if elozo.get(nev, v) != v:
            valtozott += 1
            print(' ', nev, elozo[nev], '->', v)
        elozo[nev] = v
    print(s['datum'], len(s['jatekosok']), 'személyiség,', valtozott, 'változás')
print('Rendben.')
