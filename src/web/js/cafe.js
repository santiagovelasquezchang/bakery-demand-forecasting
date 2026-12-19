// Café sections of the admin portal, one per teammate. Renders whatever CafeSource (js/cafe-sample.js) returns.
const Cafe = {
  section: 'forecast', views: { forecast: 'production', purchasing: 'inventory', stock: 'stock', counter: 'take', materials: 'levels' },
  // Existencias (Cary)
  invAlertsOnly: false, invSearch: '', invCounts: {}, invNote: '',
  planDay: null, staffDay: null, serviceLevel: 0.8, plannerHtml: '', copyText: '',
  // Mostrador → Tomar pedido (Cary's order screen)
  counterMenu: null, cart: [], cartRef: '', orderType: '', menuCat: 'all', customer: '', orderNotes: '', lastOrder: null, placing: false, chartPts: [],
  allIngredients: false, counterDay: null, usageFrom: null, usageTo: null,
};

const WEEKDAYS_ES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const WD_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const HEAT = ['#F7E7E3', '#EFC8C8', '#E09AA2', '#C9637A', '#A31B3B', '#6E0F27'];

const num = (n, d = 0) => Number(n).toLocaleString('en-US', { maximumFractionDigits: d, minimumFractionDigits: d });
const usd = (n) => '$' + Number(n).toLocaleString('en-US', { maximumFractionDigits: 0 });
const fmtQty = (n, unit) => {
  const v = Number(n);
  if (unit === 'g' && v >= 1000) return `${num(v / 1000, 1)} kg`;
  if (unit === 'ml' && v >= 1000) return `${num(v / 1000, 1)} L`;
  return `${num(v)} ${escapeHtml(unit)}`;
};
const localDay = (offset = 0) => {
  const d = new Date();
  d.setDate(d.getDate() + offset);
  return [d.getFullYear(), String(d.getMonth() + 1).padStart(2, '0'), String(d.getDate()).padStart(2, '0')].join('-');
};
const wdOf = (day) => new Date(day + 'T12:00').getDay();
const dayLabel = (day) => `${WEEKDAYS_ES[wdOf(day)]} ${new Date(day + 'T12:00').getDate()}`;
const hourLabel = (h) => `${h % 12 || 12}${h < 12 ? 'am' : 'pm'}`;

// Moin's traffic light: how much to trust each item's forecast.
const RATING_ES = {
  green: ['Plan from the number', 'green'],
  amber: ['Plan from the range', 'amber'],
  red: ['Use a fixed level', 'red'],
};

// Each teammate's part of the project is its own portal tab (the tab id is the key).
const CAFE_SECTIONS = {
  forecast: {
    title: 'Forecast', owner: 'Moin',
    about: 'How much will sell, how much to bake each day and when the café gets busiest.',
    views: [['production', 'Production'], ['hours', 'Peak hours'], ['sales', 'Sales']],
  },
  purchasing: {
    title: 'Purchasing', owner: 'Sourabh',
    about: 'What to buy for the coming days, from the forecast, the recipes and what is already on hand.',
    views: [['inventory', 'Shopping list'], ['ingredients', 'Ingredients'], ['pos', 'Upload sales']],
  },
  stock: {
    title: 'Inventory', owner: 'Abhishek',
    about: 'What the café has on hand, counted with the barcode scanner.',
    views: [['stock', 'Inventory']],
  },
  counter: {
    title: 'Counter', owner: 'Abhishek',
    about: 'Take café counter orders, follow them until they are handed over and see the ingredients they use.',
    views: [['take', 'Take order'], ['counter', 'Orders'], ['usage', 'Ingredients used'], ['menu', 'Menu & prices']],
  },
  materials: {
    title: 'Stock', owner: 'Cary',
    about: 'How much of each material is on hand: it goes down with each order handed over, is corrected by counts, and warns when something will run short.',
    views: [['levels', 'Stock levels'], ['count', 'Count'], ['ledger', 'Movements']],
  },
};

async function renderCafe() {
  const sec = CAFE_SECTIONS[Cafe.section];
  Cafe.view = Cafe.views[Cafe.section];
  document.querySelector('[data-cafe-title]').textContent = sec.title;
  document.querySelector('[data-cafe-about]').innerHTML = `${escapeHtml(sec.about)} <span class="owner-chip">${escapeHtml(sec.owner)}'s part</span>`;
  document.querySelector('[data-cafe-tabs]').innerHTML = sec.views.length < 2 ? '' : sec.views.map(([id, label]) =>
    `<button type="button" class="filter" data-cafe-view="${id}" aria-pressed="${Cafe.view === id}">${label}</button>`).join('');
  const body = document.querySelector('[data-cafe-body]');
  const banner = CafeSource.isSample
    ? '<div class="sample-banner"><strong>Preview with sample data.</strong> Real numbers will show once the point of sale and the forecast model are connected.</div>'
    : CafeSource.dataThrough
      ? `<div class="sample-banner">Sales data through <strong>${escapeHtml(new Date(CafeSource.dataThrough + 'T12:00').toLocaleDateString('en-US', { day: 'numeric', month: 'long', year: 'numeric' }))}</strong>. Upload a new point-of-sale export to update the numbers.</div>`
      : '';
  const views = {
    production: viewProduction, hours: viewHours, sales: viewSales,
    inventory: viewInventory, ingredients: viewIngredients, pos: viewPos,
    stock: viewStock,
    take: viewTake, counter: viewCounter, usage: viewCounterUsage, menu: viewMenu,
    levels: viewLevels, count: viewCount, ledger: viewLedger,
  };
  // The sales-date banner only matters where the numbers come from sales.
  const usesSales = ['production', 'hours', 'sales'].includes(Cafe.view);
  body.innerHTML = (usesSales || CafeSource.isSample ? banner : '') + (await views[Cafe.view]());
  if (Cafe.view === 'sales') wireLineChart(body);
  if (Cafe.view === 'inventory') wirePlanner(body);
}

/* ---------- Production ---------- */

async function viewProduction() {
  const days = Array.from({ length: 7 }, (_, i) => localDay(i + 1));
  if (!days.includes(Cafe.planDay)) Cafe.planDay = days[0];
  const plan = await CafeSource.productionPlan(Cafe.planDay, Cafe.serviceLevel);
  const sl = Cafe.serviceLevel;
  Cafe.copyText = `Bake — ${dayLabel(Cafe.planDay)}\n` + plan.rows.map((r) => `• ${r.item}: ${r.plan}`).join('\n');

  return `
    <div class="chips-row" role="group" aria-label="Day" style="margin-bottom:16px">
      ${days.map((d, i) => `<button type="button" class="filter" data-plan-day="${d}" aria-pressed="${d === Cafe.planDay}">${i === 0 ? 'Tomorrow' : escapeHtml(dayLabel(d))}</button>`).join('')}
    </div>
    <div class="cafe-grid">
      <div class="panel-card">
        <div class="panel-head">
          <div>
            <h2>${escapeHtml(dayLabel(Cafe.planDay))} — what to bake</h2>
            <p class="muted">How much of each product is expected to sell and how much to bake.</p>
          </div>
          ${plan.usuallyClosed ? '' : '<button class="btn btn-outline btn-sm" type="button" data-copy>Copy list</button>'}
        </div>
        ${plan.usuallyClosed ? '<div class="warn amber">The café is usually closed on this day of the week.</div>' : `
        <table class="data-table">
          <thead><tr><th>Product</th><th class="r">Usually sells</th><th class="r">Likely range</th><th class="r">Bake</th>${plan.rows.some((r) => r.rating) ? '<th>Confidence</th>' : ''}</tr></thead>
          <tbody>${plan.rows.map((r) => `<tr>
            <td>${escapeHtml(r.item)}</td><td class="r">${num(r.expected)}</td>
            <td class="r muted">${num(r.low)}–${num(r.high)}</td>
            <td class="r"><strong class="big-num">${num(r.plan)}</strong></td>
            ${RATING_ES[r.rating] ? `<td><span class="rating ${RATING_ES[r.rating][1]}">${RATING_ES[r.rating][0]}</span></td>` : ''}</tr>`).join('')}</tbody>
        </table>`}
      </div>
      <aside class="side-stack">
        <div class="panel-card">
          <h3>How much do you want to avoid running out?</h3>
          <div class="seg" role="group" aria-label="Service level">
            ${[0.7, 0.8, 0.9, 0.95].map((v) => `<button type="button" data-sl="${v}" aria-pressed="${sl === v}">${Math.round(v * 100)}%</button>`).join('')}
          </div>
          <p class="hint">At ${Math.round(sl * 100)}%, what you bake is enough on ${Math.round(sl * 100)} of every 100 days. Higher = fewer sold-out days, but more leftovers.</p>
        </div>
        <div class="panel-card">
          <h3>How accurate it is</h3>
          ${plan.accuracy === null ? '<p class="muted" style="font-size:14px">There isn’t enough data to measure it yet.</p>'
            : `<span class="stat-num">±${Math.round(plan.accuracy * 100)}%</span><p class="hint" style="margin-top:4px">Average error per product in a week, measured by testing the model on past weeks.</p>`}
        </div>
      </aside>
    </div>`;
}

/* ---------- Peak hours ---------- */

async function viewHours() {
  const hm = await CafeSource.busyHours();
  const order = [1, 2, 3, 4, 5, 6, 0];
  const isOpen = (w) => hm.hours.some((h) => hm.grid[w][h] >= 0.5);
  const max = Math.max(...hm.grid.flat()) || 1;
  if (Cafe.staffDay === null || !isOpen(Cafe.staffDay)) {
    Cafe.staffDay = order.filter(isOpen).reduce((best, w) => (Math.max(...hm.grid[w]) > Math.max(...hm.grid[best]) ? w : best));
  }
  const step = (v) => (v < 0.5 ? -1 : Math.min(HEAT.length - 1, Math.floor((v / max) * HEAT.length)));

  return `
    <div class="panel-card">
      <div class="panel-head">
        <div>
          <h2>Customers per hour</h2>
          <p class="muted">Average customers per hour. Tap a day to see suggested staffing.</p>
        </div>
        <div class="scale" aria-hidden="true"><span>Fewer</span>${HEAT.map((c) => `<i style="background:${c}"></i>`).join('')}<span>More</span></div>
      </div>
      <div class="heat-wrap">
        <table class="heat" aria-label="Average customers by day and hour">
          <thead><tr><th></th>${hm.hours.map((h) => `<th scope="col">${hourLabel(h)}</th>`).join('')}</tr></thead>
          <tbody>${order.map((w) => `<tr${isOpen(w) ? '' : ' class="closed"'}>
            <th scope="row"><button type="button" class="row-btn" data-staff-day="${w}" aria-pressed="${w === Cafe.staffDay}"${isOpen(w) ? '' : ' disabled'}>${WD_SHORT[w]}</button></th>
            ${hm.hours.map((h) => {
              const v = hm.grid[w][h];
              const s = step(v);
              return `<td style="background:${s < 0 ? 'transparent' : HEAT[s]};color:${s >= 3 ? '#fff' : 'var(--ink)'}" title="${WEEKDAYS_ES[w]} ${hourLabel(h)}: ${num(v, 1)} customers on average">${v >= 0.5 ? num(v) : ''}</td>`;
            }).join('')}</tr>`).join('')}</tbody>
        </table>
      </div>
    </div>
    <div class="panel-card" style="margin-top:18px">
      <h2 style="font-size:22px">Suggested staffing — ${WEEKDAYS_ES[Cafe.staffDay]}</h2>
      <table class="data-table" style="margin-top:12px">
        <thead><tr><th>Hour</th><th class="r">Average customers</th><th class="r">Staff</th></tr></thead>
        <tbody>${hm.hours.filter((h) => hm.grid[Cafe.staffDay][h] >= 0.5).map((h) => `<tr>
          <td>${hourLabel(h)}–${hourLabel((h + 1) % 24)}</td><td class="r">${num(hm.grid[Cafe.staffDay][h], 1)}</td>
          <td class="r"><strong>${hm.staff[Cafe.staffDay][h]}</strong></td></tr>`).join('')}</tbody>
      </table>
    </div>`;
}

/* ---------- Sales ---------- */

function lineChart(weekly) {
  const pts = weekly.map((w) => ('forecast' in w ? { x: w.week, y: w.forecast, low: w.low, high: w.high, kind: 'fc' } : { x: w.week, y: w.value, kind: 'real' }));
  const W = 820, H = 300, L = 64, R = 16, T = 16, B = 34;
  const maxY = Math.max(...pts.map((p) => p.high ?? p.y)) * 1.08 || 1;
  const x = (i) => L + (i / Math.max(1, pts.length - 1)) * (W - L - R);
  const y = (v) => T + (1 - v / maxY) * (H - T - B);
  const nice = Math.pow(10, Math.floor(Math.log10(maxY / 4)));
  const stepV = Math.ceil(maxY / 4 / nice) * nice;
  let grid = '';
  for (let v = 0; v <= maxY; v += stepV) {
    grid += `<line x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}" stroke="#EBD9BE"/><text x="${L - 8}" y="${y(v) + 4}" text-anchor="end" class="axis">${usd(v)}</text>`;
  }
  let xl = '';
  let lastMonth = '';
  pts.forEach((p, i) => {
    if (p.x.slice(0, 7) === lastMonth) return;
    lastMonth = p.x.slice(0, 7);
    xl += `<text x="${x(i)}" y="${H - 10}" text-anchor="middle" class="axis">${new Date(p.x + 'T12:00').toLocaleDateString('en-US', { month: 'short' })}</text>`;
  });
  const hi = pts.filter((p) => p.kind === 'real').length;
  const fc = pts.slice(hi);
  const realPath = pts.slice(0, hi).map((p, i) => `${i ? 'L' : 'M'}${x(i)},${y(p.y)}`).join(' ');
  const fcPath = pts.slice(Math.max(0, hi - 1)).map((p, i) => `${i ? 'L' : 'M'}${x(Math.max(0, hi - 1) + i)},${y(p.y)}`).join(' ');
  const band = fc.length && hi
    ? `M${x(hi - 1)},${y(pts[hi - 1].y)} ` + fc.map((f, i) => `L${x(hi + i)},${y(f.high)}`).join(' ')
      + ' ' + [...fc].reverse().map((f, i) => `L${x(hi + fc.length - 1 - i)},${y(f.low)}`).join(' ') + ' Z'
    : '';
  Cafe.chartPts = pts.map((p, i) => ({ ...p, cx: x(i), cy: y(p.y) }));
  return `<div class="chart" data-line-chart>
    <svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Weekly sales with forecast">
      ${grid}${xl}
      ${band ? `<path d="${band}" fill="rgba(163,27,59,.13)"/>` : ''}
      <path d="${realPath}" fill="none" stroke="#A31B3B" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>
      ${fc.length ? `<path d="${fcPath}" fill="none" stroke="#A31B3B" stroke-width="2" stroke-dasharray="6 5" stroke-linecap="round"/>` : ''}
      <line class="crosshair" y1="${T}" y2="${H - B}" stroke="#7A1330" stroke-width="1" opacity="0"/>
      <circle class="hover-dot" r="5" fill="#A31B3B" stroke="#FFFDF9" stroke-width="2" opacity="0"/>
      <rect x="${L}" y="${T}" width="${W - L - R}" height="${H - T - B}" fill="transparent" data-hit/>
    </svg>
    <div class="tip" hidden></div>
  </div>`;
}

function barChart(monthly) {
  const W = 820, H = 260, L = 64, R = 16, T = 16, B = 34;
  const maxY = Math.max(...monthly.map((m) => Math.max(m.value, m.projected || 0))) * 1.1 || 1;
  const bw = (W - L - R) / monthly.length;
  const y = (v) => T + (1 - v / maxY) * (H - T - B);
  const nice = Math.pow(10, Math.floor(Math.log10(maxY / 4)));
  const stepV = Math.ceil(maxY / 4 / nice) * nice;
  let grid = '';
  for (let v = 0; v <= maxY; v += stepV) {
    grid += `<line x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}" stroke="#EBD9BE"/><text x="${L - 8}" y="${y(v) + 4}" text-anchor="end" class="axis">${usd(v)}</text>`;
  }
  const bars = monthly.map((m, i) => {
    const bx = L + i * bw + bw * 0.18;
    const w = bw * 0.64;
    const label = new Date(m.month + '-15T12:00').toLocaleDateString('en-US', { month: 'short' });
    const proj = m.projected > m.value;
    const top = proj ? `H${bx + w}` : `a4,4 0 0 1 4,-4 H${bx + w - 4} a4,4 0 0 1 4,4`;
    return `<g>
      <path d="M${bx},${y(0)} V${y(m.value) + (proj ? 0 : 4)} ${top} V${y(0)} Z" fill="#A31B3B"/>
      ${proj ? `<path d="M${bx},${y(m.value) - 2} V${y(m.projected) + 4} a4,4 0 0 1 4,-4 H${bx + w - 4} a4,4 0 0 1 4,4 V${y(m.value) - 2} Z" fill="url(#proj-hatch)" stroke="#A31B3B" stroke-width="1" stroke-dasharray="3 3"/>` : ''}
      <text x="${bx + w / 2}" y="${H - 10}" text-anchor="middle" class="axis">${label}</text>
      <rect x="${L + i * bw}" y="${T}" width="${bw}" height="${H - T - B}" fill="transparent"><title>${label}: ${usd(m.value)}${proj ? ` so far · projected ${usd(m.projected)}` : ''}</title></rect>
    </g>`;
  }).join('');
  return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Monthly sales" style="width:100%;height:auto">
    <defs><pattern id="proj-hatch" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="6" height="6" fill="#F6DDE2"/><line x1="0" y1="0" x2="0" y2="6" stroke="#E09AA2" stroke-width="2"/></pattern></defs>
    ${grid}${bars}</svg>`;
}

async function viewSales() {
  const s = await CafeSource.salesSummary();
  const change = s.prev7 ? (s.last7 - s.prev7) / s.prev7 : null;
  return `
    <div class="stats">
      <div class="stat"><span class="stat-label">Last 7 days</span><span class="stat-num">${usd(s.last7)}</span>
        ${change === null ? '' : `<span class="delta ${change >= 0 ? 'up' : 'down'}">${change >= 0 ? '▲' : '▼'} ${Math.abs(Math.round(change * 100))}% vs. previous 7 days</span>`}</div>
      <div class="stat"><span class="stat-label">${escapeHtml(s.monthLabel)} projection</span><span class="stat-num">${usd(s.monthProjected)}</span>
        <span class="delta">${usd(s.monthToDate)} vendidos hasta ahora</span></div>
      <div class="stat"><span class="stat-label">Average per open day</span><span class="stat-num">${usd(s.avgPerDay)}</span><span class="delta">last 28 days</span></div>
    </div>
    <div class="panel-card" style="margin-top:18px">
      <div class="panel-head">
        <div><h2>Sales by week</h2><p class="muted">History and forecast for the coming weeks.</p></div>
        <div class="legend">
          <span><svg width="26" height="10" aria-hidden="true"><line x1="1" y1="5" x2="25" y2="5" stroke="#A31B3B" stroke-width="2"/></svg>Real</span>
          <span><svg width="26" height="10" aria-hidden="true"><line x1="1" y1="5" x2="25" y2="5" stroke="#A31B3B" stroke-width="2" stroke-dasharray="6 5"/></svg>Forecast</span>
          <span><i class="dot" style="background:rgba(163,27,59,.2)"></i>Rango probable</span>
        </div>
      </div>
      ${lineChart(s.weekly)}
      <details class="table-toggle"><summary>Show as table</summary>
        <table class="data-table"><thead><tr><th>Week of</th><th class="r">Sales</th><th class="r">Range</th></tr></thead><tbody>
        ${s.weekly.map((w) => ('forecast' in w
          ? `<tr><td>${escapeHtml(w.week)} (forecast)</td><td class="r">${usd(w.forecast)}</td><td class="r muted">${usd(w.low)}–${usd(w.high)}</td></tr>`
          : `<tr><td>${escapeHtml(w.week)}</td><td class="r">${usd(w.value)}</td><td></td></tr>`)).join('')}
        </tbody></table></details>
    </div>
    <div class="panel-card" style="margin-top:18px">
      <div class="panel-head"><div><h2>Sales by month</h2><p class="muted">The striped part is what is expected to sell for the rest of the month.</p></div></div>
      ${barChart(s.monthly)}
      <details class="table-toggle"><summary>Show as table</summary>
        <table class="data-table"><thead><tr><th>Month</th><th class="r">Sales</th></tr></thead><tbody>
        ${s.monthly.map((m) => `<tr><td>${escapeHtml(m.month)}</td><td class="r">${usd(m.value)}${m.projected ? ` (projected ${usd(m.projected)})` : ''}</td></tr>`).join('')}
        </tbody></table></details>
    </div>`;
}

function wireLineChart(root) {
  const wrap = root.querySelector('[data-line-chart]');
  if (!wrap) return;
  const svg = wrap.querySelector('svg');
  const tip = wrap.querySelector('.tip');
  const cross = svg.querySelector('.crosshair');
  const dot = svg.querySelector('.hover-dot');
  const hit = svg.querySelector('[data-hit]');
  hit.addEventListener('pointermove', (e) => {
    const pt = svg.createSVGPoint();
    pt.x = e.clientX; pt.y = e.clientY;
    const { x } = pt.matrixTransform(svg.getScreenCTM().inverse());
    const p = Cafe.chartPts.reduce((a, b) => (Math.abs(b.cx - x) < Math.abs(a.cx - x) ? b : a));
    cross.setAttribute('x1', p.cx); cross.setAttribute('x2', p.cx); cross.setAttribute('opacity', 0.35);
    dot.setAttribute('cx', p.cx); dot.setAttribute('cy', p.cy); dot.setAttribute('opacity', 1);
    const d = new Date(p.x + 'T12:00').toLocaleDateString('en-US', { day: 'numeric', month: 'short' });
    tip.innerHTML = p.kind === 'real'
      ? `<strong>Week of ${escapeHtml(d)}</strong>${usd(p.y)}`
      : `<strong>Week of ${escapeHtml(d)} · forecast</strong>${usd(p.y)}<span>between ${usd(p.low)} and ${usd(p.high)}</span>`;
    tip.hidden = false;
    const box = wrap.getBoundingClientRect();
    tip.style.left = `${Math.min(box.width - 190, Math.max(0, (p.cx / svg.viewBox.baseVal.width) * box.width + 12))}px`;
    tip.style.top = `${(p.cy / svg.viewBox.baseVal.height) * box.height - 20}px`;
  });
  hit.addEventListener('pointerleave', () => { tip.hidden = true; cross.setAttribute('opacity', 0); dot.setAttribute('opacity', 0); });
}

/* ---------- Compras ---------- */

async function viewInventory() {
  const p = await CafeSource.planner();
  Cafe.plannerHtml = p?.html || '';
  if (!p?.html) {
    return `<div class="panel-card"><h2>Purchase plan</h2>
      <p class="muted">There’s no plan yet. Sourabh’s planner builds one every day and it will show here after its next run.</p></div>`;
  }
  const toBuy = p.toBuy || [];
  Cafe.copyText = `Purchasing — plan for ${dayLabel(p.runDate)}\n` + toBuy.map((x) => `• ${x.name}: ${x.packs} pack${x.packs === 1 ? '' : 's'}`).join('\n');
  return `
    <div class="panel-head" style="margin-bottom:12px">
      <p class="muted">Sourabh’s plan for <strong>${escapeHtml(dayLabel(p.runDate))}</strong> · updates itself every day · ${num(toBuy.length)} ingredients to buy.</p>
      ${toBuy.length ? '<button class="btn btn-outline btn-sm" type="button" data-copy>Copy list</button>' : ''}
    </div>
    <iframe class="planner-frame" data-planner title="Purchase plan" sandbox="allow-scripts" referrerpolicy="no-referrer"></iframe>`;
}

// The planner page runs in a sandboxed frame (no access to the portal or the owner's session).
// A small script added at its end reports its height, so it scrolls with the portal instead of inside a box.
const PLANNER_SIZER = `<script>(function(){var h=0;function s(){var n=document.documentElement.scrollHeight;if(n!==h){h=n;parent.postMessage({plannerHeight:n},'*');}}
if(window.ResizeObserver)new ResizeObserver(s).observe(document.documentElement);addEventListener('load',s);s();})();<\/script>`;

function wirePlanner(body) {
  const frame = body.querySelector('[data-planner]');
  if (!frame) return;
  const html = Cafe.plannerHtml;
  frame.srcdoc = /<\/body>/i.test(html) ? html.replace(/<\/body>(?![\s\S]*<\/body>)/i, `${PLANNER_SIZER}</body>`) : html + PLANNER_SIZER;
}

addEventListener('message', (e) => {
  const frame = document.querySelector('[data-planner]');
  const h = Number(e.data?.plannerHeight);
  if (frame && e.source === frame.contentWindow && h > 0) frame.style.height = `${Math.min(h + 4, 30000)}px`;
});

/* ---------- Inventario (scanner) ---------- */

const shortDate = (iso) => new Date(iso.length === 10 ? `${iso}T12:00` : iso).toLocaleDateString('en-US', { day: 'numeric', month: 'short' });
const daysUntil = (day) => Math.round((new Date(`${day}T12:00`) - new Date(`${localDay(0)}T12:00`)) / 864e5);

async function viewStock() {
  const inv = await CafeSource.inventory();
  const ingOptions = (sel) => `<option value="">— Not linked —</option>${inv.ingredients.map((i) =>
    `<option value="${escapeHtml(i.id)}"${i.id === sel ? ' selected' : ''}>${escapeHtml(i.name)}</option>`).join('')}`;
  return `
    <div>
      <div class="side-stack">
        <div class="panel-card">
          <div class="panel-head">
            <div><h2>Expiring soon</h2><p class="muted">Products in stock that expire in the next 14 days.</p></div>
            ${inv.scannerUrl ? `<a class="btn btn-outline btn-sm" href="${escapeHtml(inv.scannerUrl)}" target="_blank" rel="noopener">Open scanner</a>` : ''}
          </div>
          ${inv.expiring.length ? `<table class="data-table"><thead><tr><th>Product</th><th class="r">On hand</th><th class="r">Expires</th></tr></thead><tbody>
            ${inv.expiring.map((x) => { const d = daysUntil(x.expiry); return `<tr><td>${escapeHtml(x.name || x.code)}</td><td class="r">${num(x.onHand)}</td>
              <td class="r"><span class="rating ${d <= 3 ? 'red' : 'amber'}">${d < 0 ? 'Expired' : d === 0 ? 'Today' : `${escapeHtml(shortDate(x.expiry))} · ${d} day${d === 1 ? '' : 's'}`}</span></td></tr>`; }).join('')}
          </tbody></table>` : '<p class="muted" style="font-size:14px">Nothing expires in the next 14 days.</p>'}
        </div>
        <div class="panel-card">
          <h2>Latest scans</h2>
          ${inv.scans.length ? `<table class="data-table" style="margin-top:10px"><thead><tr><th>When</th><th>Product</th><th class="r">Change</th><th class="r">Left</th></tr></thead><tbody>
            ${inv.scans.map((x) => `<tr><td class="muted">${escapeHtml(shortDate(x.at))} ${escapeHtml(new Date(x.at).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }))}</td>
              <td>${escapeHtml(x.product || x.code)}</td><td class="r"><strong style="color:${x.change > 0 ? '#2F6B2A' : '#A31B3B'}">${x.change > 0 ? '+' : ''}${num(x.change)}</strong></td>
              <td class="r">${num(x.onHand)}</td></tr>`).join('')}
          </tbody></table>` : '<p class="muted" style="font-size:14px;margin-top:8px">No scans yet. When you scan products with your phone, they’ll show here.</p>'}
        </div>
        <div class="panel-card">
          <h2>Scanned products</h2>
          <p class="muted">Link each product to its ingredient so the shopping list subtracts what you already have.</p>
          ${inv.products.length ? `<table class="data-table" style="margin-top:10px"><thead><tr><th>Product</th><th class="r">On hand</th><th>Ingredient</th></tr></thead><tbody>
            ${inv.products.map((x) => `<tr><td>${escapeHtml(x.name || x.code)}<br><small class="muted">${escapeHtml(x.code)}</small></td><td class="r">${num(x.onHand)}</td>
              <td><select class="select" data-link-product="${escapeHtml(x.code)}" style="min-height:38px;padding:6px 10px">${ingOptions(x.ingredientId)}</select></td></tr>`).join('')}
          </tbody></table>` : '<p class="muted" style="font-size:14px;margin-top:8px">No products yet.</p>'}
        </div>
      </div>
    </div>`;
}

/* ---------- Ingredients (Sourabh) ---------- */

async function viewIngredients() {
  const all = await CafeSource.ingredients();
  const rows = Cafe.allIngredients ? all : all.filter((i) => i.inRecipes);
  const missing = all.filter((i) => i.inRecipes && !i.packSize).length;
  return `
    <div class="panel-card">
      <div class="panel-head">
        <div><h2>Ingredients</h2><p class="muted">How much each pack you buy holds, in the same unit as the recipes. With that, the shopping list says how many packs to buy and what they cost.</p></div>
        <label class="switch"><input type="checkbox" data-all-ingredients${Cafe.allIngredients ? ' checked' : ''}><span></span><em>Show all ${num(all.length)}</em></label>
      </div>
      ${missing ? `<div class="warn amber" style="margin-bottom:12px">${num(missing)} pack sizes are missing for ingredients the recipes use.</div>` : ''}
      <table class="data-table">
        <thead><tr><th>Ingredient</th><th>Bought as</th><th class="r">Holds (recipe unit)</th><th>Supplier</th><th class="r">Price</th></tr></thead>
        <tbody>${rows.map((i) => `<tr>
          <td>${escapeHtml(i.name)}<br><small class="muted">${escapeHtml(i.group || '')}${i.shelfLife ? ` · keeps ${num(i.shelfLife)} days` : ''}</small></td>
          <td>${escapeHtml(i.purchaseUnit || '')}</td>
          <td class="r"><span style="display:inline-flex;gap:6px;align-items:center"><input class="input" type="number" min="0" step="any" inputmode="decimal" style="width:96px;min-height:38px;padding:6px 8px;text-align:right"
              data-ing-pack="${escapeHtml(i.id)}" value="${i.packSize ?? ''}" placeholder="—" aria-label="Pack size for ${escapeHtml(i.name)}"> <small class="muted">${escapeHtml(i.usageUnit || '')}</small></span></td>
          <td><input class="input" maxlength="60" style="min-height:38px;padding:6px 8px;width:140px" data-ing-supplier="${escapeHtml(i.id)}" value="${escapeHtml(i.supplier || '')}" placeholder="—" aria-label="Supplier for ${escapeHtml(i.name)}"></td>
          <td class="r">${i.cost ? `$${num(i.cost, 2)}` : ''}</td></tr>`).join('')}</tbody>
      </table>
      <p class="hint" style="margin-top:10px">Example: if milk is bought by the gallon and the recipe measures it in ounces, type 128. It saves when you leave the box.</p>
    </div>`;
}

/* ---------- Counter (Cary) ---------- */

const COUNTER_STATUS_ES = { New: 'New', Preparing: 'Preparing', Ready: 'Ready', Completed: 'Handed over', Cancelled: 'Cancelled' };
const COUNTER_STATUS_CLASS = { New: 'amber', Preparing: 'amber', Ready: 'green', Completed: 'green', Cancelled: 'red' };
const money2 = (n) => (n === null || n === undefined ? '' : '$' + Number(n).toFixed(2));
const timeOfDay = (iso) => new Date(iso).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });

const COUNTER_NEXT = { New: ['Preparing', 'Start preparing'], Preparing: ['Ready', 'Mark ready'], Ready: ['Completed', 'Hand over'] };
function counterActions(o) {
  const btn = (to, label, cls) => `<button class="btn ${cls} btn-sm" type="button" data-counter-status="${escapeHtml(o.id)}" data-to="${to}">${label}</button>`;
  if (o.status === 'Cancelled') return btn('New', 'Restore', 'btn-outline');
  if (o.status === 'Completed') return '';
  return btn(COUNTER_NEXT[o.status][0], COUNTER_NEXT[o.status][1], 'btn-primary') + btn('Cancelled', 'Cancel', 'btn-outline');
}

/* ---------- Take order (Cary) ---------- */

const TYPE_ES = { 'Dine-in': 'Dine in', Takeout: 'Takeout', Pickup: 'Pickup' };
const cartTotal = () => (Cafe.cart.some((l) => l.price === null) ? null : Cafe.cart.reduce((t, l) => t + l.price * l.qty, 0));
const cartCount = () => Cafe.cart.reduce((t, l) => t + l.qty, 0);

async function viewTake() {
  Cafe.counterMenu ||= await CafeSource.counterMenu();
  const { items, orderTypes } = Cafe.counterMenu;
  if (!orderTypes.includes(Cafe.orderType)) Cafe.orderType = orderTypes[0] || '';
  if (Cafe.lastOrder) return viewOrderDone(Cafe.lastOrder);

  const cats = [...new Set(items.map((i) => i.category || 'Other'))];
  if (Cafe.menuCat !== 'all' && !cats.includes(Cafe.menuCat)) Cafe.menuCat = 'all';
  const inCart = (item) => Cafe.cart.filter((l) => l.item === item).reduce((t, l) => t + l.qty, 0);
  const shown = items.map((m, i) => ({ ...m, i })).filter((m) => Cafe.menuCat === 'all' || (m.category || 'Other') === Cafe.menuCat);
  const groups = shown.reduce((g, m) => ((g[m.category || 'Other'] ||= []).push(m), g), {});
  const n = cartCount(), total = cartTotal();

  return `
    <div class="cafe-grid take-grid">
      <div class="panel-card">
        <div class="panel-head">
          <div><h2>Menu</h2><p class="muted">Tap a product to add it to the order.</p></div>
          <input class="input" type="search" data-menu-search placeholder="Search product" aria-label="Search product" style="max-width:240px;min-height:40px">
        </div>
        <div class="chips-row" role="group" aria-label="Category" style="margin-bottom:14px">
          <button type="button" class="filter" data-menu-cat="all" aria-pressed="${Cafe.menuCat === 'all'}">All</button>
          ${cats.map((c) => `<button type="button" class="filter" data-menu-cat="${escapeHtml(c)}" aria-pressed="${Cafe.menuCat === c}">${escapeHtml(c)}</button>`).join('')}
        </div>
        ${items.length ? Object.entries(groups).map(([cat, ms]) => `
          <div class="menu-group" data-menu-group>
            ${Cafe.menuCat === 'all' ? `<h3 class="menu-cat">${escapeHtml(cat)}</h3>` : ''}
            <div class="menu-tiles">${ms.map((m) => { const q = inCart(m.item); return `
              <button type="button" class="menu-tile${q ? ' in' : ''}" data-add-item="${m.i}" data-name="${escapeHtml(m.item.toLowerCase())}">
                <b>${escapeHtml(m.item)}</b>
                <span class="menu-tile-foot"><span>${m.price !== null ? money2(m.price) : ''}${m.hasRecipe ? '' : '<small class="muted"> · no recipe</small>'}</span>
                <span class="menu-add">${q ? `×${q}` : '+'}</span></span>
              </button>`; }).join('')}</div>
          </div>`).join('') : '<p class="muted">No products available. Turn them on in Menu & prices.</p>'}
        <p class="muted" data-menu-empty hidden>No product matches the search.</p>
      </div>
      <aside class="panel-card cart-card">
        <div class="panel-head" style="margin-bottom:8px">
          <h2>Order${n ? ` · ${n}` : ''}</h2>
          ${n ? '<button class="link-btn" type="button" data-cart-clear>Clear</button>' : ''}
        </div>
        ${n ? Cafe.cart.map((l, i) => `
          <div class="cart-line">
            <div class="cart-line-top">
              <span>${escapeHtml(l.item)}</span>
              <span class="stepper">
                <button type="button" data-cart-dec="${i}" aria-label="One less ${escapeHtml(l.item)}">−</button>
                <span>${l.qty}</span>
                <button type="button" data-cart-inc="${i}" aria-label="One more ${escapeHtml(l.item)}">+</button>
              </span>
              <span class="r">${l.price !== null ? money2(l.price * l.qty) : ''}</span>
            </div>
            <input class="input cart-note" type="text" maxlength="200" data-cart-note="${i}" value="${escapeHtml(l.note)}" placeholder="Note (e.g. oat milk, no onion)">
          </div>`).join('') : '<p class="muted" style="font-size:14px">No products yet. Tap them in the menu.</p>'}
        <div class="seg" role="group" aria-label="Order type">
          ${orderTypes.map((t) => `<button type="button" data-order-type="${escapeHtml(t)}" aria-pressed="${t === Cafe.orderType}">${escapeHtml(TYPE_ES[t] || t)}</button>`).join('')}
        </div>
        <label class="muted" style="font-size:14px;display:block;margin-top:8px">Customer name (optional)
          <input class="input" type="text" maxlength="80" data-order-customer value="${escapeHtml(Cafe.customer)}" style="margin-top:4px"></label>
        <label class="muted" style="font-size:14px;display:block;margin-top:10px">Order note (optional)
          <input class="input" type="text" maxlength="300" data-order-notes value="${escapeHtml(Cafe.orderNotes)}" style="margin-top:4px"></label>
        <button class="btn btn-primary" type="button" data-place-order style="width:100%;margin-top:16px;justify-content:space-between" ${n && !Cafe.placing ? '' : 'disabled'}>
          <span>${Cafe.placing ? 'Saving…' : 'Place order'}</span><span>${total !== null && n ? money2(total) : ''}</span>
        </button>
        <p class="hint" data-place-error hidden style="color:#A31B3B"></p>
      </aside>
    </div>
    ${n ? `<button class="btn btn-primary cart-jump" type="button" data-cart-jump><span>View order · ${n}</span><span>${total !== null ? money2(total) : ''}</span></button>` : ''}`;
}

function viewOrderDone(r) {
  const o = r.order;
  return `
    <div class="panel-card" style="max-width:720px">
      <h2>Order saved · ${escapeHtml(o.id)}</h2>
      <p class="muted">${escapeHtml([o.customer, TYPE_ES[o.type] || o.type].filter(Boolean).join(' · '))}</p>
      <p style="margin:12px 0"><strong>${escapeHtml(o.summary || '')}</strong>${o.total !== null && o.total !== undefined ? ` · ${money2(o.total)}` : ''}</p>
      ${r.duplicate ? '<div class="warn amber">This order was already saved; it wasn’t duplicated.</div>' : ''}
      ${r.warning ? `<div class="warn amber">${escapeHtml(r.warning)}</div>` : ''}
      <h3 style="margin-top:16px">Ingredients it uses</h3>
      ${(o.constituents || []).length ? `<table class="data-table" style="margin-top:8px"><thead><tr><th>Ingredient</th><th>For</th><th class="r">Amount</th></tr></thead><tbody>
        ${o.constituents.map((c) => `<tr><td>${escapeHtml(c.material)}</td><td class="muted">${num(c.itemQty)}× ${escapeHtml(c.item)}</td><td class="r">${fmtQty(c.total, c.unit)}</td></tr>`).join('')}
      </tbody></table>` : '<p class="muted" style="font-size:14px">These products don’t have a recipe yet.</p>'}
      <div style="display:flex;gap:10px;margin-top:18px;flex-wrap:wrap">
        <button class="btn btn-primary" type="button" data-take-new>New order</button>
        <button class="btn btn-outline" type="button" data-cafe-goto="counter">See today’s orders</button>
      </div>
    </div>`;
}

function resetCart() {
  Object.assign(Cafe, { cart: [], cartRef: '', customer: '', orderNotes: '', orderType: '' });
}

async function placeCounterOrder(panel) {
  if (!Cafe.cart.length || Cafe.placing) return;
  Cafe.placing = true; renderCafe();
  const r = await CafeSource.createCounterOrder({
    ref: Cafe.cartRef, customer: Cafe.customer.trim(), type: Cafe.orderType, notes: Cafe.orderNotes.trim(),
    items: Cafe.cart.map((l) => ({ item: l.item, qty: l.qty, note: l.note.trim() })),
  });
  Cafe.placing = false;
  if (r.error) {
    await renderCafe();
    const err = panel.querySelector('[data-place-error]');
    err.textContent = `Not saved: ${r.error}. The order is still here; tap "Place order" again.`;
    err.hidden = false;
    return;
  }
  resetCart();
  Cafe.lastOrder = r.data;
  toast(r.data.duplicate ? 'That order was already saved' : `Order ${r.data.order.id} saved`);
  renderCafe();
  scrollTo({ top: 0 });
}

function filterMenu(panel, q) {
  q = q.trim().toLowerCase();
  let any = false;
  panel.querySelectorAll('[data-menu-group]').forEach((g) => {
    let shown = 0;
    g.querySelectorAll('[data-add-item]').forEach((b) => { const ok = !q || b.dataset.name.includes(q); b.hidden = !ok; shown += ok; });
    g.hidden = !shown; any ||= shown > 0;
  });
  const empty = panel.querySelector('[data-menu-empty]');
  if (empty) empty.hidden = any || !panel.querySelector('[data-menu-group]');
}

async function viewCounter() {
  Cafe.counterDay ||= localDay(0);
  const { orders } = await CafeSource.counterOrders(Cafe.counterDay);
  const live = orders.filter((o) => o.status !== 'Cancelled');
  const total = live.reduce((t, o) => t + (o.total || 0), 0);
  return `
    <div class="stats" style="margin-bottom:18px">
      <div class="stat"><span class="stat-label">Orders</span><span class="stat-num">${num(live.length)}</span><span class="delta">not counting cancelled</span></div>
      <div class="stat"><span class="stat-label">Sold</span><span class="stat-num">${usd(total)}</span><span class="delta">at menu prices</span></div>
      <div class="stat"><span class="stat-label">Open</span><span class="stat-num">${num(orders.filter((o) => ['New', 'Preparing', 'Ready'].includes(o.status)).length)}</span><span class="delta">new, preparing or ready</span></div>
    </div>
    <div class="panel-card">
      <div class="panel-head">
        <div><h2>Today’s orders</h2><p class="muted">They’re taken in <strong>Take order</strong>. Tap each order’s button to move it along.</p></div>
        <div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap">
          <input class="input" type="date" data-counter-day value="${Cafe.counterDay}" style="min-height:40px;width:auto" aria-label="Day">
          <button class="btn btn-outline btn-sm" type="button" data-cafe-refresh>Refresh</button>
        </div>
      </div>
      ${orders.length ? `<table class="data-table"><thead><tr><th>Time</th><th>Order</th><th>Customer</th><th>Status</th><th class="r">Total</th><th></th></tr></thead><tbody>
        ${orders.map((o) => `<tr class="${o.status === 'Cancelled' ? 'ok' : ''}">
          <td class="muted">${escapeHtml(timeOfDay(o.createdAt))}<br><small>${escapeHtml(o.id)}</small></td>
          <td>${escapeHtml(o.summary || '')}${o.notes ? `<br><small class="muted">${escapeHtml(o.notes)}</small>` : ''}</td>
          <td>${escapeHtml(o.customer || '—')}<br><small class="muted">${escapeHtml(o.type || '')}</small></td>
          <td><span class="rating ${COUNTER_STATUS_CLASS[o.status] || 'amber'}">${COUNTER_STATUS_ES[o.status] || escapeHtml(o.status)}</span></td>
          <td class="r">${money2(o.total)}</td>
          <td class="r"><div class="row-actions">${counterActions(o)}</div></td></tr>`).join('')}
      </tbody></table>` : '<p class="muted" style="font-size:14px">No orders on this day.</p>'}
    </div>`;
}

async function viewCounterUsage() {
  Cafe.usageTo ||= localDay(0);
  Cafe.usageFrom ||= localDay(-6);
  const u = await CafeSource.counterUsage(Cafe.usageFrom, Cafe.usageTo);
  const sold = u.items.reduce((t, i) => t + i.qty, 0);
  return `
    <div class="panel-card" style="margin-bottom:18px">
      <div style="display:flex;gap:12px;align-items:center;flex-wrap:wrap">
        <label class="muted" style="font-size:14px">From <input class="input" type="date" data-usage-from value="${Cafe.usageFrom}" style="min-height:40px;width:auto"></label>
        <label class="muted" style="font-size:14px">To <input class="input" type="date" data-usage-to value="${Cafe.usageTo}" style="min-height:40px;width:auto"></label>
      </div>
    </div>
    <div class="stats" style="margin-bottom:18px">
      <div class="stat"><span class="stat-label">Orders</span><span class="stat-num">${num(u.orders)}</span><span class="delta">not counting cancelled</span></div>
      <div class="stat"><span class="stat-label">Products sold</span><span class="stat-num">${num(sold)}</span><span class="delta">${usd(u.revenue || 0)} in total</span></div>
      <div class="stat"><span class="stat-label">Ingredients used</span><span class="stat-num">${num(u.materials.length)}</span><span class="delta">from the recipes</span></div>
    </div>
    <div class="cafe-grid" style="grid-template-columns:minmax(0,1fr) minmax(0,2fr)">
      <div class="panel-card"><h2>What sold</h2>
        ${u.items.length ? `<table class="data-table" style="margin-top:10px"><thead><tr><th>Product</th><th class="r">Quantity</th></tr></thead><tbody>
          ${u.items.map((i) => `<tr><td>${escapeHtml(i.item)}</td><td class="r">${num(i.qty)}</td></tr>`).join('')}</tbody></table>` : '<p class="muted" style="font-size:14px">Nothing in these dates.</p>'}
      </div>
      <div class="panel-card"><h2>Ingredients used up</h2>
        ${u.materials.length ? `<table class="data-table" style="margin-top:10px"><thead><tr><th>Ingredient</th><th class="r">Used</th><th class="r">Orders</th></tr></thead><tbody>
          ${u.materials.map((m) => `<tr><td>${escapeHtml(m.material)}<br><small class="muted">${escapeHtml(m.category || '')}</small></td><td class="r">${fmtQty(m.total, m.unit)}</td><td class="r">${num(m.orders)}</td></tr>`).join('')}</tbody></table>`
          : '<p class="muted" style="font-size:14px">Nothing in these dates. Only products with a recipe are counted.</p>'}
      </div>
    </div>`;
}

async function viewMenu() {
  const items = await CafeSource.menu();
  const groups = items.reduce((g, i) => ((g[i.category || 'Other'] ||= []).push(i), g), {});
  return `
    <div class="panel-card">
      <div class="panel-head">
        <div><h2>Counter menu</h2><p class="muted">What can be ordered at the counter and at what price. If you turn a product off, it stops showing in Take order.</p></div>
      </div>
      <table class="data-table">
        <thead><tr><th>Product</th><th class="r">Price</th><th>Available</th><th>Recipe</th></tr></thead>
        <tbody>${Object.entries(groups).map(([cat, list]) => `<tr><td colspan="4" class="muted" style="font-size:12px;font-weight:700;letter-spacing:.06em;text-transform:uppercase">${escapeHtml(cat)}</td></tr>` +
          list.map((i) => `<tr>
            <td>${escapeHtml(i.item)}</td>
            <td class="r"><span class="money-input" style="display:inline-block;position:relative"><span style="position:absolute;left:10px;top:50%;transform:translateY(-50%)" class="muted">$</span>
              <input class="input" type="number" min="0" step="0.05" inputmode="decimal" data-menu-price="${escapeHtml(i.item)}" value="${i.price ?? ''}" style="min-height:38px;padding:6px 8px 6px 22px;width:100px;text-align:right" aria-label="Price of ${escapeHtml(i.item)}"></span></td>
            <td><label class="switch"><input type="checkbox" data-menu-available="${escapeHtml(i.item)}"${i.available ? ' checked' : ''}><span></span><em>${i.available ? 'Yes' : 'No'}</em></label></td>
            <td>${i.hasRecipe ? '<span class="rating green">Yes</span>' : '<span class="muted">No recipe</span>'}</td></tr>`).join('')).join('')}</tbody>
      </table>
      <p class="hint" style="margin-top:10px">Products without a recipe still sell, but they don’t subtract ingredients.</p>
    </div>`;
}

/* ---------- Point of sale ---------- */

// Square item-detail export → array of row objects keyed by the header (handles quoted fields).
function parseCsv(text) {
  const rows = [];
  let row = [], field = '', quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') { field += '"'; i++; } else if (c === '"') quoted = false; else field += c;
    } else if (c === '"') quoted = true;
    else if (c === ',') { row.push(field); field = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(field); field = '';
      if (row.some((v) => v !== '')) rows.push(row);
      row = [];
    } else field += c;
  }
  row.push(field);
  if (row.some((v) => v !== '')) rows.push(row);
  const head = (rows.shift() || []).map((h) => h.trim().replace(/^﻿/, ''));
  return rows.map((r) => Object.fromEntries(head.map((h, i) => [h, r[i] ?? ''])));
}

async function viewPos() {
  return `
    <div class="panel-card" style="margin-bottom:18px">
      <h2>Upload point-of-sale sales</h2>
      <p class="muted" style="margin-top:6px">In Square: Reports → Item sales → Export → <strong>Item detail (CSV)</strong>. Lines already uploaded aren’t counted twice.</p>
      <label class="btn btn-primary btn-sm" style="margin-top:14px;cursor:pointer">Choose CSV file<input type="file" accept=".csv,text/csv" data-pos-file hidden></label>
      <p class="hint" data-pos-status>${CafeSource.dataThrough ? `Sales loaded through ${escapeHtml(shortDate(CafeSource.dataThrough))}, ${new Date(CafeSource.dataThrough + 'T12:00').getFullYear()}.` : ''}</p>
    </div>
    <div class="panel-card">
      <h2>Square connection</h2>
      <p class="muted" style="margin-top:6px">Pending. Once connected, café sales will arrive on their own and feed all these screens.</p>
      <ol class="howto" style="margin-top:18px">
        <li><strong>Sales by item and hour</strong> → production, peak hours and sales.</li>
        <li><strong>Inventory and recipes</strong> → shopping list.</li>
        <li><strong>Forecast model</strong> → how much to bake, how many people to expect and the sales projection.</li>
      </ol>
      <div class="warn amber" style="margin-top:18px">Automatic connection: pending. Meanwhile, upload the exports above.</div>
    </div>`;
}

/* ---------- Stock (Cary) ---------- */

const POLICY_ES = {
  'Continuous Review (ROP)': 'Reorder point', 'Periodic Review (P-Model)': 'Periodic review',
  'Visual Red Line': 'Red line', 'Visual Two-Bin': 'Two-bin', 'Make-to-Order (MTO)': 'Made to order',
};
const qty3 = (n) => (n === null || n === undefined ? '—' : num(n, Math.abs(n) < 10 ? 2 : 1));
const INV_NOT_READY = `<div class="panel-card"><h2>No data for now</h2>
  <p class="muted">Couldn’t load the stock levels. Tap Refresh above or sign in again.</p></div>`;

const invMatches = (i) => !Cafe.invSearch || `${i.name} ${i.id} ${i.group || ''}`.toLowerCase().includes(Cafe.invSearch.toLowerCase());

async function viewLevels() {
  const d = await CafeSource.invOverview();
  if (!d) return INV_NOT_READY;
  const low = d.items.filter((i) => i.low), short = d.items.filter((i) => i.short && !i.low);
  const rows = d.items.filter((i) => (!Cafe.invAlertsOnly || i.low || i.short) && invMatches(i));
  const groups = [...new Set(rows.map((i) => i.group || 'Other'))];
  return `
    ${d.deductInstalled === false ? '' : `<div class="panel-card" style="margin-bottom:14px">
      <div class="panel-head">
        <div><h2>Automatic deduction ${d.deductOn ? '<span class="rating green">On</span>' : '<span class="rating amber">Off</span>'}</h2>
          <p class="muted">${d.deductOn
            ? 'Each order marked <strong>Handed over</strong> subtracts its ingredients from stock, once. If Handed over is undone, they are added back.'
            : 'First do a full count in <strong>Count</strong>. Then turn it on so each order handed over subtracts its ingredients.'}</p></div>
        <button class="btn ${d.deductOn ? 'btn-outline' : 'btn-primary'} btn-sm" type="button" data-inv-deduct="${d.deductOn ? 'off' : 'on'}">${d.deductOn ? 'Turn off' : 'Turn on'}</button>
      </div>
    </div>`}
    ${low.length || short.length ? `<div class="warn red" style="margin:0 0 14px"><div>${[
      low.length ? `${num(low.length)} below their minimum: ${low.slice(0, 6).map((i) => escapeHtml(i.name)).join(', ')}${low.length > 6 ? '…' : ''}.` : '',
      short.length ? `${num(short.length)} won’t last through the forecast week: ${short.slice(0, 6).map((i) => escapeHtml(i.name)).join(', ')}${short.length > 6 ? '…' : ''}.` : '',
    ].filter(Boolean).join(' ')} To buy, go to <button type="button" class="link-btn" data-goto-tab="purchasing">Purchasing</button>.</div></div>`
      : '<div class="warn green" style="margin:0 0 14px">Nothing is below its minimum or short for the forecast week.</div>'}
    <div class="panel-card">
      <div class="panel-head">
        <div><h2>Stock levels</h2><p class="muted">${num(d.items.length)} materials.${d.forecastWeek ? ` "Week" = what the forecast says would be used the week of ${escapeHtml(shortDate(d.forecastWeek))}.` : ''} The minimum saves when you leave the box.</p></div>
        <div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap">
          <input class="input" type="search" placeholder="Search material" style="min-height:38px;padding:6px 10px;width:180px" data-inv-search value="${escapeHtml(Cafe.invSearch)}" aria-label="Search material">
          <label class="switch"><input type="checkbox" data-inv-alerts${Cafe.invAlertsOnly ? ' checked' : ''}><span></span><em>Alerts only</em></label>
        </div>
      </div>
      <div class="table-scroll"><table class="data-table">
        <thead><tr><th>Material</th><th class="r">On hand</th><th class="r">Week</th><th class="r">Minimum</th><th>How it’s restocked</th><th class="r">Counted</th></tr></thead>
        <tbody>${groups.map((g) => `<tr class="group-row"><td colspan="6"><strong>${escapeHtml(g)}</strong></td></tr>` + rows.filter((i) => (i.group || 'Other') === g).map((i) => `<tr>
          <td>${escapeHtml(i.name)}<br><small class="muted">${escapeHtml(i.id)}${i.packSize ? ` · ${escapeHtml(i.packSize)}` : ''}</small></td>
          <td class="r"><strong style="color:${i.low || i.short ? '#A31B3B' : 'inherit'}">${qty3(i.stock)}</strong> <small class="muted">${escapeHtml(i.unit || '')}</small></td>
          <td class="r">${i.needNextWeek === null ? '<span class="muted">—</span>' : qty3(i.needNextWeek)}${i.unconverted ? '<br><small class="muted">missing conversion</small>' : ''}</td>
          <td class="r"><input class="input" type="number" min="0" step="any" inputmode="decimal" style="width:80px;min-height:34px;padding:4px 8px;text-align:right"
              data-inv-threshold="${escapeHtml(i.id)}" value="${i.threshold ?? ''}" placeholder="—" aria-label="Minimum for ${escapeHtml(i.name)}"></td>
          <td><small>${escapeHtml(POLICY_ES[i.policy] || i.policy || '')}</small></td>
          <td class="r"><small class="muted">${i.countedAt ? escapeHtml(shortDate(i.countedAt)) : 'never'}</small></td></tr>`).join('')).join('')
          || '<tr><td colspan="6" class="muted">Nothing to show with that filter.</td></tr>'}</tbody>
      </table></div>
    </div>`;
}

async function viewCount() {
  const d = await CafeSource.invOverview();
  if (!d) return INV_NOT_READY;
  const rows = d.items.filter(invMatches);
  const filled = Object.keys(Cafe.invCounts).filter((k) => Cafe.invCounts[k] !== '').length;
  return `
    <div class="panel-card">
      <div class="panel-head">
        <div><h2>Count</h2><p class="muted">Type what’s on the shelf, in the unit each row shows. Only the boxes you fill in are saved; that number replaces the stock level.</p></div>
        <input class="input" type="search" placeholder="Search material" style="min-height:38px;padding:6px 10px;width:180px" data-inv-search value="${escapeHtml(Cafe.invSearch)}" aria-label="Search material">
      </div>
      <div class="table-scroll"><table class="data-table">
        <thead><tr><th>Material</th><th class="r">Now</th><th class="r">Count</th></tr></thead>
        <tbody>${rows.map((i) => `<tr>
          <td>${escapeHtml(i.name)}<br><small class="muted">${escapeHtml(i.group || '')} · ${escapeHtml(i.id)}</small></td>
          <td class="r">${qty3(i.stock)} <small class="muted">${escapeHtml(i.unit || '')}</small></td>
          <td class="r"><span style="display:inline-flex;gap:6px;align-items:center"><input class="input" type="number" min="0" step="any" inputmode="decimal" style="width:96px;min-height:38px;padding:6px 8px;text-align:right"
              data-inv-count="${escapeHtml(i.id)}" value="${escapeHtml(Cafe.invCounts[i.id] ?? '')}" aria-label="Count for ${escapeHtml(i.name)}"> <small class="muted">${escapeHtml(i.unit || '')}</small></span></td></tr>`).join('')}</tbody>
      </table></div>
      <div style="display:flex;gap:10px;flex-wrap:wrap;align-items:center;margin-top:14px">
        <input class="input" maxlength="200" placeholder="Note (optional), e.g. full opening count" style="flex:1;min-width:220px" data-inv-note value="${escapeHtml(Cafe.invNote)}">
        <button class="btn btn-primary" type="button" data-inv-save>Save count<span data-inv-filled>${filled ? ` (${num(filled)})` : ''}</span></button>
      </div>
    </div>`;
}

const LEDGER_ES = { sale: 'Order handed over', sale_undo: 'Order undone', count: 'Count', skipped: "Couldn’t subtract" };

async function viewLedger() {
  const rows = await CafeSource.invLedger();
  if (!rows) return INV_NOT_READY;
  return `
    <div class="panel-card">
      <div class="panel-head"><div><h2>Movements</h2><p class="muted">The last 200 stock changes: orders handed over and counts.</p></div>
        <button class="btn btn-outline btn-sm" type="button" data-cafe-refresh>Refresh</button></div>
      ${rows.length ? `<div class="table-scroll"><table class="data-table"><thead><tr><th>When</th><th>Material</th><th>Reason</th><th class="r">Change</th><th class="r">After</th></tr></thead><tbody>
        ${rows.map((r) => `<tr><td class="muted">${escapeHtml(shortDate(r.at))} ${escapeHtml(timeOfDay(r.at))}</td>
          <td>${escapeHtml(r.name)}</td>
          <td>${escapeHtml(LEDGER_ES[r.reason] || r.reason)}${r.order ? ` <small class="muted">${escapeHtml(r.order)}</small>` : ''}${r.note ? `<br><small class="muted">${escapeHtml(r.note)}</small>` : ''}</td>
          <td class="r"><strong style="color:${r.change > 0 ? '#2F6B2A' : r.change < 0 ? '#A31B3B' : 'inherit'}">${r.change > 0 ? '+' : ''}${qty3(r.change)}</strong> <small class="muted">${escapeHtml(r.unit || '')}</small></td>
          <td class="r">${qty3(r.after)}</td></tr>`).join('')}
      </tbody></table></div>` : '<p class="muted" style="font-size:14px;margin-top:8px">No movements yet. They show when you save a count or hand over an order with deduction on.</p>'}
    </div>`;
}

async function saveInvCount(btn) {
  const items = Object.entries(Cafe.invCounts).filter(([, v]) => v !== '').map(([id, v]) => ({ id, qty: Number(v) }));
  if (!items.length) { toast('Type at least one count.'); return; }
  if (items.some((x) => !(x.qty >= 0))) { toast('Counts must be numbers from 0 up.'); return; }
  if (!confirm(`Save ${items.length} count${items.length === 1 ? '' : 's'}? They replace the current stock levels.`)) return;
  btn.disabled = true;
  const { data, error } = await CafeSource.invCount(items, Cafe.invNote);
  btn.disabled = false;
  if (error) { toast(`Couldn’t save: ${error}`); return; }
  Cafe.invCounts = {}; Cafe.invNote = '';
  toast(`${num(data.saved)} conteos guardados`);
  if (data.alerts.length) alert(`Below their minimum:\n${data.alerts.map((a) => `• ${a.name}: ${a.stock} ${a.unit} (minimum ${a.threshold})`).join('\n')}`);
  renderCafe();
}

/* ---------- Events ---------- */

function wireCafe() {
  const panel = document.querySelector('[data-panel="cafe"]');
  panel.addEventListener('click', async (e) => {
    const t = e.target.closest('button');
    if (!t) return;
    if (t.dataset.cafeView) Cafe.views[Cafe.section] = t.dataset.cafeView;
    else if (t.dataset.counterStatus) {
      const to = t.dataset.to;
      if (to === 'Cancelled' && !confirm('Cancel this order?')) return;
      t.disabled = true;
      const { error } = await CafeSource.setCounterStatus(t.dataset.counterStatus, to);
      toast(error ? "Couldn’t change it." : `${t.dataset.counterStatus}: ${COUNTER_STATUS_ES[to]}`);
    }
    else if (t.dataset.addItem !== undefined) {
      const m = Cafe.counterMenu.items[Number(t.dataset.addItem)];
      if (!Cafe.cart.length) Cafe.cartRef = `p-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
      const line = Cafe.cart.find((l) => l.item === m.item && !l.note);
      if (line) line.qty = Math.min(999, line.qty + 1); else Cafe.cart.push({ item: m.item, price: m.price, qty: 1, note: '' });
    }
    else if (t.dataset.cartInc !== undefined) { const l = Cafe.cart[Number(t.dataset.cartInc)]; l.qty = Math.min(999, l.qty + 1); }
    else if (t.dataset.cartDec !== undefined) {
      const i = Number(t.dataset.cartDec);
      if (--Cafe.cart[i].qty < 1) Cafe.cart.splice(i, 1);
    }
    else if ('cartClear' in t.dataset) { if (!confirm('Clear the order?')) return; resetCart(); }
    else if (t.dataset.orderType) Cafe.orderType = t.dataset.orderType;
    else if (t.dataset.menuCat) Cafe.menuCat = t.dataset.menuCat;
    else if ('placeOrder' in t.dataset) { placeCounterOrder(panel); return; }
    else if ('takeNew' in t.dataset) Cafe.lastOrder = null;
    else if (t.dataset.cafeGoto) { Cafe.lastOrder = null; Cafe.views[Cafe.section] = t.dataset.cafeGoto; }
    else if ('cafeRefresh' in t.dataset) { /* just re-render */ }
    else if (t.dataset.invDeduct) {
      const on = t.dataset.invDeduct === 'on';
      if (on && !confirm('Turn on automatic deduction? From now on each order marked Handed over subtracts its ingredients. Do this after the full count.')) return;
      t.disabled = true;
      const { error } = await CafeSource.invSetDeduct(on);
      toast(error ? "Couldn’t change it." : on ? 'Deduction on' : 'Deduction off');
    }
    else if ('invSave' in t.dataset) { saveInvCount(t); return; }
    else if (t.dataset.gotoTab) { showTab(t.dataset.gotoTab); return; }
    else if ('cartJump' in t.dataset) { panel.querySelector('.cart-card').scrollIntoView({ behavior: 'smooth' }); return; }
    else if (t.dataset.planDay) Cafe.planDay = t.dataset.planDay;
    else if (t.dataset.sl) Cafe.serviceLevel = Number(t.dataset.sl);
    else if (t.dataset.staffDay) Cafe.staffDay = Number(t.dataset.staffDay);
    else if ('copy' in t.dataset) {
      try { await navigator.clipboard.writeText(Cafe.copyText); toast('List copied'); } catch { toast("Couldn’t copy"); }
      return;
    } else return;
    renderCafe();
  });
  panel.addEventListener('input', (e) => {
    const t = e.target;
    if (t.dataset.cartNote !== undefined) Cafe.cart[Number(t.dataset.cartNote)].note = t.value;
    else if ('orderCustomer' in t.dataset) Cafe.customer = t.value;
    else if ('orderNotes' in t.dataset) Cafe.orderNotes = t.value;
    else if ('menuSearch' in t.dataset) filterMenu(panel, t.value);
    else if ('invSearch' in t.dataset) {
      Cafe.invSearch = t.value;
      clearTimeout(Cafe.invSearchTimer);
      Cafe.invSearchTimer = setTimeout(async () => {
        await renderCafe();
        const s = panel.querySelector('[data-inv-search]');
        if (s) { s.focus(); s.setSelectionRange(s.value.length, s.value.length); }
      }, 250);
    }
    else if (t.dataset.invCount !== undefined) {
      Cafe.invCounts[t.dataset.invCount] = t.value;
      const n = Object.values(Cafe.invCounts).filter((v) => v !== '').length;
      panel.querySelector('[data-inv-filled]').textContent = n ? ` (${num(n)})` : '';
    }
    else if ('invNote' in t.dataset) Cafe.invNote = t.value;
  });
  panel.addEventListener('change', async (e) => {
    const t = e.target;
    if (t.dataset.linkProduct !== undefined) {
      const { error } = await CafeSource.linkProduct(t.dataset.linkProduct, t.value || null);
      toast(error ? "Couldn’t save." : 'Product linked');
    }
    if (t.matches('[data-all-ingredients]')) { Cafe.allIngredients = t.checked; renderCafe(); }
    if (t.matches('[data-inv-alerts]')) { Cafe.invAlertsOnly = t.checked; renderCafe(); }
    if (t.dataset.invThreshold !== undefined) {
      const v = t.value === '' ? null : Number(t.value);
      if (v !== null && !(v >= 0)) { toast('Type a number from 0 up.'); return; }
      const { error } = await CafeSource.invSetThreshold(t.dataset.invThreshold, v);
      toast(error ? "Couldn’t save." : 'Minimum saved');
    }
    if (t.matches('[data-counter-day]') && t.value) { Cafe.counterDay = t.value; renderCafe(); }
    if (t.matches('[data-usage-from]') && t.value) { Cafe.usageFrom = t.value; renderCafe(); }
    if (t.matches('[data-usage-to]') && t.value) { Cafe.usageTo = t.value; renderCafe(); }
    if (t.dataset.ingPack !== undefined || t.dataset.ingSupplier !== undefined) {
      const id = t.dataset.ingPack ?? t.dataset.ingSupplier;
      const patch = t.dataset.ingPack !== undefined
        ? { pack_size_usage: t.value === '' ? null : Number(t.value) }
        : { supplier: t.value.trim() };
      if (patch.pack_size_usage !== undefined && patch.pack_size_usage !== null && !(patch.pack_size_usage > 0)) { toast('Type a number greater than zero.'); return; }
      const { error } = await CafeSource.updateIngredient(id, patch);
      toast(error ? "Couldn’t save." : 'Saved');
    }
    if (t.dataset.menuPrice !== undefined) {
      const price = t.value === '' ? null : Number(t.value);
      if (price !== null && !(price >= 0)) { toast('Type a valid price.'); return; }
      const { error } = await CafeSource.updateMenuItem(t.dataset.menuPrice, { price });
      Cafe.counterMenu = null;
      toast(error ? "Couldn’t save." : 'Price saved');
    }
    if (t.dataset.menuAvailable !== undefined) {
      const { error } = await CafeSource.updateMenuItem(t.dataset.menuAvailable, { available: t.checked });
      Cafe.counterMenu = null;
      if (error) { t.checked = !t.checked; toast("Couldn’t save."); return; }
      t.nextElementSibling.nextElementSibling.textContent = t.checked ? 'Yes' : 'No';
    }
    if (t.matches('[data-pos-file]') && t.files[0]) {
      const status = panel.querySelector('[data-pos-status]');
      status.textContent = 'Reading the file…';
      const rows = parseCsv(await t.files[0].text());
      if (!rows.length || !('Date' in rows[0]) || !('Item' in rows[0])) { status.textContent = "That file doesn’t look like a Square item-detail export."; return; }
      status.textContent = `Uploading ${num(rows.length)} lines…`;
      const { data, error } = await CafeSource.importSales(rows, t.files[0].name);
      t.value = '';
      if (error) { status.textContent = `Couldn’t upload: ${error}`; return; }
      status.textContent = `Done: ${num(data.added)} new lines out of ${num(data.received)}. Sales through ${shortDate(data.data_through)}.`;
      toast('Sales updated');
    }
  });
}
