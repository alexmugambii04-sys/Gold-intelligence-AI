const { reply, fetchJson, envMissing } = require('../lib/shared');
exports.handler = async (event) => {
  if (event.httpMethod !== 'GET') return reply(405, { error: 'Method not allowed' });
  const key = process.env.TWELVEDATA_KEY;
  if (!key) return reply(503, { error: envMissing('TWELVEDATA_KEY') });
  const interval = (event.queryStringParameters || {}).interval || '15min';
  const allowed = new Set(['5min', '15min', '1h', '4h']);
  if (!allowed.has(interval)) return reply(400, { error: 'Unsupported timeframe. Use M5, M15, H1 or H4.' });
  try {
    const url = new URL('https://api.twelvedata.com/time_series');
    url.search = new URLSearchParams({ symbol: process.env.GOLD_SYMBOL || 'XAU/USD', interval, outputsize: '180', apikey: key, timezone: 'UTC', format: 'JSON' });
    const json = await fetchJson(url.toString());
    if (json.status === 'error' || !Array.isArray(json.values)) throw new Error(json.message || 'No candle data returned by Twelve Data.');
    const candles = json.values.map(v => ({ time: Math.floor(Date.parse(String(v.datetime).replace(' ', 'T') + (String(v.datetime).endsWith('Z') ? '' : 'Z')) / 1000), open: Number(v.open), high: Number(v.high), low: Number(v.low), close: Number(v.close) })).filter(c => Number.isFinite(c.time) && [c.open,c.high,c.low,c.close].every(Number.isFinite)).sort((a,b) => a.time-b.time);
    if (!candles.length) throw new Error('Twelve Data returned no valid candles.');
    return reply(200, { interval, candles, source: 'Twelve Data', symbol: process.env.GOLD_SYMBOL || 'XAU/USD' });
  } catch (e) { return reply(502, { error: e.message || 'Chart data unavailable.' }); }
};
