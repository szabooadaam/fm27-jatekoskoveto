/* Debrecen Játékoskövető – minden adat a data/meresek.json fájlból jön, a játékost a neve azonosítja. */
(function () {
  const $ = (s, el) => (el || document).querySelector(s);
  const $$ = (s, el) => Array.from((el || document).querySelectorAll(s));
  const store = {
    get(k) { try { return localStorage.getItem('jatekoskoveto.' + k); } catch (e) { return null; } },
    set(k, v) { try { localStorage.setItem('jatekoskoveto.' + k, v); } catch (e) { /* privát mód */ } },
  };
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => '&#' + c.charCodeAt(0) + ';');
  const TEAMS = { debrecen: 'Debrecen', debrecen2: 'Debrecen II', u19: 'U19', talents: 'Hungarian Talents' };
  // a Talents fülön a klub neve áll a csapat helyén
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
  const skills = new Map();   // név -> a legfrissebb képesség-leolvasás
  const persona = new Map();  // név -> [{ date, v }] személyiség-leolvasások időrendben
  let team = store.get('team') in TEAMS ? store.get('team') : 'debrecen';
  let sort = { key: 'ca', dir: -1 };
  try { const s = JSON.parse(store.get('sort')); if (s && COLS.some((c) => c[0] === s.key) && Math.abs(s.dir) === 1) sort = s; } catch (e) { /* alapértelmezett */ }

  // ---------- sorok ----------
  // a változás a teljes fejlődés: a játékos legelső méréséhez képest értendő
  function rows(t) {
    const which = t || team;
    // a Talents-lista nem készül minden méréshez, ilyenkor a legutóbbi látszik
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

  function change(d, cls) {
    const c = cls || '';
    if (d === null) return '<span class="d ' + c + '">új</span>';
    if (d === 0) return '<span class="d ' + c + '">0</span>';
    return '<span class="d ' + (d > 0 ? 'up ' : 'down ') + c + '">' + (d > 0 ? '▲ ' : '▼ ') + Math.abs(d) + '</span>';
  }

  // ---------- lista ----------
  function render() {
    const multi = M.length > 1;
    if (!multi && sort.key === 'delta') sort = { key: 'ca', dir: -1 };
    const list = rows().sort(compare);
    $('#title').textContent = TEAMS[team];
    const cols = COLS.filter((c) => multi || c[0] !== 'delta');
    const th = cols.map(([k, label, cls]) => {
      const on = sort.key === k;
      return '<th scope="col" class="' + cls + '"' + (on ? ' aria-sort="' + (sort.dir > 0 ? 'ascending' : 'descending') + '"' : '') + '><button type="button" data-sort="' + k + '">' + label + (on ? '<span aria-hidden="true">' + (sort.dir > 0 ? '▲' : '▼') + '</span>' : '') + '</button></th>';
    }).join('');
    const tr = list.map((r) => '<tr data-name="' + esc(r.name) + '"><td><button type="button" class="pname">' + esc(r.name) + (team === 'talents' && r.club ? '<small>' + esc(r.club) + '</small>' : '') + '</button></td><td class="ca">' + r.ca + '</td><td>' + r.pa + (multi && r.dpa ? change(r.dpa, 'small') : '') + '</td><td>' + r.age + '</td><td class="pos">' + esc(r.pos) + '</td>' + (multi ? '<td>' + change(r.delta) + '</td>' : '') + '</tr>').join('');
    $('#list').innerHTML = list.length ? '<table id="players"><thead><tr>' + th + '</tr></thead><tbody>' + tr + '</tbody></table>' : '<p class="msg">Ehhez a csapathoz ebben a mérésben nincs adat.</p>';

    $$('#tabbar button').forEach((x) => { if (x.dataset.go === team) x.setAttribute('aria-current', 'page'); else x.removeAttribute('aria-current'); });
    $('#lens').style.transform = 'translateX(' + Object.keys(TEAMS).indexOf(team) * 100 + '%)';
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
      tip.hidden = false; tip.innerHTML = '<b>' + day(r.date) + '</b><br>PA ' + r.pa + '<br>CA ' + r.ca;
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
  function pace(h) {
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
    return { x, W, html: '<div class="card pace"><div class="shead"><h3>A fejlődés üteme</h3><span>' + (word ? '<b>' + word + '</b> · ' : '') + 'most ' + perMonth(now.v) + ' CA/hó</span></div><div class="chart" id="pace"><svg viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="A fejlődés üteme: ' + label + '">' + s + '</svg><div class="tip" hidden></div></div><p class="hint">Minél meredekebb a görbe, annál gyorsabb a fejlődés. A számok a havi átlagos CA-változást mutatják két mérés között.</p></div>' };
  }

  // ---------- képességek ----------
  // A sáv a mostani érték (1–20), a vonás a korábbi; a változást a játék adja, alapból „Minden idők”,
  // az újabb játékosoknál az adatfájl idoszak mezője szerint (pl. „12 hónappal ezelőtt”).
  // A „nincs” azt jelenti, hogy a játék még nem mutat fejlődést: ilyenkor csak a mostani értékek ismertek.
  const span = (s) => s.idoszak || 'Minden idők';
  const tracked = (s) => s.idoszak !== 'nincs';
  function skillCards(name) {
    const s = skills.get(name); if (!s) return '';
    const all = Object.values(s.kepessegek).flat();
    const up = all.filter((x) => x[2] > 0).length; const down = all.filter((x) => x[2] < 0).length;
    const groups = Object.entries(s.kepessegek).map(([g, l]) => '<div class="card skills' + (l.some((x) => x[2]) ? '' : ' same') + '"><div class="shead"><h3>' + esc(g) + '</h3><span>átlag ' + dec(l.reduce((a, x) => a + x[1], 0) / l.length) + '</span></div><ul>'
      + l.map(([n, v, d]) => '<li' + (d ? '' : ' class="same"') + '><span>' + esc(n) + '</span><span class="bar" aria-hidden="true"><b style="width:' + v * 5 + '%"></b>' + (d ? '<i style="left:' + (v - d) * 5 + '%"></i>' : '') + '</span><span class="sv">' + v + '</span><span class="sd">' + (d ? change(d) : '') + '</span></li>').join('') + '</ul></div>').join('');
    return '<section id="skills" aria-label="Képességek"><div class="shead top"><h3>Képességek</h3><span>' + (up ? '<span class="d up">▲ ' + up + '</span> ' : '') + (down ? '<span class="d down">▼ ' + down + '</span> ' : '') + (!tracked(s) ? 'mostani értékek' : up + down ? all.length + '-ból változott' : 'nincs változás') + '</span></div>'
      + '<p class="hint">Leolvasva: ' + day(s.datum) + (tracked(s) ? ' A változás a játék „' + esc(span(s)) + '” adata, nem a mérések közötti változás.' : ' A játék nála most nem mutat fejlődési adatot, ezért a változás nem ismert.') + '</p>'
      + (up + down ? '<div class="seg" role="group" aria-label="Képességek szűrése" style="--n:2"><span class="seg-thumb"></span><button type="button" data-skill="all" aria-pressed="true">Mind</button><button type="button" data-skill="changed" aria-pressed="false">Csak a változók</button></div>' : '')
      + '<p class="skey"><span class="bar"><b style="width:100%"></b></span> most (1–20)' + (up + down ? ' <i></i> korábbi érték' : '') + '</p>' + groups + '</section>';
  }

  // ---------- személyiség ----------
  // Változás: két egymás utáni leolvasás között más a személyiség; az első leolvasás a kiindulás.
  const swaps = (name) => (persona.get(name) || []).map((q, i, l) => (i && q.v !== l[i - 1].v ? { name, date: q.date, from: l[i - 1].v, to: q.v, prev: l[i - 1].date } : null)).filter(Boolean).reverse();
  const swapText = (s) => '<span class="swap"><span class="was">' + esc(s.from) + '</span> → <b>' + esc(s.to) + '</b></span>';
  function personaCard(name) {
    const l = persona.get(name); if (!l) return '';
    const now = l[l.length - 1]; const ch = swaps(name);
    return '<div class="card persona"><div class="shead"><h3>Személyiség</h3><span>leolvasva: ' + day(now.date) + '</span></div><p class="pv">' + esc(now.v) + '</p>'
      + (ch.length ? '<ul aria-label="Személyiségváltozások">' + ch.map((s) => '<li>' + swapText(s) + '<span class="when">' + day(s.prev) + ' és ' + day(s.date) + ' között változott</span></li>').join('') + '</ul>' : '') + '</div>';
  }

  // ---------- harang: személyiségváltozások ----------
  const news = $('#news');
  const key = (s) => s.date + '|' + s.name + '|' + s.to;
  const allSwaps = () => Array.from(persona.keys()).flatMap(swaps).sort((a, b) => time(b.date) - time(a.date) || a.name.localeCompare(b.name, 'hu'));
  function seen() { try { const l = JSON.parse(store.get('latott')); return new Set(Array.isArray(l) ? l : []); } catch (e) { return new Set(); } }
  function badge() {
    const s = seen(); const n = allSwaps().filter((x) => !s.has(key(x))).length;
    $('#badge').hidden = !n; $('#badge').textContent = n > 99 ? '99+' : n;
    $('#bell').setAttribute('aria-label', 'Személyiségváltozások' + (n ? ', ' + n + ' új' : ''));
  }
  const homeTeam = (name) => (M.length ? [team].concat(Object.keys(TEAMS)).find((t) => rows(t).some((r) => r.name === name)) : undefined);
  function openNews() {
    const l = allSwaps(); const s = seen(); const dates = Array.from(new Set(l.map((x) => x.date)));
    const item = (x) => {
      const inner = '<strong>' + esc(x.name) + '</strong>' + (s.has(key(x)) ? '' : '<span class="new">új</span>') + swapText(x);
      return '<li>' + (homeTeam(x.name) ? '<button type="button" class="item" data-open="' + esc(x.name) + '">' + inner + '</button>' : '<div class="item">' + inner + '</div>') + '</li>';
    };
    news.innerHTML = '<div class="dhead"><h2 id="ntitle">Személyiségváltozások</h2><button type="button" class="close" aria-label="Bezárás"><svg viewBox="0 0 18 18" aria-hidden="true"><path d="M3 3l12 12M15 3L3 15"/></svg></button></div>'
      + (l.length ? dates.map((d) => '<h3>' + day(d) + '</h3><ul>' + l.filter((x) => x.date === d).map(item).join('') + '</ul>').join('') : '<p class="msg">Még nincs személyiségváltozás. Ha egy frissítés után valakinek más lesz a személyisége, itt jelenik meg.</p>');
    news.showModal(); news.scrollTop = 0;
    store.set('latott', JSON.stringify(l.map(key))); badge();
  }
  $('#bell').addEventListener('click', openNews);
  news.addEventListener('click', (e) => {
    const b = e.target.closest('[data-open]');
    if (b || e.target === news || e.target.closest('.close')) news.close();
    if (b) open(b.dataset.open, homeTeam(b.dataset.open));
  });

  // ---------- összefoglaló sor ----------
  // Csak mért adat: a képességpont nem váltható át CA-ra, ezért egymás mellett állnak, nem összeadva.
  const MONTHS = ['január', 'február', 'március', 'április', 'május', 'június', 'július', 'augusztus', 'szeptember', 'október', 'november', 'december'];
  function summary(r) {
    const signed = (n) => (n > 0 ? '+' : n < 0 ? '−' : '±') + Math.abs(n);
    const b = r.base.date;
    const since = (time(r.date) - time(b) > 330 * DAY ? b.slice(0, 4) + '. ' : '') + MONTHS[b.slice(5, 7) - 1] + ' óta';
    const parts = ['<b>CA ' + r.ca + '</b>' + (r.isNew ? '' : ' (' + signed(r.delta) + ' ' + since + ')'), r.pa > r.ca ? 'PA-ig még <b>' + (r.pa - r.ca) + '</b>' : 'elérte a PA-t'];
    const s = skills.get(r.name);
    if (s && tracked(s)) parts.push('képességek összesen <b>' + signed(Object.values(s.kepessegek).flat().reduce((a, x) => a + x[2], 0)) + '</b> (' + esc(span(s)) + (s.datum === r.date ? '' : ', leolvasva: ' + day(s.datum)) + ')');
    return '<p class="psum">' + parts.map((p) => '<span>' + p + '</span>').join(' · ') + '</p>';
  }

  // ---------- játékoslap ----------
  const sheet = $('#sheet');
  function open(name, t) {
    const r = rows(t).find((q) => q.name === name); if (!r) return;
    const h = hist.get(name); const c = chart(h); const p = pace(h); const multi = h.length > 1;
    const tile = (k, label, d) => '<div class="card tile"><div class="k"><span class="key s-' + k + '"></span>' + label + '</div><div class="v">' + r[k] + '</div>' + (r.isNew ? '' : change(d)) + '</div>';
    const table = h.map((q, i) => { const p = h[i - 1]; return '<tr><td>' + day(q.date) + '</td><td>' + esc(teamName(q)) + '</td><td>' + q.age + '</td><td>' + q.ca + (p ? change(q.ca - p.ca) : '') + '</td><td>' + q.pa + (p ? change(q.pa - p.pa) : '') + '</td></tr>'; }).reverse().join('');
    sheet.innerHTML = '<div class="dhead"><div><h2 id="pname">' + esc(name) + '</h2><div class="meta"><span class="gpos">' + esc(r.pos) + '</span>' + r.age + ' éves · ' + esc(teamName(r)) + '</div></div><button type="button" class="close" aria-label="Bezárás"><svg viewBox="0 0 18 18" aria-hidden="true"><path d="M3 3l12 12M15 3L3 15"/></svg></button></div>'
      + '<div class="tiles">' + tile('ca', 'CA · jelenlegi', r.delta) + tile('pa', 'PA · lehetséges', r.dpa) + '</div>' + summary(r) + personaCard(name)
      + (p ? p.html : '')
      + '<div class="card"><h3>Fejlődés</h3><div class="chart" id="growth">' + c.svg + '<div class="tip" hidden></div></div>'
      + (multi ? '' : '<p class="hint">Eddig egy mérés van. A következő után itt vonal mutatja a változást.</p>') + '</div>'
      + skillCards(name)
      + '<div class="card hist"><h3>Mérések</h3><table><thead><tr><th scope="col">Dátum</th><th scope="col">Csapat</th><th scope="col">Kor</th><th scope="col">CA</th><th scope="col">PA</th></tr></thead><tbody>' + table + '</tbody></table></div>';
    sheet.showModal(); sheet.scrollTop = 0;
    bindChart($('#growth'), h, c); if (p) bindChart($('#pace'), h, p);
  }
  sheet.addEventListener('click', (e) => {
    const b = e.target.closest('button[data-skill]'); if (!b) return;
    const only = b.dataset.skill === 'changed';
    $('#skills').classList.toggle('only', only);
    $$('[data-skill]', sheet).forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
    $('#skills .seg-thumb').style.transform = 'translateX(' + (only ? 100 : 0) + '%)';
  });
  sheet.addEventListener('click', (e) => { if (e.target === sheet || e.target.closest('.close')) sheet.close(); });

  // ---------- kezelés ----------
  $('#list').addEventListener('click', (e) => {
    const s = e.target.closest('button[data-sort]');
    if (s) {
      const k = s.dataset.sort;
      sort = sort.key === k ? { key: k, dir: -sort.dir } : { key: k, dir: COLS.find((c) => c[0] === k)[3] };
      store.set('sort', JSON.stringify(sort)); render(); $('[data-sort="' + k + '"]').focus({ preventScroll: true });
      return;
    }
    const tr = e.target.closest('tr[data-name]'); if (tr) open(tr.dataset.name);
  });
  $('#tabbar').addEventListener('click', (e) => {
    const b = e.target.closest('button[data-go]'); if (!b || !M.length) return;
    team = b.dataset.go; store.set('team', team); render(); $('#list').scrollTop = 0;
  });
  // ---------- indulás ----------
  fetch('data/meresek.json').then((r) => { if (!r.ok) throw new Error(r.status); return r.json(); }).then((d) => {
    M = d.meresek.slice().sort((a, b) => time(a.datum) - time(b.datum));
    M.forEach((m, i) => Object.keys(TEAMS).forEach((t) => (m.csapatok[t] || []).forEach(([name, ca, pa, age, pos, club]) => {
      if (!hist.has(name)) hist.set(name, []);
      const last = hist.get(name)[hist.get(name).length - 1];
      if (last && last.i === i) { last.club = club; return; }   // debreceni játékos a Talents-listán is: egy mérés, egy pont
      hist.get(name).push({ i, date: m.datum, team: t, ca, pa, age, pos, club });
    })));
    render();
  }).catch(() => { $('#list').innerHTML = '<p class="msg">Az adatok nem töltődtek be. Kapcsold be a netet, és nyisd meg újra az appot.</p>'; });

  // a képességek hiánya nem akadályozza a többi adat megjelenését
  fetch('data/kepessegek.json').then((r) => (r.ok ? r.json() : { leolvasasok: [] })).then((d) => {
    d.leolvasasok.slice().sort((a, b) => time(a.datum) - time(b.datum)).forEach((s) => skills.set(s.nev, s));
  }).catch(() => { /* nincs képességadat */ });

  fetch('data/szemelyisegek.json').then((r) => (r.ok ? r.json() : { leolvasasok: [] })).then((d) => {
    d.leolvasasok.slice().sort((a, b) => time(a.datum) - time(b.datum)).forEach((s) => Object.entries(s.jatekosok).forEach(([name, v]) => {
      if (!persona.has(name)) persona.set(name, []);
      persona.get(name).push({ date: s.datum, v });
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
