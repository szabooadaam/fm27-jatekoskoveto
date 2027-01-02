/* Debrecen Játékoskövető – a mérések a data/meresek.json, a többi adat a data/scout.json fájlból jön, a játékost a neve azonosítja. */
(function () {
  const $ = (s, el) => (el || document).querySelector(s);
  const $$ = (s, el) => Array.from((el || document).querySelectorAll(s));
  const store = {
    get(k) { try { return localStorage.getItem('jatekoskoveto.' + k); } catch (e) { return null; } },
    set(k, v) { try { localStorage.setItem('jatekoskoveto.' + k, v); } catch (e) { /* privát mód */ } },
  };
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => '&#' + c.charCodeAt(0) + ';');
  const TEAMS = { debrecen: 'Debrecen', u19: 'Debrecen U19', talents: 'Tehetségek' };
  // a Tehetségek fülön a klub neve áll a csapat helyén
  const teamName = (r) => (r.team === 'talents' ? r.club : TEAMS[r.team]);
  const COLS = [
    ['name', 'Név', '', 1], ['ca', 'CA', 'c-num', -1], ['pa', 'PA', 'c-num', -1],
    ['age', 'Kor', 'c-age', 1], ['pos', 'Poszt', 'c-pos', 1], ['delta', 'CA ±', 'c-delta', -1],
  ];
  const DAY = 864e5;
  const time = (d) => Date.parse(d + 'T00:00:00Z');
  const day = (d) => d.replace(/-/g, '.') + '.';
  const dec = (n) => n.toFixed(1).replace('.', ',');

  let M = [];                 // mérések időrendben
  const hist = new Map();     // név -> [{ i, date, team, ca, pa, age, pos, club? }]
  let scout = null;           // a legfrissebb mentés részletes adatai (data/scout.json)
  const persona = new Map();  // név -> [{ date, v }] személyiség-leolvasások időrendben
  let hiddenLog = null;       // a rejtett tulajdonságok mérésenként (data/rejtett.json)
  let team = 'home';          // az app mindig a Kezdőlapon indul
  let sort = { key: 'ca', dir: -1 };
  try { const s = JSON.parse(store.get('sort')); if (s && COLS.some((c) => c[0] === s.key) && Math.abs(s.dir) === 1) sort = s; } catch (e) { /* alapértelmezett */ }

  // ---------- sorok ----------
  // a változás a teljes fejlődés: a játékos legelső méréséhez képest értendő
  function rows(t) {
    const which = t || team;
    // a Tehetségek listája nem készült minden méréshez, ilyenkor a legutóbbi látszik
    let at = M.length - 1; if (which === 'talents') while (at > 0 && !M[at].csapatok.talents) at--;
    return (M[at].csapatok[which] || []).map(([name]) => {
      const h = hist.get(name).filter((r) => r.i <= at);
      const now = h[h.length - 1]; const isNew = h.length < 2; const base = h[0];
      return { name, ...now, base, isNew, delta: isNew ? null : now.ca - base.ca, dpa: isNew ? null : now.pa - base.pa };
    });
  }

  // a posztok a pályán hátulról előre rendeződnek
  const LINES = ['GK', 'D', 'D/WB', 'WB', 'DM', 'M', 'M/AM', 'AM', 'ST'];
  const line = (p) => { const k = p.split(',')[0].trim(); const base = LINES.includes(k) ? k : k.replace(/[RLC]+$/, ''); const i = LINES.indexOf(base); return i < 0 ? 99 : i; };
  function compare(x, y) {
    const k = sort.key; let r;
    if (k === 'delta' && (x.delta === null || y.delta === null)) { r = (x.delta === null) - (y.delta === null); if (r) return r; return x.name.localeCompare(y.name, 'hu'); }
    if (k === 'name') r = x.name.localeCompare(y.name, 'hu');
    else if (k === 'pos') r = line(x.pos) - line(y.pos) || x.pos.localeCompare(y.pos);
    else r = x[k] - y[k];
    return r * sort.dir || y.ca - x.ca || x.name.localeCompare(y.name, 'hu');
  }

  // ---------- kedvencek ----------
  const STAR = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3.500l2.600 5.400 5.900.800-4.300 4.100 1 5.900-5.200-2.800-5.200 2.800 1-5.900-4.300-4.100 5.900-.800z"/></svg>';
  const favs = () => { try { const l = JSON.parse(store.get('kedvencek')); return Array.isArray(l) ? l : []; } catch (e) { return []; } };
  const isFav = (name) => favs().includes(name);
  const mark = (name) => (isFav(name) ? '<span class="fav" role="img" aria-label="kedvenc">' + STAR + '</span>' : '');
  const starBtn = (name) => '<button type="button" class="star" data-fav="' + esc(name) + '" aria-pressed="' + isFav(name) + '" aria-label="Kedvenc: ' + esc(name) + '">' + STAR + '</button>';
  function toggleFav(b) {
    const name = b.dataset.fav; const on = !isFav(name);
    store.set('kedvencek', JSON.stringify(on ? favs().concat(name) : favs().filter((n) => n !== name)));
    b.setAttribute('aria-pressed', String(isFav(name)));
    const top = $('#list').scrollTop; render(); $('#list').scrollTop = top;
  }

  function change(d, cls) {
    const c = cls || '';
    if (d === null) return '<span class="d ' + c + '">új</span>';
    if (d === 0) return '<span class="d ' + c + '">0</span>';
    return '<span class="d ' + (d > 0 ? 'up ' : 'down ') + c + '">' + (d > 0 ? '▲ ' : '▼ ') + Math.abs(d) + '</span>';
  }

  // ---------- lista ----------
  const info = (name) => (scout && scout.jatekosok[name]) || {};
  const loan = (name) => info(name).kolcson;
  const under = (r) => { const k = team === 'talents' ? r.club : loan(r.name) ? 'kölcsönben: ' + loan(r.name)[0] : ''; return k ? '<small>' + esc(k) + '</small>' : ''; };
  function render() {
    $$('#tabbar button').forEach((x) => { if (x.dataset.go === team) x.setAttribute('aria-current', 'page'); else x.removeAttribute('aria-current'); });
    $('#lens').style.transform = 'translateX(' + ['home'].concat(Object.keys(TEAMS)).indexOf(team) * 100 + '%)';
    if (team === 'home') { home(); return; }
    const multi = M.length > 1;
    if (!multi && sort.key === 'delta') sort = { key: 'ca', dir: -1 };
    const list = rows().sort(compare);
    $('#title').textContent = TEAMS[team];
    const cols = COLS.filter((c) => multi || c[0] !== 'delta');
    const th = cols.map(([k, label, cls]) => {
      const on = sort.key === k;
      return '<th scope="col" class="' + cls + '"' + (on ? ' aria-sort="' + (sort.dir > 0 ? 'ascending' : 'descending') + '"' : '') + '><button type="button" data-sort="' + k + '">' + label + (on ? '<span aria-hidden="true">' + (sort.dir > 0 ? '▲' : '▼') + '</span>' : '') + '</button></th>';
    }).join('');
    const tr = list.map((r) => '<tr data-name="' + esc(r.name) + '"><td><button type="button" class="pname">' + esc(r.name) + mark(r.name) + under(r) + '</button></td><td class="ca">' + r.ca + '</td><td>' + r.pa + (multi && r.dpa ? change(r.dpa, 'small') : '') + '</td><td>' + r.age + '</td><td class="pos">' + esc(r.pos) + '</td>' + (multi ? '<td>' + change(r.delta) + '</td>' : '') + '</tr>').join('');
    $('#list').innerHTML = list.length ? '<table id="players"><thead><tr>' + th + '</tr></thead><tbody>' + tr + '</tbody></table>' : '<p class="msg">Ehhez a csapathoz ebben a mérésben nincs adat.</p>';
  }

  // ---------- kezdőlap ----------
  function home() {
    $('#title').textContent = 'Kezdőlap';
    const first = rows('debrecen'); const u19 = rows('u19'); const club = first.concat(u19);
    const own = first.filter((r) => !loan(r.name)); const now = M[M.length - 1];
    const avg = (l, k) => l.reduce((a, r) => a + r[k], 0) / l.length;
    const row = (name, sub, val) => '<li><button type="button" class="hrow" data-open="' + esc(name) + '"><span><b>' + esc(name) + mark(name) + '</b><small>' + sub + '</small></span><span class="hv">' + val + '</span></button></li>';
    const card = (title, side, body) => '<section class="card hcard"><div class="shead"><h3>' + title + '</h3><span>' + side + '</span></div>' + body + '</section>';
    const about = (r) => r.age + ' éves · ' + esc(r.pos) + (r.team === 'u19' ? ' · U19' : '');
    let html = '';

    const worth = own.reduce((a, r) => a + (info(r.name).ertek || 0), 0);
    html += card('A keret', day(now.datum), cells([['Játékos', own.length], ['Átlag CA', dec(avg(own, 'ca'))], ['Átlag PA', dec(avg(own, 'pa'))], ['Átlagkor', dec(avg(own, 'age'))]].concat(worth ? [['Érték', euro(worth)]] : [])));

    const up = risers().filter((x) => x.t !== 'talents').slice(0, 4);
    if (up.length) html += card('Kiugróan fejlődtek', 'fél év alatt · CA', '<ul>' + up.map((x) => row(x.name, about(x.now) + ' · ' + ym(x.from.date) + ' óta', x.now.ca + ' ' + change(x.d))).join('') + '</ul>');

    // az idény legjobbjai: csak a Debrecen tétmeccsei, a kölcsönadottak nélkül
    const st = club.filter((r) => info(r.name).stat && !loan(r.name)).map((r) => ({ r, s: info(r.name).stat }));
    const top = (i, ok) => st.filter((x) => x.s[i] && ok(x)).sort((a, b) => b.s[i] - a.s[i] || a.s[1] - b.s[1])[0];
    const best = [['Legtöbb gól', 2, (v) => v], ['Legtöbb gólpassz', 3, (v) => v], ['Legjobb átlag (legalább 10 meccs)', 4, (v) => v.toFixed(2).replace('.', ',')], ['Legtöbb perc', 1, (v) => v.toLocaleString('hu-HU')]]
      .map(([label, i, f]) => { const x = top(i, (q) => i !== 4 || q.s[0] >= 10); return x ? row(x.r.name, label, f(x.s[i])) : ''; }).join('');
    if (best) html += card('Az idény legjobbjai', 'tétmeccsek', '<ul>' + best + '</ul>');

    const hope = club.filter((r) => r.age <= 21).sort((a, b) => b.pa - a.pa || b.ca - a.ca).slice(0, 4);
    if (hope.length) html += card('Legnagyobb ígéretek', '21 évesig · CA / PA', '<ul>' + hope.map((r) => row(r.name, about(r), r.ca + ' / ' + r.pa)).join('') + '</ul>');

    const ends = club.filter((r) => info(r.name).szerzodes && time(info(r.name).szerzodes) - time(now.datum) < 550 * DAY).sort((a, b) => time(info(a.name).szerzodes) - time(info(b.name).szerzodes) || b.ca - a.ca).slice(0, 5);
    if (ends.length) html += card('Lejáró szerződések', 'másfél éven belül', '<ul>' + ends.map((r) => row(r.name, about(r) + ' · CA ' + r.ca, day(info(r.name).szerzodes))).join('') + '</ul>');

    const f = scout && scout.klub; let line = null;
    if (f) {
      const h = f.honapok.map(([m, v, net, tr]) => ({ date: m + '-01', v, net, tr })); const e = h[h.length - 1];
      const y0 = h[0]; const W = 340; const L = 8; const R = 66; const T = 12; const B = 56; const vs = h.map((q) => q.v); const lo = Math.min(...vs); const range = Math.max(1, Math.max(...vs) - lo);
      const x = (q) => L + (time(q.date) - time(y0.date)) / (time(e.date) - time(y0.date)) * (W - R - L); const y = (q) => B - (q.v - lo) / range * (B - T);
      const plus = (v) => '<span class="' + (v > 0 ? 'pos' : v < 0 ? 'neg' : '') + '">' + (v > 0 ? '+' : v < 0 ? '−' : '') + euro(Math.abs(v)) + '</span>';
      // az idény júliusban kezdődik
      const start = (+e.date.slice(5, 7) >= 7 ? e.date.slice(0, 4) : e.date.slice(0, 4) - 1) + '-07-01';
      const season = h.filter((q) => q.date >= start); const sum = (l, k) => l.reduce((a, q) => a + q[k], 0); const use = Math.round(f.berek / f.berkeret * 100);
      line = { h, x, W, text: (q) => euro(q.v) };
      html += card('Pénzügyek', ym(e.date) + ' havi zárás', cells([['Egyenleg', euro(e.v)], ['Átigazolási keret', euro(f.keret)]])
        + '<div class="chart" id="money"><svg viewBox="0 0 ' + W + ' 82" role="img" aria-label="Az egyenleg az elmúlt egy évben"><line class="grid" x1="' + L + '" x2="' + (W - R) + '" y1="62" y2="62"/><line class="cross" y1="6" y2="62" visibility="hidden"/><g class="s-ca"><path d="' + h.map((q, i) => (i ? 'L' : 'M') + x(q).toFixed(1) + ' ' + y(q).toFixed(1)).join('') + '"/><circle cx="' + x(e) + '" cy="' + y(e).toFixed(1) + '" r="4.5"/></g><text class="end" x="' + (x(e) + 9) + '" y="' + (y(e) + 4).toFixed(1) + '">' + euro(e.v) + '</text><text x="' + L + '" y="78">' + ym(y0.date) + '</text><text x="' + (W - R) + '" y="78" text-anchor="end">' + ym(e.date) + '</text></svg><div class="tip" hidden></div></div>'
        + '<div class="wage"><p>Bérkeret kihasználva: <b>' + use + '%</b></p><span class="bar" aria-hidden="true"><b style="width:' + Math.min(100, use) + '%"></b></span><p>' + euro(f.berek) + ' / ' + euro(f.berkeret) + ' hetente</p></div>'
        + cells([['Idei eredmény', plus(sum(season, 'net'))], ['Idei átigazolások', plus(sum(season, 'tr'))]]));
    }
    $('#list').innerHTML = '<div class="home">' + html + '</div>';
    if (line) bindChart($('#money'), line.h, line);
  }

  // ---------- grafikon ----------
  function chart(h) {
    const W = 340; const H = 210; const L = 30; const R = 62; const T = 18; const B = 28;
    let lo = Math.floor((Math.min(...h.map((r) => r.ca)) - 4) / 10) * 10;
    let hi = Math.ceil((Math.max(...h.map((r) => r.pa)) + 4) / 10) * 10;
    lo = Math.max(0, lo); hi = Math.min(200, hi);
    const step = hi - lo > 80 ? 40 : hi - lo > 40 ? 20 : 10;
    lo = Math.floor(lo / step) * step;
    const t0 = time(h[0].date); const t1 = time(h[h.length - 1].date);
    const x = (r) => (t1 === t0 ? (L + W - R) / 2 : L + 8 + (time(r.date) - t0) / (t1 - t0) * (W - R - L - 8));
    const y = (v) => T + (hi - v) / (hi - lo) * (H - T - B);
    let s = '';
    for (let v = lo; v <= hi; v += step) s += '<line class="grid" x1="' + L + '" x2="' + (W - R) + '" y1="' + y(v) + '" y2="' + y(v) + '"/><text x="' + (L - 6) + '" y="' + (y(v) + 4) + '" text-anchor="end">' + v + '</text>';
    s += '<line class="cross" y1="' + T + '" y2="' + (H - B) + '" visibility="hidden"/>';
    ['pa', 'ca'].forEach((k) => {
      s += '<g class="s-' + k + '"><path d="' + h.map((r, i) => (i ? 'L' : 'M') + x(r).toFixed(1) + ' ' + y(r[k]).toFixed(1)).join('') + '"/>';
      h.forEach((r) => { s += '<circle cx="' + x(r).toFixed(1) + '" cy="' + y(r[k]).toFixed(1) + '" r="5"/>'; });
      s += '</g>';
    });
    const e = h[h.length - 1]; let yp = y(e.pa); let yc = y(e.ca);
    if (yc - yp < 15) { const m = (yc + yp) / 2; yp = m - 7.5; yc = m + 7.5; }   // a két felirat ne érjen össze
    s += '<text class="end" x="' + (x(e) + 10) + '" y="' + (yp + 4) + '">PA ' + e.pa + '</text><text class="end" x="' + (x(e) + 10) + '" y="' + (yc + 4) + '">CA ' + e.ca + '</text>';
    const month = (d) => d.slice(0, 7).replace('-', '.') + '.';
    if (h.length === 1) s += '<text x="' + x(e) + '" y="' + (H - 8) + '" text-anchor="middle">' + month(e.date) + '</text>';
    else s += '<text x="' + L + '" y="' + (H - 8) + '">' + month(h[0].date) + '</text><text x="' + x(e) + '" y="' + (H - 8) + '" text-anchor="middle">' + month(e.date) + '</text>';
    return { svg: '<svg viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="A CA és a PA alakulása; a pontos értékek a lenti táblázatban">' + s + '</svg>', x, W };
  }

  function bindChart(box, h, c) {
    const tip = $('.tip', box); const cross = $('.cross', box);
    const show = (e) => {
      const w = box.clientWidth; const px = (e.clientX - box.getBoundingClientRect().left) / w * c.W;
      const r = h.reduce((m, q) => (Math.abs(c.x(q) - px) < Math.abs(c.x(m) - px) ? q : m));
      tip.hidden = false; tip.innerHTML = '<b>' + day(r.date) + '</b><br>' + (c.text ? c.text(r) : 'PA ' + r.pa + '<br>CA ' + r.ca);
      const left = c.x(r) / c.W * w;
      tip.style.left = (left > w / 2 ? left - tip.offsetWidth - 12 : left + 12) + 'px';
      cross.setAttribute('x1', c.x(r)); cross.setAttribute('x2', c.x(r)); cross.setAttribute('visibility', 'visible');
    };
    const hide = () => { tip.hidden = true; cross.setAttribute('visibility', 'hidden'); };
    box.addEventListener('pointermove', show); box.addEventListener('pointerdown', show);
    box.addEventListener('pointerleave', hide); box.addEventListener('pointercancel', hide);
  }

  // ---------- a fejlődés üteme ----------
  // Mini idővonal: minél meredekebb a CA-görbe, annál gyorsabb a fejlődés; alatta a havi átlag mérésről mérésre.
  const perMonth = (n) => (Math.abs(n) < 0.05 ? '0' : (n > 0 ? '+' : '−') + dec(Math.abs(n)));
  function pace(all) {
    // a sűrű mérések között egy-egy CA-pont is ugrásnak látszana: itt legalább két hónap van két pont között
    const h = [];
    all.slice().reverse().forEach((r) => { if (!h.length || time(h[0].date) - time(r.date) >= 60 * DAY) h.unshift(r); });
    if (h.length < 2) return null;
    const seg = h.slice(1).map((r, i) => { const m = (time(r.date) - time(h[i].date)) / DAY / 30.44; return { m, v: (r.ca - h[i].ca) / m }; });
    const now = seg[seg.length - 1]; const prev = seg[seg.length - 2];
    let word = '';
    if (now.v < 0) word = 'csökken';
    else if (prev) {
      // a CA egész szám: csak a kerekítésnél nagyobb eltérés számít gyorsulásnak vagy lassulásnak
      const noise = 0.5 / now.m + 0.5 / prev.m; const d = now.v - prev.v;
      word = d > noise ? 'gyorsul' : d < -noise ? 'lassul' : now.v === 0 && prev.v === 0 ? 'nem változik' : 'egyenletes';
    }
    const W = 340; const H = 108; const L = 8; const R = 40; const T = 12; const B = 60;
    const cas = h.map((r) => r.ca); const mid = (Math.max(...cas) + Math.min(...cas)) / 2;
    const range = Math.max(8, Math.max(...cas) - Math.min(...cas));   // egy-két pont ne tűnjön ugrásnak
    const t0 = time(h[0].date); const t1 = time(h[h.length - 1].date);
    const x = (r) => L + (time(r.date) - t0) / (t1 - t0) * (W - R - L);
    const y = (r) => (T + B) / 2 - (r.ca - mid) / range * (B - T);
    // monoton görbe: simán megy át a méréseken, de nem lő túl rajtuk
    const k = seg.map((s, i) => (y(h[i + 1]) - y(h[i])) / (x(h[i + 1]) - x(h[i])));
    const g = h.map((r, i) => (i === 0 ? k[0] : i === h.length - 1 ? k[i - 1] : k[i - 1] * k[i] <= 0 ? 0 : 2 * k[i - 1] * k[i] / (k[i - 1] + k[i])));
    const n = (v) => v.toFixed(1);
    let d = 'M' + n(x(h[0])) + ' ' + n(y(h[0]));
    for (let i = 0; i < k.length; i++) {
      const dx = (x(h[i + 1]) - x(h[i])) / 3;
      d += 'C' + [x(h[i]) + dx, y(h[i]) + g[i] * dx, x(h[i + 1]) - dx, y(h[i + 1]) - g[i + 1] * dx, x(h[i + 1]), y(h[i + 1])].map(n).join(' ');
    }
    const e = h[h.length - 1]; const base = B + 8;
    let s = '<line class="grid" x1="' + L + '" x2="' + (W - R) + '" y1="' + base + '" y2="' + base + '"/>';
    h.forEach((r) => { s += '<line class="grid" x1="' + n(x(r)) + '" x2="' + n(x(r)) + '" y1="' + n(y(r)) + '" y2="' + (base + 20) + '"/>'; });
    s += '<line class="cross" y1="' + (T - 6) + '" y2="' + base + '" visibility="hidden"/>';
    s += '<g class="s-ca"><path class="area" d="' + d + 'L' + n(x(e)) + ' ' + base + 'L' + n(x(h[0])) + ' ' + base + 'Z"/><path d="' + d + '"/>';
    h.forEach((r) => { s += '<circle cx="' + n(x(r)) + '" cy="' + n(y(r)) + '" r="4.5"/>'; });
    s += '</g><text class="end" x="' + (x(e) + 9) + '" y="' + n(y(e) + 4) + '">' + e.ca + '</text>';
    seg.forEach((q, i) => {
      const w = x(h[i + 1]) - x(h[i]);
      if (w >= 30) s += '<text class="rate" x="' + n(x(h[i]) + w / 2) + '" y="' + (base + 15) + '" text-anchor="middle">' + perMonth(q.v) + '</text>';
    });
    const month = (q) => q.slice(0, 7).replace('-', '.') + '.';
    s += '<text x="' + L + '" y="' + (H - 4) + '">' + month(h[0].date) + '</text><text x="' + (W - R) + '" y="' + (H - 4) + '" text-anchor="end">' + month(e.date) + '</text>';
    const label = (word ? word + ' · ' : '') + 'most ' + perMonth(now.v) + ' CA/hó';
    return { h, x, W, html: '<div class="card pace"><div class="shead"><h3>A fejlődés üteme</h3><span>' + (word ? '<b>' + word + '</b> · ' : '') + 'most ' + perMonth(now.v) + ' CA/hó</span></div><div class="chart" id="pace"><svg viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="A fejlődés üteme: ' + label + '">' + s + '</svg><div class="tip" hidden></div></div><p class="hint">A számok a havi átlagos CA-változást mutatják két pont között.</p></div>' };
  }

  // ---------- képességek ----------
  // A mentés havonta tárolja a képességeket 1–100-as skálán: [kezdőérték, hónapindex, új érték, ...].
  // Az utolsó pont a mentés napja, előtte minden pont egy hónap elseje.
  const GROUPS = {
    Technikai: ['Beadás', 'Befejezés', 'Cselezés', 'Emberfogás', 'Fejelés', 'Labdakezelés', 'Passz', 'Szerelés', 'Távoli lövések', 'Technika'],
    Pontrúgások: ['Büntetőrúgás', 'Hosszú bedobás', 'Szabadrúgások', 'Szögletek'],
    Mentális: ['Aggresszió', 'Bátorság', 'Csapatmunka', 'Döntések', 'Eltökéltség', 'Helyezkedés', 'Higgadtság', 'Koncentráció', 'Labda nélküli helyezkedés', 'Megérzés', 'Meglátás', 'Munkabírás', 'Ösztön', 'Vezetői készség'],
    Fizikai: ['Állóképesség', 'Egyensúly', 'Erő', 'Gyorsaság', 'Gyorsulás', 'Mozgékonyság', 'Természetes erőnlét', 'Ugrásmagasság'],
  };
  const GK_GROUPS = {
    Kapusképességek: ['Egy az egy ellen', 'Kapu előtti terület uralása', 'Kidobás', 'Kifutás', 'Kirúgás', 'Kommunikáció', 'Labdabiztosság', 'Labdakezelés', 'Öklözés', 'Passz', 'Reflexek', 'Súlypontemelkedés', 'Szeszélyesség'],
    Technikai: ['Büntetőrúgás', 'Szabadrúgások', 'Technika'], Mentális: GROUPS.Mentális, Fizikai: GROUPS.Fizikai,
  };
  const point = (raw) => Math.max(1, Math.floor((raw + 2) / 5));   // a játékban látható 1–20-as érték
  const signed = (n) => (n > 0 ? '+' : n < 0 ? '−' : '±') + Math.abs(n);
  const ym = (d) => d.slice(0, 7).replace('-', '.') + '.';
  function monthly(name) {
    const p = info(name); if (!p.kep) return null;
    const n = p.honap + 1; const last = scout.datum.slice(0, 4) * 12 + +scout.datum.slice(5, 7) - 1;
    const dates = Array.from({ length: n }, (_, i) => { const m = last - (n - 2 - i); return i === n - 1 ? scout.datum : Math.floor(m / 12) + '-' + String(m % 12 + 1).padStart(2, '0') + '-01'; });
    const line = {};
    Object.entries(p.kep).forEach(([k, c]) => { const l = [c[0]]; let j = 1; for (let i = 1; i < n; i++) { if (c[j] === i) { l.push(c[j + 1]); j += 2; } else l.push(l[i - 1]); } line[k] = l; });
    return { n, dates, line, groups: line.Reflexek ? GK_GROUPS : GROUPS };
  }
  // a legnagyobb lépések a megadott nap óta, a látható 1–20-as skálán
  function leaps(name, from, count) {
    const s = monthly(name); if (!s || s.n < 2) return [];
    const at = Math.max(0, s.dates.findIndex((d) => d >= from));
    return Object.entries(s.line).map(([k, l]) => ({ k, d: point(l[s.n - 1]) - point(l[at]), raw: l[s.n - 1] - l[at] })).filter((x) => x.d > 0).sort((a, b) => b.d - a.d || b.raw - a.raw).slice(0, count);
  }
  const spark = (l, d) => {
    const lo = Math.min(...l); const range = Math.max(10, Math.max(...l) - lo);
    return '<svg class="spark ' + (d > 0 ? 'up' : d < 0 ? 'down' : '') + '" viewBox="0 0 64 18" preserveAspectRatio="none" aria-hidden="true"><path d="' + l.map((v, i) => (i ? 'L' : 'M') + (1 + i / (l.length - 1) * 62).toFixed(1) + ' ' + (16 - (v - lo) / range * 14).toFixed(1)).join('') + '"/></svg>';
  };
  function skillCards(name) {
    const s = monthly(name); if (!s) return null;
    const multi = s.n > 1; const keys = Array.from(new Set(Object.values(s.groups).flat()));
    const diff = (k) => point(s.line[k][s.n - 1]) - point(s.line[k][0]);
    const up = keys.filter((k) => diff(k) > 0).length; const down = keys.filter((k) => diff(k) < 0).length;
    const mean = (l, i) => l.reduce((a, k) => a + s.line[k][i] / 5, 0) / l.length;
    const groups = Object.entries(s.groups).map(([g, l]) => {
      const now = mean(l, s.n - 1); const d = now - mean(l, 0);
      return '<div class="card skills' + (l.some(diff) ? '' : ' same') + '"><div class="shead"><h3>' + g + '</h3><span>átlag ' + dec(now) + (multi && Math.abs(d) >= 0.05 ? ' <span class="d ' + (d > 0 ? 'up' : 'down') + '">' + (d > 0 ? '+' : '−') + dec(Math.abs(d)) + '</span>' : '') + '</span></div><ul>'
        + l.map((k) => {
          const v = point(s.line[k][s.n - 1]); const d1 = diff(k);
          const steps = s.line[k].map((q, i, a) => (i && point(q) !== point(a[i - 1]) ? ym(s.dates[i]) + ' ' + point(a[i - 1]) + ' → ' + point(q) : '')).filter(Boolean);
          const row = '<span>' + k + '</span>' + (multi ? spark(s.line[k], d1) : '<span class="bar" aria-hidden="true"><b style="width:' + v * 5 + '%"></b></span>') + '<span class="sv">' + v + '</span><span class="sd">' + (d1 ? change(d1) : '') + '</span>';
          return '<li' + (d1 ? '' : ' class="same"') + '>' + (steps.length ? '<button type="button" class="srow" aria-expanded="false">' + row + '</button><p class="steps" hidden>' + steps.join(' · ') + '</p>' : '<div class="srow">' + row + '</div>') + '</li>';
        }).join('') + '</ul></div>';
    }).join('');
    // az összes képesség átlaga hónapról hónapra
    let line = null; let card = '';
    if (multi) {
      const h = s.dates.map((date, i) => ({ date, v: mean(keys, i) }));
      const W = 340; const L = 8; const R = 46; const T = 12; const B = 62; const vs = h.map((q) => q.v); const lo = Math.min(...vs); const range = Math.max(1, Math.max(...vs) - lo);
      const t0 = time(h[0].date); const t1 = time(scout.datum);
      const x = (q) => L + (time(q.date) - t0) / (t1 - t0) * (W - R - L); const y = (q) => B - (q.v - lo) / range * (B - T); const e = h[h.length - 1];
      const half = new Date(time(scout.datum)); half.setUTCMonth(half.getUTCMonth() - 6);
      const best = leaps(name, half.toISOString().slice(0, 8) + '01', 4); const all = e.v - h[0].v;
      line = { h, x, W, text: (q) => 'átlag ' + q.v.toFixed(2).replace('.', ',') };
      card = '<div class="card pace"><div class="shead"><h3>Képességek havonta</h3><span>átlag <b>' + dec(e.v) + '</b>' + (Math.abs(all) >= 0.05 ? ' (' + (all > 0 ? '+' : '−') + dec(Math.abs(all)) + ')' : '') + '</span></div><div class="chart" id="months"><svg viewBox="0 0 ' + W + ' 88" role="img" aria-label="Az összes képesség átlaga hónapról hónapra"><line class="grid" x1="' + L + '" x2="' + (W - R) + '" y1="68" y2="68"/><line class="cross" y1="6" y2="68" visibility="hidden"/><g class="s-ca"><path d="' + h.map((q, i) => (i ? 'L' : 'M') + x(q).toFixed(1) + ' ' + y(q).toFixed(1)).join('') + '"/><circle cx="' + x(e).toFixed(1) + '" cy="' + y(e).toFixed(1) + '" r="4.5"/></g><text class="end" x="' + (x(e) + 9) + '" y="' + (y(e) + 4).toFixed(1) + '">' + dec(e.v) + '</text><text x="' + L + '" y="84">' + ym(h[0].date) + '</text><text x="' + (W - R) + '" y="84" text-anchor="end">' + ym(e.date) + '</text></svg><div class="tip" hidden></div></div>'
        + '<p class="hint">' + (best.length ? 'Az utolsó fél év legnagyobb lépései: ' + best.map((q) => '<b>' + q.k + ' +' + q.d + '</b>').join(', ') + '.' : 'Az utolsó fél évben egyik képesség sem lépett feljebb.') + '</p></div>';
    }
    return { line, card, html: '<section id="skills" aria-label="Képességek"><div class="shead top"><h3>Képességek</h3><span>' + (up ? '<span class="d up">▲ ' + up + '</span> ' : '') + (down ? '<span class="d down">▼ ' + down + '</span> ' : '') + (!multi ? 'mostani értékek (1–20)' : up + down ? keys.length + '-ból változott' : 'nincs változás') + '</span></div>'
      + (multi ? '<p class="hint">Változás ' + ym(s.dates[0]) + ' óta. Koppints egy sorra, és látod, mikor lépett.</p>' : '')
      + (up + down ? '<div class="seg" role="group" aria-label="Képességek szűrése" style="--n:2"><span class="seg-thumb"></span><button type="button" data-skill="all" aria-pressed="true">Mind</button><button type="button" data-skill="changed" aria-pressed="false">Csak a változók</button></div>' : '') + groups + '</section>' };
  }

  // ---------- adatok, idény, rejtett tulajdonságok ----------
  const euro = (n) => (n >= 1e6 ? dec(n / 1e6) + ' M €' : n >= 1e4 ? Math.round(n / 1e3) + ' ezer €' : n.toLocaleString('hu-HU') + ' €');
  const cells = (l) => '<dl class="cells">' + l.map(([k, v]) => '<div><dt>' + k + '</dt><dd>' + v + '</dd></div>').join('') + '</dl>';
  function infoCards(name, gk) {
    const p = info(name); if (!p.kep) return '';
    const a = [['Érték', p.ertek ? euro(p.ertek) : '–'], ['Fizetés / hét', p.ber ? euro(p.ber) : '–'], ['Szerződés', p.szerzodes ? day(p.szerzodes) : '–']];
    const st = p.stat; const n = (v) => v.toLocaleString('hu-HU');
    const b = st ? [['Meccs', st[0]], ['Perc', n(st[1])]].concat(gk ? [] : [['Gól', st[2]], ['Gólpassz', st[3]]], [['Átlag', st[4] ? st[4].toFixed(2).replace('.', ',') : '–']]) : null;
    return '<div class="card facts">' + cells(a) + (p.kolcson ? '<p class="hint">Kölcsönben: <b>' + esc(p.kolcson[0]) + '</b>' + (p.kolcson[1] ? ', ' + day(p.kolcson[1]) + '-ig' : '') + '</p>' : '')
      + '<h3>Idei idény</h3>' + (b ? cells(b) : '<p class="hint">Tétmeccsen még nem játszott.</p>') + '</div>';
  }
  // a rejtett értékek változásai mérésről mérésre, a legfrissebb elöl
  function shifts(name) {
    if (!hiddenLog) return [];
    const l = hiddenLog.leolvasasok.filter((x) => x.jatekosok[name]);
    return l.map((x, i) => {
      if (!i) return null; const a = l[i - 1].jatekosok[name];
      const list = hiddenLog.nevek.map((k, j) => ({ k, from: a[j], to: x.jatekosok[name][j] })).filter((q) => q.from !== q.to);
      return list.length ? { name, date: x.datum, prev: l[i - 1].datum, list } : null;
    }).filter(Boolean).reverse();
  }
  const SEEN = new Set(['Eltökéltség', 'Vezetői készség']);   // ezek a képességek között is ott vannak
  // ugyanolyan sorok, mint a képességeknél: görbe, érték, teljes változás, koppintásra minden lépés
  function hiddenCard(name) {
    const p = info(name); if (!p.rejtett) return '';
    const log = hiddenLog ? hiddenLog.leolvasasok.filter((x) => x.jatekosok[name]) : []; const multi = log.length > 1;
    let moved = 0;
    const list = scout.rejtett.map((k, i) => {
      if (SEEN.has(k)) return '';
      const l = multi ? log.map((x) => x.jatekosok[name][i]) : [p.rejtett[i]]; const v = p.rejtett[i]; const d = v - l[0];
      const steps = l.map((q, j) => (j && q !== l[j - 1] ? day(log[j].datum) + ' ' + l[j - 1] + ' → ' + q + ' ' + change(q - l[j - 1]) : '')).filter(Boolean);
      if (steps.length) moved++;
      const row = '<span>' + k + '</span>' + (multi ? spark(l.map((q) => q * 5), d) : '<span class="bar" aria-hidden="true"><b style="width:' + v * 5 + '%"></b></span>') + '<span class="sv">' + v + '</span><span class="sd">' + (d ? change(d) : '') + '</span>';
      return '<li>' + (steps.length ? '<button type="button" class="srow" aria-expanded="false">' + row + '</button><p class="steps" hidden>' + steps.join('<br>') + '</p>' : '<div class="srow">' + row + '</div>') + '</li>';
    }).join('');
    return '<div class="card skills hid"><div class="shead"><h3>Rejtett tulajdonságok</h3><span>' + (multi ? 'változás ' + day(log[0].datum) + ' óta' : '1–20') + '</span></div><ul>' + list + '</ul><p class="hint">' + (moved ? 'Koppints egy megváltozott sorra, és látod az összes lépést. ' : '') + 'A sérülékenységnél, a durvaságnál és a botrányosságnál az alacsony a jó.</p></div>';
  }

  // ---------- személyiség ----------
  // Változás: két egymás utáni leolvasás között más a személyiség; az első leolvasás a kiindulás.
  const swaps = (name) => (persona.get(name) || []).map((q, i, l) => (i && q.v !== l[i - 1].v ? { name, date: q.date, from: l[i - 1].v, to: q.v, prev: l[i - 1].date } : null)).filter(Boolean).reverse();
  const swapText = (s) => '<span class="swap"><span class="was">' + esc(s.from) + '</span> → <b>' + esc(s.to) + '</b></span>';
  function personaCard(name) {
    const l = persona.get(name);
    if (!l) return persona.size && hist.get(name).some((q) => q.team !== 'talents') && info(name).rejtett ? '<div class="card persona"><div class="shead"><h3>Személyiség</h3></div><p class="pv">Nem egyértelmű</p><p class="hint">A rejtett értékekből nem lehet biztosan megállapítani.</p></div>' : '';
    const now = l[l.length - 1]; const ch = swaps(name); const read = l.some((q) => q.read && q.v === now.v);
    return '<div class="card persona"><div class="shead"><h3>Személyiség</h3><span>állapot: ' + day(now.date) + '</span></div><p class="pv">' + esc(now.v) + '</p>'
      + (ch.length ? '<ul aria-label="Személyiségváltozások">' + ch.map((s) => '<li>' + swapText(s) + '<span class="when">' + day(s.prev) + ' és ' + day(s.date) + ' között változott</span></li>').join('') + '</ul>' : '') + (read ? '' : '<p class="hint">A rejtett értékekből számolva, a játékban nem ellenőrzött.</p>') + '</div>';
  }

  // ---------- harang: személyiség, rejtett tulajdonságok, kiugró fejlődők ----------
  // Kiugró: fél év alatt (a hozzá legközelebbi, 150–215 napos méréshez képest) legalább 10 CA, legalább 110-es PA mellett.
  const RISE = 10; const RISE_PA = 110;
  function risers() {
    const names = new Set(); const out = [];
    Object.keys(TEAMS).forEach((t) => rows(t).forEach((r) => {
      if (names.has(r.name) || r.i !== M.length - 1) return; names.add(r.name);
      const age = (q) => (time(r.date) - time(q.date)) / DAY;
      const base = hist.get(r.name).filter((q) => age(q) >= 150 && age(q) <= 215).sort((a, b) => Math.abs(age(a) - 183) - Math.abs(age(b) - 183))[0]; if (!base) return;
      const d = r.ca - base.ca;
      if (r.pa >= RISE_PA && d >= RISE) out.push({ name: r.name, date: r.date, from: base, now: r, d, t });
    }));
    return out.sort((a, b) => b.d - a.d || b.now.pa - a.now.pa);
  }
  // Friss fejlődés: a két utolsó mérés között nőtt a CA, és vagy a növekedés üteme éri el a kiugró szintet (legalább 2 CA), vagy a játékos fél éve kiugró.
  function gains() {
    const names = new Set(); const half = new Map(risers().map((x) => [x.name, x])); const out = [];
    Object.keys(TEAMS).forEach((t) => rows(t).forEach((r) => {
      if (names.has(r.name) || r.i !== M.length - 1) return; names.add(r.name);
      const h = hist.get(r.name); const from = h[h.length - 2]; if (!from) return;
      const d = r.ca - from.ca; const need = Math.max(2, Math.ceil(RISE * (time(r.date) - time(from.date)) / DAY / 183));
      if (d > 0 && r.pa >= RISE_PA && (d >= need || half.has(r.name))) out.push({ name: r.name, date: r.date, from, now: r, d, half: half.get(r.name) });
    }));
    return out.sort((a, b) => b.d - a.d || b.now.pa - a.now.pa);
  }
  const news = $('#news');
  // a később felvett három érték külön jelölést kap, hogy egy korábban már törölt értesítés se rejtse el őket
  const LATER = new Set(['Botrányosság', 'Eltökéltség', 'Vezetői készség']);
  // ugyanaz a fejlődő csak akkor számít újnak, ha a CA-ja azóta tovább nőtt
  const key = (s) => (s.now ? s.date + '|' + s.name + '|CA' + s.now.ca : s.date + '|' + s.name + '|' + (s.list ? 'rejtett' + s.list.filter((q) => LATER.has(q.k)).map((q) => '|' + q.k).join('') : s.to));
  const byDate = (a, b) => time(b.date) - time(a.date) || a.name.localeCompare(b.name, 'hu');
  const keys = (k) => { try { const l = JSON.parse(store.get(k)); return new Set(Array.isArray(l) ? l : []); } catch (e) { return new Set(); } };
  function alerts() {
    // csak a legutóbbi frissítés változásai; a korábbiak a játékos lapján maradnak meg
    const last = M.length ? M[M.length - 1].datum : ''; const gone = keys('torolt'); const live = (l) => l.filter((x) => x.date === last && !gone.has(key(x)));
    return {
      swaps: live(Array.from(persona.keys()).flatMap(swaps).sort(byDate)),
      up: live(M.length ? gains() : []),
      shifts: live(hiddenLog ? Array.from(new Set(hiddenLog.leolvasasok.flatMap((x) => Object.keys(x.jatekosok)))).flatMap(shifts).sort(byDate) : []),
    };
  }
  const flat = (a) => a.swaps.concat(a.up, a.shifts);
  function badge() {
    const s = keys('latott'); const n = flat(alerts()).filter((x) => !s.has(key(x))).length;
    $('#badge').hidden = !n; $('#badge').textContent = n > 99 ? '99+' : n;
    $('#bell').setAttribute('aria-label', 'Értesítések' + (n ? ', ' + n + ' új' : ''));
  }
  const homeTeam = (name) => (M.length ? [team].concat(Object.keys(TEAMS)).find((t) => rows(t).some((r) => r.name === name)) : undefined);
  const where = (name) => { const h = hist.get(name); return h ? esc(teamName(h[h.length - 1])) : ''; };
  function drawNews(fresh) {
    const a = alerts();
    const item = (x, body) => {
      const inner = '<strong>' + esc(x.name) + '</strong>' + mark(x.name) + (fresh.has(key(x)) ? '<span class="new">új</span>' : '') + body;
      return '<li class="swipe" data-key="' + esc(key(x)) + '"><span class="bin" aria-hidden="true">Törlés</span>' + (homeTeam(x.name) ? '<button type="button" class="item" data-open="' + esc(x.name) + '">' + inner + '</button>' : '<div class="item" tabindex="0">' + inner + '</div>') + '</li>';
    };
    const rise = (x) => {
      return '<span class="swap"><span class="d up">▲ ' + x.d + ' CA</span> <span class="was">' + x.from.ca + ' →</span> <b>' + x.now.ca + '</b> · PA ' + x.now.pa + '</span><span class="when">' + x.now.age + ' éves · ' + esc(teamName(x.now)) + ' · ' + day(x.from.date) + ' óta</span>' + (x.half ? '<span class="when">Fél év alatt: +' + x.half.d + ' CA (' + x.half.from.ca + ' → ' + x.now.ca + ')</span>' : '');
    };
    const shift = (x) => x.list.map((q) => '<span class="swap">' + q.k + ' <span class="was">' + q.from + ' →</span> <b>' + q.to + '</b> ' + change(q.to - q.from) + '</span>').join('') + '<span class="when">' + where(x.name) + '</span>';
    const plain = (l, body) => '<ul>' + l.map((x) => item(x, body(x))).join('') + '</ul>';
    const part = (title, l, html, none) => '<section><h3>' + title + '</h3>' + (l.length ? html : '<p class="none">' + none + '</p>') + '</section>';
    const some = flat(a).length; const n = M.length;
    news.innerHTML = '<div class="dhead"><h2 id="ntitle" tabindex="-1" autofocus>Értesítések</h2><button type="button" class="close" aria-label="Bezárás"><svg viewBox="0 0 18 18" aria-hidden="true"><path d="M3 3l12 12M15 3L3 15"/></svg></button></div>'
      + (n > 1 ? '<p class="none">Friss változások: ' + day(M[n - 2].datum) + ' → ' + day(M[n - 1].datum) + '</p>' : '')
      + (some ? '<div class="nbar"><span>Törlés: húzd balra</span><button type="button" id="clear">Összes törlése</button></div>' : '')
      + part('Személyiségváltozások', a.swaps, plain(a.swaps, swapText), 'Nincs friss változás.')
      + part('Friss fejlődés', a.up, plain(a.up, rise), 'Nincs kiemelkedő friss fejlődés.')
      + part('Rejtett és személyiségértékek', a.shifts, plain(a.shifts, shift), 'Nincs friss változás.')
      + '<p class="hint">A korábbi változásokat a játékosok lapján találod.</p>';
  }
  let fresh = new Set();      // a megnyitáskor még nem látott értesítések
  function openNews() {
    const l = flat(alerts()).map(key); const s = keys('latott');
    fresh = new Set(l.filter((k) => !s.has(k)));
    drawNews(fresh); news.showModal(); news.scrollTop = 0;
    store.set('latott', JSON.stringify(l)); badge();
  }
  function dismiss(list) {
    store.set('torolt', JSON.stringify(Array.from(new Set([...keys('torolt'), ...list]))));
    const top = news.scrollTop; drawNews(fresh); news.scrollTop = top; badge();
  }
  $('#bell').addEventListener('click', openNews);

  // törlés balra húzással; a függőleges görgetés a böngészőé marad (touch-action: pan-y)
  let drag = null; let swiped = false;
  const settle = (li, x) => { li.classList.remove('moving'); li.lastElementChild.style.transform = x ? 'translateX(' + x + 'px)' : ''; };
  function remove(li) {
    settle(li, -li.offsetWidth - 20); li.classList.add('gone');
    setTimeout(() => dismiss([li.dataset.key]), 220);
  }
  news.addEventListener('pointerdown', (e) => {
    swiped = false; const li = e.target.closest('.swipe');
    drag = li && e.button === 0 && !li.classList.contains('gone') ? { li, id: e.pointerId, x: e.clientX, y: e.clientY, dx: 0, on: false } : null;
  });
  news.addEventListener('pointermove', (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    const dx = e.clientX - drag.x;
    if (!drag.on) {
      if (Math.abs(e.clientY - drag.y) > 10) { drag = null; return; }
      if (dx > -8) return;
      drag.on = true; swiped = true; drag.li.classList.add('moving');
      try { news.setPointerCapture(e.pointerId); } catch (err) { /* a húzás enélkül is működik */ }
    }
    drag.dx = Math.min(0, dx); drag.li.lastElementChild.style.transform = 'translateX(' + drag.dx + 'px)';
  });
  const drop = (e) => {
    if (!drag || e.pointerId !== drag.id) return; const d = drag; drag = null; if (!d.on) return;
    if (e.type === 'pointerup' && d.dx < -Math.min(110, d.li.offsetWidth * 0.33)) remove(d.li); else settle(d.li, 0);
  };
  news.addEventListener('pointerup', drop); news.addEventListener('pointercancel', drop);
  news.addEventListener('keydown', (e) => { const li = e.target.closest('.swipe'); if (li && (e.key === 'Delete' || e.key === 'Backspace')) { e.preventDefault(); remove(li); } });
  news.addEventListener('click', (e) => {
    if (swiped) { swiped = false; e.preventDefault(); return; }   // a húzás vége nem koppintás
    if (e.target.closest('#clear')) { dismiss(flat(alerts()).map(key)); return; }
    const b = e.target.closest('[data-open]');
    if (b || e.target === news || e.target.closest('.close')) news.close();
    if (b) open(b.dataset.open, homeTeam(b.dataset.open));
  });

  // ---------- összefoglaló sor ----------
  const MONTHS = ['január', 'február', 'március', 'április', 'május', 'június', 'július', 'augusztus', 'szeptember', 'október', 'november', 'december'];
  function summary(r) {
    const b = r.base.date;
    const since = (time(r.date) - time(b) > 330 * DAY ? b.slice(0, 4) + '. ' : '') + MONTHS[b.slice(5, 7) - 1] + ' óta';
    const parts = ['<b>CA ' + r.ca + '</b>' + (r.isNew ? '' : ' (' + signed(r.delta) + ' ' + since + ')'), r.pa > r.ca ? 'PA-ig még <b>' + (r.pa - r.ca) + '</b>' : 'elérte a PA-t'];
    return '<p class="psum">' + parts.map((p) => '<span>' + p + '</span>').join(' · ') + '</p>';
  }

  // ---------- játékoslap ----------
  const sheet = $('#sheet');
  function open(name, t) {
    const r = rows(t).find((q) => q.name === name); if (!r) return;
    const h = hist.get(name); const c = chart(h); const p = pace(h); const k = skillCards(name); const multi = h.length > 1;
    const tile = (k, label, d) => '<div class="card tile"><div class="k"><span class="key s-' + k + '"></span>' + label + '</div><div class="v">' + r[k] + '</div>' + (r.isNew ? '' : change(d)) + '</div>';
    const table = h.map((q, i) => { const p = h[i - 1]; return '<tr><td>' + day(q.date) + '</td><td>' + esc(teamName(q)) + '</td><td>' + q.age + '</td><td>' + q.ca + (p ? change(q.ca - p.ca) : '') + '</td><td>' + q.pa + (p ? change(q.pa - p.pa) : '') + '</td></tr>'; }).reverse().join('');
    sheet.innerHTML = '<div class="dhead"><div><h2 id="pname" tabindex="-1" autofocus>' + esc(name) + '</h2><div class="meta"><span class="gpos">' + esc(r.pos) + '</span>' + r.age + ' éves · ' + esc(teamName(r)) + '</div></div>' + starBtn(name) + '<button type="button" class="close" aria-label="Bezárás"><svg viewBox="0 0 18 18" aria-hidden="true"><path d="M3 3l12 12M15 3L3 15"/></svg></button></div>'
      + '<div class="tiles">' + tile('ca', 'CA · jelenlegi', r.delta) + tile('pa', 'PA · lehetséges', r.dpa) + '</div>' + summary(r) + personaCard(name) + infoCards(name, r.pos === 'GK') + hiddenCard(name)
      + (p ? p.html : '')
      + '<div class="card grow"><h3>Fejlődés</h3><div class="chart" id="growth">' + c.svg + '<div class="tip" hidden></div></div>'
      + (multi ? '' : '<p class="hint">Eddig egy mérés van. A következő után itt vonal mutatja a változást.</p>') + '</div>'
      + (k ? k.card + k.html : '')
      + '<details class="card hist"><summary>Mérések (' + h.length + ')</summary><table><thead><tr><th scope="col">Dátum</th><th scope="col">Csapat</th><th scope="col">Kor</th><th scope="col">CA</th><th scope="col">PA</th></tr></thead><tbody>' + table + '</tbody></table></details>';
    sheet.showModal(); sheet.scrollTop = 0;
    bindChart($('#growth'), h, c); if (p) bindChart($('#pace'), p.h, p); if (k && k.line) bindChart($('#months'), k.line.h, k.line);
  }
  sheet.addEventListener('click', (e) => {
    const b = e.target.closest('button.srow'); if (!b) return;
    const p = b.nextElementSibling; p.hidden = !p.hidden; b.setAttribute('aria-expanded', String(!p.hidden));
  });
  sheet.addEventListener('click', (e) => {
    const b = e.target.closest('button[data-skill]'); if (!b) return;
    const only = b.dataset.skill === 'changed';
    $('#skills').classList.toggle('only', only);
    $$('[data-skill]', sheet).forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
    $('#skills .seg-thumb').style.transform = 'translateX(' + (only ? 100 : 0) + '%)';
  });
  sheet.addEventListener('click', (e) => { const b = e.target.closest('[data-fav]'); if (b) toggleFav(b); });
  sheet.addEventListener('click', (e) => { if (e.target === sheet || e.target.closest('.close')) sheet.close(); });

  // ---------- kedvencek ablaka ----------
  const favBox = $('#favs');
  $('#star').addEventListener('click', () => {
    const list = favs().filter((n) => hist.has(n)).map((name) => ({ name, ...hist.get(name)[hist.get(name).length - 1] })).sort((a, b) => b.ca - a.ca || a.name.localeCompare(b.name, 'hu'));
    favBox.innerHTML = '<div class="dhead"><h2 id="ftitle" tabindex="-1" autofocus>Kedvencek</h2><button type="button" class="close" aria-label="Bezárás"><svg viewBox="0 0 18 18" aria-hidden="true"><path d="M3 3l12 12M15 3L3 15"/></svg></button></div>'
      + (list.length ? '<div class="card hcard"><div class="shead"><h3>Játékosaid</h3><span>CA / PA</span></div><ul>' + list.map((r) => {
        const here = homeTeam(r.name); const h = hist.get(r.name); const prev = h[h.length - 2]; const d = here && prev ? r.ca - prev.ca : 0;
        const inner = '<span><b>' + esc(r.name) + '</b><small>' + r.age + ' éves · ' + esc(r.pos) + ' · ' + esc(teamName(r)) + (here ? '' : ' · utoljára ' + day(r.date)) + '</small></span><span class="hv">' + r.ca + (d ? ' ' + change(d) : '') + ' / ' + r.pa + '</span>';
        return '<li class="frow">' + (here ? '<button type="button" class="hrow" data-open="' + esc(r.name) + '">' + inner + '</button>' : '<div class="hrow">' + inner + '</div>') + starBtn(r.name) + '</li>';
      }).join('') + '</ul></div>' : '<p class="msg">Még nincs kedvenced. Nyisd meg egy játékos lapját, és koppints a neve melletti csillagra.</p>');
    favBox.showModal(); favBox.scrollTop = 0;
  });
  favBox.addEventListener('click', (e) => {
    const s = e.target.closest('[data-fav]'); if (s) { toggleFav(s); return; }
    const b = e.target.closest('[data-open]');
    if (b || e.target === favBox || e.target.closest('.close')) favBox.close();
    if (b) open(b.dataset.open, homeTeam(b.dataset.open));
  });

  // ---------- kezelés ----------
  $('#list').addEventListener('click', (e) => {
    const s = e.target.closest('button[data-sort]');
    if (s) {
      const k = s.dataset.sort;
      sort = sort.key === k ? { key: k, dir: -sort.dir } : { key: k, dir: COLS.find((c) => c[0] === k)[3] };
      store.set('sort', JSON.stringify(sort)); render(); $('[data-sort="' + k + '"]').focus({ preventScroll: true });
      return;
    }
    const p = e.target.closest('[data-open]'); if (p) { open(p.dataset.open, homeTeam(p.dataset.open)); return; }
    const tr = e.target.closest('tr[data-name]'); if (tr) open(tr.dataset.name);
  });
  $('#tabbar').addEventListener('click', (e) => {
    const b = e.target.closest('button[data-go]'); if (!b || !M.length) return;
    team = b.dataset.go; render(); $('#list').scrollTop = 0;
  });
  // ---------- indulás ----------
  fetch('data/meresek.json').then((r) => { if (!r.ok) throw new Error(r.status); return r.json(); }).then((d) => {
    M = d.meresek.slice().sort((a, b) => time(a.datum) - time(b.datum));
    // a Debrecen II a régebbi mérésekben külön lista volt, az appban egy fül az első csapattal
    M.forEach((m) => { m.csapatok.debrecen = (m.csapatok.debrecen || []).concat(m.csapatok.debrecen2 || []); });
    M.forEach((m, i) => Object.keys(TEAMS).forEach((t) => (m.csapatok[t] || []).forEach(([name, ca, pa, age, pos, club]) => {
      if (!hist.has(name)) hist.set(name, []);
      const last = hist.get(name)[hist.get(name).length - 1];
      if (last && last.i === i) { last.club = club; return; }   // debreceni játékos a Tehetségek között is: egy mérés, egy pont
      hist.get(name).push({ i, date: m.datum, team: t, ca, pa, age, pos, club });
    })));
    render(); badge();
  }).catch(() => { $('#list').innerHTML = '<p class="msg">Az adatok nem töltődtek be. Kapcsold be a netet, és nyisd meg újra az appot.</p>'; });

  // a részletes adatok hiánya nem akadályozza a többi megjelenését
  fetch('data/scout.json').then((r) => (r.ok ? r.json() : null)).then((d) => { scout = d; if (M.length) render(); }).catch(() => { /* nincs részletes adat */ });

  fetch('data/rejtett.json').then((r) => (r.ok ? r.json() : null)).then((d) => { hiddenLog = d; badge(); }).catch(() => { /* nincs előzmény */ });

  fetch('data/szemelyisegek.json').then((r) => (r.ok ? r.json() : { leolvasasok: [] })).then((d) => {
    d.leolvasasok.slice().sort((a, b) => time(a.datum) - time(b.datum)).forEach((s) => Object.entries(s.jatekosok).forEach(([name, v]) => {
      if (!persona.has(name)) persona.set(name, []);
      persona.get(name).push({ date: s.datum, v, read: s.forras === 'játék' });
    }));
    badge();
  }).catch(() => { /* nincs személyiségadat */ });

  // offline működés; új kiadásnál egyszer magától újratölt
  if ('serviceWorker' in navigator) {
    const had = !!navigator.serviceWorker.controller; let done = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => { if (had && !done) { done = true; location.reload(); } });
    navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).then((reg) => {
      let hiddenAt = 0;
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'hidden') { hiddenAt = Date.now(); return; }
        reg.update().catch(() => { /* nincs net */ });
        if (Date.now() - hiddenAt > 10 * 60 * 1000 && !$('dialog[open]')) location.reload();   // friss adat hosszabb szünet után
      });
    }).catch(() => { /* offline mód nélkül is működik */ });
  }
})();
