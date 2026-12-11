// Placeholder data source for the Café tab. The UI (js/cafe.js) only depends on the return shapes below,
// so the POS integration / forecasting model can replace each function without touching the screens.
// Days are 'YYYY-MM-DD' strings; weekday indexes are 0 = Sunday … 6 = Saturday.

const CafeSource = (() => {
  const addDays = (day, n) => {
    const d = new Date(day + 'T12:00:00');
    d.setDate(d.getDate() + n);
    return [d.getFullYear(), String(d.getMonth() + 1).padStart(2, '0'), String(d.getDate()).padStart(2, '0')].join('-');
  };
  const today = () => {
    const d = new Date();
    return [d.getFullYear(), String(d.getMonth() + 1).padStart(2, '0'), String(d.getDate()).padStart(2, '0')].join('-');
  };
  const weekday = (day) => new Date(day + 'T12:00:00').getDay();
  const DAY_FACTOR = [1.35, 0, 1, 1, 1, 1.15, 1.7];
  const Z = { 0.7: 0.52, 0.8: 0.84, 0.9: 1.28, 0.95: 1.64 };
  const ITEMS = [['Pan de bono', 34], ['Croissant', 26], ['Empanada', 18], ['Mantecada', 14], ['Tres Leches slice', 12]];

  return {
    isSample: true,

    // → { usuallyClosed, accuracy (0–1 avg error, or null), rows: [{ item, expected, low, high, plan }] }
    async productionPlan(day, serviceLevel = 0.8) {
      const f = DAY_FACTOR[weekday(day)];
      return {
        usuallyClosed: f === 0,
        accuracy: 0.16,
        rows: ITEMS.map(([item, base]) => {
          const expected = Math.round(base * f);
          const sd = Math.sqrt(expected) * 1.1;
          return { item, expected, low: Math.round(expected - 1.28 * sd), high: Math.round(expected + 1.28 * sd), plan: Math.ceil(expected + (Z[serviceLevel] ?? 0.84) * sd) };
        }),
      };
    },

    // → { hours: [h…], grid: 7×24 average customers per hour, staff: 7×24 suggested people }
    async busyHours() {
      const hours = [7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17];
      const shape = { 8: 2.3, 9: 2.3, 12: 1.6, 13: 1.6, 16: 0.6, 17: 0.6 };
      const grid = DAY_FACTOR.map((f) => Array.from({ length: 24 }, (_, h) => (hours.includes(h) ? Math.round(10 * (shape[h] || 1) * f * 10) / 10 : 0)));
      const staff = grid.map((row) => row.map((v) => (v < 0.5 ? 0 : Math.max(1, Math.ceil(v / 20)))));
      return { hours, grid, staff };
    },

    // → { last7, prev7, monthLabel, monthToDate, monthProjected, avgPerDay,
    //     weekly: [{ week, value } | { week, forecast, low, high }], monthly: [{ month, value, projected? }] }
    async salesSummary() {
      const t = today();
      const monday = addDays(t, -((weekday(t) + 6) % 7));
      const weekly = [];
      for (let i = 20; i >= 1; i--) weekly.push({ week: addDays(monday, -7 * i), value: Math.round(5400 + (20 - i) * 45 + Math.sin(i) * 260) });
      const last = weekly[weekly.length - 1].value;
      for (let h = 0; h < 8; h++) weekly.push({ week: addDays(monday, 7 * h), forecast: last + h * 40, low: last + h * 40 - 300 - h * 90, high: last + h * 40 + 300 + h * 90 });
      const monthly = [];
      for (let m = 6; m >= 0; m--) {
        const d = new Date(); d.setDate(15); d.setMonth(d.getMonth() - m);
        const month = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
        monthly.push(m ? { month, value: 22000 + (6 - m) * 650 } : { month, value: 13495, projected: 26556 });
      }
      return {
        last7: 6491, prev7: 6062,
        monthLabel: new Date().toLocaleDateString('es-US', { month: 'long' }),
        monthToDate: 13495, monthProjected: 26556, avgPerDay: 1057,
        weekly, monthly,
      };
    },

    // → { runDate, html, toBuy: [{ name, packs, unit, need, stock }] } or null (no plan yet). Real data only.
    async planner() { return null; },

    // → { scans: [{ at, code, product, change, onHand }], expiring: [{ code, name, onHand, expiry }],
    //     products: [{ code, name, onHand, ingredientId }], ingredients: [{ id, name }], scannerUrl }
    async inventory() {
      const t = today();
      const at = (h) => new Date(Date.now() - h * 36e5).toISOString();
      return {
        scans: [
          { at: at(1), code: '070038000563', product: 'Leche entera 1 gal', change: 6, onHand: 9 },
          { at: at(3), code: '021000658831', product: 'Queso crema 8 oz', change: -2, onHand: 4 },
          { at: at(20), code: 'NB-MW8LERQJ', product: 'Bocadillo de guayaba', change: 10, onHand: 10 },
        ],
        expiring: [
          { code: '070038000563', name: 'Leche entera 1 gal', onHand: 9, expiry: addDays(t, 2) },
          { code: '021000658831', name: 'Queso crema 8 oz', onHand: 4, expiry: addDays(t, 9) },
        ],
        products: [
          { code: '070038000563', name: 'Leche entera 1 gal', onHand: 9, ingredientId: '' },
          { code: '021000658831', name: 'Queso crema 8 oz', onHand: 4, ingredientId: '' },
        ],
        ingredients: [{ id: 'ING-1', name: 'Whole milk' }, { id: 'ING-2', name: 'Cream cheese' }],
        scannerUrl: '',
      };
    },

    // Sourabh: → [{ id, name, group, usageUnit, purchaseUnit, packSize, supplier, cost, shelfLife, inRecipes }]
    async ingredients() {
      return [
        { id: 'ING-1', name: 'Whole milk', group: 'Dairy', usageUnit: 'oz', purchaseUnit: '1 gallon', packSize: 128, supplier: 'Kroger', cost: 4.29, shelfLife: 10, inRecipes: true },
        { id: 'ING-2', name: 'Espresso beans', group: 'Coffee', usageUnit: 'g', purchaseUnit: '5 lb bag', packSize: null, supplier: '', cost: 52, shelfLife: 60, inRecipes: true },
        { id: 'ING-3', name: 'All-purpose flour', group: 'Bakery Production', usageUnit: 'g', purchaseUnit: '25 lb bag', packSize: 11340, supplier: 'Costco', cost: 11.5, shelfLife: 180, inRecipes: true },
        { id: 'ING-4', name: 'Paper cups 12 oz', group: 'Packaging', usageUnit: 'each', purchaseUnit: '1,000 case', packSize: 1000, supplier: 'WebstaurantStore', cost: 68, shelfLife: null, inRecipes: false },
      ];
    },

    // Cary: → { orders: [{ id, createdAt, customer, type, status, summary, notes, total }] }
    async counterOrders(day) {
      const at = (h, m) => new Date(`${day}T${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:00`).toISOString();
      const id = (n) => `ORD-${day.slice(2).replaceAll('-', '')}-${String(n).padStart(3, '0')}`;
      return {
        orders: [
          { id: id(4), createdAt: at(10, 42), customer: 'Ana', type: 'Takeout', status: 'Preparing', summary: '2× Latte, 1× Cinnamon Roll', notes: '', total: 11.5 },
          { id: id(3), createdAt: at(9, 58), customer: '', type: 'Dine-in', status: 'Completed', summary: '1× Americano, 2× Beef Empanada', notes: '', total: 10.5 },
          { id: id(2), createdAt: at(9, 15), customer: 'Luis', type: 'Pickup', status: 'Cancelled', summary: '3× Arepa', notes: 'Cliente no vino', total: 7.5 },
          { id: id(1), createdAt: at(8, 31), customer: 'Sofía', type: 'Takeout', status: 'Completed', summary: '1× Capuccino, 1× Nutella pastry', notes: 'Leche de avena', total: 8 },
        ],
      };
    },

    // Cary: → { orders, revenue, items: [{ item, qty }], materials: [{ material, category, unit, total, orders }] }
    async counterUsage() {
      return {
        orders: 38, revenue: 214.5,
        items: [{ item: 'Americano', qty: 21 }, { item: 'Latte', qty: 14 }, { item: 'Beef Empanada', qty: 11 }, { item: 'Cinnamon Roll', qty: 9 }],
        materials: [
          { material: 'Espresso beans', category: 'Coffee', unit: 'g', total: 630, orders: 31 },
          { material: 'Whole milk', category: 'Dairy', unit: 'oz', total: 140, orders: 14 },
          { material: 'Empanada dough discs', category: 'Bakery Production', unit: 'each', total: 11, orders: 7 },
        ],
      };
    },

    // Cary: → [{ item, category, price, available, hasRecipe }]
    async menu() {
      return [
        { item: 'Americano', category: 'Coffee', price: 3.5, available: true, hasRecipe: true },
        { item: 'Latte', category: 'Coffee', price: 4, available: true, hasRecipe: true },
        { item: 'Hot Chocolate', category: 'Coffee', price: 4, available: true, hasRecipe: false },
        { item: 'Beef Empanada', category: 'Empanadas', price: 3.5, available: true, hasRecipe: true },
        { item: 'Spring Brownie', category: 'Easter - Spring', price: 3.5, available: false, hasRecipe: false },
      ];
    },

    // Cary: what Tomar pedido offers → { items: [{ item, category, price, available, hasRecipe }], orderTypes }
    async counterMenu() {
      return { items: (await this.menu()).filter((i) => i.available), orderTypes: ['Dine-in', 'Takeout', 'Pickup'] };
    },
    async createCounterOrder() { return { error: 'es una vista previa: inicia sesión para guardar pedidos' }; },

    async linkProduct() { return { error: 'sample' }; },
    async updateIngredient() { return { error: 'sample' }; },
    async updateMenuItem() { return { error: 'sample' }; },
    async setCounterStatus() { return { error: 'sample' }; },
    // Cary's stock: real data only.
    async invOverview() { return null; },
    async invLedger() { return null; },
    async invCount() { return { error: 'inicia sesión' }; },
    async invSetThreshold() { return { error: 'sample' }; },
    async invSetDeduct() { return { error: 'sample' }; },
    async importSales() { return { error: 'Inicia sesión para subir ventas.' }; },
  };
})();
