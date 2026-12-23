"""A data/meresek.json ellenőrzése feltöltés előtt: python forras/ellenorzes.py"""
import json
import pathlib
from datetime import date

adat = json.loads((pathlib.Path(__file__).parent.parent / 'data' / 'meresek.json').read_text(encoding='utf-8'))
napok = [m['datum'] for m in adat['meresek']]
assert len(napok) == len(set(napok)), 'Két mérésnek azonos a dátuma'
for m in adat['meresek']:
    date.fromisoformat(m['datum'])
    nevek = set()
    for csapat, jatekosok in m['csapatok'].items():
        assert csapat in ('debrecen', 'debrecen2', 'u19'), f'Ismeretlen csapat: {csapat}'
        for nev, ca, pa, kor, poszt in jatekosok:
            assert nev not in nevek, f'{m["datum"]}: kétszer szerepel: {nev}'
            nevek.add(nev)
            assert 0 < ca <= pa <= 200, f'{m["datum"]}: hibás CA/PA: {nev}'
            assert 13 < kor < 50 and poszt, f'{m["datum"]}: hibás kor vagy poszt: {nev}'
        atlag = sum(j[3] for j in jatekosok) / max(1, len(jatekosok))
        print(m['datum'], csapat, len(jatekosok), 'játékos, átlagkor', round(atlag, 1))
kep = json.loads((pathlib.Path(__file__).parent.parent / 'data' / 'kepessegek.json').read_text(encoding='utf-8'))
ismert = {j[0] for m in adat['meresek'] for cs in m['csapatok'].values() for j in cs}
for s in kep['leolvasasok']:
    date.fromisoformat(s['datum'])
    assert s['nev'] in ismert, f'Ismeretlen játékos: {s["nev"]}'
    assert s.get('idoszak', 'Minden idők') in ('Minden idők', '12 hónappal ezelőtt', 'nincs'), f'{s["nev"]}: ismeretlen időszak'
    sorok = [x for cs in s['kepessegek'].values() for x in cs]
    assert len({x[0] for x in sorok}) == len(sorok), f'{s["nev"]}: ismétlődő képesség'
    for n, ertek, valtozas in sorok:   # a játék 0-ról induló értéket is mutathat (pl. 2, +2)
        if s.get('idoszak') == 'nincs':
            assert valtozas is None, f'{s["nev"]}: ismeretlen változásnál null kell: {n}'
            valtozas = 0
        assert 1 <= ertek <= 20 and 0 <= ertek - valtozas <= 20, f'{s["nev"]}: hibás érték: {n}'
    print(s['datum'], s['nev'], len(sorok), 'képesség')
print('Rendben.')
