// Browser-only stand-in for Supabase, used by portal-demo.html so the admin portal can be tried with no account,
// no login and no real data. Every customer, order and quote here is invented. Changes are kept in this browser's
// localStorage and can be reset from the portal. The real portal (admin.html) never loads this file.
//
// It shares two things with the public demo site (js/demo-backend.js) in the same browser:
//   * orders and quote requests sent from the demo shop show up here as new requests;
//   * prices, products and blocked days edited here are what the demo shop shows.

const DemoPortal = (() => {
  const KEY = 'demo-portal-db-v1';
  const SHOP_KEY = 'demo-backend-requests';

  const ymd = (d) => [d.getFullYear(), String(d.getMonth() + 1).padStart(2, '0'), String(d.getDate()).padStart(2, '0')].join('-');
  const day = (offset) => { const d = new Date(); d.setDate(d.getDate() + offset); return ymd(d); };
  const ago = (hours) => new Date(Date.now() - hours * 36e5).toISOString();
  const uid = () => (crypto.randomUUID ? crypto.randomUUID() : `id-${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`);
  const clone = (x) => JSON.parse(JSON.stringify(x));

  /* ---------- Invented sample data, dated around today ---------- */

  const ready = (productId, sizeId, qty = 1, flavor) => {
    const p = DEFAULT_CATALOG.products.find((x) => x.id === productId);
    const s = p.sizes.find((x) => x.id === sizeId);
    return { type: 'ready', name: p.name, productId, sizeId, qty, unitPrice: s.price, details: [s.label, flavor].filter(Boolean), config: null };
  };

  const CUSTOM = {
    size: '2t', shape: 'round', flavors: ['red-velvet', 'vanilla'], filling: 'creamcheese', style: 'floral',
    color: 'blush', accent: 'gold', topper: 'name', portion: 'party', message: 'Happy 30th, Dana', notes: '',
  };
  const customItem = () => ({
    type: 'custom', name: 'Custom 2-Tier Cake', productId: null, sizeId: null, qty: 1, unitPrice: 168, config: clone(CUSTOM),
    details: ['Size: 2 tiers · 6" + 8"', 'Flavors: Red Velvet / Vanilla', 'Filling: Cream cheese', 'Finish: Buttercream Florals, Blush Pink, gold accents', 'Topper: Custom name topper', 'Message: "Happy 30th, Dana"'],
  });

  const order = (n, o) => {
    const total = o.items.reduce((t, i) => t + i.unitPrice * i.qty, 0);
    return {
      id: uid(), number: `ORD-${n}`, status: 'pending', has_custom: o.items.some((i) => i.type === 'custom'),
      decline_reason: null, response_message: null, suggested_date: null, responded_at: null, email_sent: false,
      deposit_amount: Math.round(total * 50) / 100, deposit_paid: false, deposit_paid_at: null, total, ...o,
    };
  };

  const quote = (n, q) => ({
    id: uid(), number: `Q-${n}`, status: 'pending', kind: 'custom', package: null, budget: null, phone: null,
    ref_image: null, photo_paths: [], quoted_price: null, decline_reason: null, response_message: null,
    suggested_date: null, responded_at: null, email_sent: false, deposit_paid: false, deposit_paid_at: null, ...q,
  });

  function seed() {
    const orders = [
      order(1001, { created_at: ago(2), customer_name: 'Dana Whitfield', email: 'dana.w@example.com', phone: '(555) 201-4410', pickup_date: day(9), items: [customItem()] }),
      order(1002, { created_at: ago(5), customer_name: 'Marco Ruiz', email: 'marco.ruiz@example.com', phone: '(555) 388-0192', pickup_date: day(4), items: [ready('strawberry-daisy', '8', 1, 'Lemon Raspberry')] }),
      order(1003, { created_at: ago(26), customer_name: 'Priya Nair', email: 'priya.n@example.com', phone: '(555) 640-7713', pickup_date: day(4), items: [ready('tres-leches', '9x12', 1, 'Vanilla'), ready('pound-cake', 'each', 6)] }),
      order(1004, { created_at: ago(70), status: 'accepted', responded_at: ago(60), customer_name: 'Tom Becker', email: 'tbecker@example.com', phone: '(555) 912-3304', pickup_date: day(2), items: [ready('signature-red', '6', 1, 'Chocolate')], response_message: 'See you at 3pm!', deposit_paid: true, deposit_paid_at: ago(58) }),
      order(1005, { created_at: ago(96), status: 'accepted', responded_at: ago(90), customer_name: 'Lucía Fernández', email: 'lucia.f@example.com', phone: '(555) 477-2051', pickup_date: day(6), items: [ready('character-birthday', '6', 1, 'Vanilla')] }),
      order(1006, { created_at: ago(120), status: 'accepted', responded_at: ago(118), customer_name: 'Grace Okafor', email: 'grace.o@example.com', phone: '(555) 230-8846', pickup_date: day(-3), items: [ready('tres-leches', '8x8', 1, 'Chocolate')], deposit_paid: true, deposit_paid_at: ago(117) }),
      order(1007, { created_at: ago(150), status: 'declined', responded_at: ago(140), customer_name: 'Henry Lowe', email: 'henry.lowe@example.com', phone: '(555) 118-5520', pickup_date: day(12), items: [ready('signature-red', '8', 2, 'Red Velvet')], decline_reason: 'unavailable', response_message: "I'm not baking on that day, so I wouldn't be able to have it ready for you.", suggested_date: day(14) }),
    ];
    const quotes = [
      quote(501, { created_at: ago(3), occasion: 'Wedding', servings: 120, event_date: day(40), budget: '$600–$800', customer_name: 'Sofia & James Carter', email: 'carter.wedding@example.com', phone: '(555) 703-1188', ref_image: 'assets/img/wedding.svg', description: 'Three tiers, white buttercream with fresh roses and a small gold monogram. One tier gluten-free if possible.' }),
      quote(502, { created_at: ago(30), occasion: 'Quinceañera', servings: 80, event_date: day(25), budget: '$400', customer_name: 'Rosa Medina', email: 'rosa.medina@example.com', phone: '(555) 562-9034', description: 'Lavender and silver, four tiers, with a tiara topper. Tres leches for the bottom tier.' }),
      quote(503, { created_at: ago(54), status: 'conversation', responded_at: ago(50), occasion: 'Baby shower', servings: 30, event_date: day(11), customer_name: 'Emily Tran', email: 'emily.tran@example.com', description: 'Sage green, little bear on top, "Oh baby" in script.', response_message: 'Would you like the bear in fondant or buttercream?' }),
      quote(504, { created_at: ago(80), status: 'accepted', responded_at: ago(75), occasion: 'Birthday', servings: 40, event_date: day(5), budget: '$200', customer_name: 'Noah Park', email: 'noah.park@example.com', phone: '(555) 845-6620', description: 'Dinosaur theme for a 6-year-old, chocolate cake, green buttercream.', quoted_price: 185, deposit_paid: true, deposit_paid_at: ago(70) }),
      quote(505, { created_at: ago(20), kind: 'catering', package: 'Dessert table', occasion: 'Catering', servings: 60, event_date: day(18), budget: '$500', customer_name: 'Brightside Dental', email: 'events@example.com', phone: '(555) 300-4400', description: 'Office holiday party: mini tres leches cups, cookies and coffee for about 60 people.' }),
    ];
    const blocked_dates = [day(15), day(16), day(17)].map((d) => ({ day: d, note: 'Vacaciones (ejemplo)', created_at: ago(200) }));

    const catalog_products = DEFAULT_CATALOG.products.map((p, i) => ({ ...clone(p), active: true, sort: i + 1, updated_at: ago(300) }));
    const groups = Object.entries(OPTION_GROUPS);
    const builder_options = groups.flatMap(([grp, key]) => DEFAULT_CATALOG.builder[key].map((o, i) => {
      const { id, label, detail, price, ...meta } = o;
      return { id: uid(), grp, key: id, label, detail: detail || null, price, meta, active: true, sort: i + 1, updated_at: ago(300) };
    }));
    const site_settings = Object.entries(DEFAULT_CATALOG.settings).map(([key, value]) => ({ key, value: clone(value), updated_at: ago(300) }));

    return { orders, quotes, blocked_dates, catalog_products, builder_options, site_settings, imported: [], seededOn: day(0) };
  }

  /* ---------- Storage ---------- */

  let memory = null;   // used when localStorage is blocked (private windows)
  const load = () => {
    if (memory) return memory;
    try {
      const db = JSON.parse(localStorage.getItem(KEY));
      if (db?.orders) return (memory = db);
    } catch { /* fall through to a fresh seed */ }
    return (memory = seed());
  };
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(memory)); } catch { /* storage blocked: keep it in memory */ } };

  // Orders and quote requests sent from the demo shop in this browser become new requests here.
  function importShopRequests(db) {
    let shop = [];
    try { shop = JSON.parse(localStorage.getItem(SHOP_KEY)) || []; } catch { return; }
    for (const r of shop) {
      const ref = `${r.kind}:${r.number}:${r.created_at}`;
      if (db.imported.includes(ref)) continue;
      db.imported.push(ref);
      // Keep the number the shop showed the customer, unless it's taken.
      const next = (rows, start) => Math.max(start - 1, ...rows.map((x) => Number(x.number.replace(/\D/g, '')))) + 1;
      const own = Number(String(r.number).replace(/\D/g, ''));
      if (r.kind === 'order') {
        const n = own && !db.orders.some((x) => x.number === r.number) ? own : next(db.orders, 1001);
        db.orders.push(order(n, {
          created_at: r.created_at, customer_name: r.p_name, email: r.p_email, phone: r.p_phone || '',
          pickup_date: r.p_pickup_date, items: Array.isArray(r.p_items) ? r.p_items : [],
        }));
      } else {
        const n = own && !db.quotes.some((x) => x.number === r.number) ? own : next(db.quotes, 501);
        const catering = r.kind === 'catering';
        db.quotes.push(quote(n, {
          created_at: r.created_at, kind: catering ? 'catering' : 'custom', package: catering ? r.p_package : null,
          occasion: catering ? 'Catering' : r.p_occasion, servings: Number(catering ? r.p_guests : r.p_servings) || 1,
          event_date: r.p_event_date, budget: r.p_budget || null, customer_name: r.p_name, email: r.p_email, phone: r.p_phone || null,
          description: r.p_description || '', ref_image: /^assets\/img\/[a-z0-9-]+\.svg$/.test(r.p_ref_image || '') ? r.p_ref_image : null,
        }));
      }
    }
  }

  /* ---------- A small query builder with the parts of the Supabase API the portal uses ---------- */

  const KEYS = { blocked_dates: 'day', site_settings: 'key' };
  const keyOf = (table) => KEYS[table] || 'id';

  function query(table) {
    const q = { op: 'select', filters: [], orders: [], max: null, rows: null, patch: null, returning: false, one: false };
    const run = () => {
      const db = load();
      if (!(table in db)) return { data: null, error: { message: `Demo: unknown table ${table}` } };
      const match = (r) => q.filters.every((f) => f(r));
      let data = null;
      if (table === 'orders' || table === 'quotes') importShopRequests(db);
      if (q.op === 'select') {
        data = db[table].filter(match);
        for (const [col, asc] of [...q.orders].reverse()) {
          data.sort((a, b) => (a[col] > b[col] ? 1 : a[col] < b[col] ? -1 : 0) * (asc ? 1 : -1));
        }
        if (q.max !== null) data = data.slice(0, q.max);
        data = clone(data);
      } else if (q.op === 'insert' || q.op === 'upsert') {
        const k = keyOf(table);
        const added = [].concat(q.rows).map((r) => {
          const row = { ...(k === 'id' && !r.id ? { id: uid() } : {}), created_at: new Date().toISOString(), ...clone(r) };
          const i = db[table].findIndex((x) => x[k] === row[k]);
          if (i >= 0) { if (q.op === 'upsert') db[table][i] = { ...db[table][i], ...row }; else return null; }
          else db[table].push(row);
          return row;
        }).filter(Boolean);
        data = q.returning ? clone(added) : null;
      } else if (q.op === 'update') {
        const hit = db[table].filter(match);
        hit.forEach((r) => Object.assign(r, clone(q.patch)));
        data = q.returning ? clone(hit) : null;
      } else if (q.op === 'delete') {
        db[table] = db[table].filter((r) => !match(r));
      }
      save();
      if (q.one) data = Array.isArray(data) ? data[0] ?? null : data;
      return { data, error: null };
    };
    const api = {
      select() { if (q.op !== 'select') q.returning = true; return api; },
      order(col, opts = {}) { q.orders.push([col, opts.ascending !== false]); return api; },
      limit(n) { q.max = n; return api; },
      eq(col, v) { q.filters.push((r) => r[col] === v); return api; },
      gt(col, v) { q.filters.push((r) => r[col] > v); return api; },
      in(col, list) { q.filters.push((r) => list.includes(r[col])); return api; },
      insert(rows) { q.op = 'insert'; q.rows = rows; return api; },
      upsert(rows) { q.op = 'upsert'; q.rows = rows; return api; },
      update(patch) { q.op = 'update'; q.patch = patch; return api; },
      delete() { q.op = 'delete'; return api; },
      single() { q.one = true; return api; },
      then(resolve, reject) { try { resolve(run()); } catch (e) { (reject || console.error)(e); } },
    };
    return api;
  }

  /* ---------- The "respond" edge function: save the answer and show the email it would send ---------- */

  const usd = (n) => '$' + Number(n).toFixed(2).replace(/\.00$/, '');
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const longDate = (d) => new Date(`${d}T12:00`).toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' });

  function emailFor(kind, row, body) {
    const first = esc(String(row.customer_name).split(' ')[0]);
    const when = longDate(kind === 'order' ? row.pickup_date : row.event_date);
    const note = body.message ? `<p style="background:#FBF6F0;border-radius:10px;padding:12px 16px">${esc(body.message).replace(/\n/g, '<br>')}</p>` : '';
    let subject, main;
    if (body.action === 'accept' && kind === 'order') {
      subject = `Your order ${row.number} is confirmed`;
      main = `<p>Good news, ${first}! Your order <strong>${esc(row.number)}</strong> for <strong>${esc(when)}</strong> is confirmed.</p>
        <p>Total ${usd(row.total)} · deposit ${usd(row.deposit_amount ?? row.total / 2)} to hold your date.</p>`;
    } else if (body.action === 'accept') {
      subject = `Your cake quote ${row.number}: ${usd(body.price)}`;
      main = `<p>Hi ${first}, thank you for your patience! Here is the price for your ${esc(row.occasion.toLowerCase())} cake on <strong>${esc(when)}</strong>:</p>
        <p style="font-size:22px"><strong>${usd(body.price)}</strong></p>`;
    } else if (body.action === 'conversation') {
      subject = `A quick question about your cake (${row.number})`;
      main = `<p>Hi ${first}, thank you for your request! Before I send a price I'd love to ask you a couple of things.</p>`;
    } else {
      subject = `About your ${kind === 'order' ? 'order' : 'request'} ${row.number}`;
      main = `<p>Hi ${first}, thank you so much for thinking of us for <strong>${esc(when)}</strong>.</p>
        <p>Unfortunately I can't take this one.${kind === 'order' ? ' You have not been charged.' : ''}</p>
        ${body.suggestedDate ? `<p>Would <strong>${esc(longDate(body.suggestedDate))}</strong> work for you instead?</p>` : ''}`;
    }
    const html = `<div style="font-family:Georgia,serif;max-width:520px;margin:0 auto;color:#3a2a2a;line-height:1.55">
      <h1 style="font-family:'Brush Script MT',cursive;color:#8E1A35;font-weight:400">Sample Bakery</h1>
      ${main}${note}
      <p>With love,<br>The baker at Sample Bakery</p>
      <p style="font-size:12px;color:#8b7b74">Demo email: nothing was sent. Real emails go out from the respond edge function.</p></div>`;
    return { subject, html };
  }

  async function respond(body) {
    const db = load();
    const table = body.kind === 'order' ? 'orders' : 'quotes';
    const row = db[table].find((r) => r.id === body.id);
    if (!row) return { data: null, error: { message: 'not found' } };
    if (body.action === 'accept' && body.kind === 'quote' && !(Number(body.price) > 0)) return { data: null, error: { message: 'price' } };
    const status = { accept: 'accepted', decline: 'declined', conversation: 'conversation' }[body.action];
    Object.assign(row, {
      status, responded_at: new Date().toISOString(), response_message: body.message || null,
      decline_reason: body.action === 'decline' ? body.reason : null,
      suggested_date: body.action === 'decline' ? body.suggestedDate || null : null,
      ...(body.kind === 'quote' && body.action === 'accept' ? { quoted_price: Number(body.price) } : {}),
    });
    save();
    return { data: { ok: true, emailSent: false, preview: emailFor(body.kind, row, body) }, error: null };
  }

  /* ---------- Catalog as the public site reads it (same shape as the public_catalog function) ---------- */

  function publicCatalog() {
    const db = load();
    const by = (a, b) => (a.sort - b.sort) || String(a.name || a.label).localeCompare(String(b.name || b.label));
    return {
      products: db.catalog_products.filter((p) => p.active).sort(by)
        .map(({ id, name, tag, description, image_url, sizes, flavors }) => clone({ id, name, tag, description, image_url, sizes, flavors })),
      options: db.builder_options.filter((o) => o.active).sort(by)
        .map(({ grp, key, label, detail, price, meta }) => clone({ grp, key, label, detail, price, meta })),
      settings: Object.fromEntries(db.site_settings.map((s) => [s.key, clone(s.value)])),
    };
  }

  /* ---------- The client ---------- */

  const session = { user: { id: 'demo', email: 'demo@example.com' } };
  const ok = (data) => ({ data, error: null });

  const client = {
    isDemoPortal: true,
    from: query,
    async rpc(name, args = {}) {
      switch (name) {
        case 'is_admin': case 'is_admin_account': return ok(true);
        case 'public_catalog': return ok(publicCatalog());
        case 'public_blocked_days': return ok(load().blocked_dates.map((b) => b.day).filter((d) => d >= args.p_from && d <= args.p_to));
        default: return { data: null, error: { message: `Demo mode does not support ${name}` } };
      }
    },
    functions: { async invoke(name, { body } = {}) { return name === 'respond' ? respond(body) : { data: null, error: { message: 'Demo' } }; } },
    storage: {
      from: () => ({
        async createSignedUrls() { return ok([]); },
        async upload() { return { data: null, error: { message: 'En la demo no se guardan fotos.' } }; },
        getPublicUrl: () => ok({ publicUrl: '' }),
      }),
    },
    auth: {
      async getSession() { return ok({ session }); },
      onAuthStateChange() { return { data: { subscription: { unsubscribe() {} } } }; },
      async signOut() { return ok(null); },
      mfa: { async getAuthenticatorAssuranceLevel() { return ok({ currentLevel: 'aal2', nextLevel: 'aal2' }); } },
    },

    // Start over with the original sample data (and forget what the demo shop sent).
    reset() {
      memory = seed();
      try { memory.imported = (JSON.parse(localStorage.getItem(SHOP_KEY)) || []).map((r) => `${r.kind}:${r.number}:${r.created_at}`); } catch { /* none */ }
      save();
    },
    publicCatalog,
    hasData() { try { return Boolean(localStorage.getItem(KEY)); } catch { return false; } },
  };
  return client;
})();

const SUPABASE_READY = false;
const sb = DemoPortal;
