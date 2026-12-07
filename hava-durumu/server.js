// Hava Durumu — İstanbul (tuşlu telefon için basit web sayfası)
// Veri kaynağı: met.no / Yr (Norveç Meteoroloji) — ücretsiz, anahtar gerekmez,
// bulut sunuculardan çalışır. Kural: açıklayıcı bir User-Agent zorunlu.
const http = require("http"), https = require("https");

const PORT = process.env.PORT || 3000;
const SEHIR = "İstanbul", LAT = 41.0082, LON = 28.9784;
const API = `https://api.met.no/weatherapi/locationforecast/2.0/compact?lat=${LAT}&lon=${LON}`;
const UA = "TelefonHavaUygulamasi/1.0 (kisisel kullanim)";

const GUN = ["Pazar", "Pazartesi", "Salı", "Çarşamba", "Perşembe", "Cuma", "Cumartesi"];

// met.no sembol kodu -> Türkçe açıklama + simge
function durum(sym) {
  if (!sym) return ["Bilinmiyor", "❓"];
  const s = String(sym).replace(/_(day|night|polartwilight)$/, "");
  if (s === "clearsky") return ["Açık", "☀️"];
  if (s === "fair") return ["Az bulutlu", "🌤️"];
  if (s === "partlycloudy") return ["Parçalı bulutlu", "⛅"];
  if (s === "cloudy") return ["Çok bulutlu", "☁️"];
  if (s.indexOf("fog") >= 0) return ["Sisli", "🌫️"];
  if (s.indexOf("thunder") >= 0) return ["Gök gürültülü", "⛈️"];
  if (s.indexOf("snow") >= 0) return ["Kar", "❄️"];
  if (s.indexOf("sleet") >= 0) return ["Karla karışık", "🌨️"];
  if (s.indexOf("rainshowers") >= 0 || s.indexOf("showers") >= 0) return ["Sağanak", "🌦️"];
  if (s.indexOf("rain") >= 0 || s.indexOf("drizzle") >= 0) return ["Yağmur", "🌧️"];
  return ["Bulutlu", "☁️"];
}

// Veriyi çek (8 sn zaman aşımı)
function cek() {
  return new Promise((res, rej) => {
    if (process.env.TEST_DATA) return res(JSON.parse(process.env.TEST_DATA));
    const r = https.get(API, { headers: { "User-Agent": UA, "Accept": "application/json" } }, (resp) => {
      let d = ""; resp.on("data", (c) => d += c);
      resp.on("end", () => {
        if (resp.statusCode !== 200) return rej(new Error("Servis hatası HTTP " + resp.statusCode));
        let j; try { j = JSON.parse(d); } catch { return rej(new Error("Yanıt okunamadı")); }
        if (!j.properties || !j.properties.timeseries) return rej(new Error("Beklenen veri gelmedi"));
        res(j);
      });
    });
    r.on("error", rej);
    r.setTimeout(8000, () => r.destroy(new Error("Zaman aşımı (8 sn)")));
  });
}
let cache = null, cacheAt = 0;
async function veri() {
  if (cache && Date.now() - cacheAt < 15 * 60e3) return cache;
  try { const j = await cek(); cache = j; cacheAt = Date.now(); return j; }
  catch (e) { if (cache) return cache; throw e; }
}

// İstanbul yerel zaman "YYYY-MM-DD HH:MM:SS"
const istLocal = (iso) => new Date(iso).toLocaleString("sv-SE", { timeZone: "Europe/Istanbul" });

// Ham met.no verisini sade yapıya çevir
function cozumle(j) {
  const ts = j.properties.timeseries;
  const c0 = ts[0].data;
  const cd = c0.instant.details || {};
  const csym = (c0.next_1_hours && c0.next_1_hours.summary.symbol_code) ||
    (c0.next_6_hours && c0.next_6_hours.summary.symbol_code) || "";
  const current = { temp: cd.air_temperature, hum: cd.relative_humidity, wind: cd.wind_speed, sym: csym };

  // Saatlik (önümüzdeki 8 saat)
  const hourly = [];
  for (let i = 0; i < ts.length && hourly.length < 8; i++) {
    const t = ts[i];
    const sym = t.data.next_1_hours && t.data.next_1_hours.summary.symbol_code;
    if (!sym) continue;
    hourly.push({ saat: istLocal(t.time).slice(11, 16), temp: t.data.instant.details.air_temperature, sym });
  }

  // Günlük (İstanbul gününe göre grupla)
  const harita = {}, sira = [];
  for (const t of ts) {
    const L = istLocal(t.time), gun = L.slice(0, 10), saatN = parseInt(L.slice(11, 13), 10);
    const temp = t.data.instant.details.air_temperature;
    if (typeof temp !== "number") continue;
    if (!harita[gun]) { harita[gun] = { max: temp, min: temp, ogle: "", herhangi: "" }; sira.push(gun); }
    const g = harita[gun];
    if (temp > g.max) g.max = temp;
    if (temp < g.min) g.min = temp;
    const sym = (t.data.next_6_hours && t.data.next_6_hours.summary.symbol_code) ||
      (t.data.next_1_hours && t.data.next_1_hours.summary.symbol_code) || "";
    if (sym) { if (!g.herhangi) g.herhangi = sym; if (saatN >= 11 && saatN <= 13 && !g.ogle) g.ogle = sym; }
  }
  const daily = [];
  for (let i = 0; i < sira.length && i < 5; i++) {
    const gun = sira[i], g = harita[gun], d = new Date(gun + "T12:00:00");
    daily.push({ isim: i === 0 ? "Bugün" : GUN[d.getDay()], sym: g.ogle || g.herhangi, max: g.max, min: g.min });
  }
  return { current, hourly, daily };
}

const esc = (s) => String(s).replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" }[c]));

function sayfa(j) {
  const d = cozumle(j);
  const c = d.current;
  const saat = new Date().toLocaleTimeString("tr-TR", { hour: "2-digit", minute: "2-digit", timeZone: "Europe/Istanbul" });

  let kart;
  if (c && typeof c.temp === "number") {
    const [ad, sim] = durum(c.sym);
    const ruzgar = typeof c.wind === "number" ? Math.round(c.wind * 3.6) : "?";
    kart = `<div class="kart">
  <div class="sim">${sim}</div>
  <div class="derece">${Math.round(c.temp)}°</div>
  <div class="ad">${esc(ad)}</div>
  <div class="alt">Nem %${c.hum != null ? Math.round(c.hum) : "?"} &nbsp;•&nbsp; Rüzgar ${ruzgar} km/s</div>
</div>`;
  } else {
    kart = `<div class="kart"><div class="ad">Şu anki değer alınamadı</div><div class="alt">Tahmin aşağıda</div></div>`;
  }

  let saatlik = "";
  for (const h of d.hourly) {
    const [, hsim] = durum(h.sym);
    saatlik += `<tr><td class="g">${h.saat}</td><td class="s">${hsim}</td><td class="mx">${Math.round(h.temp)}°</td></tr>`;
  }

  let gunler = "";
  for (const g of d.daily) {
    const [gad, gsim] = durum(g.sym);
    gunler += `<tr><td class="g">${esc(g.isim)}</td><td class="s">${gsim}</td><td class="d">${esc(gad)}</td>` +
      `<td class="mx">${Math.round(g.max)}°</td><td class="mn">${Math.round(g.min)}°</td></tr>`;
  }

  return `<!DOCTYPE html><html lang="tr"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="refresh" content="1800">
<title>Hava Durumu</title>
<style>
*{box-sizing:border-box;margin:0;padding:0}
body{background:#0f2b46;color:#fff;font-family:Arial,sans-serif;padding:10px;text-align:center}
.sehir{font-size:20px;font-weight:bold;margin-bottom:2px}
.saat{font-size:13px;color:#9fc3e0;margin-bottom:10px}
.kart{background:#164a73;border-radius:14px;padding:16px 10px;margin-bottom:12px}
.sim{font-size:54px;line-height:1}
.derece{font-size:56px;font-weight:bold;margin:4px 0}
.ad{font-size:20px;margin-bottom:8px}
.alt{font-size:14px;color:#cfe4f5;line-height:1.7}
table{width:100%;border-collapse:collapse;background:#164a73;border-radius:14px;overflow:hidden;margin-bottom:4px}
td{padding:9px 4px;font-size:15px;border-top:1px solid #1d5986}
tr:first-child td{border-top:0}
.g{text-align:left;padding-left:12px;font-weight:bold}
.s{font-size:20px}
.d{color:#cfe4f5;font-size:13px}
.mx{color:#ffd37a;font-weight:bold;text-align:right}
.mn{color:#9fc3e0;text-align:right;padding-right:12px}
.bas{font-size:14px;color:#9fc3e0;text-align:left;margin:12px 2px 5px;font-weight:bold}
.not{font-size:11px;color:#7fa8c9;margin-top:10px}
</style></head><body>
<div class="sehir">${esc(SEHIR)}</div>
<div class="saat">Güncelleme: ${saat}</div>
${kart}
${saatlik ? `<div class="bas">Saatlik</div><table>${saatlik}</table>` : ""}
<div class="bas">5 Günlük</div>
<table>${gunler || '<tr><td>Tahmin alınamadı</td></tr>'}</table>
<div class="not">Veri: met.no (Yr). Sayfa 30 dakikada bir yenilenir.</div>
</body></html>`;
}

function hata(mesaj) {
  return `<!DOCTYPE html><html lang="tr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="refresh" content="60"><title>Hava Durumu</title>
<style>body{background:#0f2b46;color:#fff;font-family:Arial;padding:20px;text-align:center}.k{background:#164a73;border-radius:14px;padding:20px;margin-top:40px}</style></head>
<body><div class="k"><h2>Hava durumu alınamadı</h2><p style="color:#cfe4f5;margin-top:10px">${esc(mesaj)}</p><p style="color:#7fa8c9;margin-top:14px;font-size:13px">İnternet bağlantısını kontrol et. Sayfa birazdan kendini yeniler.</p></div></body></html>`;
}

const handler = async (req, res) => {
  if (req.url === "/favicon.ico") { res.writeHead(204); return res.end(); }
  try {
    const j = await veri();
    res.writeHead(200, { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-cache" });
    res.end(sayfa(j));
  } catch (e) {
    res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
    res.end(hata(e.message || "Bilinmeyen hata"));
  }
};
if (require.main === module) http.createServer(handler).listen(PORT, () => console.log(`Hava Durumu calisiyor: http://localhost:${PORT}`));
else module.exports = handler;
