# Bakery Demand Forecasting and Inventory Analytics

**A simple weekly forecast, a phone-based stock scanner, a few replenishment rules and an online ordering site give a small bakery-café data-driven answers to "what do we bake, what do we buy, and when?"**

> **Project page:** open `index.html` (see *How to reproduce*). It becomes the GitHub Pages site once the repository is public.
>
> **Status: first draft, private.** Sections marked **[placeholder]** or *TODO* are still being written. Nothing in this repository is partner data: all figures are drawn from synthetic sample data or show aggregate results only, and results from the real data will be added only after our partner approves them.

<!-- Partner descriptor ("a small bakery cafe") is a placeholder until the partner approves wording in writing. -->

## In 60 seconds

![Before: orders spread across calls, texts and chats, and purchasing by intuition. After: a website feeds one order database, a weekly forecast drives bake and buy plans, and a dashboard shows it all](docs/figures/intro-before-after.svg)

Small food businesses rarely have a data team. Our partner, a small bakery cafe, decides every week how much of each item to bake and how many supplies to order. Today that decision is based on memory and on the same week last year, stock is counted on paper, and custom cake orders arrive through calls, texts and chat messages.

Over one semester our team built five connected pieces:

1. **A weekly demand forecast** for the cafe's best-selling items.
2. **Inventory Capture**, a phone scanner that replaces paper stock counts.
3. **An inventory framework** that turns the forecast into shopping lists.
4. **A dashboard** that shows the owner sales trends and what to prepare.
5. **An online ordering website** with a two-factor admin portal, so custom cake orders arrive as structured data.

The forecast, each week, gives:

- **a number for each best-selling item** for the coming weeks,
- **a likely range** around that number, learned from how far past forecasts were off, and
- **a simple rating** (green, amber, red) that says whether to plan from the number, from the range, or with a fixed stock level.

The method is deliberately simple so the owner can understand and trust it: an average of recent weeks, split across items by their usual share. We tested it the way it would have been used, on more than 50 past weeks, each time using only the data available on that date.

![Seven-step workflow: clean the sales lines, build a weekly table, forecast the total, split it across items, add a likely range from past misses, rate each item green, amber or red, then adjust for holidays and export to inventory.](reports/figures/forecast_workflow.png)

## 1 · The problem and why it matters

*CAP domains I and II*

<!-- TODO (owner): rewrite in your own words, ~150–250 words. Draft taken from the paper. Intro figure from Task List #3 goes here. -->

Weekly production planning is hard for a small food business: stock is perishable, overproduction means wasted product on slow weeks, and underproduction means lost sales when popular items run out. Staffing does not follow real demand, ingredient purchasing followed informal minimums with no records, and the owner's own decorating time, not oven capacity, limited how many custom orders could be accepted.

**Research question:** can a forecast built from the business's own point-of-sale history give the owners practical, day-to-day guidance on production, inventory and staffing?

**Business needs we framed with the owner:**
- One place to track every order and its pickup date.
- A demand forecast for the cafe's main items.
- Structured, timestamped stock data for buying supplies on time.
- A clear picture of busy and slow periods for staffing.

We structured the work with a consulting-case approach (clarifying questions, structured problem framing, then recommendation, reasoning, risks and next steps) and a four-step system-design process (scope, high-level design, deep dive, wrap-up).

## 2 · The data

*CAP domain III*

<!-- TODO (owner): review wording with the partner. Keep it general: no raw rows, column names copied from their systems, or exact dollar figures. -->

In collaboration with a small bakery cafe, we used point-of-sale records covering just under two years of daily item sales (about 21,000 lines, January 2025 to November 2026). Each record is one item sold, with a date, a product category, a quantity and an amount. We do not publish the data or describe it in more detail. A synthetic file with the same general structure is included in `data/synthetic/` so the code can be run end to end.

| Source | What it covers | Used for |
|---|---|---|
| Cafe point-of-sale export | About 21,000 item-level sales lines, Jan 2025 - Nov 2026 | Weekly demand forecast, sales patterns |
| Recipe and ingredient file | Ingredient list and measured recipes for the custom cake flavors | Ingredient planning |
| Stock scans (new) | One row per scan from the Inventory Capture app (section 3) | Inventory framework, production plan |
| Website orders (new) | Structured custom cake orders from the site we built (section 4.4) | Future forecasting of custom orders |

**Data preparation.** Sales lines were aggregated into an item-by-week table and zero-filled for weeks with no sales. Every week is scaled to five trading days, short weeks are set aside, and one-off event weeks are left out (details in section 4.1).

Custom cake orders and stock counts were the main data gaps: one lived only in chat conversations, the other on paper. Sections 3 and 4.4 close those gaps going forward. The database schema behind the website links customers, orders, products and ingredients:

![Entity-relationship diagram of the live database in five groups. Ordering website and portal: catalog_products, builder_options, blocked_dates, site_settings, admins, orders, quotes, payments, square_checkouts and the counter order tables. Point of sale in: the sales upload path from the owner portal into pos_sales, with item_aliases, cafe_settings, inventory_ledger and stock_scans. SQL cleaning: pos_sales_clean, cafe_weeks and cafe_weekday_weights. Recipes and materials: menu_items, recipes, ingredients, stock_products, ingredient_stock and stock_on_hand. Forecast and weekly plan: forecast_runs, forecast_weekly, forecast_store_weekly and the planner tables](docs/figures/er-diagram-live.webp)

### 2.1 Data Foundation: Database and Inventory Layer

**One shared database turns the partner's raw exports into inventory data a weekly planner can use.**

![Data flow from partner CSV exports into a Supabase PostgreSQL database, where SQL cleaning prepares the sales, ingredients, recipes and inventory tables, which feed replenishment models, a weekly planner model and a dashboard](reports/figures/data_flow.png)

The partner supplied exports as CSV files. These were loaded into a Supabase (PostgreSQL) database and cleaned with SQL inside Supabase, so the whole team works from one consistent source instead of separate files.

On top of the sales tables we added an inventory layer: an **ingredients** table (group, shelf life, estimated cost, lead time, replenishment model, current stock) covering 137 materials, and a **recipes** table of 97 lines across 27 menu items linking each item to the ingredients it uses. Together they convert sales into expected ingredient usage, which is what the weekly planner needs.

Each ingredient follows one of four replenishment rules, chosen by how fast it spoils and how long it takes to arrive: a reorder point for coffee beans and tea, a periodic count for fresh dairy, and a red line or two bins on the shelf for packaging and drinks. The rule is stored per material and can be changed item by item.

**What runs today**
- SQL cleaning views run inside the database on every upload: item names folded through an alias table, refunds netted, duplicate rows dropped, short weeks scaled to a five-day basis and unusual weeks set aside. Of 97 weeks of history, 89 are clean enough to model from.
- An admin-only import function loads new point-of-sale exports straight from the portal. Repeated date ranges are ignored, so re-uploading is safe.
- The weekly planner converts the forecast into ingredient demand through the recipes table, subtracts stock, applies the replenishment rules, and rounds to whole supplier packs with order and arrival dates. It runs on a schedule each morning and writes the plan and the dashboard back to the database.

**Still open**
- Ingredient costs are not entered, so the plan reports quantities rather than spend.
- Stock levels are placeholders until scanner counts begin (section 3).
- The forecast is re-run by hand each week; everything downstream of it is automatic.

*Limitation: ingredient costs are rough estimates until the partner supplies real figures. No partner data is stored in this repository.*

## 3 · Inventory Capture

**A phone scan replaces a paper count, so stock data arrives clean, timestamped and ready to plan production from.**

![Before: paper counts typed into a sheet later, if at all. Replaced by five steps: scan with the phone camera, a photo or a typed code; read with four readers in turn, where two frames must agree; confirm quantity and expiry, and a name if the product is new; save one row per scan, even offline; use the rows in the dashboard, API and production plan. Each scan becomes one row: product, barcode, change, on hand, expiry, time, phone.](docs/figures/inventory-capture/flow.png)

*Figure: staff scan a product, confirm quantity and an optional expiry date, and each scan is saved as one row for the dashboard, API and production plan.*

The scanner (built as *Potato Scan*) is a web app that turns any phone into a stock scanner. Staff open a link, hold a packet's barcode in the box, confirm the quantity and an optional expiry date, and the scan is saved, even offline. There is nothing to install: it is plain HTML and JavaScript with no build step, hosted free (for example on GitHub Pages), with a Supabase database behind it. The code is in [`stock-scanner/`](stock-scanner/).

### How a scan travels

```mermaid
flowchart TD
  A[Phone camera] --> B["Barcode readers<br/>built-in, ZXing WASM,<br/>ZXing JS, Quagga2"]
  B --> C[One standard number]
  C --> D["Name and size lookup<br/>Open Food Facts, USDA,<br/>UPCitemdb"]
  D --> E["Confirm card<br/>size, quantity, expiry"]
  E --> F[Queue on the phone]
  F -->|when online| G["potato_scan function<br/>checks the access code"]
  G --> H[("Supabase<br/>potato schema")]
  H --> I["potato_api function<br/>read or read + change keys"]
  I --> J[Portal, website, reports]
```

1. **Read.** Camera frames go to the phone's built-in barcode reader (Android Chrome) or to ZXing compiled to WebAssembly (iPhone and others); ZXing in JavaScript and Quagga2 are last resorts for still photos. A number only counts once it is read in two frames in a row.
2. **Standardise.** Every 12-, 13- or 14-digit form of a barcode, and UPC-E, becomes one standard number, so one product is always one row.
3. **Identify.** The first time a barcode is seen, the app looks up its name and size (Open Food Facts, then USDA FoodData Central, then UPCitemdb) or lets staff type it. The product is remembered, so later scans only ask for the quantity.
4. **Confirm.** A card shows the name and the size with an **Edit** button, because online lookups are sometimes wrong (15 oz for a 1.5 oz packet); a corrected size is saved and reaches every phone. Staff enter the quantity added or removed and, optionally, an expiry date.
5. **Queue.** Each scan is kept on the phone first, with its own unique ID. If the connection drops, scans wait and are sent when it returns.
6. **Save.** The phone calls one database function, `public.potato_scan`, which checks the shop's access code, updates the product's on-hand count and next expiry date, and writes one row to the scan log. A retried scan with the same ID is recognised as a duplicate and never counted twice.
7. **Use.** Other apps read stock through a second function, `public.potato_api`, with an API key: products, scan history, a summary of low-stock and soon-to-expire items, and (with a write key) stock changes, for example lowering stock when an order is paid. The café portal's **Inventory** tab is laid out for this data: items expiring soon, the latest scans, and scanned products linked to recipe ingredients so the shopping list can subtract what is already on hand. In the portal demo it runs on sample data.

- **One product, one number.** A retail barcode is a GS1 number (UPC-A in the US, EAN-13 elsewhere) whose last digit is a check digit, so a misread almost always fails the math. The same product can be reported as a 12-, 13- or 14-digit number, so the app turns every read into one standard form: one product is always one row, never three.

  ![Three ways a scanner can report the same barcode (12, 13 or 14 digits) all map to one saved product, and the check digit catches most misreads](docs/figures/inventory-capture/barcode.png)
- **Failsafes.** Reading tries four engines in order: the phone's built-in reader, ZXing compiled to WebAssembly, ZXing in JavaScript, and Quagga2 for small or tilted codes. A number only counts once two camera frames agree, 8-digit codes are off by default to stop partial reads, and every scan carries a unique ID so a retry after a dropped connection is never counted twice. When a label won't scan, staff type the number or add the item with a photo.

  ![Four readers tried in order, then a manual fallback, and the four rules every number must pass before it is saved](docs/figures/inventory-capture/failsafe.png)
- **Free product data.** Product names and sizes come from Open Food Facts, then USDA FoodData Central (matched by UPC), with the UPCitemdb free tier as a backup. Each product is looked up once and remembered, so with a free database plan and free hosting this replaces lookup services that start at about $99 a month.
- **The awkward items.** Items without a barcode are added once with a photo and a name, then picked from a *No barcode* list. A packet's QR code is saved as a link on its product instead of being mistaken for a product. Walmart and Sam's Club receipt barcodes are converted to the receipt's TC number and stored with the scan.
- **Its own corner of the database.** Everything lives in a separate `potato` schema (`products`, `scans`, `product_photos`, `app_settings`, `app_secrets`, `api_keys`), so it never touches the ordering site's or the inventory layer's tables. Phones cannot read these tables; the public key can only call the two scanner functions.
- **Built for staff, set by the owner.** Big buttons, a beep on every read and one-tap expiry dates, with settings in one config file and no setup pop-ups. An admin page (`/admin`) lets the owner set the app name, logo, colour, theme and which features staff can use, and create read-only or read + change API keys for other apps. The admin code and the API keys are stored only as hashes, and after 8 wrong admin codes the login locks for 15 minutes.

![Four phone screenshots of the scanner on made-up demo data: scanning, quantity and expiry, customized look, and admin settings](docs/figures/inventory-capture/screens.png)

*Screenshots use made-up demo data.*

**Disclosure.** We show the tool, never what it scanned. Code, setup and a demo with generated barcodes can be public; product lists, scan history, item photos, database keys and anything from the partner's shelves stay private.

In line with that, the database settings in `stock-scanner/config.js` are left blank in this repository. Setup, the full API reference and the database tables are in [`stock-scanner/README.md`](stock-scanner/README.md).

**What we did**

1. **Closed the stock-count gap.** Stock counts were one of the project's two main data gaps (section 2): they lived on paper. Inventory Capture turns every count into a clean, timestamped row that the inventory framework and the café portal can use.
2. **Designed and built the stock scanner end to end.** The phone web app (camera, four barcode readers with two-frame agreement, one standard number per product, name and size lookup with a size check, expiry dates, items without a barcode, QR links and receipt TC numbers), the offline queue that never counts a scan twice, the owner's admin page, and the database side in Supabase: a separate `potato` schema, the `potato_scan` function that phones write through and the `potato_api` function that other apps read through, with hashed read-only and read + change keys.
3. **Built two tabs of the café portal.** **Inventory**: stock on hand, items expiring soon, the latest scans and scanned products linked to recipe ingredients. **Counter**: café counter orders followed until they are handed over, with the ingredients they use.
4. **Onboarding.** Made the tools usable by staff and new teammates without help: the scanner needs no install, keeps its settings in one file and has no setup pop-ups. For the whole project, a one-command setup (`setup_project.py`: Python environment, forecast and tests, site configuration, database tables and a local server) and a one-file database setup for the Supabase SQL Editor (`supabase/setup_all.sql`), both kept on a separate branch with the 11 December snapshot of the project.
5. **Early order capture.** Before the ordering website, a custom cake request form (Google Form and Sheet through Apps Script) mapped to the team's ER diagram.

## 4 · Approach and methodology

*CAP domains IV and V*

![Five-step workflow: question, data, models, tools, decisions](docs/figures/methodology-workflow.svg)

### 4.1 The forecasting method

**Weekly, item-level sales forecasts with an honest margin of error, built for a small bakery cafe that plans production by hand.**

The forecast works in two steps. First, it predicts **total weekly units** for the whole cafe as the average of the last 12 normal weeks. Second, it **splits that total across items** using each item's average share of sales over the same 12 weeks. For forecasts further ahead, each new week's forecast is added to the history and the average is recalculated, so one rule covers any number of weeks.

We forecast the total first because single items are noisy. An item selling about five a week swings about 35% from week to week by chance alone, while the total for the whole cafe swings about 6%. Forecasting a total and dividing it is known as top-down forecasting (Hyndman & Athanasopoulos, 2021, ch. 11), and it has a useful side effect: the item forecasts always add up to the total.

Before forecasting, weeks are made comparable. Every week is scaled to five trading days, weeks with fewer than three trading days are set aside, and one-off event weeks are left out so they do not inflate the average for months afterwards.

Each forecast comes with a **likely range**: the 5th to 95th percentile of the model's own past errors (Williams & Goodman, 1971). We tested the method with a walk-forward evaluation (Tashman, 2000): from each past week, forecast up to 12 weeks ahead using only earlier data, then compare with what actually sold.

![Synthetic example: about 30 weeks of total weekly units with a 12-week average, followed by an eight-week forecast that stays close to the recent average, with a shaded likely range around it.](reports/figures/forecast_example_synthetic.png)

**Holidays.** Holiday weeks follow last year's pattern. If the cafe was effectively closed that week last year (2 or fewer trading days), the forecast is scaled to match; otherwise one day is removed for each holiday it was closed last year. The owner can list planned closures or openings in the settings file (`planned_closures`, `planned_open`, `event_multipliers`); no event calendar is needed. The code is in `src/forecasting/holidays.py`, and every adjustment is written to `holiday_plan.csv` with its reason.

![Synthetic example: weekly forecast bars from mid-November to early January. The Thanksgiving and Christmas weeks are scaled far down because the made-up cafe had only one trading day in those weeks the year before, and the New Year week is zero.](reports/figures/holiday_example_synthetic.png)

**Hand-off to inventory.** The forecast is also exported with recipe names (`inventory_forecast.csv`: week, item, forecast, low, high, rating), using the `inventory_name_map` setting. Drinks sold hot and iced are split using their sales share (`drink_splits`), and low and high are split the same way. The inventory model (4.2) uses **daily demand = weekly forecast ÷ 7** and **safety stock = high − forecast**. The mapping itself is written to `inventory_name_map.csv` so it can be checked.

**Out-of-sample test.** Besides the walk-forward test, the model can be frozen at a date and scored, without re-running, on every later week it never saw (`--study-end`). This is harder than live use, where the forecast is re-run every week. On the synthetic data:

![Synthetic example: total weekly units the model saw, a vertical line where the model was frozen, then eleven weeks of frozen forecast as a dashed line with a shaded likely range, and the unseen actual sales staying inside the range.](reports/figures/out_of_sample_synthetic.png)

### 4.2 Inventory framework: from forecast to purchase orders

A lightweight, data-driven inventory framework for small food and beverage businesses such as independent cafes and bakeries. It bridges the gap between **predictive sales forecasting** and **prescriptive procurement**, translating anticipated customer demand into exact raw material order quantities while respecting real-world constraints like shelf life, minimum order quantities (MOQ) and supplier lead times.

![Four phases: demand ingestion reads the weekly forecast; BOM explosion multiplies it by recipe usage; each ingredient goes through its class rule (periodic count, reorder point, two bins or a red line); purchase orders are rounded up to whole packs and split into a supermarket list and an online order sheet. Real consumption equals recipe usage plus waste.](docs/figures/inventory-pipeline.svg)

**Core components**

- **`Raw_Material_Master`**: the central schema defining every ingredient and packaging item, including lead times, pack sizes, shelf life and designated inventory policy.
- **`Recipe_BOM`** (bill of materials): the relational mapping that breaks finished menu items (e.g., lattes, empanadas) into standard raw material consumption units.
- **Core replenishment models**: the mathematical and operational logic governing when and how much to order, tailored to the perishability and value of each item.

**System workflow**

1. **Demand ingestion (input).** The system receives the weekly or daily forecasted sales for finished menu items (e.g., "predicted demand for next week: 150 lattes, 80 empanadas").
2. **BOM explosion (processing).** The forecast is joined with the `Recipe_BOM`, multiplying forecasted sales of finished goods by the `Usage_Amount` of each component. Result: aggregate raw material demand (e.g., total fluid ounces of milk, total grams of espresso beans).
3. **Inventory policy application (decision logic).** The aggregate demand is routed through the `Raw_Material_Master`, applying the replenishment model for each item's class:

| Class | Examples | Model | Rule |
|---|---|---|---|
| A · Perishables | Milk, fresh produce | **Periodic review (P-model)** | Audit at fixed intervals; order Q = max(0, T − I), where T = (P + L) × d + S |
| B · Core dry goods | Espresso beans, syrups, tea | **Continuous review (ROP)** | Order when stock falls to ROP = (d × L) + SS |
| C · Packaging | Cups, lids, straws | **Two bins** | The first bin is empty and the reserve is opened; staff act on site |
| C · Drinks | Cans, bottled drinks | **Red line** | Stock drops below a marker on the shelf; a glance is enough |

*d = average daily demand, P = review period, L = lead time, I = on-hand inventory, S and SS = safety stock, T = order-up-to level.*

4. **Procurement output (action).** The system factors in each supplier's `Pack_Qty` and `MOQ`, rounding raw demand up to whole purchasable units (e.g., 10.6 gallons of milk becomes 11). Result: supplier-specific purchase orders, such as a supermarket list for perishables and an online order sheet for dry goods and packaging.

**Control and waste mitigation.** New stock goes behind existing stock (first in, first out), and open dairy gets a "use-by" label. Real consumption = theoretical BOM usage + waste, so staff log closing counts and waste to keep the digital inventory aligned with physical stock.

**What we did**

1. **Designed the relational data schema.** Built the `Raw_Material_Master` and `Recipe_BOM` from scratch, with 1:N and M:N relationships between menu items and raw materials, and standardized all units of measurement to US customary units for consistent conversion.
2. **Structured the replenishment logic.** Researched, selected and adapted industry-standard models (ROP, P-model, visual red line) to the realities of a small cafe, including shelf-life limits and exact supplier lead times.
3. **Built the calculation pipeline.** Developed the data logic (convertible to SQL or Python/pandas) that merges sales forecasts with the BOM and master tables to output supplier-segmented order quantities.

**Business impact**

- **Less cognitive load and human error.** ABC classification removes the need to track every item daily: packaging relies on visual triggers, perishables on precise top-ups.
- **Less spoilage and fewer stockouts.** The P-model for dairy and fresh ingredients limits over-ordering; reorder points for core items like coffee beans protect against stockouts and lost sales.
- **Scalable at zero cost.** The framework is platform-agnostic: the logic reads the shared inventory and recipe tables and the live sales menu, every recipe ingredient resolves, and sale deduction, low-stock alerts and the reorder planner all work; automatic stock deduction switches on once the opening count is done. Stock counts can come from the Inventory Capture scanner (section 3).

<!-- The partner-specific implementation plan and the ingredient spreadsheet stay out of this repository (they contain partner data). -->

### 4.3 Dashboard

**Built.** One page, rebuilt each morning from the latest plan. The top half gives next week's units for the 18 forecast items with their low-high range; the bottom half is a buying table with each ingredient's need, stock on hand, packs to buy, order and arrival dates, and status, filterable by replenishment class. A demo copy with generated data is at `src/web/portal-demo.html`; the live version reads the plan from the database.

![The inventory plan dashboard: a low, base and high scenario switch, a by-product chart of forecast units with their low-high range and a card per product listing the ingredients it needs, and a by-ingredient table with need, stock on hand, packs to buy, order and arrival dates, supplier and status](docs/figures/dashboard-demo.jpg)

*Shown with generated data from `src/web/portal-demo.html`. Limitation: stock figures are placeholders until scanner counts begin.*

### 4.4 Online ordering website

![Flow diagram: the customer chooses a cake, picks an open date and sends the order; a database function checks it and saves it; the owner reviews it in the admin portal and accepts or declines; an edge function emails the customer](docs/figures/order-flow.svg)

*Figure: how an order moves through the system. Top row: what the customer does. Middle: the database checks and stores it. Bottom: what the owner does.*

Custom cake orders were the one part of the business with no data at all: they arrived by calls, texts and chat messages, details got lost, and prices were worked out by hand each time. We built a website, front end and back end, that replaces those threads with one guided ordering process.

1. **Choose a cake** in one of three ways: a ready-made cake from the shop, a cake designed in a seven-step builder (size, flavor, filling, icing, color, message, review), or a quote request for anything unusual.
2. **See the price at every step.** The builder draws the cake as it is designed and updates the total with each choice.
3. **Pick a pickup date.** The calendar greys out days that are too soon (cakes need a week's notice) and stripes the days the owner has blocked.
4. **Send the order.** Before saving, a database function checks it again: current prices, item still offered, enough notice and date still open, so a price changed in the browser is never accepted.
5. **The owner answers** from a private portal protected by a password and an authenticator app: orders on a calendar, accept or decline, block days off. The customer is emailed automatically.

Every order is stored with the fields in the schema in section 2, which gives the forecast its first structured source of custom-order data and lets recipes turn confirmed orders into ingredient lists for the inventory framework.

| Part | Technology | What it does |
|---|---|---|
| Front end | HTML, CSS and plain JavaScript | Pages customers use, on phones and computers, no app to install |
| Database | Supabase (PostgreSQL) | Stores products, orders, quotes and blocked days |
| Order checks | Database functions (RPC) | Re-check prices, notice and dates before an order is saved |
| Security | Row-level security, two-factor login | Customers can only send orders, never read them; only the owner can |
| Emails | Edge function | Sends the confirmation or decline when the owner answers |

**Screenshots** (demo version: placeholder bakery name, drawn cakes, sample prices):

| | |
|---|---|
| ![Home page](docs/figures/site/1-home.jpg) **Home.** Leads to the three ways to order. | ![Shop](docs/figures/site/2-shop.jpg) **Shop.** Ready-made cakes with starting prices. |
| ![Cake builder on the Color step with a live preview and price](docs/figures/site/3-builder.jpg) **Builder.** Seven steps; the drawing and price update with each choice. | ![Cart with deposit and a pickup calendar where blocked days are striped](docs/figures/site/4-cart.jpg) **Cart and calendar.** Grey = too soon, striped = blocked by the owner. |
| ![Order received with an order number](docs/figures/site/5-confirm.jpg) **Order received.** Order number right away; nothing charged until the owner accepts. | ![Quote request form with photo upload](docs/figures/site/6-quote.jpg) **Quote request.** For designs the builder can't cover. |

**Portal demo.** The real admin portal needs a login and shows real customer orders, so it isn't pictured. `src/web/portal-demo.html` is a copy anyone can open: no login, a placeholder bakery name and invented customers, orders and café data, all kept in the visitor's browser. Everything works: the order calendar, accepting or declining (with a preview of the email the customer would get), blocking days, deposits, the printable summary, prices and menu, and the café tabs (forecast, purchasing, inventory, counter orders and stock). Orders sent from the demo shop in the same browser show up there, and price changes made there show up in the shop. To share it without hosting, send `dist/portal-demo-standalone.html`: one file with everything inside that opens with a double-click (rebuild it with `python3 scripts/build_portal_standalone.py` after changing the portal). The single file has no shop link, since the shop is a separate set of pages.

## 5 · Results and recommendations

*CAP domains V and VI*

Aggregate accuracy of the method against simple rules ("same as last week", "same week last year"), how often the likely range contained the actual result, and what this means for weekly planning.


*Test used below: 14 past starting weeks, forecasting 4 weeks ahead each time (project paper).*

![Bar chart of items mis-forecast per 100 sold: our method 37.1, 12-week average per item 37.1, machine learning (XGBoost) 43.7, repeat last week 47.2, same week last year 56.7](docs/figures/model-comparison.svg)

- **Simple won on the full test.** We also tested 208 more complex versions; the best was only slightly better, so the simple model is kept.
- **Simple beat complex.** Every model that tried to predict movement lost to the one that estimated the level carefully. XGBoost scored 43.7% WAPE (total units missed divided by total units sold), which we attribute to having only about 1,260 training rows for 18 series.
- **About 10 points better than the owner's natural baseline** (47.2% for carrying last week forward) and 20 points better than "same week last year". High-volume items forecast better, at roughly 20–30% error.
- **The day of the week is the biggest unused signal.** Wednesday sells about five times as many units as Saturday, so a daily model is the next test.
- **Tested on weeks the model never saw.** A forecast frozen in mid-August was scored on the following 11 weeks of real sales against "same as last week", for total units, walk-in revenue and single items, with the share of weeks inside the likely range and the error by planning rating (green, amber, red). The same method on synthetic data is shown in 4.1.
- **Accuracy at the ordering level:** error for 4-week totals for the whole cafe and for coffee, the level at which supplies are ordered. Single items cannot get this low: chance alone puts them at 15 to 40%.
- **The ordering site and the scanner work as prototypes** and now record custom orders and stock counts as structured data.

### Recommendations for the owners

- Stock up for midweek: Wednesday is the strongest day, and the weekend is the weakest stretch.
- Watch September: it was the busiest month in the data so far, but with about 18 months of history this is not yet a confirmed yearly pattern (harmonic F-test, p = 0.21).
- Plan downtime or smaller orders for late December to early January, the slowest period.
- Use the twice-weekly dairy review and reorder points instead of buying on habit, with counts from the scanner.

## 6 · Limitations and next steps

*CAP domains VI and VII*

For the forecast: sales records show what sold, not what customers wanted when an item ran out; seasonality cannot be estimated reliably until at least two full years of data exist. US holidays are now handled automatically; local events and large pre-orders are entered as `event_multipliers` or planned closures. Custom-order history exists only from the website onward. Deployment and maintenance plan to follow.

- **Sales are not demand:** log sell-outs and pre-orders so lost sales can be estimated.
- **Daily model** with day-of-week features.
- **Validate the inventory framework** against actual purchases and waste.
- **Synthetic scan log** so the scanner pipeline runs end to end, then feed scans into the dashboard.
- **Recipe-based ingredient planning** for confirmed custom cake orders, using the website's order data.
- **Online deposit payments.**

## How to reproduce

All environment variables, secrets, config files and file locations are listed in **[SETUP.md](SETUP.md)**, together with what is still missing.

### Forecast (Python, under a minute)

Requires Python 3.10 or newer. Everything below runs on the synthetic sample data in under a minute.

```bash
git clone <repository-url>
cd bakery-demand-forecasting
python3 -m venv .venv
source .venv/bin/activate            # Windows: .venv\Scripts\activate
pip install -r requirements.txt
nbstripout --install                 # clears notebook outputs automatically on commit

python src/make_synthetic_data.py    # 1. create data/synthetic/sample_sales.csv
python src/run_forecast.py           # 2. walk-forward test + next 4 weeks of forecasts
python src/plot_figures.py           # 3. redraw the figures in reports/figures/

python src/run_forecast.py --study-end 2025-08-18   # out-of-sample test on synthetic data
python src/run_forecast.py --live                   # next weeks only, holidays applied
python -m pytest tests                              # checks for the holiday rules
```

`run_forecast.py` prints the error of the model and of two simple benchmarks, and how often actual sales fell inside the likely range. It writes to `reports/output/` (not committed):

| File | What it holds |
|---|---|
| `accuracy.csv`, `coverage.csv` | walk-forward test results |
| `forecast.csv` | next weeks per item (sales names), likely range and rating |
| `holiday_plan.csv` | holiday factor, trading days and reason for each forecast week |
| `inventory_forecast.csv` | the forecast with recipe names, for the inventory model |
| `inventory_name_map.csv` | sales name → recipe name and share |
| `out_of_sample.csv`, `out_of_sample_summary.csv` | with `--study-end`: forecast vs actual per item and week, and the three errors |

With `--study-end`, the printout gives the error for total units, walk-in revenue and single items, each compared with "same as last week", plus how often actuals fell inside the likely range and the error by planning rating.

To run on real data, copy `config/settings.example.json` to `data/settings.json` and point it at your files. Everything in `data/` except `data/README.md` and `data/synthetic/` is git-ignored, so real data and its settings stay on your machine.

**[placeholder]** Notebooks for exploratory analysis and model comparison will be added to `notebooks/` with outputs cleared.

### Project page and ordering website (about 2 minutes)

```bash
python3 -m http.server 8080   # from the repository folder; or, with Node.js installed: npm start
```

Open http://localhost:8080 for the project page (`index.html`, the web version of this README). The ordering demo is at http://localhost:8080/src/web/. With the placeholder values in `src/web/js/config.js`, the site runs in **demo mode**: the catalog comes from `src/web/js/data.js`, the calendar blocks Mondays plus a few sample days, and orders are saved in your browser (open the console and run `DemoBackend.requests()` to see them). The portal demo is at http://localhost:8080/src/web/portal-demo.html; it needs no login and reads those orders.

To connect a real backend:

1. Create a free project at [supabase.com](https://supabase.com) and install the CLI (`npm install`).
2. Apply the schema in order: `npx supabase link --project-ref <ref>` then `npm run db:push`.
3. Put your project URL and publishable key in `src/web/js/config.js`.
4. Create the owner account in Supabase Auth, then add its user id to `public.admins` in the SQL editor. The portal asks the owner to set up an authenticator app on first login.
5. Optional email: set the secrets listed in `.env.example`, then `npm run fn:deploy`.
6. The "too soon" check uses the bakery's local time zone, set to `America/New_York` in `0001_init.sql` and `0003_catalog.sql`. Change it to yours.
7. Rename `src/web/admin.html` to a hard-to-guess file name before deploying.

### Inventory Capture scanner

No install, account or data needed to try it:

```bash
cd stock-scanner
python -m http.server 8000     # the camera only works over https or on localhost
```

Open http://localhost:8000 and press **Start scanning**. With `config.js` left blank the app still scans and keeps every scan on the device ("Not connected · saved on this phone"). To connect a database:

1. In a Supabase project, open the SQL Editor, paste `stock-scanner/supabase/setup.sql`, change the access code and first admin code on the two lines marked `CHANGE ME`, and run it.
2. In `stock-scanner/config.js`, fill in `SUPABASE_URL`, `SUPABASE_KEY` (the publishable key, never the secret or service-role key) and the same `ACCESS_CODE`.
3. Open the scanner link with `/admin` at the end, log in with the first admin code and change it.

For phones, host the `stock-scanner/` folder on any static host with https, such as GitHub Pages.

## Repository structure

```
bakery-demand-forecasting/
├── README.md
├── SETUP.md                     environment variables, file locations, setup steps, open items
├── index.html                   project page: this README as a web page (future GitHub Pages site)
├── requirements.txt             Python packages for the forecast
├── package.json, .env.example   ordering website tooling
├── config/
│   └── settings.example.json    settings for the synthetic data (copy to data/settings.json for real data)
├── data/                        git-ignored except README.md and synthetic/
│   ├── README.md
│   └── synthetic/sample_sales.csv
├── docs/figures/                project-wide figures and website screenshots
├── notebooks/                   [placeholder] analysis notebooks, outputs cleared
├── reports/
│   ├── figures/                 forecast figures (synthetic data)
│   └── output/                  git-ignored: forecast.csv, holiday_plan.csv, inventory_forecast.csv, ...
├── tests/                       checks for the holiday rules (pytest)
├── supabase/                    website database schema, row-level security, order checks, email function
├── stock-scanner/               Inventory Capture scanner (Potato Scan): phone web app, no build step
│   ├── index.html               the scanner: camera, barcode readers, product lookup, offline queue
│   ├── admin/index.html         owner settings and API keys (open the scanner link + /admin)
│   ├── config.js, backend.js    database settings (blank here) and the connection to Supabase
│   ├── lib/                     bundled ZXing (WebAssembly and JavaScript) and Quagga2 readers
│   ├── supabase/setup.sql       the potato schema and the potato_scan and potato_api functions
│   └── README.md                setup, database tables and full API reference
└── src/
    ├── forecasting/             the forecasting package
    │   ├── config.py            settings and defaults
    │   ├── data_prep.py         cleaning, weekly calendar, item-by-week table
    │   ├── model.py             top-down recursive forecast
    │   ├── evaluation.py        walk-forward test and likely ranges
    │   ├── holidays.py          US holiday factors and owner overrides
    │   └── export.py            hand-off to inventory (recipe names, hot/iced split)
    ├── make_synthetic_data.py   generates the sample dataset
    ├── run_forecast.py          runs the test and the forecast
    ├── plot_figures.py          draws the README figures
    └── web/                     ordering website and admin portal (HTML, CSS, JavaScript; no build step)
        ├── portal-demo.html     admin portal demo: no login, invented data kept in the browser
        ├── js/demo-backend.js   local stand-in for the database, used in demo mode
        ├── js/demo-portal.js    local stand-in for the database, used by the portal demo
        ├── js/cafe.js           café tabs of the portal (forecast, purchasing, inventory, counter, stock)
        └── js/cafe-sample.js, cafe-demo.js   sample café data for the portal demo
```

## Tools

Python (pandas, NumPy, SciPy, statsmodels, matplotlib), Git and GitHub. Website: HTML, CSS, JavaScript and Supabase (PostgreSQL, row-level security, edge functions). Scanner: HTML and JavaScript with no build step, the browser's built-in barcode reader (BarcodeDetector), ZXing (WebAssembly and JavaScript), Quagga2, Open Food Facts, USDA FoodData Central and UPCitemdb, browser storage for the offline queue, and Supabase (PostgreSQL functions in a separate `potato` schema).

## Team

- Demand forecasting: method, evaluation, reproducibility
- Product, stock scanner (Inventory Capture), user onboarding, and the portal's Inventory and Counter tabs
- Inventory framework: replenishment models, recipe BOM, procurement pipeline
- Database, data cleaning, inventory layer, dashboard
- Ordering website: front end, back end and admin portal
- Faculty mentor

## Literature that shaped the project

- Safieddine & Nakhoul (2021): messaging-app ordering in small firms; the same problem we saw.
- Cardoso, Leitão & Geraldes (2024): ABC classification and review policies in a bakery.
- Franco et al. (2026): lightweight forecasting for micro and small enterprises.
- Douaioui et al. (2024): review of 119 machine-learning demand forecasting studies.
- Piewthongngam, Homkhampad & Apichottanakul (2026): from sales forecasts to ingredient replenishment.
- Motamedi, Li & Down (2026): forecast-dependent ordering of perishable products.
- Xu (2020), *System Design Interview*; Cosentino (2024), *Case in Point*.

## Acknowledgments

This project was completed as part of an industry practicum at Purdue University in collaboration with a small bakery cafe. **[placeholder: wording to be approved by the partner]**

**AI use:** AI coding assistants helped write parts of the website and scanner code and this README draft. Every change was reviewed and tested by the team. No partner data or names were shared with AI tools, identifying details were removed before anything was committed, and the repository contains only synthetic data and aggregate results.

## References

- Hyndman, R. J., & Athanasopoulos, G. (2021). *Forecasting: Principles and Practice* (3rd ed.). OTexts. https://otexts.com/fpp3/
- Tashman, L. J. (2000). Out-of-sample tests of forecasting accuracy: an analysis and review. *International Journal of Forecasting*, 16(4), 437-450.
- Williams, W. H., & Goodman, M. L. (1971). A simple method for the construction of empirical confidence limits for economic forecasts. *Journal of the American Statistical Association*, 66(336), 752-754.
