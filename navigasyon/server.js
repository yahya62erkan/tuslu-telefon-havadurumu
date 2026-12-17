// Yol Tarifi (Navigasyon) — tuşlu telefon için JavaScript'siz, zaman aşımı olmayan sayfa.
// Sunucu HİÇBİR harita servisine bağlanmaz: sadece hazır harita linkleri üretir.
// Telefonun tarayıcısı linki açabilirse Google/Yandex haritada tarif gösterir.
// Ev ve Okul adreslerini değiştirmek istersen aşağıdaki YERLER'i düzenle.
const http = require("http");

// ---- Kayıtlı yerler (buradan düzenleyebilirsin) ----
const YERLER = {
  ev: {
    ad: "Ev",
    adres: "Şenerler Çıkmazı, Görele Mah., Beykoz, İstanbul",
    sorgu: "Şenerler Çıkmazı, Görele Mahallesi, Beykoz, İstanbul",
  },
  okul: {
    ad: "Okul",
    adres: "Marmara Anadolu İmam Hatip Lisesi, İstanbul",
    sorgu: "Marmara Anadolu İmam Hatip Lisesi, İstanbul",
  },
};

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const enc = (s) => encodeURIComponent(s);

// ---- Harita linkleri ----
// Google: travelmode = driving | walking | transit
function google(o, d, mode) {
  return `https://www.google.com/maps/dir/?api=1&origin=${enc(o)}&destination=${enc(d)}&travelmode=${mode}`;
}
// Yandex: rtt = auto (araba) | pd (yaya) | mt (toplu taşıma)
function yandex(o, d, rtt) {
  return `https://yandex.com.tr/harita/?mode=routes&rtext=${enc(o)}~${enc(d)}&rtt=${rtt}`;
}
// Tek yer için harita (sadece konumu göster)
function googleYer(q) {
  return `https://www.google.com/maps/search/?api=1&query=${enc(q)}`;
}

// Bir yön için tüm linkler (araba/yürüme/toplu taşıma, Google + Yandex)
function yonKart(baslik, o, d) {
  const sat = (etiket, gl, yl) =>
    `<tr><td class="md">${etiket}</td>` +
    `<td class="lk"><a href="${gl}">Google</a></td>` +
    `<td class="lk"><a href="${yl}">Yandex</a></td></tr>`;
  return `<div class="kart">
    <div class="kb">${esc(baslik)}</div>
    <table>
      ${sat("🚗 Araba", google(o, d, "driving"), yandex(o, d, "auto"))}
      ${sat("🚶 Yürüme", google(o, d, "walking"), yandex(o, d, "pd"))}
      ${sat("🚌 Toplu taşıma", google(o, d, "transit"), yandex(o, d, "mt"))}
    </table>
  </div>`;
}

function sayfa() {
  const ev = YERLER.ev, okul = YERLER.okul;
  return `<!DOCTYPE html><html lang="tr"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Yol Tarifi</title>
<style>
*{box-sizing:border-box;margin:0;padding:0}
body{background:#1a1222;color:#fff;font-family:Arial,sans-serif;padding:10px;text-align:center}
.baslik{font-size:20px;font-weight:bold;margin-bottom:4px}
.alt{font-size:12px;color:#c6a9df;margin-bottom:12px}
.yer{background:#2a1c38;border-radius:12px;padding:10px;margin-bottom:8px;text-align:left}
.yad{font-size:13px;color:#c6a9df}
.yadr{font-size:15px;font-weight:bold;margin-top:2px;line-height:1.3}
.yer a{color:#d7b6ff;font-size:12px}
.kart{background:#241630;border-radius:12px;padding:10px;margin:12px 0}
.kb{font-size:17px;font-weight:bold;margin-bottom:6px;color:#e9d6ff}
table{width:100%;border-collapse:collapse}
td{padding:9px 6px;border-top:1px solid #3a2850;font-size:15px;vertical-align:middle}
tr:first-child td{border-top:0}
.md{text-align:left}
.lk{text-align:center;width:33%}
.lk a{display:block;background:#4a2d66;color:#fff;text-decoration:none;
border-radius:8px;padding:9px 4px;font-size:15px;font-weight:bold}
.not{font-size:11px;color:#9c82b8;margin-top:12px;line-height:1.5;text-align:left}
</style></head><body>
<div class="baslik">Yol Tarifi</div>
<div class="alt">Bir linke bas; telefon Google ya da Yandex haritada tarifi açar.</div>

<div class="yer"><div class="yad">🏠 ${esc(ev.ad)}</div><div class="yadr">${esc(ev.adres)}</div>
<a href="${googleYer(ev.sorgu)}">Haritada göster</a></div>

<div class="yer"><div class="yad">🏫 ${esc(okul.ad)}</div><div class="yadr">${esc(okul.adres)}</div>
<a href="${googleYer(okul.sorgu)}">Haritada göster</a></div>

${yonKart("Evden → Okula", ev.sorgu, okul.sorgu)}
${yonKart("Okuldan → Eve", okul.sorgu, ev.sorgu)}

<div class="not">
Not: Tuşlu telefon haritayı tam gösteremezse, link yine de konumu/tarifi açmayı dener.
Yandex toplu taşımada daha iyi olabilir.<br>
Okul yeri yanlışsa (başka bir Marmara Anadolu İHL çıkıyorsa) bana ilçeyi söyle, düzelteyim.
</div>
</body></html>`;
}

const handler = (req, res) => {
  if (req.url === "/favicon.ico") { res.writeHead(204); return res.end(); }
  res.writeHead(200, { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-cache" });
  res.end(sayfa());
};

if (require.main === module) {
  const PORT = process.env.PORT || 3005;
  http.createServer(handler).listen(PORT, () => console.log(`Yol Tarifi: http://localhost:${PORT}`));
} else module.exports = handler;
