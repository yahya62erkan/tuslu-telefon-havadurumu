// Ön kapı — iki uygulamayı TEK işlemde birleştirir (alt port yok, bulut dostu).
//  /         -> menü (iki büyük düğme)
//  /hava/... -> hava-durumu uygulaması
//  /okul/... -> okul-tatili uygulaması
const http = require("http"), path = require("path"), fs = require("fs");

// Bulutta (Render vb.) process.env.PORT gelir; evde FRONT_PORT ya da 8080.
const FRONT = process.env.PORT || process.env.FRONT_PORT || 8080;

const havaHandler = require(path.join(__dirname, "hava-durumu", "server.js"));
const okulHandler = require(path.join(__dirname, "okul-tatili", "server.js"));
const geminiHandler = require(path.join(__dirname, "gemini", "server.js"));

// Oyun sayfaları (statik HTML)
function oyunOku(ad) { try { return fs.readFileSync(path.join(__dirname, "oyunlar", ad), "utf8"); } catch { return "<h2>Oyun bulunamadı</h2>"; } }
const TETRIS = oyunOku("tetris.html"), ARABA = oyunOku("araba.html");
function oyunVer(res, html) { res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" }); res.end(html); }

const APPS = {
  hava: { ad: "Hava Durumu", sim: "🌤️", renk: "#164a73", fn: havaHandler },
  okul: { ad: "Okul Tatili", sim: "🏫", renk: "#1b3447", fn: okulHandler },
  gemini: { ad: "Gemini Sohbet", sim: "🤖", renk: "#1f4a3a", fn: geminiHandler },
};
const OYUNLAR = {
  tetris: { ad: "Tetris", sim: "🟦", renk: "#3a2a52", html: TETRIS },
  araba: { ad: "Araba Yarışı", sim: "🏎️", renk: "#52322a", html: ARABA },
};

function menuCubugu() {
  return `<div style="text-align:center;padding:6px"><a href="/" style="color:#9fc3e0;font-size:13px;text-decoration:none">&#8962; Uygulamalar</a></div>`;
}

function menu() {
  let btn = "";
  for (const k of Object.keys(APPS)) {
    const a = APPS[k];
    btn += `<a class="btn" style="background:${a.renk}" href="/${k}/"><span class="s">${a.sim}</span>${a.ad}</a>`;
  }
  let oyun = "";
  for (const k of Object.keys(OYUNLAR)) {
    const a = OYUNLAR[k];
    oyun += `<a class="btn kucuk" style="background:${a.renk}" href="/${k}"><span class="s">${a.sim}</span>${a.ad}</a>`;
  }
  return `<!DOCTYPE html><html lang="tr"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Uygulamalar</title>
<style>*{box-sizing:border-box;margin:0;padding:0}
body{background:#0f1c28;color:#fff;font-family:Arial,sans-serif;padding:16px;text-align:center}
h1{font-size:22px;margin:18px 0 16px}
.ayrac{font-size:13px;color:#7fa8c9;text-align:left;max-width:320px;margin:14px auto 8px;border-top:1px solid #24405a;padding-top:10px}
.btn{display:block;text-decoration:none;color:#fff;font-size:20px;font-weight:bold;
border-radius:16px;padding:24px 12px;margin:0 auto 14px;max-width:320px;line-height:1.2}
.btn.kucuk{font-size:18px;padding:18px 12px}
.s{display:block;font-size:42px;margin-bottom:6px}
.not{font-size:12px;color:#7fa8c9;margin-top:10px}
</style></head><body>
<h1>Uygulamalar</h1>
${btn}
<div class="ayrac">🎮 Oyunlar</div>
${oyun}
<div class="not">Bir şeye gir. Üstten geri gelip başkasını açabilirsin.</div>
</body></html>`;
}

// Uygulamayı çağır; cevabı yakala, HTML ise /... bağlantılarına önek ekle + menü çubuğu koy.
function calistir(req, res, app, prefix) {
  req.url = req.url.slice(prefix.length) || "/"; // /okul/yonet -> /yonet
  const parcalar = [];
  let headArgs = null, isHtml = false;
  const gercekEnd = res.end.bind(res), gercekWriteHead = res.writeHead.bind(res);
  res.writeHead = (code, h2) => {
    headArgs = [code, h2 || {}];
    const ct = (h2 && (h2["Content-Type"] || h2["content-type"])) || "";
    isHtml = /text\/html/i.test(ct);
    return res;
  };
  res.write = (c) => { if (c) parcalar.push(Buffer.from(c)); return true; };
  res.end = (c) => {
    if (c) parcalar.push(Buffer.from(c));
    let govde = Buffer.concat(parcalar);
    if (isHtml) {
      let h = govde.toString("utf8");
      h = h.replace(/(href|action|src)="\/(?!\/)/g, `$1="${prefix}/`);
      h = h.replace(/<body[^>]*>/i, (m) => m + menuCubugu());
      govde = Buffer.from(h);
      const hd = { ...(headArgs ? headArgs[1] : {}) };
      delete hd["Content-Length"]; delete hd["content-length"];
      gercekWriteHead(headArgs ? headArgs[0] : 200, hd);
    } else if (headArgs) {
      gercekWriteHead(headArgs[0], headArgs[1]);
    }
    gercekEnd(govde);
  };
  Promise.resolve(app.fn(req, res)).catch((e) => {
    try { gercekWriteHead(500, { "Content-Type": "text/html; charset=utf-8" }); } catch {}
    try { gercekEnd("Hata: " + (e && e.message || e)); } catch {}
  });
}

http.createServer((req, res) => {
  if (req.url === "/favicon.ico") { res.writeHead(204); return res.end(); }
  const seg = req.url.replace(/^\//, "").split(/[\/?]/)[0];
  if (OYUNLAR[seg]) return oyunVer(res, OYUNLAR[seg].html);
  if (APPS[seg]) return calistir(req, res, APPS[seg], "/" + seg);
  if (req.url === "/" || req.url === "") {
    res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
    return res.end(menu());
  }
  res.writeHead(302, { Location: "/" }); res.end();
}).listen(FRONT, () => console.log(`Çalışıyor: http://localhost:${FRONT}  (menü + hava + okul, tek işlem)`));
