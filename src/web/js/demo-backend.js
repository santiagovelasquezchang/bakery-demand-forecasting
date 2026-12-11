// Local stand-in for Supabase so the public site runs end to end with no account or keys.
// Used only when js/config.js still has placeholder values. Orders are kept in this browser's
// localStorage; photos are not stored. The real admin portal always needs a real Supabase project;
// portal-demo.html is the demo version, and it reads the orders saved here.
//
// Once the demo portal has been opened in this browser, the shop uses its prices, products and
// blocked days, so a change made in the demo portal shows up on the demo site.

const DemoBackend = (() => {
  const KEY = 'demo-backend-requests';
  const PORTAL_KEY = 'demo-portal-db-v1';
  const load = () => { try { return JSON.parse(localStorage.getItem(KEY)) || []; } catch { return []; } };
  const save = (rows) => { try { localStorage.setItem(KEY, JSON.stringify(rows)); } catch { /* storage blocked */ } };
  const portal = () => { try { return JSON.parse(localStorage.getItem(PORTAL_KEY)); } catch { return null; } };
  const ymd = (d) => [d.getFullYear(), String(d.getMonth() + 1).padStart(2, '0'), String(d.getDate()).padStart(2, '0')].join('-');

  // Blocked days from the demo portal; before it has been opened, a synthetic calendar:
  // closed on Mondays, plus every 9th day of the year to show "booked" dates.
  const blockedDays = (from, to) => {
    const db = portal();
    if (db?.blocked_dates) return db.blocked_dates.map((b) => b.day).filter((d) => d >= from && d <= to).sort();
    const days = [];
    for (const d = new Date(`${from}T12:00`); ymd(d) <= to; d.setDate(d.getDate() + 1)) {
      const doy = Math.floor((d - new Date(d.getFullYear(), 0, 0)) / 864e5);
      if (d.getDay() === 1 || doy % 9 === 0) days.push(ymd(d));
    }
    return days;
  };

  // Same shape as the public_catalog database function.
  const catalog = () => {
    const db = portal();
    if (!db?.catalog_products) return { data: null, error: { message: 'Demo mode: using the built-in sample catalog' } };
    const by = (a, b) => (a.sort - b.sort) || String(a.name || a.label).localeCompare(String(b.name || b.label));
    return {
      data: {
        products: db.catalog_products.filter((p) => p.active).sort(by)
          .map(({ id, name, tag, description, image_url, sizes, flavors }) => ({ id, name, tag, description, image_url, sizes, flavors })),
        options: db.builder_options.filter((o) => o.active).sort(by)
          .map(({ grp, key, label, detail, price, meta }) => ({ grp, key, label, detail, price, meta })),
        settings: Object.fromEntries(db.site_settings.map((s) => [s.key, s.value])),
      },
      error: null,
    };
  };

  const record = (kind, prefix, start, args) => {
    const rows = load();
    if (blockedDays(args.p_pickup_date || args.p_event_date, args.p_pickup_date || args.p_event_date).length) {
      return { data: null, error: { message: 'DATE_UNAVAILABLE' } };
    }
    // Next free number, counting what the demo portal already has, so both show the same number.
    const portalRows = portal()?.[kind === 'order' ? 'orders' : 'quotes'] || [];
    const used = [...rows.filter((r) => (kind === 'order') === (r.kind === 'order')), ...portalRows]
      .map((r) => Number(String(r.number).replace(/\D/g, ''))).filter(Number.isFinite);
    const number = `${prefix}${Math.max(start - 1, ...used) + 1}`;
    rows.push({ kind, number, created_at: new Date().toISOString(), ...args });
    save(rows);
    console.info(`[demo] saved ${kind} ${number}`, args);
    return { data: number, error: null };
  };

  const rpc = async (name, args = {}) => {
    switch (name) {
      case 'public_catalog': return catalog();
      case 'public_blocked_days': return { data: blockedDays(args.p_from, args.p_to), error: null };
      case 'submit_order': return record('order', 'ORD-', 1001, args);
      case 'submit_quote': return record('quote', 'Q-', 501, args);
      case 'submit_catering': return record('catering', 'Q-', 501, args);
      default: return { data: null, error: { message: `Demo mode does not support ${name}` } };
    }
  };

  return {
    isDemo: true,
    rpc,
    storage: { from: () => ({ upload: async () => ({ data: {}, error: null }) }) },
    requests: load,
  };
})();
