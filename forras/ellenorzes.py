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
print('Rendben.')
