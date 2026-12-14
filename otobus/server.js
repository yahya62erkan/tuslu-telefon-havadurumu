// Otobüs Nerede — İstanbul İETT canlı otobüs konumları (İBB açık servisi).
// JavaScript gerektirmez; sunucu veriyi çeker, telefona hazır sayfa gönderir.
// NOT: İETT servisi değişebilir; hata olursa sayfada sebebi yazılır.
const http = require("http"), https = require("https");

const PORT = process.env.PORT || 3003;
const HATLAR = ["15BK", "15SK"];
const DURAKLAR = "Çeşme / Bulgurlu Metro";

const esc = (s) => String(s == null ? "" : s).replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" }[c]));
const al = (o, ...k) => { for (const x of k) if (o[x] != null && o[x] !== "") return o[x]; return ""; };

// İETT SOAP: hattaki canlı otobüslerin konumu
function hatOtobus(hat) {
  return new Promise((resolve, reject) => {
    const body = `<?xml version="1.0" encoding="utf-8"?>` +
      `<soap:Envelope xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xmlns:xsd="http://www.w3.org/2001/XMLSchema" xmlns:soap="http://schemas.xmlsoap.org/soap/envelope/">` +
      `<soap:Body><GetHatOtokonum_json xmlns="http://tempuri.org/"><HatKodu>${hat}</HatKodu></GetHatOtokonum_json></soap:Body></soap:Envelope>`;
    const opt = {
      host: "api.ibb.gov.tr", path: "/iett/ibb/ibb.asmx", method: "POST",
      headers: { "Content-Type": "text/xml; charset=utf-8", "SOAPAction": "http://tempuri.org/GetHatOtokonum_json", "Content-Length": Buffer.byteLength(body) },
    };
    const r = https.request(opt, (resp) => {
      let d = ""; resp.on("data", (c) => d += c);
      resp.on("end", () => {
        if (resp.statusCode !== 200) return reject(new Error("İETT servisi HTTP " + resp.statusCode + " — " + d.replace(/<[^>]+>/g, " ").trim().slice(0, 120)));
        const m = d.match(/<GetHatOtokonum_jsonResult>([\s\S]*?)<\/GetHatOtokonum_jsonResult>/);
        if (!m) return reject(new Error("Beklenen veri gelmedi: " + d.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim().slice(0, 140)));
        let js = m[1].replace(/&quot;/g, '"').replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
        let arr; try { arr = JSON.parse(js); } catch { return reject(new Error("Veri çözülemedi")); }
        resolve(Array.isArray(arr) ? arr : []);
      });
    });
    r.on("error", (e) => reject(new Error("Bağlantı hatası: " + (e.code || e.message))));
    r.setTimeout(20000, () => r.destroy(new Error("Zaman aşımı (İETT cevap vermedi)")));
    r.write(body); r.end();
  });
}
const cache = {};
async function veri(hat) {
  if (cache[hat] && Date.now() - cache[hat].at < 20000) return cache[hat].data;
  const d = await hatOtobus(hat); cache[hat] = { at: Date.now(), data: d }; return d;
}

function kabuk(govde) {
  return `<!DOCTYPE html><html lang="tr"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Otobüs Nerede</title>
<style>body{background:#12202b;color:#fff;font-family:Arial,sans-serif;padding:10px;text-align:center}
h1{font-size:20px;margin:6px 0 4px}.alt{font-size:13px;color:#9fc3e0;margin-bottom:12px}
.hat{display:inline-block;background:#1f5a7a;color:#fff;text-decoration:none;font-size:20px;font-weight:bold;padding:14px 22px;border-radius:12px;margin:5px}
table{width:100%;border-collapse:collapse;background:#163041;border-radius:12px;overflow:hidden;margin-top:8px}
td,th{padding:9px 6px;font-size:14px;border-top:1px solid #244b61;text-align:left}
th{background:#1a3a4e;font-size:13px}
.k{font-size:16px;font-weight:bold;margin:10px 0}
.hata{background:#5a1d1d;border-radius:10px;padding:12px;font-size:13px;margin-top:8px}
.not{font-size:11px;color:#7fa8c9;margin-top:12px;line-height:1.6}a{color:#9fc3e0;text-decoration:none}</style></head><body>
${govde}
<div class="not">Canlı otobüs konumları (İBB/İETT). Durağa kesin varış saati değil, hattaki otobüslerin son konumudur.<br><a href="/">Uygulamalar menüsü</a></div>
</body></html>`;
}

function menu() {
  let h = `<h1>Otobüs Nerede</h1><div class="alt">${esc(DURAKLAR)} — hattını seç:</div>`;
  for (const ht of HATLAR) h += `<a class="hat" href="?hat=${ht}">${ht}</a>`;
  return kabuk(h);
}

function hatSayfa(hat, list) {
  let h = `<h1>${esc(hat)}</h1><div class="alt">${esc(DURAKLAR)}</div>`;
  for (const ht of HATLAR) h += `<a class="hat" style="${ht === hat ? "" : "background:#163041"}" href="?hat=${ht}">${ht}</a>`;
  h += `<div class="k">Şu an yolda ${list.length} otobüs</div>`;
  if (list.length) {
    h += `<table><tr><th>Yön / Güzergah</th><th>Son konum saati</th></tr>`;
    for (const o of list.slice(0, 20)) {
      const yon = al(o, "Yon", "yon", "YON", "Guzergah", "guzergah", "Hat_Guzergah");
      const saat = al(o, "Saat", "saat", "SAAT", "Son_Islem_Zamani", "sonKonum");
      h += `<tr><td>${esc(yon) || "-"}</td><td>${esc(saat) || "-"}</td></tr>`;
    }
    h += `</table>`;
  } else {
    h += `<div class="alt">Şu an bu hatta canlı otobüs görünmüyor (sefer dışı olabilir).</div>`;
  }
  h += `<div style="margin-top:10px"><a class="hat" style="background:#2a5a3a;font-size:16px;padding:10px 18px" href="?hat=${hat}">Yenile</a></div>`;
  return kabuk(h);
}

const handler = async (req, res) => {
  if (req.url === "/favicon.ico") { res.writeHead(204); return res.end(); }
  const html = (s) => { res.writeHead(200, { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-cache" }); res.end(s); };
  const m = (req.url.split("?")[1] || "").match(/hat=([A-Za-z0-9]+)/);
  const hat = m ? m[1].toUpperCase() : "";
  if (!hat || HATLAR.indexOf(hat) < 0) return html(menu());
  try { const list = await veri(hat); html(hatSayfa(hat, list)); }
  catch (e) { html(kabuk(`<h1>${esc(hat)}</h1><div class="hata">Otobüs bilgisi alınamadı: ${esc(e.message || "hata")}</div><div style="margin-top:10px"><a class="hat" href="?hat=${hat}">Tekrar dene</a></div>`)); }
};
if (require.main === module) http.createServer(handler).listen(PORT, () => console.log(`Otobus calisiyor: http://localhost:${PORT}`));
else module.exports = handler;
