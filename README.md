# Gold Intelligence AI (GIA)

An evidence-first XAU/USD research dashboard. It is a research tool, not an automated trading system. It never connects to MT5/TradingView, places orders, or claims a setup is confirmed merely because price touches a zone.


## Dashboard upgrade: interactive chart and optional accounts

The dashboard now uses TradingView Lightweight Charts for a draggable, zoomable candlestick view. Candle data still comes from Twelve Data through the server-side `/api/chart-data` function. The only selectable chart timeframes are M5, M15, H1 and H4. The browser caches each timeframe for 60 seconds to avoid repeated requests when switching back and forth. A fresh request is made after the cache expires.

### Optional email/password accounts

The site remains public: visitors can open and use the research dashboard without signing in. Accounts are optional and use email + password only (no name or phone number). To enable the account buttons, add these Netlify environment variables:

- `SUPABASE_URL` — your Supabase project URL (also used by existing server functions).
- `SUPABASE_ANON_KEY` — your Supabase anon/public key. `SUPABASE_PUBLISHABLE_KEY` is also accepted if your project uses the newer publishable-key naming.

Never put `SUPABASE_SERVICE_ROLE_KEY` in browser code or expose it to visitors. It must remain a server-only Netlify environment variable. In Supabase, enable Email provider under Authentication → Providers, and add your deployed Netlify domain to Authentication → URL Configuration → Redirect URLs. Choose whether email confirmation is required in the Supabase email-provider settings. The account UI includes sign-in, account creation, password reset and sign-out.

Important: this first account-enabled release does not yet make the existing shared market research, trade-idea history or push-subscription records private per user. Those existing features remain shared/device-based. Do not treat account sign-in as a privacy boundary for those records until per-user ownership and Row Level Security policies are added to each relevant table.

## What is included

- Responsive dark dashboard with M15 candle chart and H4/H1/M30/M15 structure summary.
- Server-side Twelve Data candle retrieval for XAU/USD. API credentials are not sent to the browser.
- Basic swing structure, possible liquidity sweep, heuristic FVG and order-block candidates, and a cautious WATCH BUY / WATCH SELL / WAIT framework.
- Fibonacci 0.50 and 0.62 used only as supporting retracement levels in an aligned H4/M15 candidate setup.
- Gemini chat with Google Search grounding requested for current economic, political and geopolitical research. Source links are shown when returned by the provider.
- Optional official FRED economic time series.
- Installable PWA shell and browser notifications.
- Optional scheduled background push monitor using Netlify Scheduled Functions, Supabase storage and Web Push (VAPID).
- Clear NOT VALIDATED status for probabilities and performance. There is no fabricated backtest.

## Important limitations (read this)

1. **KSh 0 is not guaranteed.** Providers can change free quotas, restrict symbols, require account registration, or require a paid tier. Netlify, Google AI Studio, Twelve Data, FRED and Supabase have their own terms and limits. This project does not guarantee every feature can run indefinitely for free.
2. **Twelve Data availability must be checked for your account.** The project requests `XAU/USD` candles at 4h, 1h, 30min and 15min. If your plan does not permit that symbol/interval or the request quota is exhausted, the app displays an error instead of inventing a price. The provider close is not guaranteed to match your broker's executable quote.
3. **The feed is not guaranteed to be real-time.** The UI labels recency from the returned candle timestamp. `RECENT_PROVIDER_DATA` means recent provider data, not a guarantee of exchange-level live streaming. The provider may delay data or have session gaps.
4. **SMC detection is experimental.** Swings, liquidity sweeps, FVGs and order blocks are approximated from OHLC candles. A wick crossing a swing and closing back inside is labelled a possible sweep. The order-block detector is a heuristic; it cannot see actual institutional orders or order flow. Validate candidates on a chart.
5. **The current trade plan is a candidate generator, not a proven strategy.** It uses a simple confirmed-swing structure approximation and latest impulse leg. It does not yet have a rigorous zone-quality model, spread/slippage model, or validated setup outcomes. It should not be treated as a signal service.
6. **No performance claims.** Win rate, expectancy and drawdown remain NOT VALIDATED until a separate, reproducible, out-of-sample backtest is implemented and reviewed.
7. **News research depends on Gemini API access and Google Search grounding support.** If grounding is unavailable, the request fails visibly; the app does not silently pretend an ungrounded answer is researched. Check source dates and links.
8. **Background notifications require extra setup.** Browser-only notification permission is not enough. Scheduled push requires Supabase, VAPID keys and a Netlify plan/account that supports Scheduled Functions. The monitor currently alerts when the computed candidate zone is entered; it does not yet monitor every macro/political headline or economic calendar event.
9. **Economic series are not an economic calendar.** FRED values are official historical observations and can be released with a lag. They do not supply a full future NFP/CPI/FOMC calendar.
10. **No automatic trading.** There is no broker connection, order execution or position sizing based on your account.

## Simplest deployment

You need a computer for the easiest first deployment, or use a browser-based GitHub/Netlify workflow. You do not need to write code, but you do need to create provider accounts and paste API keys into Netlify. The site cannot independently retrieve protected data or use paid AI without credentials.

### Step 1 — Create free API accounts

- **Twelve Data:** https://twelvedata.com/ — create an account and obtain an API key. Before deployment, check that your plan supports `XAU/USD` and the four requested intervals (`4h`, `1h`, `30min`, `15min`).
- **Google AI Studio:** https://aistudio.google.com/app/apikey — create a Gemini API key if a free tier is offered for your region/account. Google may change model availability, quotas and billing requirements. Do not assume a Claude or ChatGPT subscription includes API credits.
- **FRED (optional):** https://fred.stlouisfed.org/docs/api/api_key.html — request a free API key for official US macroeconomic series.

### Step 2 — Put the project on GitHub

1. Sign in to https://github.com/ and create a new private repository.
2. Extract the ZIP file on your computer.
3. Upload the contents of the `gold-ai` folder (not the outer folder) to the repository's main branch. Make sure `netlify.toml`, `package.json`, `public/` and `netlify/` are at the repository root.

### Step 3 — Deploy on Netlify

1. Sign in to https://app.netlify.com/.
2. Choose **Add new site → Import an existing project** and select the GitHub repository.
3. Netlify should read `netlify.toml`. Confirm publish directory is `public` and functions directory is `netlify/functions`.
4. Deploy the site.
5. Open **Site configuration → Environment variables** and add:
   - `TWELVEDATA_KEY` = your Twelve Data API key
   - `GEMINI_KEY` = your Google AI Studio API key
   - `GEMINI_MODEL` = `gemini-2.5-flash` (if that model is available to your AI Studio account; otherwise use a currently listed model that supports your needed features)
   - `FRED_API_KEY` = optional FRED key
   - `GOLD_SYMBOL` = optional; default is `XAU/USD`
6. Save variables and trigger a new deploy. Netlify functions receive environment variables server-side. **Never paste secret keys into `public/index.html` or any browser code.**

### Step 4 — Check the site

- Open the site URL and press Refresh.
- If the dashboard says `TWELVEDATA_KEY is not configured`, check the environment variable name and redeploy.
- If Twelve Data returns an API quota, symbol or interval error, check your provider plan and account. The site deliberately shows the error.
- Ask the analyst a question. If Gemini returns an API/model/grounding error, check the key, model availability, account region and API quota.
- Confirm the source links and timestamps in the AI answer.

## Optional background push notifications

This part is deliberately optional because it requires additional service configuration. If you skip it, the dashboard and AI can still work, but **server-side background push will not**.

1. Create a free Supabase project: https://supabase.com/.
2. In Supabase **SQL Editor**, run the contents of `supabase/schema.sql`.
3. In Supabase project settings, copy the project URL and service-role key. The service-role key is secret; store it only in Netlify environment variables.
4. Generate a VAPID key pair using a trusted Web Push VAPID generator or locally with `npx web-push generate-vapid-keys`. Keep the private key secret.
5. Add these Netlify environment variables:
   - `SUPABASE_URL`
   - `SUPABASE_SERVICE_ROLE_KEY`
   - `VAPID_PUBLIC_KEY`
   - `VAPID_PRIVATE_KEY`
   - `VAPID_SUBJECT` (for example `mailto:you@example.com`)
6. Redeploy. Open the deployed site in a browser that supports Push API and click **Enable push notifications**.
7. Netlify Scheduled Functions must be enabled for your site/plan. `monitor.js` is scheduled every five minutes. Confirm execution in Netlify function logs. It currently sends a notification only when the latest calculated watch zone contains the current provider price. Duplicate alerts for the same zone are suppressed for one hour.

## API endpoints

- `GET /api/analysis` — current provider candles and rule-based technical snapshot.
- `POST /api/chat` — Gemini research chat; JSON body `{ "question": "..." }`.
- `GET /api/economics` — optional FRED series.
- `GET /api/push-config` — reports whether server push is configured.
- `POST /api/push-subscribe` — stores browser push subscription in Supabase.
- Scheduled `monitor` function — evaluates the watch-zone condition and sends push alerts.

## Local preview

A static file preview can show the interface, but API endpoints require Netlify Functions and server environment variables. To test the full stack locally, install Node.js, run `npm install`, then `npx netlify dev` from the project folder after setting local environment variables in a `.env` file. Never commit `.env` to GitHub. This local workflow is optional; deployment through Netlify is the intended beginner path.

## Safety and intended use

This app provides market research, not personalized financial advice. Gold is volatile; data-provider quotes may differ from your broker, and spreads/slippage can materially change an entry or stop. Verify all prices on your execution platform. Never risk money solely because an AI generated a setup.

## Strategy upgrade and persistent trade journal

The upgraded technical engine uses H4 as the primary higher-timeframe context, H1 as secondary context, M15 as the setup timeframe and M5 for approach confirmation. BOS/CHOCH are evaluated against confirmed major swing pivots (wider pivot window plus an ATR prominence filter), not every small internal fluctuation. A candidate requires a recent M15 structure event, a displacement-created FVG associated with that event, a retest, and a corresponding M5 CHOCH. Higher-timeframe disagreement alone does not reject an M15 idea; a nearby opposing H1/H4 structural level can block it when the available room is less than 1.5R.

To enable persistent trade history and server-side monitoring:
1. In Supabase, open SQL Editor and run the complete contents of `supabase/schema.sql`.
2. In Netlify site settings → Environment variables, add `SUPABASE_URL` (the project URL) and `SUPABASE_SERVICE_ROLE_KEY` (the server-side service-role key).
3. Keep the service-role key secret. Never add it to `public/index.html`, GitHub, or this chat.
4. Redeploy the site. The scheduled `monitor` function checks every five minutes, saves developing/approved setup candidates, and monitors pending/active records using provider candles.
5. Open the Trade history tab to review saved records. Historical records are provider-price simulations, not proof of personal broker fills. Same-candle stop/target ambiguity is resolved conservatively in favour of the stop.

The browser dashboard refreshes its market snapshot every five minutes while the page is visible. The background scheduled monitor continues independently when the website is closed, once the Supabase and Twelve Data environment variables are configured. Scheduled execution and market-data availability are subject to Netlify and Twelve Data plan limits.
