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

const WEEKDAYS_ES = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'];
const WD_SHORT = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'];
const HEAT = ['#F7E7E3', '#EFC8C8', '#E09AA2', '#C9637A', '#A31B3B', '#6E0F27'];

const num = (n, d = 0) => Number(n).toLocaleString('es-US', { maximumFractionDigits: d, minimumFractionDigits: d });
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
  green: ['Planear con el número', 'green'],
  amber: ['Planear con el rango', 'amber'],
  red: ['Usar nivel fijo', 'red'],
};

// Each teammate's part of the project is its own portal tab (the tab id is the key).
const CAFE_SECTIONS = {
  forecast: {
    title: 'Pronóstico', owner: 'Moin',
    about: 'Cuánto se va a vender, cuánto hornear cada día y a qué horas llega más gente.',
    views: [['production', 'Producción'], ['hours', 'Horas pico'], ['sales', 'Ventas']],
  },
  purchasing: {
    title: 'Compras', owner: 'Sourabh',
    about: 'Qué comprar para los próximos días, a partir del pronóstico, las recetas y lo que ya hay.',
    views: [['inventory', 'Lista de compras'], ['ingredients', 'Ingredientes'], ['pos', 'Subir ventas']],
  },
  stock: {
    title: 'Inventario', owner: 'Abhishek',
    about: 'Lo que hay en el café, contado con el escáner de códigos de barras.',
    views: [['stock', 'Inventario']],
  },
  counter: {
    title: 'Mostrador', owner: 'Abhishek',
    about: 'Tomar los pedidos del mostrador del café, seguirlos hasta entregarlos y ver los ingredientes que gastan.',
    views: [['take', 'Tomar pedido'], ['counter', 'Pedidos'], ['usage', 'Ingredientes usados'], ['menu', 'Menú y precios']],
  },
  materials: {
    title: 'Existencias', owner: 'Cary',
    about: 'Cuánto hay de cada material: se descuenta solo con cada pedido entregado, se corrige con los conteos y avisa cuando algo va a faltar.',
    views: [['levels', 'Existencias'], ['count', 'Contar'], ['ledger', 'Movimientos']],
  },
};

async function renderCafe() {
  const sec = CAFE_SECTIONS[Cafe.section];
  Cafe.view = Cafe.views[Cafe.section];
  document.querySelector('[data-cafe-title]').textContent = sec.title;
  document.querySelector('[data-cafe-about]').innerHTML = `${escapeHtml(sec.about)} <span class="owner-chip">Parte de ${escapeHtml(sec.owner)}</span>`;
  document.querySelector('[data-cafe-tabs]').innerHTML = sec.views.length < 2 ? '' : sec.views.map(([id, label]) =>
    `<button type="button" class="filter" data-cafe-view="${id}" aria-pressed="${Cafe.view === id}">${label}</button>`).join('');
  const body = document.querySelector('[data-cafe-body]');
  const banner = CafeSource.isSample
    ? '<div class="sample-banner"><strong>Vista previa con datos de ejemplo.</strong> Los números reales aparecerán cuando conectemos el punto de venta y el modelo de pronóstico.</div>'
    : CafeSource.dataThrough
      ? `<div class="sample-banner">Datos de ventas hasta el <strong>${escapeHtml(new Date(CafeSource.dataThrough + 'T12:00').toLocaleDateString('es-US', { day: 'numeric', month: 'long', year: 'numeric' }))}</strong>. Sube una exportación nueva del punto de venta para actualizar los números.</div>`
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

/* ---------- Producción ---------- */

async function viewProduction() {
  const days = Array.from({ length: 7 }, (_, i) => localDay(i + 1));
  if (!days.includes(Cafe.planDay)) Cafe.planDay = days[0];
  const plan = await CafeSource.productionPlan(Cafe.planDay, Cafe.serviceLevel);
  const sl = Cafe.serviceLevel;
  Cafe.copyText = `Hornear — ${dayLabel(Cafe.planDay)}\n` + plan.rows.map((r) => `• ${r.item}: ${r.plan}`).join('\n');

  return `
    <div class="chips-row" role="group" aria-label="Día" style="margin-bottom:16px">
      ${days.map((d, i) => `<button type="button" class="filter" data-plan-day="${d}" aria-pressed="${d === Cafe.planDay}">${i === 0 ? 'Mañana' : escapeHtml(dayLabel(d))}</button>`).join('')}
    </div>
    <div class="cafe-grid">
      <div class="panel-card">
        <div class="panel-head">
          <div>
            <h2>${escapeHtml(dayLabel(Cafe.planDay))} — qué hornear</h2>
            <p class="muted">Cuánto se espera vender de cada producto y cuánto conviene hornear.</p>
          </div>
          ${plan.usuallyClosed ? '' : '<button class="btn btn-outline btn-sm" type="button" data-copy>Copiar lista</button>'}
        </div>
        ${plan.usuallyClosed ? '<div class="warn amber">Normalmente el café no abre este día de la semana.</div>' : `
        <table class="data-table">
          <thead><tr><th>Producto</th><th class="r">Se venden normalmente</th><th class="r">Rango probable</th><th class="r">Hornear</th>${plan.rows.some((r) => r.rating) ? '<th>Confianza</th>' : ''}</tr></thead>
          <tbody>${plan.rows.map((r) => `<tr>
            <td>${escapeHtml(r.item)}</td><td class="r">${num(r.expected)}</td>
            <td class="r muted">${num(r.low)}–${num(r.high)}</td>
            <td class="r"><strong class="big-num">${num(r.plan)}</strong></td>
            ${RATING_ES[r.rating] ? `<td><span class="rating ${RATING_ES[r.rating][1]}">${RATING_ES[r.rating][0]}</span></td>` : ''}</tr>`).join('')}</tbody>
        </table>`}
      </div>
      <aside class="side-stack">
        <div class="panel-card">
          <h3>¿Qué tanto quieres evitar quedarte sin producto?</h3>
          <div class="seg" role="group" aria-label="Nivel de servicio">
            ${[0.7, 0.8, 0.9, 0.95].map((v) => `<button type="button" data-sl="${v}" aria-pressed="${sl === v}">${Math.round(v * 100)}%</button>`).join('')}
          </div>
          <p class="hint">Con ${Math.round(sl * 100)}%, en ${Math.round(sl * 100)} de cada 100 días te alcanza lo horneado. Más alto = menos días agotados, pero más sobrante.</p>
        </div>
        <div class="panel-card">
          <h3>Qué tan acertado es</h3>
          ${plan.accuracy === null ? '<p class="muted" style="font-size:14px">Aún no hay suficientes datos para medirlo.</p>'
            : `<span class="stat-num">±${Math.round(plan.accuracy * 100)}%</span><p class="hint" style="margin-top:4px">Error promedio por producto en una semana, medido probando el modelo con semanas pasadas.</p>`}
        </div>
      </aside>
    </div>`;
}

/* ---------- Horas pico ---------- */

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
          <h2>Clientes por hora</h2>
          <p class="muted">Promedio de clientes por hora. Toca un día para ver el personal sugerido.</p>
        </div>
        <div class="scale" aria-hidden="true"><span>Menos</span>${HEAT.map((c) => `<i style="background:${c}"></i>`).join('')}<span>Más</span></div>
      </div>
      <div class="heat-wrap">
        <table class="heat" aria-label="Clientes promedio por día y hora">
          <thead><tr><th></th>${hm.hours.map((h) => `<th scope="col">${hourLabel(h)}</th>`).join('')}</tr></thead>
          <tbody>${order.map((w) => `<tr${isOpen(w) ? '' : ' class="closed"'}>
            <th scope="row"><button type="button" class="row-btn" data-staff-day="${w}" aria-pressed="${w === Cafe.staffDay}"${isOpen(w) ? '' : ' disabled'}>${WD_SHORT[w]}</button></th>
            ${hm.hours.map((h) => {
              const v = hm.grid[w][h];
              const s = step(v);
              return `<td style="background:${s < 0 ? 'transparent' : HEAT[s]};color:${s >= 3 ? '#fff' : 'var(--ink)'}" title="${WEEKDAYS_ES[w]} ${hourLabel(h)}: ${num(v, 1)} clientes en promedio">${v >= 0.5 ? num(v) : ''}</td>`;
            }).join('')}</tr>`).join('')}</tbody>
        </table>
      </div>
    </div>
    <div class="panel-card" style="margin-top:18px">
      <h2 style="font-size:22px">Personal sugerido — ${WEEKDAYS_ES[Cafe.staffDay]}</h2>
      <table class="data-table" style="margin-top:12px">
        <thead><tr><th>Hora</th><th class="r">Clientes promedio</th><th class="r">Personas</th></tr></thead>
        <tbody>${hm.hours.filter((h) => hm.grid[Cafe.staffDay][h] >= 0.5).map((h) => `<tr>
          <td>${hourLabel(h)}–${hourLabel((h + 1) % 24)}</td><td class="r">${num(hm.grid[Cafe.staffDay][h], 1)}</td>
          <td class="r"><strong>${hm.staff[Cafe.staffDay][h]}</strong></td></tr>`).join('')}</tbody>
      </table>
    </div>`;
}

/* ---------- Ventas ---------- */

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
    xl += `<text x="${x(i)}" y="${H - 10}" text-anchor="middle" class="axis">${new Date(p.x + 'T12:00').toLocaleDateString('es-US', { month: 'short' })}</text>`;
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
    <svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Ventas por semana con pronóstico">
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
    const label = new Date(m.month + '-15T12:00').toLocaleDateString('es-US', { month: 'short' });
    const proj = m.projected > m.value;
    const top = proj ? `H${bx + w}` : `a4,4 0 0 1 4,-4 H${bx + w - 4} a4,4 0 0 1 4,4`;
    return `<g>
      <path d="M${bx},${y(0)} V${y(m.value) + (proj ? 0 : 4)} ${top} V${y(0)} Z" fill="#A31B3B"/>
      ${proj ? `<path d="M${bx},${y(m.value) - 2} V${y(m.projected) + 4} a4,4 0 0 1 4,-4 H${bx + w - 4} a4,4 0 0 1 4,4 V${y(m.value) - 2} Z" fill="url(#proj-hatch)" stroke="#A31B3B" stroke-width="1" stroke-dasharray="3 3"/>` : ''}
      <text x="${bx + w / 2}" y="${H - 10}" text-anchor="middle" class="axis">${label}</text>
      <rect x="${L + i * bw}" y="${T}" width="${bw}" height="${H - T - B}" fill="transparent"><title>${label}: ${usd(m.value)}${proj ? ` hasta hoy · proyección ${usd(m.projected)}` : ''}</title></rect>
    </g>`;
  }).join('');
  return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Ventas por mes" style="width:100%;height:auto">
    <defs><pattern id="proj-hatch" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="6" height="6" fill="#F6DDE2"/><line x1="0" y1="0" x2="0" y2="6" stroke="#E09AA2" stroke-width="2"/></pattern></defs>
    ${grid}${bars}</svg>`;
}

async function viewSales() {
  const s = await CafeSource.salesSummary();
  const change = s.prev7 ? (s.last7 - s.prev7) / s.prev7 : null;
  return `
    <div class="stats">
      <div class="stat"><span class="stat-label">Últimos 7 días</span><span class="stat-num">${usd(s.last7)}</span>
        ${change === null ? '' : `<span class="delta ${change >= 0 ? 'up' : 'down'}">${change >= 0 ? '▲' : '▼'} ${Math.abs(Math.round(change * 100))}% vs. 7 días anteriores</span>`}</div>
      <div class="stat"><span class="stat-label">Proyección de ${escapeHtml(s.monthLabel)}</span><span class="stat-num">${usd(s.monthProjected)}</span>
        <span class="delta">${usd(s.monthToDate)} vendidos hasta ahora</span></div>
      <div class="stat"><span class="stat-label">Promedio por día abierto</span><span class="stat-num">${usd(s.avgPerDay)}</span><span class="delta">últimos 28 días</span></div>
    </div>
    <div class="panel-card" style="margin-top:18px">
      <div class="panel-head">
        <div><h2>Ventas por semana</h2><p class="muted">Historial y pronóstico de las próximas semanas.</p></div>
        <div class="legend">
          <span><svg width="26" height="10" aria-hidden="true"><line x1="1" y1="5" x2="25" y2="5" stroke="#A31B3B" stroke-width="2"/></svg>Real</span>
          <span><svg width="26" height="10" aria-hidden="true"><line x1="1" y1="5" x2="25" y2="5" stroke="#A31B3B" stroke-width="2" stroke-dasharray="6 5"/></svg>Pronóstico</span>
          <span><i class="dot" style="background:rgba(163,27,59,.2)"></i>Rango probable</span>
        </div>
      </div>
      ${lineChart(s.weekly)}
      <details class="table-toggle"><summary>Ver como tabla</summary>
        <table class="data-table"><thead><tr><th>Semana del</th><th class="r">Ventas</th><th class="r">Rango</th></tr></thead><tbody>
        ${s.weekly.map((w) => ('forecast' in w
          ? `<tr><td>${escapeHtml(w.week)} (pronóstico)</td><td class="r">${usd(w.forecast)}</td><td class="r muted">${usd(w.low)}–${usd(w.high)}</td></tr>`
          : `<tr><td>${escapeHtml(w.week)}</td><td class="r">${usd(w.value)}</td><td></td></tr>`)).join('')}
        </tbody></table></details>
    </div>
    <div class="panel-card" style="margin-top:18px">
      <div class="panel-head"><div><h2>Ventas por mes</h2><p class="muted">La parte rayada es lo que se espera vender el resto del mes.</p></div></div>
      ${barChart(s.monthly)}
      <details class="table-toggle"><summary>Ver como tabla</summary>
        <table class="data-table"><thead><tr><th>Mes</th><th class="r">Ventas</th></tr></thead><tbody>
        ${s.monthly.map((m) => `<tr><td>${escapeHtml(m.month)}</td><td class="r">${usd(m.value)}${m.projected ? ` (proyección ${usd(m.projected)})` : ''}</td></tr>`).join('')}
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
    const d = new Date(p.x + 'T12:00').toLocaleDateString('es-US', { day: 'numeric', month: 'short' });
    tip.innerHTML = p.kind === 'real'
      ? `<strong>Semana del ${escapeHtml(d)}</strong>${usd(p.y)}`
      : `<strong>Semana del ${escapeHtml(d)} · pronóstico</strong>${usd(p.y)}<span>entre ${usd(p.low)} y ${usd(p.high)}</span>`;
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
    return `<div class="panel-card"><h2>Plan de compras</h2>
      <p class="muted">Todavía no hay un plan. El planificador de Sourabh lo genera solo cada día y aparecerá aquí después de su próxima corrida.</p></div>`;
  }
  const toBuy = p.toBuy || [];
  Cafe.copyText = `Compras — plan del ${dayLabel(p.runDate)}\n` + toBuy.map((x) => `• ${x.name}: ${x.packs} paquete${x.packs === 1 ? '' : 's'}`).join('\n');
  return `
    <div class="panel-head" style="margin-bottom:12px">
      <p class="muted">Plan de Sourabh del <strong>${escapeHtml(dayLabel(p.runDate))}</strong> · se actualiza solo cada día · ${num(toBuy.length)} ingredientes por comprar.</p>
      ${toBuy.length ? '<button class="btn btn-outline btn-sm" type="button" data-copy>Copiar lista</button>' : ''}
    </div>
    <iframe class="planner-frame" data-planner title="Plan de compras" sandbox="allow-scripts" referrerpolicy="no-referrer"></iframe>`;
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

const shortDate = (iso) => new Date(iso.length === 10 ? `${iso}T12:00` : iso).toLocaleDateString('es-US', { day: 'numeric', month: 'short' });
const daysUntil = (day) => Math.round((new Date(`${day}T12:00`) - new Date(`${localDay(0)}T12:00`)) / 864e5);

async function viewStock() {
  const inv = await CafeSource.inventory();
  const ingOptions = (sel) => `<option value="">— Sin vincular —</option>${inv.ingredients.map((i) =>
    `<option value="${escapeHtml(i.id)}"${i.id === sel ? ' selected' : ''}>${escapeHtml(i.name)}</option>`).join('')}`;
  return `
    <div>
      <div class="side-stack">
        <div class="panel-card">
          <div class="panel-head">
            <div><h2>Vence pronto</h2><p class="muted">Productos con existencias que vencen en los próximos 14 días.</p></div>
            ${inv.scannerUrl ? `<a class="btn btn-outline btn-sm" href="${escapeHtml(inv.scannerUrl)}" target="_blank" rel="noopener">Abrir escáner</a>` : ''}
          </div>
          ${inv.expiring.length ? `<table class="data-table"><thead><tr><th>Producto</th><th class="r">Tienes</th><th class="r">Vence</th></tr></thead><tbody>
            ${inv.expiring.map((x) => { const d = daysUntil(x.expiry); return `<tr><td>${escapeHtml(x.name || x.code)}</td><td class="r">${num(x.onHand)}</td>
              <td class="r"><span class="rating ${d <= 3 ? 'red' : 'amber'}">${d < 0 ? 'Vencido' : d === 0 ? 'Hoy' : `${escapeHtml(shortDate(x.expiry))} · ${d} día${d === 1 ? '' : 's'}`}</span></td></tr>`; }).join('')}
          </tbody></table>` : '<p class="muted" style="font-size:14px">Nada vence en los próximos 14 días.</p>'}
        </div>
        <div class="panel-card">
          <h2>Últimos escaneos</h2>
          ${inv.scans.length ? `<table class="data-table" style="margin-top:10px"><thead><tr><th>Cuándo</th><th>Producto</th><th class="r">Cambio</th><th class="r">Quedan</th></tr></thead><tbody>
            ${inv.scans.map((x) => `<tr><td class="muted">${escapeHtml(shortDate(x.at))} ${escapeHtml(new Date(x.at).toLocaleTimeString('es-US', { hour: 'numeric', minute: '2-digit' }))}</td>
              <td>${escapeHtml(x.product || x.code)}</td><td class="r"><strong style="color:${x.change > 0 ? '#2F6B2A' : '#A31B3B'}">${x.change > 0 ? '+' : ''}${num(x.change)}</strong></td>
              <td class="r">${num(x.onHand)}</td></tr>`).join('')}
          </tbody></table>` : '<p class="muted" style="font-size:14px;margin-top:8px">Todavía no hay escaneos. Cuando escanees productos con el celular, aparecerán aquí.</p>'}
        </div>
        <div class="panel-card">
          <h2>Productos escaneados</h2>
          <p class="muted">Vincula cada producto con su ingrediente para que la lista de compras descuente lo que ya tienes.</p>
          ${inv.products.length ? `<table class="data-table" style="margin-top:10px"><thead><tr><th>Producto</th><th class="r">Tienes</th><th>Ingrediente</th></tr></thead><tbody>
            ${inv.products.map((x) => `<tr><td>${escapeHtml(x.name || x.code)}<br><small class="muted">${escapeHtml(x.code)}</small></td><td class="r">${num(x.onHand)}</td>
              <td><select class="select" data-link-product="${escapeHtml(x.code)}" style="min-height:38px;padding:6px 10px">${ingOptions(x.ingredientId)}</select></td></tr>`).join('')}
          </tbody></table>` : '<p class="muted" style="font-size:14px;margin-top:8px">Aún no hay productos.</p>'}
        </div>
      </div>
    </div>`;
}

/* ---------- Ingredientes (Sourabh) ---------- */

async function viewIngredients() {
  const all = await CafeSource.ingredients();
  const rows = Cafe.allIngredients ? all : all.filter((i) => i.inRecipes);
  const missing = all.filter((i) => i.inRecipes && !i.packSize).length;
  return `
    <div class="panel-card">
      <div class="panel-head">
        <div><h2>Ingredientes</h2><p class="muted">Cuánto trae cada paquete que compras, en la misma unidad de las recetas. Con eso la lista de compras dice cuántos paquetes comprar y cuánto cuestan.</p></div>
        <label class="switch"><input type="checkbox" data-all-ingredients${Cafe.allIngredients ? ' checked' : ''}><span></span><em>Ver los ${num(all.length)}</em></label>
      </div>
      ${missing ? `<div class="warn amber" style="margin-bottom:12px">Faltan ${num(missing)} tamaños de paquete de ingredientes que usan las recetas.</div>` : ''}
      <table class="data-table">
        <thead><tr><th>Ingrediente</th><th>Se compra como</th><th class="r">Trae (unidad de receta)</th><th>Proveedor</th><th class="r">Precio</th></tr></thead>
        <tbody>${rows.map((i) => `<tr>
          <td>${escapeHtml(i.name)}<br><small class="muted">${escapeHtml(i.group || '')}${i.shelfLife ? ` · dura ${num(i.shelfLife)} días` : ''}</small></td>
          <td>${escapeHtml(i.purchaseUnit || '')}</td>
          <td class="r"><span style="display:inline-flex;gap:6px;align-items:center"><input class="input" type="number" min="0" step="any" inputmode="decimal" style="width:96px;min-height:38px;padding:6px 8px;text-align:right"
              data-ing-pack="${escapeHtml(i.id)}" value="${i.packSize ?? ''}" placeholder="—" aria-label="Tamaño de paquete de ${escapeHtml(i.name)}"> <small class="muted">${escapeHtml(i.usageUnit || '')}</small></span></td>
          <td><input class="input" maxlength="60" style="min-height:38px;padding:6px 8px;width:140px" data-ing-supplier="${escapeHtml(i.id)}" value="${escapeHtml(i.supplier || '')}" placeholder="—" aria-label="Proveedor de ${escapeHtml(i.name)}"></td>
          <td class="r">${i.cost ? `$${num(i.cost, 2)}` : ''}</td></tr>`).join('')}</tbody>
      </table>
      <p class="hint" style="margin-top:10px">Ejemplo: si la leche se compra por galón y la receta la mide en onzas, escribe 128. Se guarda al salir de la casilla.</p>
    </div>`;
}

/* ---------- Mostrador (Cary) ---------- */

const COUNTER_STATUS_ES = { New: 'Nuevo', Preparing: 'Preparando', Ready: 'Listo', Completed: 'Entregado', Cancelled: 'Cancelado' };
const COUNTER_STATUS_CLASS = { New: 'amber', Preparing: 'amber', Ready: 'green', Completed: 'green', Cancelled: 'red' };
const money2 = (n) => (n === null || n === undefined ? '' : '$' + Number(n).toFixed(2));
const timeOfDay = (iso) => new Date(iso).toLocaleTimeString('es-US', { hour: 'numeric', minute: '2-digit' });

const COUNTER_NEXT = { New: ['Preparing', 'Empezar a preparar'], Preparing: ['Ready', 'Marcar listo'], Ready: ['Completed', 'Entregar'] };
function counterActions(o) {
  const btn = (to, label, cls) => `<button class="btn ${cls} btn-sm" type="button" data-counter-status="${escapeHtml(o.id)}" data-to="${to}">${label}</button>`;
  if (o.status === 'Cancelled') return btn('New', 'Recuperar', 'btn-outline');
  if (o.status === 'Completed') return '';
  return btn(COUNTER_NEXT[o.status][0], COUNTER_NEXT[o.status][1], 'btn-primary') + btn('Cancelled', 'Cancelar', 'btn-outline');
}

/* ---------- Tomar pedido (Cary) ---------- */

const TYPE_ES = { 'Dine-in': 'Para comer aquí', Takeout: 'Para llevar', Pickup: 'Recoger' };
const cartTotal = () => (Cafe.cart.some((l) => l.price === null) ? null : Cafe.cart.reduce((t, l) => t + l.price * l.qty, 0));
const cartCount = () => Cafe.cart.reduce((t, l) => t + l.qty, 0);

async function viewTake() {
  Cafe.counterMenu ||= await CafeSource.counterMenu();
  const { items, orderTypes } = Cafe.counterMenu;
  if (!orderTypes.includes(Cafe.orderType)) Cafe.orderType = orderTypes[0] || '';
  if (Cafe.lastOrder) return viewOrderDone(Cafe.lastOrder);

  const cats = [...new Set(items.map((i) => i.category || 'Otros'))];
  if (Cafe.menuCat !== 'all' && !cats.includes(Cafe.menuCat)) Cafe.menuCat = 'all';
  const inCart = (item) => Cafe.cart.filter((l) => l.item === item).reduce((t, l) => t + l.qty, 0);
  const shown = items.map((m, i) => ({ ...m, i })).filter((m) => Cafe.menuCat === 'all' || (m.category || 'Otros') === Cafe.menuCat);
  const groups = shown.reduce((g, m) => ((g[m.category || 'Otros'] ||= []).push(m), g), {});
  const n = cartCount(), total = cartTotal();

  return `
    <div class="cafe-grid take-grid">
      <div class="panel-card">
        <div class="panel-head">
          <div><h2>Menú</h2><p class="muted">Toca un producto para agregarlo al pedido.</p></div>
          <input class="input" type="search" data-menu-search placeholder="Buscar producto" aria-label="Buscar producto" style="max-width:240px;min-height:40px">
        </div>
        <div class="chips-row" role="group" aria-label="Categoría" style="margin-bottom:14px">
          <button type="button" class="filter" data-menu-cat="all" aria-pressed="${Cafe.menuCat === 'all'}">Todo</button>
          ${cats.map((c) => `<button type="button" class="filter" data-menu-cat="${escapeHtml(c)}" aria-pressed="${Cafe.menuCat === c}">${escapeHtml(c)}</button>`).join('')}
        </div>
        ${items.length ? Object.entries(groups).map(([cat, ms]) => `
          <div class="menu-group" data-menu-group>
            ${Cafe.menuCat === 'all' ? `<h3 class="menu-cat">${escapeHtml(cat)}</h3>` : ''}
            <div class="menu-tiles">${ms.map((m) => { const q = inCart(m.item); return `
              <button type="button" class="menu-tile${q ? ' in' : ''}" data-add-item="${m.i}" data-name="${escapeHtml(m.item.toLowerCase())}">
                <b>${escapeHtml(m.item)}</b>
                <span class="menu-tile-foot"><span>${m.price !== null ? money2(m.price) : ''}${m.hasRecipe ? '' : '<small class="muted"> · sin receta</small>'}</span>
                <span class="menu-add">${q ? `×${q}` : '+'}</span></span>
              </button>`; }).join('')}</div>
          </div>`).join('') : '<p class="muted">No hay productos disponibles. Enciéndelos en Menú y precios.</p>'}
        <p class="muted" data-menu-empty hidden>Ningún producto coincide con la búsqueda.</p>
      </div>
      <aside class="panel-card cart-card">
        <div class="panel-head" style="margin-bottom:8px">
          <h2>Pedido${n ? ` · ${n}` : ''}</h2>
          ${n ? '<button class="link-btn" type="button" data-cart-clear>Vaciar</button>' : ''}
        </div>
        ${n ? Cafe.cart.map((l, i) => `
          <div class="cart-line">
            <div class="cart-line-top">
              <span>${escapeHtml(l.item)}</span>
              <span class="stepper">
                <button type="button" data-cart-dec="${i}" aria-label="Uno menos de ${escapeHtml(l.item)}">−</button>
                <span>${l.qty}</span>
                <button type="button" data-cart-inc="${i}" aria-label="Uno más de ${escapeHtml(l.item)}">+</button>
              </span>
              <span class="r">${l.price !== null ? money2(l.price * l.qty) : ''}</span>
            </div>
            <input class="input cart-note" type="text" maxlength="200" data-cart-note="${i}" value="${escapeHtml(l.note)}" placeholder="Nota (ej. leche de avena, sin cebolla)">
          </div>`).join('') : '<p class="muted" style="font-size:14px">Todavía no hay productos. Tócalos en el menú.</p>'}
        <div class="seg" role="group" aria-label="Tipo de pedido">
          ${orderTypes.map((t) => `<button type="button" data-order-type="${escapeHtml(t)}" aria-pressed="${t === Cafe.orderType}">${escapeHtml(TYPE_ES[t] || t)}</button>`).join('')}
        </div>
        <label class="muted" style="font-size:14px;display:block;margin-top:8px">Nombre del cliente (opcional)
          <input class="input" type="text" maxlength="80" data-order-customer value="${escapeHtml(Cafe.customer)}" style="margin-top:4px"></label>
        <label class="muted" style="font-size:14px;display:block;margin-top:10px">Nota del pedido (opcional)
          <input class="input" type="text" maxlength="300" data-order-notes value="${escapeHtml(Cafe.orderNotes)}" style="margin-top:4px"></label>
        <button class="btn btn-primary" type="button" data-place-order style="width:100%;margin-top:16px;justify-content:space-between" ${n && !Cafe.placing ? '' : 'disabled'}>
          <span>${Cafe.placing ? 'Guardando…' : 'Hacer pedido'}</span><span>${total !== null && n ? money2(total) : ''}</span>
        </button>
        <p class="hint" data-place-error hidden style="color:#A31B3B"></p>
      </aside>
    </div>
    ${n ? `<button class="btn btn-primary cart-jump" type="button" data-cart-jump><span>Ver pedido · ${n}</span><span>${total !== null ? money2(total) : ''}</span></button>` : ''}`;
}

function viewOrderDone(r) {
  const o = r.order;
  return `
    <div class="panel-card" style="max-width:720px">
      <h2>Pedido guardado · ${escapeHtml(o.id)}</h2>
      <p class="muted">${escapeHtml([o.customer, TYPE_ES[o.type] || o.type].filter(Boolean).join(' · '))}</p>
      <p style="margin:12px 0"><strong>${escapeHtml(o.summary || '')}</strong>${o.total !== null && o.total !== undefined ? ` · ${money2(o.total)}` : ''}</p>
      ${r.duplicate ? '<div class="warn amber">Este pedido ya estaba guardado; no se duplicó.</div>' : ''}
      ${r.warning ? `<div class="warn amber">${escapeHtml(r.warning)}</div>` : ''}
      <h3 style="margin-top:16px">Ingredientes que usa</h3>
      ${(o.constituents || []).length ? `<table class="data-table" style="margin-top:8px"><thead><tr><th>Ingrediente</th><th>Para</th><th class="r">Cantidad</th></tr></thead><tbody>
        ${o.constituents.map((c) => `<tr><td>${escapeHtml(c.material)}</td><td class="muted">${num(c.itemQty)}× ${escapeHtml(c.item)}</td><td class="r">${fmtQty(c.total, c.unit)}</td></tr>`).join('')}
      </tbody></table>` : '<p class="muted" style="font-size:14px">Estos productos todavía no tienen receta.</p>'}
      <div style="display:flex;gap:10px;margin-top:18px;flex-wrap:wrap">
        <button class="btn btn-primary" type="button" data-take-new>Nuevo pedido</button>
        <button class="btn btn-outline" type="button" data-cafe-goto="counter">Ver pedidos del día</button>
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
    err.textContent = `No se guardó: ${r.error}. El pedido sigue aquí; toca "Hacer pedido" otra vez.`;
    err.hidden = false;
    return;
  }
  resetCart();
  Cafe.lastOrder = r.data;
  toast(r.data.duplicate ? 'Ese pedido ya estaba guardado' : `Pedido ${r.data.order.id} guardado`);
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
      <div class="stat"><span class="stat-label">Pedidos</span><span class="stat-num">${num(live.length)}</span><span class="delta">sin contar cancelados</span></div>
      <div class="stat"><span class="stat-label">Vendido</span><span class="stat-num">${usd(total)}</span><span class="delta">según los precios del menú</span></div>
      <div class="stat"><span class="stat-label">Abiertos</span><span class="stat-num">${num(orders.filter((o) => ['New', 'Preparing', 'Ready'].includes(o.status)).length)}</span><span class="delta">nuevos, preparando o listos</span></div>
    </div>
    <div class="panel-card">
      <div class="panel-head">
        <div><h2>Pedidos del día</h2><p class="muted">Se toman en <strong>Tomar pedido</strong>. Toca el botón de cada pedido para avanzarlo.</p></div>
        <div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap">
          <input class="input" type="date" data-counter-day value="${Cafe.counterDay}" style="min-height:40px;width:auto" aria-label="Día">
          <button class="btn btn-outline btn-sm" type="button" data-cafe-refresh>Actualizar</button>
        </div>
      </div>
      ${orders.length ? `<table class="data-table"><thead><tr><th>Hora</th><th>Pedido</th><th>Cliente</th><th>Estado</th><th class="r">Total</th><th></th></tr></thead><tbody>
        ${orders.map((o) => `<tr class="${o.status === 'Cancelled' ? 'ok' : ''}">
          <td class="muted">${escapeHtml(timeOfDay(o.createdAt))}<br><small>${escapeHtml(o.id)}</small></td>
          <td>${escapeHtml(o.summary || '')}${o.notes ? `<br><small class="muted">${escapeHtml(o.notes)}</small>` : ''}</td>
          <td>${escapeHtml(o.customer || '—')}<br><small class="muted">${escapeHtml(o.type || '')}</small></td>
          <td><span class="rating ${COUNTER_STATUS_CLASS[o.status] || 'amber'}">${COUNTER_STATUS_ES[o.status] || escapeHtml(o.status)}</span></td>
          <td class="r">${money2(o.total)}</td>
          <td class="r"><div class="row-actions">${counterActions(o)}</div></td></tr>`).join('')}
      </tbody></table>` : '<p class="muted" style="font-size:14px">No hay pedidos este día.</p>'}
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
        <label class="muted" style="font-size:14px">Desde <input class="input" type="date" data-usage-from value="${Cafe.usageFrom}" style="min-height:40px;width:auto"></label>
        <label class="muted" style="font-size:14px">Hasta <input class="input" type="date" data-usage-to value="${Cafe.usageTo}" style="min-height:40px;width:auto"></label>
      </div>
    </div>
    <div class="stats" style="margin-bottom:18px">
      <div class="stat"><span class="stat-label">Pedidos</span><span class="stat-num">${num(u.orders)}</span><span class="delta">sin contar cancelados</span></div>
      <div class="stat"><span class="stat-label">Productos vendidos</span><span class="stat-num">${num(sold)}</span><span class="delta">${usd(u.revenue || 0)} en total</span></div>
      <div class="stat"><span class="stat-label">Ingredientes usados</span><span class="stat-num">${num(u.materials.length)}</span><span class="delta">según las recetas</span></div>
    </div>
    <div class="cafe-grid" style="grid-template-columns:minmax(0,1fr) minmax(0,2fr)">
      <div class="panel-card"><h2>Lo que se vendió</h2>
        ${u.items.length ? `<table class="data-table" style="margin-top:10px"><thead><tr><th>Producto</th><th class="r">Cantidad</th></tr></thead><tbody>
          ${u.items.map((i) => `<tr><td>${escapeHtml(i.item)}</td><td class="r">${num(i.qty)}</td></tr>`).join('')}</tbody></table>` : '<p class="muted" style="font-size:14px">Nada en estas fechas.</p>'}
      </div>
      <div class="panel-card"><h2>Ingredientes que se gastaron</h2>
        ${u.materials.length ? `<table class="data-table" style="margin-top:10px"><thead><tr><th>Ingrediente</th><th class="r">Usado</th><th class="r">Pedidos</th></tr></thead><tbody>
          ${u.materials.map((m) => `<tr><td>${escapeHtml(m.material)}<br><small class="muted">${escapeHtml(m.category || '')}</small></td><td class="r">${fmtQty(m.total, m.unit)}</td><td class="r">${num(m.orders)}</td></tr>`).join('')}</tbody></table>`
          : '<p class="muted" style="font-size:14px">Nada en estas fechas. Solo se cuentan los productos que tienen receta.</p>'}
      </div>
    </div>`;
}

async function viewMenu() {
  const items = await CafeSource.menu();
  const groups = items.reduce((g, i) => ((g[i.category || 'Otros'] ||= []).push(i), g), {});
  return `
    <div class="panel-card">
      <div class="panel-head">
        <div><h2>Menú del mostrador</h2><p class="muted">Lo que se puede pedir en el mostrador y a qué precio. Si apagas un producto, deja de salir en Tomar pedido.</p></div>
      </div>
      <table class="data-table">
        <thead><tr><th>Producto</th><th class="r">Precio</th><th>Disponible</th><th>Receta</th></tr></thead>
        <tbody>${Object.entries(groups).map(([cat, list]) => `<tr><td colspan="4" class="muted" style="font-size:12px;font-weight:700;letter-spacing:.06em;text-transform:uppercase">${escapeHtml(cat)}</td></tr>` +
          list.map((i) => `<tr>
            <td>${escapeHtml(i.item)}</td>
            <td class="r"><span class="money-input" style="display:inline-block;position:relative"><span style="position:absolute;left:10px;top:50%;transform:translateY(-50%)" class="muted">$</span>
              <input class="input" type="number" min="0" step="0.05" inputmode="decimal" data-menu-price="${escapeHtml(i.item)}" value="${i.price ?? ''}" style="min-height:38px;padding:6px 8px 6px 22px;width:100px;text-align:right" aria-label="Precio de ${escapeHtml(i.item)}"></span></td>
            <td><label class="switch"><input type="checkbox" data-menu-available="${escapeHtml(i.item)}"${i.available ? ' checked' : ''}><span></span><em>${i.available ? 'Sí' : 'No'}</em></label></td>
            <td>${i.hasRecipe ? '<span class="rating green">Sí</span>' : '<span class="muted">Sin receta</span>'}</td></tr>`).join('')).join('')}</tbody>
      </table>
      <p class="hint" style="margin-top:10px">Los productos sin receta se venden igual, pero no descuentan ingredientes.</p>
    </div>`;
}

/* ---------- Punto de venta ---------- */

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
      <h2>Subir ventas del punto de venta</h2>
      <p class="muted" style="margin-top:6px">En Square: Reportes → Ventas por artículo → Exportar → <strong>Detalle de artículos (CSV)</strong>. Las líneas que ya estaban no se suman dos veces.</p>
      <label class="btn btn-primary btn-sm" style="margin-top:14px;cursor:pointer">Elegir archivo CSV<input type="file" accept=".csv,text/csv" data-pos-file hidden></label>
      <p class="hint" data-pos-status>${CafeSource.dataThrough ? `Ventas cargadas hasta el ${escapeHtml(shortDate(CafeSource.dataThrough))} de ${new Date(CafeSource.dataThrough + 'T12:00').getFullYear()}.` : ''}</p>
    </div>
    <div class="panel-card">
      <h2>Conexión con Square</h2>
      <p class="muted" style="margin-top:6px">Pendiente. Cuando esté conectada, las ventas del café llegarán solas y alimentarán todas estas pantallas.</p>
      <ol class="howto" style="margin-top:18px">
        <li><strong>Ventas por artículo y hora</strong> → producción, horas pico y ventas.</li>
        <li><strong>Inventario y recetas</strong> → lista de compras.</li>
        <li><strong>Modelo de pronóstico</strong> → cuánto hornear, cuánta gente esperar y proyección de ventas.</li>
      </ol>
      <div class="warn amber" style="margin-top:18px">Conexión automática: pendiente. Mientras tanto, sube las exportaciones aquí arriba.</div>
    </div>`;
}

/* ---------- Existencias (Cary) ---------- */

const POLICY_ES = {
  'Continuous Review (ROP)': 'Punto de pedido', 'Periodic Review (P-Model)': 'Revisión periódica',
  'Visual Red Line': 'Línea roja', 'Visual Two-Bin': 'Dos cajas', 'Make-to-Order (MTO)': 'Bajo pedido',
};
const qty3 = (n) => (n === null || n === undefined ? '—' : num(n, Math.abs(n) < 10 ? 2 : 1));
const INV_NOT_READY = `<div class="panel-card"><h2>Sin datos por ahora</h2>
  <p class="muted">No se pudieron cargar las existencias. Toca Actualizar arriba o inicia sesión de nuevo.</p></div>`;

const invMatches = (i) => !Cafe.invSearch || `${i.name} ${i.id} ${i.group || ''}`.toLowerCase().includes(Cafe.invSearch.toLowerCase());

async function viewLevels() {
  const d = await CafeSource.invOverview();
  if (!d) return INV_NOT_READY;
  const low = d.items.filter((i) => i.low), short = d.items.filter((i) => i.short && !i.low);
  const rows = d.items.filter((i) => (!Cafe.invAlertsOnly || i.low || i.short) && invMatches(i));
  const groups = [...new Set(rows.map((i) => i.group || 'Otros'))];
  return `
    ${d.deductInstalled === false ? '' : `<div class="panel-card" style="margin-bottom:14px">
      <div class="panel-head">
        <div><h2>Descuento automático ${d.deductOn ? '<span class="rating green">Encendido</span>' : '<span class="rating amber">Apagado</span>'}</h2>
          <p class="muted">${d.deductOn
            ? 'Cada pedido que se marca <strong>Entregado</strong> resta sus ingredientes de las existencias, una sola vez. Si se le quita el Entregado, se devuelven.'
            : 'Primero haz un conteo completo en <strong>Contar</strong>. Después enciéndelo para que cada pedido entregado reste sus ingredientes.'}</p></div>
        <button class="btn ${d.deductOn ? 'btn-outline' : 'btn-primary'} btn-sm" type="button" data-inv-deduct="${d.deductOn ? 'off' : 'on'}">${d.deductOn ? 'Apagar' : 'Encender'}</button>
      </div>
    </div>`}
    ${low.length || short.length ? `<div class="warn red" style="margin:0 0 14px"><div>${[
      low.length ? `${num(low.length)} por debajo de su mínimo: ${low.slice(0, 6).map((i) => escapeHtml(i.name)).join(', ')}${low.length > 6 ? '…' : ''}.` : '',
      short.length ? `${num(short.length)} no alcanzan para la semana del pronóstico: ${short.slice(0, 6).map((i) => escapeHtml(i.name)).join(', ')}${short.length > 6 ? '…' : ''}.` : '',
    ].filter(Boolean).join(' ')} Para comprar, ve a <button type="button" class="link-btn" data-goto-tab="purchasing">Compras</button>.</div></div>`
      : '<div class="warn green" style="margin:0 0 14px">Nada está por debajo de su mínimo ni falta para la semana del pronóstico.</div>'}
    <div class="panel-card">
      <div class="panel-head">
        <div><h2>Existencias</h2><p class="muted">${num(d.items.length)} materiales.${d.forecastWeek ? ` "Semana" = lo que se usaría la semana del ${escapeHtml(shortDate(d.forecastWeek))} según el pronóstico.` : ''} El mínimo se guarda al salir de la casilla.</p></div>
        <div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap">
          <input class="input" type="search" placeholder="Buscar material" style="min-height:38px;padding:6px 10px;width:180px" data-inv-search value="${escapeHtml(Cafe.invSearch)}" aria-label="Buscar material">
          <label class="switch"><input type="checkbox" data-inv-alerts${Cafe.invAlertsOnly ? ' checked' : ''}><span></span><em>Solo alertas</em></label>
        </div>
      </div>
      <div class="table-scroll"><table class="data-table">
        <thead><tr><th>Material</th><th class="r">Hay</th><th class="r">Semana</th><th class="r">Mínimo</th><th>Cómo se repone</th><th class="r">Contado</th></tr></thead>
        <tbody>${groups.map((g) => `<tr class="group-row"><td colspan="6"><strong>${escapeHtml(g)}</strong></td></tr>` + rows.filter((i) => (i.group || 'Otros') === g).map((i) => `<tr>
          <td>${escapeHtml(i.name)}<br><small class="muted">${escapeHtml(i.id)}${i.packSize ? ` · ${escapeHtml(i.packSize)}` : ''}</small></td>
          <td class="r"><strong style="color:${i.low || i.short ? '#A31B3B' : 'inherit'}">${qty3(i.stock)}</strong> <small class="muted">${escapeHtml(i.unit || '')}</small></td>
          <td class="r">${i.needNextWeek === null ? '<span class="muted">—</span>' : qty3(i.needNextWeek)}${i.unconverted ? '<br><small class="muted">falta conversión</small>' : ''}</td>
          <td class="r"><input class="input" type="number" min="0" step="any" inputmode="decimal" style="width:80px;min-height:34px;padding:4px 8px;text-align:right"
              data-inv-threshold="${escapeHtml(i.id)}" value="${i.threshold ?? ''}" placeholder="—" aria-label="Mínimo de ${escapeHtml(i.name)}"></td>
          <td><small>${escapeHtml(POLICY_ES[i.policy] || i.policy || '')}</small></td>
          <td class="r"><small class="muted">${i.countedAt ? escapeHtml(shortDate(i.countedAt)) : 'nunca'}</small></td></tr>`).join('')).join('')
          || '<tr><td colspan="6" class="muted">Nada que mostrar con ese filtro.</td></tr>'}</tbody>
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
        <div><h2>Contar</h2><p class="muted">Escribe lo que hay en el estante, en la unidad que indica cada fila. Solo se guardan las casillas que llenes; ese número reemplaza las existencias.</p></div>
        <input class="input" type="search" placeholder="Buscar material" style="min-height:38px;padding:6px 10px;width:180px" data-inv-search value="${escapeHtml(Cafe.invSearch)}" aria-label="Buscar material">
      </div>
      <div class="table-scroll"><table class="data-table">
        <thead><tr><th>Material</th><th class="r">Ahora</th><th class="r">Conteo</th></tr></thead>
        <tbody>${rows.map((i) => `<tr>
          <td>${escapeHtml(i.name)}<br><small class="muted">${escapeHtml(i.group || '')} · ${escapeHtml(i.id)}</small></td>
          <td class="r">${qty3(i.stock)} <small class="muted">${escapeHtml(i.unit || '')}</small></td>
          <td class="r"><span style="display:inline-flex;gap:6px;align-items:center"><input class="input" type="number" min="0" step="any" inputmode="decimal" style="width:96px;min-height:38px;padding:6px 8px;text-align:right"
              data-inv-count="${escapeHtml(i.id)}" value="${escapeHtml(Cafe.invCounts[i.id] ?? '')}" aria-label="Conteo de ${escapeHtml(i.name)}"> <small class="muted">${escapeHtml(i.unit || '')}</small></span></td></tr>`).join('')}</tbody>
      </table></div>
      <div style="display:flex;gap:10px;flex-wrap:wrap;align-items:center;margin-top:14px">
        <input class="input" maxlength="200" placeholder="Nota (opcional), ej. conteo completo de apertura" style="flex:1;min-width:220px" data-inv-note value="${escapeHtml(Cafe.invNote)}">
        <button class="btn btn-primary" type="button" data-inv-save>Guardar conteo<span data-inv-filled>${filled ? ` (${num(filled)})` : ''}</span></button>
      </div>
    </div>`;
}

const LEDGER_ES = { sale: 'Pedido entregado', sale_undo: 'Pedido devuelto', count: 'Conteo', skipped: 'No se pudo restar' };

async function viewLedger() {
  const rows = await CafeSource.invLedger();
  if (!rows) return INV_NOT_READY;
  return `
    <div class="panel-card">
      <div class="panel-head"><div><h2>Movimientos</h2><p class="muted">Los últimos 200 cambios de existencias: pedidos entregados y conteos.</p></div>
        <button class="btn btn-outline btn-sm" type="button" data-cafe-refresh>Actualizar</button></div>
      ${rows.length ? `<div class="table-scroll"><table class="data-table"><thead><tr><th>Cuándo</th><th>Material</th><th>Motivo</th><th class="r">Cambio</th><th class="r">Quedó</th></tr></thead><tbody>
        ${rows.map((r) => `<tr><td class="muted">${escapeHtml(shortDate(r.at))} ${escapeHtml(timeOfDay(r.at))}</td>
          <td>${escapeHtml(r.name)}</td>
          <td>${escapeHtml(LEDGER_ES[r.reason] || r.reason)}${r.order ? ` <small class="muted">${escapeHtml(r.order)}</small>` : ''}${r.note ? `<br><small class="muted">${escapeHtml(r.note)}</small>` : ''}</td>
          <td class="r"><strong style="color:${r.change > 0 ? '#2F6B2A' : r.change < 0 ? '#A31B3B' : 'inherit'}">${r.change > 0 ? '+' : ''}${qty3(r.change)}</strong> <small class="muted">${escapeHtml(r.unit || '')}</small></td>
          <td class="r">${qty3(r.after)}</td></tr>`).join('')}
      </tbody></table></div>` : '<p class="muted" style="font-size:14px;margin-top:8px">Todavía no hay movimientos. Aparecen al guardar un conteo o al entregar un pedido con el descuento encendido.</p>'}
    </div>`;
}

async function saveInvCount(btn) {
  const items = Object.entries(Cafe.invCounts).filter(([, v]) => v !== '').map(([id, v]) => ({ id, qty: Number(v) }));
  if (!items.length) { toast('Escribe al menos un conteo.'); return; }
  if (items.some((x) => !(x.qty >= 0))) { toast('Los conteos deben ser números de 0 en adelante.'); return; }
  if (!confirm(`¿Guardar ${items.length} conteo${items.length === 1 ? '' : 's'}? Reemplazan las existencias actuales.`)) return;
  btn.disabled = true;
  const { data, error } = await CafeSource.invCount(items, Cafe.invNote);
  btn.disabled = false;
  if (error) { toast(`No se pudo guardar: ${error}`); return; }
  Cafe.invCounts = {}; Cafe.invNote = '';
  toast(`${num(data.saved)} conteos guardados`);
  if (data.alerts.length) alert(`Por debajo de su mínimo:\n${data.alerts.map((a) => `• ${a.name}: ${a.stock} ${a.unit} (mínimo ${a.threshold})`).join('\n')}`);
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
      if (to === 'Cancelled' && !confirm('¿Cancelar este pedido?')) return;
      t.disabled = true;
      const { error } = await CafeSource.setCounterStatus(t.dataset.counterStatus, to);
      toast(error ? 'No se pudo cambiar.' : `${t.dataset.counterStatus}: ${COUNTER_STATUS_ES[to]}`);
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
    else if ('cartClear' in t.dataset) { if (!confirm('¿Vaciar el pedido?')) return; resetCart(); }
    else if (t.dataset.orderType) Cafe.orderType = t.dataset.orderType;
    else if (t.dataset.menuCat) Cafe.menuCat = t.dataset.menuCat;
    else if ('placeOrder' in t.dataset) { placeCounterOrder(panel); return; }
    else if ('takeNew' in t.dataset) Cafe.lastOrder = null;
    else if (t.dataset.cafeGoto) { Cafe.lastOrder = null; Cafe.views[Cafe.section] = t.dataset.cafeGoto; }
    else if ('cafeRefresh' in t.dataset) { /* just re-render */ }
    else if (t.dataset.invDeduct) {
      const on = t.dataset.invDeduct === 'on';
      if (on && !confirm('¿Encender el descuento automático? Desde ahora cada pedido marcado Entregado resta sus ingredientes. Hazlo después del conteo completo.')) return;
      t.disabled = true;
      const { error } = await CafeSource.invSetDeduct(on);
      toast(error ? 'No se pudo cambiar.' : on ? 'Descuento encendido' : 'Descuento apagado');
    }
    else if ('invSave' in t.dataset) { saveInvCount(t); return; }
    else if (t.dataset.gotoTab) { showTab(t.dataset.gotoTab); return; }
    else if ('cartJump' in t.dataset) { panel.querySelector('.cart-card').scrollIntoView({ behavior: 'smooth' }); return; }
    else if (t.dataset.planDay) Cafe.planDay = t.dataset.planDay;
    else if (t.dataset.sl) Cafe.serviceLevel = Number(t.dataset.sl);
    else if (t.dataset.staffDay) Cafe.staffDay = Number(t.dataset.staffDay);
    else if ('copy' in t.dataset) {
      try { await navigator.clipboard.writeText(Cafe.copyText); toast('Lista copiada'); } catch { toast('No se pudo copiar'); }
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
      toast(error ? 'No se pudo guardar.' : 'Producto vinculado');
    }
    if (t.matches('[data-all-ingredients]')) { Cafe.allIngredients = t.checked; renderCafe(); }
    if (t.matches('[data-inv-alerts]')) { Cafe.invAlertsOnly = t.checked; renderCafe(); }
    if (t.dataset.invThreshold !== undefined) {
      const v = t.value === '' ? null : Number(t.value);
      if (v !== null && !(v >= 0)) { toast('Escribe un número de 0 en adelante.'); return; }
      const { error } = await CafeSource.invSetThreshold(t.dataset.invThreshold, v);
      toast(error ? 'No se pudo guardar.' : 'Mínimo guardado');
    }
    if (t.matches('[data-counter-day]') && t.value) { Cafe.counterDay = t.value; renderCafe(); }
    if (t.matches('[data-usage-from]') && t.value) { Cafe.usageFrom = t.value; renderCafe(); }
    if (t.matches('[data-usage-to]') && t.value) { Cafe.usageTo = t.value; renderCafe(); }
    if (t.dataset.ingPack !== undefined || t.dataset.ingSupplier !== undefined) {
      const id = t.dataset.ingPack ?? t.dataset.ingSupplier;
      const patch = t.dataset.ingPack !== undefined
        ? { pack_size_usage: t.value === '' ? null : Number(t.value) }
        : { supplier: t.value.trim() };
      if (patch.pack_size_usage !== undefined && patch.pack_size_usage !== null && !(patch.pack_size_usage > 0)) { toast('Escribe un número mayor que cero.'); return; }
      const { error } = await CafeSource.updateIngredient(id, patch);
      toast(error ? 'No se pudo guardar.' : 'Guardado');
    }
    if (t.dataset.menuPrice !== undefined) {
      const price = t.value === '' ? null : Number(t.value);
      if (price !== null && !(price >= 0)) { toast('Escribe un precio válido.'); return; }
      const { error } = await CafeSource.updateMenuItem(t.dataset.menuPrice, { price });
      Cafe.counterMenu = null;
      toast(error ? 'No se pudo guardar.' : 'Precio guardado');
    }
    if (t.dataset.menuAvailable !== undefined) {
      const { error } = await CafeSource.updateMenuItem(t.dataset.menuAvailable, { available: t.checked });
      Cafe.counterMenu = null;
      if (error) { t.checked = !t.checked; toast('No se pudo guardar.'); return; }
      t.nextElementSibling.nextElementSibling.textContent = t.checked ? 'Sí' : 'No';
    }
    if (t.matches('[data-pos-file]') && t.files[0]) {
      const status = panel.querySelector('[data-pos-status]');
      status.textContent = 'Leyendo el archivo…';
      const rows = parseCsv(await t.files[0].text());
      if (!rows.length || !('Date' in rows[0]) || !('Item' in rows[0])) { status.textContent = 'Ese archivo no parece una exportación de detalle de artículos de Square.'; return; }
      status.textContent = `Subiendo ${num(rows.length)} líneas…`;
      const { data, error } = await CafeSource.importSales(rows, t.files[0].name);
      t.value = '';
      if (error) { status.textContent = `No se pudo subir: ${error}`; return; }
      status.textContent = `Listo: ${num(data.added)} líneas nuevas de ${num(data.received)}. Ventas hasta el ${shortDate(data.data_through)}.`;
      toast('Ventas actualizadas');
    }
  });
}
