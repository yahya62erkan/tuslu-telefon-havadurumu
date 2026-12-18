// Yol Tarifi (Navigasyon) — tüm İstanbul. Tuşlu telefon için JavaScript'siz.
// Telefon SADECE hafif HTML + küçük PNG kroki yükler. Ağır hesabı sunucu yapar.
//  - Rota: OSRM (ücretsiz, canlı trafik YOK) — alternatif yollar dahil.
//  - Trafik dahil süre istersen: ortam değişkeni MAPBOX_TOKEN ayarla (ücretsiz),
//    araba modunda otomatik "driving-traffic" kullanılır. Yoksa OSRM'e düşer.
//  - Adresler: Nominatim (kademeli: sokak -> mahalle -> ilçe). Ulaşılamazsa yedek koordinat.
const http = require("http");
const https = require("https");
const url = require("url");
const png = require("../oyunlar/png.js");

// ---- Ayarlar ----
const UA = "hvd-telefon-navigasyon/1.0 (kisisel kullanim)";
const IST_VIEW = "28.40,41.40,29.60,40.75"; // İstanbul sınır kutusu (lon,lat,lon,lat)
const MAPBOX_TOKEN = process.env.MAPBOX_TOKEN || ""; // varsa trafik dahil
const OSRM = {
  araba: "https://routing.openstreetmap.de/routed-car",
  yurume: "https://routing.openstreetmap.de/routed-foot",
};

// ---- Kayıtlı yerler (hızlı seçenek) ----
const KAYITLI = {
  ev: {
    ad: "Ev", adres: "Şener Çıkmazı No:7, Görele, Beykoz",
    sorgular: ["Şener Çıkmazı, Görele, Beykoz, İstanbul", "Görele Mahallesi, Beykoz, İstanbul", "Görele, Beykoz, İstanbul", "Beykoz, İstanbul"],
    koordYedek: [41.1020, 29.0850], // adres servisi hiç cevap vermezse (yaklaşık Görele)
  },
  okul: { ad: "Okul", adres: "Marmara Anadolu İmam Hatip Lisesi", koord: [41.0147061, 29.0734372] },
};

const esc = (s) => String(s == null ? "" : s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const enc = encodeURIComponent;

// ---- Ağ: JSON indir (zaman aşımlı) ----
function getJSON(u, timeoutMs) {
  return new Promise((resolve, reject) => {
    const req = https.get(u, { headers: { "User-Agent": UA, "Accept": "application/json" } }, (res) => {
      if (res.statusCode < 200 || res.statusCode >= 300) { res.resume(); return reject(new Error("HTTP " + res.statusCode)); }
      let d = ""; res.setEncoding("utf8");
      res.on("data", (c) => { d += c; if (d.length > 3e6) req.destroy(new Error("çok büyük")); });
      res.on("end", () => { try { resolve(JSON.parse(d)); } catch (e) { reject(new Error("bozuk cevap")); } });
    });
    req.on("error", reject);
    req.setTimeout(timeoutMs || 10000, () => req.destroy(new Error("zaman aşımı")));
  });
}

// ---- Geocode ----
async function coz(metin) {
  const t = String(metin || "").trim();
  if (!t) throw new Error("boş");
  // Doğrudan koordinat (GPS'ten gelir): "41.02,29.07"
  const kk = t.match(/^(-?\d{1,2}\.\d+)\s*,\s*(-?\d{1,3}\.\d+)$/);
  if (kk) return { lat: parseFloat(kk[1]), lon: parseFloat(kk[2]), ad: "Konumum" };
  const anahtar = t.toLowerCase();
  for (const k of Object.keys(KAYITLI)) {
    const y = KAYITLI[k];
    if (anahtar === k || anahtar === y.ad.toLowerCase()) {
      if (y.koord) return { lat: y.koord[0], lon: y.koord[1], ad: y.ad };
      try { const r = await cozAday(y.sorgular || [y.sorgu || y.ad]); r.ad = y.ad; return r; }
      catch (e) { if (y.koordYedek) return { lat: y.koordYedek[0], lon: y.koordYedek[1], ad: y.ad + " (yaklaşık)" }; throw e; }
    }
  }
  return cozAday(adaylarUret(t));
}
function adaylarUret(metin) {
  let t = metin.trim();
  if (!/istanbul/i.test(t) && t.indexOf("İstanbul") < 0) t += ", İstanbul";
  const list = [t];
  const sade = t.replace(/\bno\s*[:.]?\s*\d+\w*/ig, "").replace(/\b\d{4,5}\b/g, "")
    .replace(/\s*,\s*,+/g, ",").replace(/,\s*,/g, ",").replace(/\s{2,}/g, " ").replace(/^[\s,]+|[\s,]+$/g, "").trim();
  if (sade && sade.toLowerCase() !== t.toLowerCase()) list.push(sade);
  return list;
}
async function cozAday(adaylar) {
  for (const q of adaylar) { try { return await nominatim(q); } catch (e) { /* sonraki */ } }
  throw new Error("Adres bulunamadı: " + (adaylar[0] || ""));
}
async function nominatim(q) {
  const u = `https://nominatim.openstreetmap.org/search?q=${enc(q)}&format=json&limit=1&countrycodes=tr&viewbox=${IST_VIEW}&bounded=1`;
  const arr = await getJSON(u, 9000);
  if (!arr || !arr.length) throw new Error("boş: " + q);
  return { lat: parseFloat(arr[0].lat), lon: parseFloat(arr[0].lon), ad: (arr[0].display_name || q).split(",").slice(0, 2).join(",") };
}

// ---- Adım -> Türkçe (OSRM için) ----
const YON = { left: "sola", right: "sağa", "slight left": "hafif sola", "slight right": "hafif sağa", "sharp left": "keskin sola", "sharp right": "keskin sağa", straight: "düz", uturn: "U dönüşü yap" };
function adimTR(st) {
  const m = st.maneuver || {}, tip = m.type || "", yon = YON[m.modifier] || "", ad = st.name || "";
  const nerede = ad ? ` (${ad})` : "";
  if (tip === "depart") return ad ? ad + " üzerinde ilerle" : "Yola çık";
  if (tip === "arrive") return "Vardın" + (ad ? " – " + ad : "");
  if (tip === "roundabout" || tip === "rotary" || tip === "roundabout turn") return "Göbekte " + (m.exit ? m.exit + ". çıkıştan çık" : "çık") + nerede;
  if (tip === "end of road") return "Yol sonunda " + (yon || "devam et") + (yon ? " dön" : "") + nerede;
  if (tip === "new name" || tip === "continue") return (yon && yon !== "düz" ? yon + " devam et" : "Düz devam et") + nerede;
  if (tip === "merge") return (yon ? yon + " " : "") + "yola katıl" + nerede;
  if (tip === "fork") return (yon ? yon + " " : "") + "koldan devam et" + nerede;
  if (tip === "on ramp") return "Bağlantı yoluna gir" + nerede;
  if (tip === "off ramp") return "Çıkışa gir" + nerede;
  if (tip === "turn") return (yon ? yon + " dön" : "Dön") + nerede;
  return (yon ? yon + " " : "") + "devam et" + nerede;
}
function mesafeTR(m) { return m >= 1000 ? (m / 1000).toFixed(1).replace(".", ",") + " km" : Math.round(m) + " m"; }
function sureTR(s) { const d = Math.round(s / 60); if (d < 60) return d + " dk"; return Math.floor(d / 60) + " sa " + (d % 60) + " dk"; }

// ---- Rota hesapla (trafik varsa Mapbox, yoksa OSRM) ----
async function rotaHesapla(a, b, mod) {
  if (MAPBOX_TOKEN && mod === "araba") {
    try { return await rotaMapbox(a, b); } catch (e) { /* OSRM'e düş */ }
  }
  return rotaOSRM(a, b, mod);
}
async function rotaOSRM(a, b, mod) {
  const taban = OSRM[mod] || OSRM.araba;
  const u = `${taban}/route/v1/driving/${a.lon},${a.lat};${b.lon},${b.lat}?overview=full&geometries=geojson&steps=true&alternatives=3`;
  const j = await getJSON(u, 12000);
  if (!j || j.code !== "Ok" || !j.routes || !j.routes.length) throw new Error("Rota bulunamadı");
  const routes = j.routes.slice(0, 3).map((r) => {
    const adimlar = [];
    for (const leg of r.legs || []) for (const st of leg.steps || []) adimlar.push({ metin: adimTR(st), mesafe: st.distance || 0 });
    return { mesafe: r.distance, sure: r.duration, geo: (r.geometry && r.geometry.coordinates) || [], adimlar };
  });
  return { trafik: false, routes };
}
async function rotaMapbox(a, b) {
  const u = `https://api.mapbox.com/directions/v5/mapbox/driving-traffic/${a.lon},${a.lat};${b.lon},${b.lat}?alternatives=true&overview=full&geometries=geojson&steps=true&language=tr&access_token=${enc(MAPBOX_TOKEN)}`;
  const j = await getJSON(u, 12000);
  if (!j || j.code !== "Ok" || !j.routes || !j.routes.length) throw new Error("Rota bulunamadı (mb)");
  const routes = j.routes.slice(0, 3).map((r) => {
    const adimlar = [];
    for (const leg of r.legs || []) for (const st of leg.steps || []) adimlar.push({ metin: (st.maneuver && st.maneuver.instruction) || "Devam et", mesafe: st.distance || 0 });
    return { mesafe: r.distance, sure: r.duration, geo: (r.geometry && r.geometry.coordinates) || [], adimlar };
  });
  return { trafik: true, routes };
}

// ---- Kroki PNG ----
const CACHE = new Map(); // rawKey -> {a,b,trafik,routes,ts}
function cacheKoy(k, v) { CACHE.set(k, v); if (CACHE.size > 60) CACHE.delete(CACHE.keys().next().value); }
function krokiCiz(geo) {
  const W = 300, H = 300, pad = 18;
  const im = png.raw(W, H);
  png.fill(im, 0, 0, W, H, [230, 236, 240]);
  if (!geo || geo.length < 2) return png.toPng(im);
  let minx = 1e9, miny = 1e9, maxx = -1e9, maxy = -1e9;
  for (const p of geo) { if (p[0] < minx) minx = p[0]; if (p[0] > maxx) maxx = p[0]; if (p[1] < miny) miny = p[1]; if (p[1] > maxy) maxy = p[1]; }
  const dx = maxx - minx || 1e-6, dy = maxy - miny || 1e-6;
  const sc = Math.min((W - 2 * pad) / dx, (H - 2 * pad) / dy);
  const ox = (W - dx * sc) / 2, oy = (H - dy * sc) / 2;
  const PX = (p) => [ox + (p[0] - minx) * sc, oy + (maxy - p[1]) * sc];
  let prev = PX(geo[0]);
  for (let i = 1; i < geo.length; i++) { const cur = PX(geo[i]); cizgi(im, prev[0], prev[1], cur[0], cur[1], [30, 110, 190], 3); prev = cur; }
  const s = PX(geo[0]), e = PX(geo[geo.length - 1]);
  png.daire(im, s[0], s[1], 6, [20, 150, 70]);
  png.daire(im, e[0], e[1], 6, [200, 40, 50]);
  return png.toPng(im);
}
function cizgi(im, x0, y0, x1, y1, c, w) {
  const d = Math.max(1, Math.round(Math.hypot(x1 - x0, y1 - y0)));
  for (let i = 0; i <= d; i++) { const t = i / d; png.fill(im, x0 + (x1 - x0) * t - (w >> 1), y0 + (y1 - y0) * t - (w >> 1), w, w, c); }
}

// ---- Detaylı harita resmi (dışarıdan çekilip telefona hafif verilir) ----
function getBuffer(u, timeoutMs) {
  return new Promise((resolve, reject) => {
    const req = https.get(u, { headers: { "User-Agent": UA } }, (res) => {
      if (res.statusCode < 200 || res.statusCode >= 300) { res.resume(); return reject(new Error("HTTP " + res.statusCode)); }
      const ch = []; res.on("data", (c) => { ch.push(c); if (ch.length > 4000) req.destroy(new Error("büyük")); });
      res.on("end", () => resolve(Buffer.concat(ch)));
    });
    req.on("error", reject);
    req.setTimeout(timeoutMs || 9000, () => req.destroy(new Error("zaman aşımı")));
  });
}
// Geometriyi seyrelt (URL kısalsın)
function seyrek(geo, max) {
  if (!geo || geo.length <= max) return geo || [];
  const out = [geo[0]], step = (geo.length - 1) / (max - 1);
  for (let i = 1; i < max - 1; i++) out.push(geo[Math.round(i * step)]);
  out.push(geo[geo.length - 1]); return out;
}
// Detaylı harita: 1) Mapbox (token varsa, TRAFİK renkli) 2) OSM staticmap (anahtarsız) 3) kendi krokimiz
async function haritaResmi(geo) {
  const g = seyrek(geo, 60);
  if (!g || g.length < 2) return krokiCiz(geo);
  if (MAPBOX_TOKEN) {
    const gj = enc(JSON.stringify({ type: "Feature", properties: { stroke: "#1b6fd0", "stroke-width": 5 }, geometry: { type: "LineString", coordinates: g } }));
    for (const st of ["traffic-day-v2", "streets-v12"]) {
      try { return await getBuffer(`https://api.mapbox.com/styles/v1/mapbox/${st}/static/geojson(${gj})/auto/320x320?padding=30&access_token=${enc(MAPBOX_TOKEN)}`, 10000); } catch (e) { /* sonraki */ }
    }
  }
  try {
    const path = "color:blue|weight:5|" + g.map((p) => p[1].toFixed(5) + "," + p[0].toFixed(5)).join("|");
    return await getBuffer(`https://staticmap.openstreetmap.de/staticmap.php?size=320x320&path=${enc(path)}`, 10000);
  } catch (e) { /* düş */ }
  return krokiCiz(geo);
}

// ---- Yedek harita linkleri ----
function yandexLink(a, b, rtt) { return `https://yandex.com.tr/harita/?mode=routes&rtext=${a.lat}%2C${a.lon}~${b.lat}%2C${b.lon}&rtt=${rtt}`; }
function googleLink(a, b, mode) { return `https://www.google.com/maps/dir/?api=1&origin=${a.lat},${a.lon}&destination=${b.lat},${b.lon}&travelmode=${mode}`; }

// ---------- Sayfalar ----------
function sayfaBas(baslik) {
  return `<!DOCTYPE html><html lang="tr"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(baslik)}</title>
<style>
*{box-sizing:border-box;margin:0;padding:0}
body{background:#10202a;color:#fff;font-family:Arial,sans-serif;padding:10px}
.baslik{font-size:20px;font-weight:bold;margin-bottom:8px;text-align:center}
.alt{font-size:12px;color:#9fc3e0;margin-bottom:10px;text-align:center}
label{font-size:13px;color:#9fc3e0;display:block;margin:8px 0 3px}
input[type=text]{width:100%;padding:11px;font-size:16px;border:0;border-radius:9px}
.mod{margin:10px 0}.mod label{display:inline;margin-right:10px;font-size:15px;color:#fff}
button{width:100%;padding:14px;font-size:17px;font-weight:bold;border:0;border-radius:10px;background:#1d6fb0;color:#fff;margin-top:10px}
.hizli{margin:14px 0 4px}
.hbas{font-size:13px;color:#9fc3e0;border-top:1px solid #244763;padding-top:10px;margin-bottom:8px;font-weight:bold}
.hizli a{display:block;background:#1b3447;color:#fff;text-decoration:none;border-radius:9px;padding:12px;margin-bottom:8px;font-size:16px;font-weight:bold;text-align:center}
.kart{background:#17303f;border-radius:12px;padding:12px;margin-bottom:10px}
.ozet{font-size:16px;font-weight:bold;text-align:center;margin-bottom:4px}.ozet .y{color:#ffd37a}
.trafik{text-align:center;font-size:13px;margin-bottom:6px}
.trafik.var{color:#7ee0a0}.trafik.yok{color:#f0b96b}
.yollar a,.yollar .sec{display:block;text-decoration:none;color:#fff;border-radius:9px;padding:10px;margin-bottom:7px;font-size:15px}
.yollar a{background:#1b3447}
.yollar .sec{background:#1d6fb0;font-weight:bold}
.yollar .hiz{color:#ffd37a;font-size:12px}
table{width:100%;border-collapse:collapse}
td{padding:9px 6px;border-top:1px solid #244763;font-size:15px;vertical-align:top}
tr:first-child td{border-top:0}
.no{color:#9fc3e0;width:26px;font-weight:bold}.ms{color:#9fc3e0;text-align:right;white-space:nowrap;font-size:13px}
.kroki{display:block;margin:0 auto 10px;border-radius:10px;max-width:100%}
.hata{background:#5a1b22;border-radius:10px;padding:12px;font-size:15px;line-height:1.5}
.yedek a{display:block;background:#2a4a52;color:#fff;text-decoration:none;border-radius:9px;padding:11px;margin-top:8px;text-align:center;font-weight:bold}
.not{font-size:11px;color:#7fa8c9;margin-top:12px;line-height:1.5}
.geri{display:inline-block;color:#9fc3e0;margin-top:12px;font-size:14px}
</style></head><body>`;
}
function anaSayfa(nd, ny, mod) {
  let hizli = "";
  for (const [a, b, et] of [["ev", "okul", "🏠→🏫 Evden Okula"], ["okul", "ev", "🏫→🏠 Okuldan Eve"]])
    hizli += `<a href="/git?nereden=${a}&nereye=${b}&mod=araba">${et}</a>`;
  const sec = (v) => (mod === v ? " checked" : "");
  return sayfaBas("Yol Tarifi") + `
<div class="baslik">Yol Tarifi</div>
<div class="alt">İstanbul içinde nereden nereye? Alternatif yollar + süre.</div>
<form method="GET" action="/git">
  <label>Nereden (boş = Ev)</label>
  <input type="text" name="nereden" value="${esc(nd)}" placeholder="Boş bırak = Ev'den">
  <label>Nereye</label>
  <input type="text" id="ny" name="nereye" value="${esc(ny)}" placeholder="Örn: Okul, Üsküdar, Sultanahmet">
  <div class="mod">
    <label><input type="radio" name="mod" value="araba"${sec("araba") || (!mod ? " checked" : "")}> 🚗 Araba</label>
    <label><input type="radio" name="mod" value="yurume"${sec("yurume")}> 🚶 Yürüme</label>
  </div>
  <button>Tarifi Getir</button>
</form>
<button type="button" onclick="gps()" style="background:#2a7a4a;margin-top:8px">📍 Konumumdan (dene)</button>
<div id="gdurum" class="not"></div>
<script>
function gps(){var s=document.getElementById('gdurum');
if(!navigator.geolocation){if(s)s.textContent='Bu telefon konumu desteklemiyor.';return;}
if(s)s.textContent='Konum alınıyor...';
navigator.geolocation.getCurrentPosition(function(p){
var c=p.coords.latitude.toFixed(6)+','+p.coords.longitude.toFixed(6);
var el=document.getElementById('ny');var ny=(el&&el.value.trim())?el.value.trim():'okul';
window.location.href='git?nereden='+encodeURIComponent(c)+'&nereye='+encodeURIComponent(ny)+'&mod=araba';
},function(){if(s)s.textContent='Konum alınamadı (izin yok ya da telefon desteklemiyor).';});}
</script>
<div class="hizli"><div class="hbas">Hızlı seçenekler</div>${hizli}</div>
<div class="not">İpucu: "Nereden"i boş bırakırsan Ev kabul edilir. 📍 butonu sadece telefon konum+JS destekliyorsa çalışır. ${MAPBOX_TOKEN ? "Araba süresi trafik dahildir." : "Trafik renkleri için Mapbox token'ı gerekir."}</div>
</body></html>`;
}
function hataSayfa(mesaj, a, b, mod) {
  let yedek = "";
  if (a && b) yedek = `<div class="yedek">
      <a href="${googleLink(a, b, mod === "yurume" ? "walking" : "driving")}">Google Haritada aç</a>
      <a href="${yandexLink(a, b, mod === "yurume" ? "pd" : "auto")}">Yandex (canlı trafik)</a>
    </div>`;
  return sayfaBas("Tarif") + `
<div class="baslik">Yol Tarifi</div>
<div class="hata">${esc(mesaj)}</div>${yedek}
<a class="geri" href="/">&larr; Başa dön</a>
</body></html>`;
}
function sonucSayfa(a, b, mod, data, sel, rawKey, nd, ny) {
  const routes = data.routes;
  let enHizli = 0; for (let i = 1; i < routes.length; i++) if (routes[i].sure < routes[enHizli].sure) enHizli = i;
  // Yollar listesi
  let yollar = "";
  if (routes.length > 1) {
    for (let i = 0; i < routes.length; i++) {
      const r = routes[i];
      const et = `Yol ${i + 1}${i === enHizli ? ' <span class="hiz">★ en hızlı</span>' : ""} — ${mesafeTR(r.mesafe)} · ${sureTR(r.sure)}`;
      if (i === sel) yollar += `<div class="sec">${et}</div>`;
      else yollar += `<a href="/git?nereden=${enc(nd)}&nereye=${enc(ny)}&mod=${mod}&r=${i}">${et}</a>`;
    }
    yollar = `<div class="kart yollar">${yollar}</div>`;
  }
  const R = routes[sel];
  let satir = "", no = 0;
  for (const st of R.adimlar) { no++; satir += `<tr><td class="no">${no}</td><td>${esc(st.metin)}</td><td class="ms">${st.mesafe ? mesafeTR(st.mesafe) : ""}</td></tr>`; }
  const modAd = mod === "yurume" ? "🚶 Yürüme" : "🚗 Araba";
  const trafikSatiri = mod === "yurume" ? "" : (data.trafik
    ? `<div class="trafik var">🚦 Trafik dahil süre</div>`
    : `<div class="trafik yok">Tahmini süre — trafik hariç</div>`);
  const kroki = `<img class="kroki" src="/kroki?k=${enc(rawKey)}&r=${sel}" width="300" height="300" alt="kroki">`;
  return sayfaBas("Tarif") + `
<div class="baslik">${esc(a.ad)} → ${esc(b.ad)}</div>
<div class="kart">
  ${kroki}
  <div class="ozet">${modAd} · <span class="y">${mesafeTR(R.mesafe)}</span> · ${sureTR(R.sure)}</div>
  ${trafikSatiri}
</div>
${yollar}
<div class="kart"><table>${satir || '<tr><td>Adım yok</td></tr>'}</table></div>
<div class="yedek"><a href="${yandexLink(a, b, mod === "yurume" ? "pd" : "auto")}">Yandex'te canlı trafik / toplu taşıma</a></div>
<a class="geri" href="/">&larr; Yeni tarif</a>
</body></html>`;
}

// ---------- Handler ----------
const handler = async (req, res) => {
  const pu = url.parse(req.url, true), yol = pu.pathname, q = pu.query || {};
  const html = (s, code = 200) => { res.writeHead(code, { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-cache" }); res.end(s); };
  if (yol === "/favicon.ico") { res.writeHead(204); return res.end(); }

  if (yol === "/kroki") {
    const d = CACHE.get(String(q.k || "")); const r = parseInt(q.r || "0", 10) || 0;
    const geo = d && d.routes && d.routes[r] ? d.routes[r].geo : null;
    let buf;
    try { buf = geo && geo.length > 1 ? await haritaResmi(geo) : krokiCiz(null); }
    catch (e) { buf = krokiCiz(geo); }
    res.writeHead(200, { "Content-Type": "image/png", "Cache-Control": "max-age=600" });
    return res.end(buf);
  }

  if (yol === "/git") {
    let nd = (q.nereden || "").toString(), ny = (q.nereye || "").toString();
    const mod = q.mod === "yurume" ? "yurume" : "araba";
    const sel = Math.max(0, parseInt(q.r || "0", 10) || 0);
    // Telefon GPS veremez: başlangıç boşsa "Ev" kabul et
    if (!nd.trim() && ny.trim()) nd = "Ev";
    if (!nd.trim() || !ny.trim()) return html(anaSayfa(nd, ny, mod));
    const rawKey = `${nd.toLowerCase().trim()}|${ny.toLowerCase().trim()}|${mod}`;
    let data = CACHE.get(rawKey);
    if (!data) {
      let a, b;
      try { a = await coz(nd); b = await coz(ny); }
      catch (e) { return html(hataSayfa("Adres bulunamadı: " + (e.message || e) + ". Daha açık yaz (ilçe ekle).", null, null, mod)); }
      try {
        const R = await rotaHesapla(a, b, mod);
        data = { a, b, trafik: R.trafik, routes: R.routes, ts: Date.now() };
        cacheKoy(rawKey, data);
      } catch (e) { return html(hataSayfa("Rota şu an alınamadı (" + (e.message || e) + "). Servis yoğun olabilir; yedek haritayı dene:", a, b, mod)); }
    }
    const selIdx = Math.min(sel, data.routes.length - 1);
    return html(sonucSayfa(data.a, data.b, mod, data, selIdx, rawKey, nd, ny));
  }

  return html(anaSayfa("", "", "araba"));
};

if (require.main === module) {
  const PORT = process.env.PORT || 3006;
  http.createServer(handler).listen(PORT, () => console.log(`Navigasyon: http://localhost:${PORT}  (trafik: ${MAPBOX_TOKEN ? "açık" : "kapalı"})`));
} else module.exports = handler;
