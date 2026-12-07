// Hava Durumu — İstanbul (tuşlu telefon için basit web sayfası)
// Bütün işi bu sunucu yapar: veriyi internetten çeker, telefona hazır sayfa gönderir.
// Veri kaynağı: Open-Meteo (ücretsiz, anahtar gerekmez).
const http = require("http"), https = require("https");

const PORT = process.env.PORT || 3000;
const SEHIR = "İstanbul", LAT = 41.0082, LON = 28.9784;
const API = `https://api.open-meteo.com/v1/forecast?latitude=${LAT}&longitude=${LON}` +
  `&current=temperature_2m,apparent_temperature,weather_code,wind_speed_10m,relative_humidity_2m` +
  `&hourly=temperature_2m,weather_code` +
  `&daily=weather_code,temperature_2m_max,temperature_2m_min&timezone=Europe%2FIstanbul&forecast_days=5`;

// WMO hava kodu -> Türkçe açıklama + simge
function durum(c) {
  const T = {
    0: ["Açık", "☀️"], 1: ["Az bulutlu", "🌤️"], 2: ["Parçalı bulutlu", "⛅"], 3: ["Çok bulutlu", "☁️"],
    45: ["Sisli", "🌫️"], 48: ["Sisli (kırağılı)", "🌫️"],
    51: ["Hafif çiseleme", "🌦️"], 53: ["Çiseleme", "🌦️"], 55: ["Yoğun çiseleme", "🌦️"],
    56: ["Donan çiseleme", "🌧️"], 57: ["Donan çiseleme", "🌧️"],
    61: ["Hafif yağmur", "🌦️"], 63: ["Yağmurlu", "🌧️"], 65: ["Kuvvetli yağmur", "🌧️"],
    66: ["Donan yağmur", "🌧️"], 67: ["Donan yağmur", "🌧️"],
    71: ["Hafif kar", "🌨️"], 73: ["Kar yağışlı", "❄️"], 75: ["Yoğun kar", "❄️"], 77: ["Kar taneleri", "❄️"],
    80: ["Hafif sağanak", "🌦️"], 81: ["Sağanak yağmur", "🌧️"], 82: ["Kuvvetli sağanak", "🌧️"],
    85: ["Kar sağanağı", "🌨️"], 86: ["Yoğun kar sağanağı", "❄️"],
    95: ["Gök gürültülü fırtına", "⛈️"], 96: ["Dolulu fırtına", "⛈️"], 99: ["Şiddetli dolulu fırtına", "⛈️"],
  };
  return T[c] || ["Bilinmiyor", "❓"];
}
const GUN = ["Pazar", "Pazartesi", "Salı", "Çarşamba", "Perşembe", "Cuma", "Cumartesi"];

// Veriyi çek — hatalı/eksik yanıtı yakala, 8 sn zaman aşımı koy
function cek() {
  return new Promise((res, rej) => {
    if (process.env.TEST_DATA) return res(JSON.parse(process.env.TEST_DATA)); // sadece deneme için
    const r = https.get(API, { headers: { "User-Agent": "Mozilla/5.0 hava-durumu", "Accept": "application/json" } }, (resp) => {
      let d = ""; resp.on("data", (c) => d += c);
      resp.on("end", () => {
        let j;
        try { j = JSON.parse(d); } catch { return rej(new Error("Yanıt okunamadı (HTTP " + resp.statusCode + ")")); }
        if (resp.statusCode !== 200 || j.error) return rej(new Error(j.reason || ("Servis hatası HTTP " + resp.statusCode)));
        res(j);
      });
    });
    r.on("error", rej);
    r.setTimeout(8000, () => r.destroy(new Error("Zaman aşımı (8 sn)")));
  });
}
// 15 dakika önbellek; yeni çekiş başarısız olursa son iyi veriyi kullan
let cache = null, cacheAt = 0;
async function veri() {
  if (cache && Date.now() - cacheAt < 15 * 60e3) return cache;
  try { const j = await cek(); cache = j; cacheAt = Date.now(); return j; }
  catch (e) { if (cache) return cache; throw e; }
}

const esc = (s) => String(s).replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" }[c]));

function sayfa(d) {
  const c = d.current, dj = d.daily || { time: [] };
  const saat = new Date().toLocaleTimeString("tr-TR", { hour: "2-digit", minute: "2-digit", timeZone: "Europe/Istanbul" });

  // Büyük "şu an" kartı (veri varsa)
  let kart;
  if (c && typeof c.temperature_2m === "number") {
    const [ad, sim] = durum(c.weather_code);
    kart = `<div class="kart">
  <div class="sim">${sim}</div>
  <div class="derece">${Math.round(c.temperature_2m)}°</div>
  <div class="ad">${esc(ad)}</div>
  <div class="alt">Hissedilen ${Math.round(c.apparent_temperature)}° &nbsp;•&nbsp; Nem %${c.relative_humidity_2m}<br>Rüzgar ${Math.round(c.wind_speed_10m)} km/s</div>
</div>`;
  } else {
    kart = `<div class="kart"><div class="ad">Şu anki değer alınamadı</div><div class="alt">Günlük tahmin aşağıda</div></div>`;
  }

  // Saatlik (önümüzdeki 8 saat)
  let saatlik = "";
  if (d.hourly && d.hourly.time) {
    const ht = d.hourly.time, htemp = d.hourly.temperature_2m, hcode = d.hourly.weather_code;
    const simdi = new Date().toLocaleString("sv-SE", { timeZone: "Europe/Istanbul" }).slice(0, 13).replace(" ", "T");
    let bas = 0;
    for (let i = 0; i < ht.length; i++) { if (ht[i].slice(0, 13) >= simdi) { bas = i; break; } }
    for (let i = bas; i < Math.min(bas + 8, ht.length); i++) {
      const [, hsim] = durum(hcode[i]);
      saatlik += `<tr><td class="g">${ht[i].slice(11, 16)}</td><td class="s">${hsim}</td><td class="mx">${Math.round(htemp[i])}°</td></tr>`;
    }
  }

  // 5 günlük tablo
  let gunler = "";
  const n = (dj.time || []).length;
  for (let i = 0; i < n; i++) {
    const g = new Date(dj.time[i] + "T12:00:00");
    const [gad, gsim] = durum(dj.weather_code[i]);
    const isim = i === 0 ? "Bugün" : GUN[g.getDay()];
    gunler += `<tr><td class="g">${isim}</td><td class="s">${gsim}</td><td class="d">${esc(gad)}</td>` +
      `<td class="mx">${Math.round(dj.temperature_2m_max[i])}°</td><td class="mn">${Math.round(dj.temperature_2m_min[i])}°</td></tr>`;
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
table{width:100%;border-collapse:collapse;background:#164a73;border-radius:14px;overflow:hidden}
td{padding:9px 4px;font-size:15px;border-top:1px solid #1d5986}
tr:first-child td{border-top:0}
.g{text-align:left;padding-left:12px;font-weight:bold}
.s{font-size:20px}
.d{color:#cfe4f5;font-size:13px}
.mx{color:#ffd37a;font-weight:bold;text-align:right}
.mn{color:#9fc3e0;text-align:right;padding-right:12px}
.not{font-size:11px;color:#7fa8c9;margin-top:10px}
.bas{font-size:14px;color:#9fc3e0;text-align:left;margin:12px 2px 5px;font-weight:bold}
</style></head><body>
<div class="sehir">${esc(SEHIR)}</div>
<div class="saat">Güncelleme: ${saat}</div>
${kart}
${saatlik ? `<div class="bas">Saatlik</div><table>${saatlik}</table>` : ""}
<div class="bas">5 Günlük</div>
<table>${gunler || '<tr><td>Tahmin alınamadı</td></tr>'}</table>
<div class="not">Sayfa 30 dakikada bir kendini yeniler.</div>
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
    const d = await veri();
    res.writeHead(200, { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-cache" });
    res.end(sayfa(d));
  } catch (e) {
    res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
    res.end(hata(e.message || "Bilinmeyen hata"));
  }
};
if (require.main === module) http.createServer(handler).listen(PORT, () => console.log(`Hava Durumu calisiyor: http://localhost:${PORT}`));
else module.exports = handler;
