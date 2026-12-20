# Potato Scan

> **In this repository** Potato Scan is the *Inventory Capture* piece of the bakery project: see section 3 of the [main README](../README.md) for how it fits with the forecast, the inventory rules and the café portal. `config.js` is committed with blank database settings. Fill them in only in the copy you deploy, never in this public repository: anyone who has the access code can add scans.

Phone barcode scanner for shop inventory. Start scanning, hold a packet's barcode in the box, confirm the quantity (and optional expiry date), and it's saved to your Supabase database.

- **Products are remembered.** The first scan of a barcode looks up its name (Open Food Facts → USDA → UPCitemdb) or lets you type it. Later scans of the same product just ask for the quantity.
- **One product, one number.** 12-, 13- and 14-digit forms of the same barcode (and UPC-E) are treated as one product.
- **Fast decoding on any phone.** Android Chrome uses its built-in barcode reader; other phones (iPhone) use ZXing compiled to WebAssembly. A number only counts after it is read in two frames in a row.
- **Size check.** The scan card shows the product's size (e.g. 1.5 oz) with an **Edit** button, because online lookups are sometimes wrong (15 oz for a 1.5 oz packet). A corrected size is saved to the database and reaches every phone. Open a product from Recent scans to fix it later.
- **Expiry dates.** Each add can carry an optional expiry date; each product keeps its earliest upcoming one.
- **Items without a barcode.** Take a photo, type the name once, and pick it from the No barcode list next time.
- **QR codes aren't products.** Show the packet's QR while its card is open and the link is saved with that product.
- **Works offline.** Scans wait on the phone and are sent when the connection is back; a retried scan is never counted twice.

## Setup
1. **Database.** In your Supabase project: SQL Editor → New query → paste `supabase/setup.sql`. Change the access code and first admin code on the two lines marked `CHANGE ME`, then Run. Everything goes into its own `potato` schema, so it doesn't touch your other tables.
2. **Connect the app.** Open `config.js` here, click the pencil icon, fill in `SUPABASE_URL`, `SUPABASE_KEY` (the publishable/anon key, never the service_role key) and the same `ACCESS_CODE`, then commit. Phones pick it up the next time Potato Scan opens.
3. **Admin.** Open the scanner link with `/admin` at the end, log in with the first admin code and change it. Set the app name, logo, color, theme and which features staff can use, and create API keys for other apps.

Updating: when a new `supabase/setup.sql` comes out, paste it into the SQL Editor and Run it again. It keeps your data and your codes.

## Your data
In Supabase: Table Editor → choose the **potato** schema.
- `products`: one row per product: name, on hand, last change, next expiry, QR link, photo thumbnail.
- `scans`: every add and remove, with time, quantity, on-hand after, expiry, Walmart TC and phone name.
- `product_photos`: full photos of items without a barcode.
- `app_settings` / `app_secrets`: admin page settings and codes (the admin code is stored hashed).
- `api_keys`: API keys made on the admin page (only a hash of each key is stored).

Phones can't read these tables directly; they can only call the `public.potato_scan` function, which checks the access code. Other apps use `public.potato_api` with an API key (see **API** below). After 8 wrong admin codes, admin login locks for 15 minutes.

## API

Other apps and websites can read your stock, and (with the right key) change it, through one HTTPS endpoint on your Supabase project. Typical uses: show live stock on the shop website, list products in another app, pull the scan history into a report, or lower stock when an online order is paid.

### 1. Get a key
On the admin page (`…/stock-scanner/admin/`) → **API keys** → name it (e.g. "Shop website"), choose **Read only** or **Read + change stock**, then **Create key**. The key (starts with `psk_`) is shown **once**; copy it then. Keys can be revoked there at any time, and the list shows when each key was last used.

### 2. Call the endpoint
```
POST https://<your-project>.supabase.co/rest/v1/rpc/potato_api
Headers:  apikey: <publishable key from config.js>
          Content-Type: application/json
Body:     {"payload": {"key": "psk_…", "action": "<action>", …options}}
```
Every response is JSON with `"ok": true` or `"ok": false, "error": "…"`.

**curl**
```bash
curl -s https://YOUR-PROJECT.supabase.co/rest/v1/rpc/potato_api \
  -H "apikey: sb_publishable_…" -H "Content-Type: application/json" \
  -d '{"payload":{"key":"psk_…","action":"product","barcode":"079400523334"}}'
```

**JavaScript (browser or Node 18+)**
```js
const SUPABASE_URL = 'https://YOUR-PROJECT.supabase.co';
const PUBLISHABLE_KEY = 'sb_publishable_…';   // same as config.js
const API_KEY = 'psk_…';                      // from the admin page

async function potato(action, options = {}) {
  const res = await fetch(`${SUPABASE_URL}/rest/v1/rpc/potato_api`, {
    method: 'POST',
    headers: { apikey: PUBLISHABLE_KEY, 'Content-Type': 'application/json' },
    body: JSON.stringify({ payload: { key: API_KEY, action, ...options } }),
  });
  const data = await res.json();
  if (!res.ok || data.ok === false) throw new Error(data.error || data.message || res.statusText);
  return data;
}

const { items } = await potato('products', { in_stock: true, limit: 50 });
```

**Python**
```python
import requests
r = requests.post(f"{SUPABASE_URL}/rest/v1/rpc/potato_api",
                  headers={"apikey": PUBLISHABLE_KEY},
                  json={"payload": {"key": API_KEY, "action": "summary"}})
print(r.json())
```

### Actions

| Action | Options | Returns |
|---|---|---|
| `products` | `search` (name, brand or barcode), `in_stock` (true = only on_hand > 0), `updated_since` (ISO date-time), `include_thumbnails` (true), `limit` (1–500, default 100), `offset` | `{total, limit, offset, items: [product…]}`, sorted by name |
| `product` | `barcode` (required; any 12/13/14-digit form, or an `NB-…` id) | `{item: product}` or `error: "Product not found"` |
| `scans` | `barcode`, `since`, `until` (ISO date-times), `limit`, `offset` | `{total, limit, offset, items: [scan…]}`, newest first |
| `summary` | `low_stock_below` (default 5), `expiring_within_days` (default 30) | `{products, units_on_hand, out_of_stock, low_stock: […], expiring_soon: […], last_scan_at}` |
| `adjust` | **write key only.** `barcode` (required), `change` (required, e.g. `-2` for 2 sold, `12` for 12 received), `id` (your own unique id, e.g. the order number, so retries are never counted twice), `name` (used if the product is new), `expiry` (`YYYY-MM-DD`), `at` (ISO date-time) | `{barcode, product, on_hand, duplicate}` |

**Product**
```json
{
  "barcode": "079400523334",
  "name": "Axe Deo 3 oz",
  "size": "3 oz",
  "on_hand": 5,
  "last_change": -1,
  "next_expiry": "2026-11-25",
  "qr_link": null,
  "no_barcode": false,
  "updated_at": "2026-11-09T01:59:40.516+00:00",
  "thumbnail": null
}
```
`next_expiry` is the earliest expiry date entered for that product that hasn't passed yet. `thumbnail` is a small JPEG data URL (only for items added without a barcode, and in `products` only when `include_thumbnails` is true). Items without a barcode have ids like `NB-MW8LERQJ`.

**Scan**
```json
{
  "id": "order-1001",
  "scanned_at": "2026-11-09T01:59:40.516+00:00",
  "barcode": "079400523334",
  "product": "Axe Deo 3 oz",
  "format": "API",
  "change": -1,
  "on_hand_after": 5,
  "expiry": null,
  "walmart_tc": null,
  "device": "API · POS sync"
}
```
`format` is the barcode type the phone read (`UPC-A`, `EAN-13`, `CODE 128`…), `MANUAL` for typed codes, `NO BARCODE`, or `API`. `device` is the phone's name from its settings, or `API · <key name>`.

**Barcodes.** `079400523334`, `0079400523334` and `00079400523334` are the same product. The API stores and returns the shortest 12-digit (UPC) or 13-digit (EAN) form and accepts any of them.

### Errors
| Reply | Meaning |
|---|---|
| `{"ok": false, "error": "Invalid or revoked API key"}` | Wrong `key`, or it was revoked on the admin page |
| `{"ok": false, "error": "This API key is read-only"}` | `adjust` needs a Read + change stock key |
| `{"ok": false, "error": "Product not found"}` | No product with that barcode |
| HTTP 400 with `message` | A malformed option, e.g. `"limit": "abc"` or a bad date |
| HTTP 401 | Wrong or missing `apikey` header (the publishable key) |
| HTTP 404 | The database hasn't been set up; run `supabase/setup.sql` |

### Keeping it safe
- **Read-only keys** are fine in a web page (anyone could see them, but they can only read stock).
- **Read + change stock keys** belong only on a server (your backend, a serverless function, a POS integration). Never put one in browser code or in this repo.
- The publishable key in `config.js` is meant to be public. Never use the Supabase **secret / service_role** key in a browser.
- Revoke a key on the admin page the moment it might have leaked; it stops working immediately.

### Getting changes pushed to you
To react to every scan (e.g. update a website cache or send a low-stock alert), use Supabase **Database Webhooks**: Supabase dashboard → Integrations → Database Webhooks → create one on table **potato.scans**, event **Insert**, pointing at your server's URL. Each new scan is POSTed to you as JSON.

### Working with the database directly
Developers on the Supabase project can also query the tables with SQL (SQL Editor, or the Postgres connection string under **Connect**): `potato.products`, `potato.scans`, `potato.product_photos`, `potato.app_settings`. Treat `potato.app_secrets` and `potato.api_keys` as private. To change stock from SQL, call the same function the API uses so on-hand counts and history stay consistent:
```sql
select public.potato_api('{"key":"psk_…","action":"adjust","barcode":"079400523334","change":-1,"id":"manual-fix-1"}');
```

Walmart/Sam's 16-character receipt barcodes are converted to TC numbers (formula by Ivan Kirk).
