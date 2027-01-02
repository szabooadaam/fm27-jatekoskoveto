"""Új mérés az FM27 Scout adatbázisából: python forras/scout.py [adatbázis]

A Scout a legutóbb elmentett állást olvassa be. Ez a szkript az adatbázist csak olvassa, és a data/ mappába ír:
meresek.json, szemelyisegek.json és rejtett.json új elemet kap (azonos dátumnál lecseréli), a scout.json mindig a legfrissebb állás.
"""
import json
import os
import pathlib
import re
import sqlite3
import sys

DATA = pathlib.Path(__file__).parent.parent / 'data'
EURO = 1.198913          # a mentés alapegysége font; ugyanaz az árfolyam, mint a Scoutban
KOR, PA = 24, 120        # a Tehetségek fül: legfeljebb 24 éves, legalább 120-as PA-jú magyar férfi játékos
# a havi előzmény 47 bájtjának sorrendje a mentésben, a játék magyar képességneveivel
KEPESSEG = [
    ('aerial_reach', 'Súlypontemelkedés'), ('command_of_area', 'Kapu előtti terület uralása'), ('communication', 'Kommunikáció'),
    ('eccentricity', 'Szeszélyesség'), ('handling', 'Labdabiztosság'), ('kicking', 'Kirúgás'), ('reflexes', 'Reflexek'),
    ('rushing_out', 'Kifutás'), ('punching', 'Öklözés'), ('throwing', 'Kidobás'), ('one_on_ones', 'Egy az egy ellen'),
    ('crossing', 'Beadás'), ('dribbling', 'Cselezés'), ('finishing', 'Befejezés'), ('heading', 'Fejelés'),
    ('long_shots', 'Távoli lövések'), ('long_throws', 'Hosszú bedobás'), ('marking', 'Emberfogás'), ('passing', 'Passz'),
    ('penalty_taking', 'Büntetőrúgás'), ('free_kick_taking', 'Szabadrúgások'), ('tackling', 'Szerelés'), ('technique', 'Technika'),
    ('first_touch', 'Labdakezelés'), ('corners', 'Szögletek'), ('aggression', 'Aggresszió'), ('anticipation', 'Megérzés'),
    ('bravery', 'Bátorság'), ('vision', 'Meglátás'), ('decisions', 'Döntések'), ('determination', 'Eltökéltség'), ('flair', 'Ösztön'),
    ('leadership', 'Vezetői készség'), ('off_the_ball', 'Labda nélküli helyezkedés'), ('positioning', 'Helyezkedés'),
    ('teamwork', 'Csapatmunka'), ('work_rate', 'Munkabírás'), ('composure', 'Higgadtság'), ('concentration', 'Koncentráció'),
    ('acceleration', 'Gyorsulás'), ('agility', 'Mozgékonyság'), ('balance', 'Egyensúly'), ('pace', 'Gyorsaság'),
    ('stamina', 'Állóképesség'), ('strength', 'Erő'), ('jumping_reach', 'Ugrásmagasság'), ('natural_fitness', 'Természetes erőnlét')]
KAPUS = 11               # az első 11 csak a kapusoknál érdekes
KAPUSNAK = set(range(KAPUS)) | {18, 19, 20, 22, 23} | set(range(25, 47))
REJTETT = [
    ('professionalism', 'Profizmus'), ('ambition', 'Ambíció'), ('consistency', 'Következetesség'), ('important_matches', 'Nagy meccsek'),
    ('pressure', 'Nyomástűrés'), ('temperament', 'Vérmérséklet'), ('loyalty', 'Hűség'), ('sportsmanship', 'Sportszerűség'),
    ('adaptability', 'Alkalmazkodás'), ('versatility', 'Sokoldalúság'), ('injury_proneness', 'Sérülékenység'), ('dirtiness', 'Durvaság'),
    ('controversy', 'Botrányosság'),
    # ez a kettő a játékban is látszik, de a személyiséghez tartozik, ezért a változásukat itt is követjük
    ('determination', 'Eltökéltség'), ('leadership', 'Vezetői készség')]


def szemelyiseg(p, a):
    """A játék felirata a rejtett számokból; None, ha nem egyértelmű (ilyenkor a játékból kell leolvasni).

    A határok a 2030.09.01-én leolvasott 46 feliratból valók, nem a játék hivatalos szabályai."""
    A, L, P, F, S, T, D = p['ambition'], p['loyalty'], p['pressure'], p['professionalism'], p['sportsmanship'], p['temperament'], a['determination']
    if F >= 18 or D >= 18 or 1 in (F, D, P) or P == 20 or (F <= 4 and S <= 4 and T < 12) or (S == 1 and F >= 15 and T >= 14):
        return None
    if 2 <= S <= 4 and T < 12: return 'Realista'
    if T <= 4: return 'Lobbanékony'
    if F <= 4: return 'Lezser'
    if A <= 5 and L >= 11: return 'Ambíciótlan'
    if A <= 5 and D <= 5: return 'Kevéssé eltökélt'
    if A >= 16 and D >= 15: return 'Ambiciózus'
    if D >= 15: return 'Határozott' if F >= 15 else 'Eléggé eltökélt'
    if F >= 15: return 'Eléggé profi'
    if S >= 15 and T >= 15 and P < 15: return 'Eléggé sportszerű'
    if P >= 15 and S >= 10 and T >= 15: return 'Vidám'
    return 'Kiegyensúlyozott'


def poszt(szoveg):
    """„AML / AMC / MC” -> „M/AMC, AML” helyett a játék írásmódja: soronként összevonva, jobb-bal-közép sorrendben."""
    sorok = {s: '' for s in ('D', 'WB', 'DM', 'M', 'AM')}
    resz = [x.strip() for x in szoveg.split('/')]
    if resz == ['GK']:
        return 'GK'
    for x in resz:
        m = re.fullmatch(r'(AM|WB|D|M)([RLC])', x)
        if m: sorok[m[1]] += m[2]
        elif x == 'DM': sorok['DM'] = '*'
        elif x not in ('STC', 'GK'): raise ValueError(f'ismeretlen poszt: {szoveg}')
    ki = []
    for s, v in sorok.items():
        v = ''.join(c for c in 'RLC*' if c in v)
        if not v: continue
        if ki and ki[-1][1] == v != '*': ki[-1][0] += '/' + s
        else: ki.append([s, v])
    return ', '.join([s + v.strip('*') for s, v in ki] + (['ST'] if 'STC' in resz else []))


def valtozasok(sor):
    """[52, 52, 54] -> [52, 2, 54]: kezdőérték, majd hónapindex és új érték párok."""
    ki = [sor[0]]
    for i in range(1, len(sor)):
        if sor[i] != sor[i - 1]: ki += [i, sor[i]]
    return ki


def olvas(nev):
    return json.loads((DATA / nev).read_text(encoding='utf-8'))


def ir(nev, szoveg):
    json.loads(szoveg)
    (DATA / nev).write_text(szoveg + '\n', encoding='utf-8', newline='\n')


def main():
    alap = pathlib.Path(os.environ.get('APPDATA', '')) / 'com.fm27scout.desktop' / 'fm27scout.db'
    db = pathlib.Path(sys.argv[1]) if len(sys.argv) > 1 else alap
    c = sqlite3.connect(db.resolve().as_uri() + '?mode=ro', uri=True)
    c.row_factory = sqlite3.Row
    mentes = c.execute('SELECT * FROM saves ORDER BY parsed_at DESC LIMIT 1').fetchone()
    datum, sid, klub = mentes['game_date'], mentes['id'], mentes['managed_club_uid']
    assert klub == 1052, f'Nem a Debrecen mentése: {mentes["managed_club_name"]}'
    lista = c.execute('''SELECT p.*, k.loan_parent_club_uid szulo, k.loan_end kveg, k.end_date sveg, k.wage ber, k.on_loan kolcson
        FROM players p LEFT JOIN contracts k ON k.save_id = p.save_id AND k.player_uid = p.uid
        WHERE p.save_id = ? AND p.gender = 0 AND (p.club_uid = ? OR k.loan_parent_club_uid = ?
          OR (p.nation_name = 'Magyarország' AND p.age <= ? AND p.pa >= ?))''', (sid, klub, klub, KOR, PA)).fetchall()
    elozmeny = dict(c.execute('SELECT player_uid, months FROM attribute_history WHERE save_id = ?', (sid,)).fetchall())

    csapat = {'debrecen': [], 'u19': [], 'talents': []}
    adatok, szem, kezzel = {}, {}, []
    for p in sorted(lista, key=lambda p: (-p['ca'], p['name'])):
        nev, sajat = p['name'], klub in (p['club_uid'], p['szulo'])
        assert nev not in adatok, f'Két játékosnak azonos a neve: {nev}'
        tul, nyers, szemely = (json.loads(p[k]) for k in ('attributes_json', 'raw_attributes_json', 'personality_json'))
        assert not set(szemely) - {k for k, _ in REJTETT}, f'Nem követett személyiségérték: {set(szemely) - {k for k, _ in REJTETT}}'
        sor = [nev, p['ca'], p['pa'], p['age'], poszt(p['positions_text'])]
        if sajat: csapat['u19' if p['team_slot'] == 2 else 'debrecen'].append(sor)
        if p['nation_name'] == 'Magyarország' and p['age'] <= KOR and p['pa'] >= PA:
            csapat['talents'].append(sor + [p['club_name'] or 'Szabadon igazolható'])
        kapus = sor[4] == 'GK'
        kell = [i for i in range(47) if (i in KAPUSNAK if kapus else i >= KAPUS)]
        b = elozmeny.get(p['uid']) or b''
        honapok = [list(b[i:i + 47]) for i in range(0, len(b), 47)]
        most = [nyers[k] for k, _ in KEPESSEG]
        d = {'kep': {KEPESSEG[i][1]: valtozasok([h[i] for h in honapok] + [most[i]]) for i in kell}, 'honap': len(honapok)}
        d['rejtett'] = [{**szemely, **tul}[k] for k, _ in REJTETT]
        if p['transfer_value']: d['ertek'] = round(p['transfer_value'] * EURO)
        if p['ber']: d['ber'] = round(p['ber'] * EURO)
        if p['sveg']: d['szerzodes'] = p['sveg']
        if p['kolcson'] and p['szulo'] != p['club_uid']:
            d['kolcson'] = [p['club_name'], p['kveg']] if p['szulo'] == klub or not sajat else ['Debrecen', p['kveg']]
        s = c.execute('''SELECT sum(starts + substitute_appearances) m, sum(minutes) perc, sum(goals) g, sum(assists) gp,
            sum(average_rating * rated_appearances) / nullif(sum(rated_appearances), 0) atl
            FROM player_season_stats WHERE save_id = ? AND player_uid = ? AND kind = 'overall' ''', (sid, p['uid'])).fetchone()
        if s['m']: d['stat'] = [s['m'], s['perc'], s['g'], s['gp'], round(s['atl'], 2) if s['atl'] else None]
        adatok[nev] = d
        if sajat:
            v = szemelyiseg(szemely, tul)
            if v: szem[nev] = v
            else: kezzel.append(nev)

    J = lambda x: json.dumps(x, ensure_ascii=False)
    m = [x for x in olvas('meresek.json')['meresek'] if x['datum'] != datum] + [{'datum': datum, 'csapatok': csapat}]
    m.sort(key=lambda x: x['datum'])
    ir('meresek.json', '{\n  "meresek": [\n' + ',\n'.join('    {\n      "datum": ' + J(x['datum']) + ',\n      "csapatok": {\n' + ',\n'.join(
        '        ' + J(t) + ': [\n' + ',\n'.join('          ' + J(r) for r in l) + '\n        ]' for t, l in x['csapatok'].items()) + '\n      }\n    }' for x in m) + '\n  ]\n}')
    sz = [x for x in olvas('szemelyisegek.json')['leolvasasok'] if x['datum'] != datum]
    elozo = {}
    for x in sorted(sz, key=lambda x: x['datum']):
        if x['datum'] < datum: elozo.update(x['jatekosok'])
    sz = sorted(sz + [{'datum': datum, 'jatekosok': szem}], key=lambda x: x['datum'])
    ir('szemelyisegek.json', '{\n  "leolvasasok": [\n' + ',\n'.join('    {\n      "datum": ' + J(x['datum']) + (',\n      "forras": ' + J(x['forras']) if 'forras' in x else '') + ',\n      "jatekosok": {\n' + ',\n'.join(
        '        ' + J(n) + ': ' + J(v) for n, v in x['jatekosok'].items()) + '\n      }\n    }' for x in sz) + '\n  ]\n}')
    rt = (olvas('rejtett.json')['leolvasasok'] if (DATA / 'rejtett.json').exists() else [])
    rt = sorted([x for x in rt if x['datum'] != datum] + [{'datum': datum, 'jatekosok': {n: d['rejtett'] for n, d in adatok.items()}}], key=lambda x: x['datum'])
    ir('rejtett.json', '{\n"nevek": ' + J([n for _, n in REJTETT]) + ',\n"leolvasasok": [\n' + ',\n'.join('{"datum": ' + J(x['datum']) + ', "jatekosok": {\n' + ',\n'.join(
        J(n) + ': ' + json.dumps(v, separators=(',', ':')) for n, v in x['jatekosok'].items()) + '\n}}' for x in rt) + '\n]\n}')
    # pénzügyek: havi zárások, a legutóbbi 13 hónap (hónap, egyenleg, havi eredmény, átigazolási egyenleg: + bevétel, - kiadás)
    penz = c.execute('SELECT * FROM club_finances WHERE save_id = ? AND club_uid = ? ORDER BY month DESC LIMIT 13', (sid, klub)).fetchall()[::-1]
    e = lambda x: round((x or 0) * EURO)
    klubadat = {'honapok': [[p['month'][:7], e(p['balance']), e(p['net']), e(-p['net_transfers'])] for p in penz],
                'keret': e(penz[-1]['transfer_budget_remaining']), 'berkeret': e(penz[-1]['wage_budget_weekly']), 'berek': e(penz[-1]['wage_payroll_weekly'])}
    if datum == m[-1]['datum']:
        ir('scout.json', '{\n"datum": ' + J(datum) + ',\n"klub": ' + J(klubadat) + ',\n"rejtett": ' + J([n for _, n in REJTETT]) + ',\n"jatekosok": {\n' + ',\n'.join(
            J(n) + ': ' + json.dumps(d, ensure_ascii=False, separators=(',', ':')) for n, d in adatok.items()) + '\n}\n}')

    print(datum, {t: len(l) for t, l in csapat.items()}, len(elozmeny), 'havi előzmény')
    korabbi = [x for x in rt if x['datum'] < datum]
    valt = 0
    for t in ('debrecen', 'u19'):
        for n, *_ in csapat[t]:
            a = next((x['jatekosok'][n] for x in reversed(korabbi) if n in x['jatekosok']), None)
            l = [f'{k} {i} -> {j}' for (_, k), i, j in zip(REJTETT, a or [], adatok[n]['rejtett']) if i != j]
            valt += len(l)
            if l: print('  rejtett változás:', t, '|', n, '|', ', '.join(l))
    print(' ', valt, 'rejtett változás a két saját keretben,', sum(elozo.get(n, v) != v for n, v in szem.items()), 'személyiségváltozás')
    for n, v in szem.items():
        if elozo.get(n, v) != v: print('  SZEMÉLYISÉG VÁLTOZOTT (nézd meg a játékban is):', n, elozo[n], '->', v)
    for n in kezzel: print('  személyiség nem egyértelmű, a játékból kell leolvasni:', n, '| eddig:', elozo.get(n, '-'))
    if len(m) > 1 and m[-1]['datum'] == datum:
        regi = {r[0]: r for x in m[:-1] for l in x['csapatok'].values() for r in l}   # mindenkinél a legutóbbi korábbi sora
        for n, *r in {r[0]: r for l in csapat.values() for r in l}.values():
            if n in regi and (abs(regi[n][1] - r[0]) > 12 or regi[n][2] != r[1]): print('  nagy ugrás vagy más PA (névrokon?):', regi[n], '->', n, r)


if __name__ == '__main__':
    main()
