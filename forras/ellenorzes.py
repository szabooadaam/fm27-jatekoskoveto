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
ismert = {j[0] for m in adat['meresek'] for cs in m['csapatok'].values() for j in cs}
scout = json.loads((pathlib.Path(__file__).parent.parent / 'data' / 'scout.json').read_text(encoding='utf-8'))
utolso = max(adat['meresek'], key=lambda m: m['datum'])
assert scout['datum'] == utolso['datum'], 'A scout.json nem a legutóbbi méréshez tartozik'
mostani = {j[0]: j for cs in utolso['csapatok'].values() for j in cs}
assert set(scout['jatekosok']) == set(mostani), 'A scout.json játékosai eltérnek a legutóbbi méréstől'
for nev, d in scout['jatekosok'].items():
    assert len(d['kep']) == (38 if mostani[nev][4] == 'GK' else 36), f'{nev}: hiányzó képesség'
    assert len(d['rejtett']) == len(scout['rejtett']) and all(1 <= x <= 20 for x in d['rejtett']), f'{nev}: hibás rejtett tulajdonság'
    for k, sor in d['kep'].items():
        assert len(sor) % 2 == 1 and all(1 <= x <= 100 for x in [sor[0]] + sor[2::2]), f'{nev}: hibás előzmény: {k}'
        assert sor[1::2] == sorted(set(sor[1::2])) and all(1 <= x <= d['honap'] for x in sor[1::2]), f'{nev}: hibás hónap: {k}'
for nev, _, pa, kor, *_ in utolso['csapatok']['talents']:
    assert pa >= 120 and kor <= 24, f'{nev}: nem fér a Tehetségek közé'
assert 2 <= len(scout['klub']['honapok']) <= 13 and scout['klub']['berkeret'] > 0, 'Hiányzó pénzügyi adat'
print(scout['datum'], len(scout['jatekosok']), 'játékos részletes adata')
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
rej = json.loads((pathlib.Path(__file__).parent.parent / 'data' / 'rejtett.json').read_text(encoding='utf-8'))
assert rej['nevek'] == scout['rejtett'] and rej['leolvasasok'][-1]['datum'] == scout['datum'], 'A rejtett.json nem a legutóbbi méréshez tartozik'
assert rej['leolvasasok'][-1]['jatekosok'] == {n: d['rejtett'] for n, d in scout['jatekosok'].items()}, 'Eltérő rejtett értékek'
elozo = {}
for s in rej['leolvasasok']:
    lep = 0
    for nev, v in s['jatekosok'].items():
        assert nev in ismert and len(v) == len(rej['nevek']) and all(1 <= x <= 20 for x in v), f'{nev}: hibás rejtett tulajdonság'
        lep += sum(a != b for a, b in zip(v, elozo.get(nev, v)))
        elozo[nev] = v
    print(s['datum'], len(s['jatekosok']), 'játékos rejtett értékei,', lep, 'változás')
# a két saját keretben minden játékosnak legyen rejtett adata, és az Eltökéltség meg a Vezetői készség egyezzen a képességlistával
for nev, *_ in utolso['csapatok']['debrecen'] + utolso['csapatok']['u19']:
    d = scout['jatekosok'][nev]
    for k in ('Eltökéltség', 'Vezetői készség'):
        assert d['rejtett'][rej['nevek'].index(k)] == max(1, (d['kep'][k][-1] + 2) // 5), f'{nev}: eltérő {k}'
print('Rendben.')
