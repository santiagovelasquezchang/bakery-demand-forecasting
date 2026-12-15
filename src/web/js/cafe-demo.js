// Demo-only additions to the café sample data (js/cafe-sample.js), loaded by portal-demo.html after it.
// cafe-sample.js shows read-only previews; this file makes the café tabs work end to end in the browser:
// counter orders can be taken and moved along, stock can be counted, minimums and prices can be edited,
// and a delivered order subtracts its ingredients when automatic deduction is on.
// Everything is invented and lives in this browser only (it resets with "Reiniciar demo").

(() => {
  const KEY = 'demo-portal-cafe-v1';
  const sample = { ...CafeSource };
  const day = (offset = 0) => { const d = new Date(); d.setDate(d.getDate() + offset); return [d.getFullYear(), String(d.getMonth() + 1).padStart(2, '0'), String(d.getDate()).padStart(2, '0')].join('-'); };
  const ago = (hours) => new Date(Date.now() - hours * 36e5).toISOString();
  const r2 = (n) => Math.round(n * 100) / 100;

  // What one of each menu item uses (made-up recipes).
  const RECIPES = {
    Americano: [['ING-2', 18]],
    Latte: [['ING-2', 18], ['ING-1', 8]],
    Capuccino: [['ING-2', 18], ['ING-1', 6]],
    'Beef Empanada': [['ING-5', 1], ['ING-6', 2]],
    'Chicken Empanada': [['ING-5', 1], ['ING-7', 2]],
    'Cinnamon Roll': [['ING-3', 60], ['ING-8', 12]],
    'Tres Leches slice': [['ING-1', 3], ['ING-9', 1]],
  };
  const MENU = [
    ['Americano', 'Coffee', 3.5], ['Latte', 'Coffee', 4], ['Capuccino', 'Coffee', 4], ['Hot Chocolate', 'Coffee', 4],
    ['Beef Empanada', 'Empanadas', 3.5], ['Chicken Empanada', 'Empanadas', 3.5],
    ['Cinnamon Roll', 'Bakery', 3.5], ['Tres Leches slice', 'Bakery', 5], ['Pan de bono', 'Bakery', 1.75],
    ['Spring Brownie', 'Seasonal', 3.5],
  ];

  function seed() {
    const items = [
      ['ING-1', 'Whole milk', 'Dairy', 'oz', '1 gallon (128 oz)', 340, 420, 256, 'Continuous Review (ROP)', 26],
      ['ING-2', 'Espresso beans', 'Coffee', 'g', '5 lb bag (2,268 g)', 2900, 2100, 1500, 'Periodic Review (P-Model)', 50],
      ['ING-3', 'All-purpose flour', 'Bakery Production', 'g', '25 lb bag', 9800, 3600, 4000, 'Visual Two-Bin', 74],
      ['ING-5', 'Empanada dough discs', 'Bakery Production', 'each', 'Pack of 50', 38, 70, 50, 'Make-to-Order (MTO)', 26],
      ['ING-6', 'Seasoned ground beef', 'Protein', 'oz', '5 lb tray (80 oz)', 120, 90, 60, 'Continuous Review (ROP)', 50],
      ['ING-7', 'Shredded chicken', 'Protein', 'oz', '5 lb tray (80 oz)', 64, 80, 60, 'Continuous Review (ROP)', 50],
      ['ING-8', 'Cinnamon sugar', 'Bakery Production', 'g', '2 lb bag', 640, 300, 200, 'Visual Red Line', 98],
      ['ING-9', 'Whipped cream', 'Dairy', 'cup', 'Quart (4 cups)', 14, 18, 8, 'Continuous Review (ROP)', 26],
      ['ING-10', 'Paper cups 12 oz', 'Packaging', 'each', 'Case of 1,000', 410, 380, 300, 'Periodic Review (P-Model)', 122],
    ].map(([id, name, group, unit, packSize, stock, needNextWeek, threshold, policy, hoursAgo]) =>
      ({ id, name, group, unit, packSize, stock, needNextWeek, threshold, policy, countedAt: ago(hoursAgo), unconverted: false }));
    const ledger = items.map((i) => ({ at: i.countedAt, id: i.id, name: i.name, reason: 'count', order: null, note: 'Conteo de ejemplo', change: i.stock, unit: i.unit, after: i.stock }));
    const orders = [];
    const add = (hoursAgo, customer, type, status, lines, notes = '') => orders.push(makeOrder({ createdAt: ago(hoursAgo), customer, type, status, notes, lines }, orders.length + 1));
    add(4.2, 'Ana', 'Takeout', 'Preparing', [['Latte', 2], ['Cinnamon Roll', 1]]);
    add(3.6, '', 'Dine-in', 'Completed', [['Americano', 1], ['Beef Empanada', 2]]);
    add(2.4, 'Luis', 'Pickup', 'New', [['Chicken Empanada', 3]], 'Recoge a las 12');
    add(1.1, 'Sofía', 'Takeout', 'Ready', [['Capuccino', 1], ['Tres Leches slice', 1]], 'Leche de avena');
    return {
      menu: MENU.map(([item, category, price]) => ({ item, category, price, available: item !== 'Spring Brownie', hasRecipe: item in RECIPES })),
      items, ledger, orders, deductOn: false, deducted: [], seq: orders.length,
      products: [
        { code: '070038000563', name: 'Leche entera 1 gal', onHand: 9, ingredientId: 'ING-1', expiry: day(2) },
        { code: '021000658831', name: 'Queso crema 8 oz', onHand: 4, ingredientId: '', expiry: day(9) },
        { code: 'NB-MW8LERQJ', name: 'Bocadillo de guayaba', onHand: 10, ingredientId: '', expiry: day(40) },
      ],
    };
  }

  function makeOrder({ createdAt, customer, type, status, notes, lines }, n) {
    const d = createdAt.slice(0, 10);
    const price = (item) => MENU.find((m) => m[0] === item)?.[2] ?? null;
    const total = lines.some(([item]) => price(item) === null) ? null : r2(lines.reduce((t, [item, qty]) => t + price(item) * qty, 0));
    return {
      id: `ORD-${d.slice(2).replaceAll('-', '')}-${String(n).padStart(3, '0')}`, day: d, createdAt, customer, type, status, notes,
      lines, summary: lines.map(([item, qty]) => `${qty}× ${item}`).join(', '), total,
    };
  }

  let db;
  const load = () => {
    if (db) return db;
    try { db = JSON.parse(localStorage.getItem(KEY)); } catch { db = null; }
    if (!db?.items) db = seed();
    return db;
  };
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(db)); } catch { /* blocked: memory only */ } };

  const usageOf = (lines) => {
    const by = {};
    for (const [item, qty] of lines) for (const [id, per] of RECIPES[item] || []) {
      const ing = load().items.find((i) => i.id === id);
      (by[id] ||= { id, material: ing.name, category: ing.group, unit: ing.unit, total: 0, orders: 0, item, itemQty: 0 });
      by[id].total += per * qty; by[id].orders += 1; by[id].itemQty += qty;
    }
    return Object.values(by);
  };

  const move = (id, change, reason, order, note) => {
    const i = load().items.find((x) => x.id === id);
    i.stock = r2(i.stock + change);
    db.ledger.unshift({ at: new Date().toISOString(), id, name: i.name, reason, order, note: note || null, change: r2(change), unit: i.unit, after: i.stock });
  };

  const overview = () => ({
    ok: true, deductOn: load().deductOn, deductInstalled: true, forecastWeek: day(7 - ((new Date().getDay() + 6) % 7)),
    items: db.items.map((i) => ({ ...i, low: i.threshold !== null && i.stock < i.threshold, short: i.needNextWeek !== null && i.stock < i.needNextWeek })),
  });

  // Compras shows a demo copy of the planner dashboard with invented data (js/planner-demo.js).


  Object.assign(CafeSource, {
    // The demo bar at the top of portal-demo.html already says it's sample data; no banner on every café screen.
    isSample: false,

    async planner() {
      const { D, html } = PlannerDemo.html();
      const toBuy = D.orders.filter((o) => o.scenario === 'prediction').map((o) => ({ name: o.name, packs: o.packs, unit: o.pack_label }));
      return { runDate: D.run_date, html, toBuy };
    },

    async inventory() {
      const base = await sample.inventory();
      const { products } = load();
      return {
        ...base,
        expiring: products.filter((p) => p.onHand > 0 && p.expiry <= day(14)).map((p) => ({ code: p.code, name: p.name, onHand: p.onHand, expiry: p.expiry })),
        products: products.map(({ code, name, onHand, ingredientId }) => ({ code, name, onHand, ingredientId })),
        ingredients: db.items.map(({ id, name }) => ({ id, name })),
      };
    },
    async linkProduct(code, ingredientId) {
      const p = load().products.find((x) => x.code === code);
      if (p) { p.ingredientId = ingredientId || ''; save(); }
      return { error: null };
    },

    async updateIngredient() { return { error: null }; },

    async menu() { return load().menu.map((m) => ({ ...m })); },
    async counterMenu() { return { items: load().menu.filter((m) => m.available), orderTypes: ['Dine-in', 'Takeout', 'Pickup'] }; },
    async updateMenuItem(item, patch) {
      const m = load().menu.find((x) => x.item === item);
      if (!m) return { error: 'no existe' };
      Object.assign(m, patch);
      save();
      return { error: null };
    },

    async counterOrders(d) {
      return { orders: load().orders.filter((o) => o.day === d).sort((a, b) => b.createdAt.localeCompare(a.createdAt)) };
    },
    async createCounterOrder(o) {
      if (!o.items?.length) return { error: 'el pedido está vacío' };
      const dup = load().orders.find((x) => x.ref && x.ref === o.ref);
      if (dup) return { data: { order: dup, duplicate: true } };
      db.seq += 1;
      const order = makeOrder({ createdAt: new Date().toISOString(), customer: o.customer, type: o.type || 'Takeout', status: 'New', notes: o.notes, lines: o.items.map((l) => [l.item, l.qty]) }, db.seq);
      order.ref = o.ref;
      if (o.items.some((l) => l.note)) order.notes = [o.notes, ...o.items.filter((l) => l.note).map((l) => `${l.item}: ${l.note}`)].filter(Boolean).join(' · ');
      db.orders.push(order);
      save();
      return { data: { order: { ...order, constituents: usageOf(order.lines) }, duplicate: false } };
    },
    async setCounterStatus(id, status) {
      const o = load().orders.find((x) => x.id === id);
      if (!o) return { error: 'no existe' };
      const was = o.status;
      o.status = status;
      // Automatic deduction: once per delivered order, given back if it leaves Entregado.
      if (db.deductOn && status === 'Completed' && !db.deducted.includes(id)) {
        usageOf(o.lines).forEach((u) => move(u.id, -u.total, 'sale', id));
        db.deducted.push(id);
      } else if (was === 'Completed' && status !== 'Completed' && db.deducted.includes(id)) {
        usageOf(o.lines).forEach((u) => move(u.id, u.total, 'sale_undo', id));
        db.deducted = db.deducted.filter((x) => x !== id);
      }
      save();
      return { error: null };
    },
    async counterUsage(from, to) {
      const list = load().orders.filter((o) => o.day >= from && o.day <= to && o.status !== 'Cancelled');
      const counts = {};
      list.forEach((o) => o.lines.forEach(([item, qty]) => { counts[item] = (counts[item] || 0) + qty; }));
      // Per material: total used and how many of these orders used it.
      const materials = usageOf(list.flatMap((o) => o.lines)).map(({ id, material, category, unit, total }) => ({
        material, category, unit, total, orders: list.filter((o) => usageOf(o.lines).some((u) => u.id === id)).length,
      }));
      return {
        orders: list.length, revenue: r2(list.reduce((t, o) => t + (o.total || 0), 0)),
        items: Object.entries(counts).map(([item, qty]) => ({ item, qty })).sort((a, b) => b.qty - a.qty), materials,
      };
    },

    async invOverview() { return overview(); },
    async invLedger() { return load().ledger.slice(0, 200); },
    async invCount(items, note) {
      load();
      for (const { id, qty } of items) {
        const i = db.items.find((x) => x.id === id);
        if (!i) continue;
        move(id, qty - i.stock, 'count', null, note);
        i.countedAt = new Date().toISOString();
      }
      save();
      const alerts = db.items.filter((i) => items.some((x) => x.id === i.id) && i.threshold !== null && i.stock < i.threshold)
        .map((i) => ({ name: i.name, stock: i.stock, unit: i.unit, threshold: i.threshold }));
      return { data: { ok: true, saved: items.length, alerts }, error: null };
    },
    async invSetThreshold(id, threshold) {
      const i = load().items.find((x) => x.id === id);
      if (!i) return { error: 'no existe' };
      i.threshold = threshold;
      save();
      return { error: null };
    },
    async invSetDeduct(on) { load().deductOn = Boolean(on); save(); return { error: null }; },

    async importSales() { return { error: 'en la demo no se suben ventas (usa los datos de ejemplo)' }; },
  });

  window.CafeDemo = { reset() { db = seed(); save(); } };
})();
