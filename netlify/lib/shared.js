const headers = {
  "content-type": "application/json; charset=utf-8",
  "cache-control": "no-store",
  "access-control-allow-origin": "*",
  "access-control-allow-headers": "content-type",
  "access-control-allow-methods": "GET,POST,OPTIONS"
};
function reply(statusCode, data) { return { statusCode, headers, body: JSON.stringify(data) }; }
function errorMessage(e) { return e && e.message ? e.message : String(e); }
function envMissing(name) { return `${name} is not configured. See README.md → Deployment setup.`; }
async function fetchJson(url, options = {}, timeoutMs = 15000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(url, { ...options, signal: controller.signal });
    const text = await response.text();
    let data; try { data = JSON.parse(text); } catch { throw new Error(`Provider returned non-JSON (HTTP ${response.status}).`); }
    if (!response.ok) throw new Error(data?.message || data?.error?.message || `Provider request failed (HTTP ${response.status}).`);
    return data;
  } catch (e) {
    if (e.name === "AbortError") throw new Error("Provider request timed out. Try again shortly.");
    throw e;
  } finally { clearTimeout(timer); }
}
module.exports = { headers, reply, errorMessage, envMissing, fetchJson };
