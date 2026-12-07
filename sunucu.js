// Ön kapı: iki uygulamayı (hava-durumu + okul-tatili) tek adres altında birleştirir.
//  /            -> menü (iki büyük düğme)
//  /hava/...    -> hava-durumu sunucusuna gider (port 3000)
//  /okul/...    -> okul-tatili sunucusuna gider (port 3001)
// Uygulamaların kendi dosyaları hiç değişmez; bu dosya sadece önlerine bir kapı koyar.
const http = require("http"), path = require("path"), { spawn } = require("child_process");

// Bulutta (Render vb.) process.env.PORT gelir; evde FRONT_PORT ya da 8080.
const FRONT = process.env.PORT || process.env.FRONT_PORT || 8080;

const APPS = {
  hava: { port: 3000, ad: "Hava Durumu", sim: "🌤️", renk: "#164a73", klasor: "hava-durumu" },
  okul: { port: 3001, ad: "Okul Tatili", sim: "🏫", renk: "#1b3447", klasor: "okul-tatili" },
};

// İki uygulama sunucusunu başlat
const kids = [];
for (const k of Object.keys(APPS)) {
  const s = spawn(process.execPath, [path.join(__dirname, APPS[k].klasor, "server.js")],
    { stdio: "inherit", env: { ...process.env, PORT: APPS[k].port } });
  kids.push(s);
}
process.on("SIGINT", () => { for (const k of kids) try { k.kill(); } catch {} process.exit(0); });

// Menü sayfası
function menu() {
  let btn = "";
  for (const k of Object.keys(APPS)) {
    const a = APPS[k];
    btn += `<a class="btn" style="background:${a.renk}" href="/${k}/"><span class="s">${a.sim}</span>${a.ad}</a>`;
  }
  return `<!DOCTYPE html><html lang="tr"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Uygulamalar</title>
<style>*{box-sizing:border-box;margin:0;padding:0}
body{background:#0f1c28;color:#fff;font-family:Arial,sans-serif;padding:16px;text-align:center}
h1{font-size:22px;margin:18px 0 20px}
.btn{display:block;text-decoration:none;color:#fff;font-size:20px;font-weight:bold;
border-radius:16px;padding:26px 12px;margin:0 auto 16px;max-width:320px;line-height:1.2}
.s{display:block;font-size:46px;margin-bottom:8px}
.not{font-size:12px;color:#7fa8c9;margin-top:10px}
</style></head><body>
<h1>Uygulamalar</h1>
${btn}
<div class="not">Bir uygulamaya gir. Üstten geri gelip diğerini açabilirsin.</div>
</body></html>`;
}

// Bir uygulamaya aktar (ve sayfadaki /... bağlantılarını o uygulamanın altına çevir)
function aktar(req, res, app, prefix, yol) {
  const opt = { host: "127.0.0.1", port: app.port, method: req.method, path: yol,
    headers: { ...req.headers, host: "127.0.0.1:" + app.port } };
  const pr = http.request(opt, (br) => {
    const ct = br.headers["content-type"] || "";
    if (/text\/html/i.test(ct)) {
      const parcalar = [];
      br.on("data", (c) => parcalar.push(c));
      br.on("end", () => {
        let h = Buffer.concat(parcalar).toString("utf8");
        // href="/..", action="/..", src="/.."  ->  prefix ekle (ör. /yonet -> /okul/yonet)
        h = h.replace(/(href|action|src)="\/(?!\/)/g, `$1="${prefix}/`);
        // Menüye dönüş düğmesi ekle (sayfanın en üstüne)
        h = h.replace(/<body[^>]*>/i, (m) => m +
          `<div style="text-align:center;padding:6px"><a href="/" style="color:#9fc3e0;font-size:13px;text-decoration:none">&#8962; Uygulamalar</a></div>`);
        const head = { ...br.headers }; delete head["content-length"];
        res.writeHead(br.statusCode, head);
        res.end(h);
      });
    } else {
      res.writeHead(br.statusCode, br.headers);
      br.pipe(res);
    }
  });
  pr.on("error", () => { res.writeHead(502, { "Content-Type": "text/html; charset=utf-8" });
    res.end("Uygulama açılıyor, birkaç saniye sonra sayfayı yenile."); });
  req.pipe(pr);
}

http.createServer((req, res) => {
  if (req.url === "/favicon.ico") { res.writeHead(204); return res.end(); }
  const seg = req.url.replace(/^\//, "").split(/[\/?]/)[0];
  if (APPS[seg]) {
    const yol = req.url.slice(1 + seg.length) || "/"; // /hava/... -> /...
    return aktar(req, res, APPS[seg], "/" + seg, yol);
  }
  if (req.url === "/" || req.url === "") {
    res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
    return res.end(menu());
  }
  res.writeHead(302, { Location: "/" }); res.end();
}).listen(FRONT, () => console.log(`Ön kapı çalışıyor: http://localhost:${FRONT}  (menü + iki uygulama)`));
