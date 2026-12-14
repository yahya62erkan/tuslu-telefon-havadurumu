// Gol Atma (penaltı) — JavaScript GEREKTİRMEZ. Sol/Orta/Sağ köşeye vurursun,
// kaleci rastgele bir yöne atlar; farklı yöne vurursan GOL. Resim olarak çizilir.
const path = require("path");
const PNG = require(path.join(__dirname, "png.js"));

const W = 220, H = 150;
const ZONE = [60, 110, 160];
const GRASS = [34, 110, 46], POST = [240, 240, 240], BALL = [250, 250, 250], KALE = [235, 200, 55], TEN = [245, 220, 170];

function ciz(bd, kd, gol) {
  const im = PNG.raw(W, H);
  PNG.fill(im, 0, 0, W, H, GRASS);
  for (let y = 0; y < H; y += 20) PNG.fill(im, 0, y, W, 2, [40, 120, 52]);
  // kale direkleri + üst
  PNG.fill(im, 26, 22, 5, 96, POST); PNG.fill(im, 189, 22, 5, 96, POST); PNG.fill(im, 26, 20, 168, 5, POST);
  // ağ
  for (let x = 36; x < 188; x += 13) PNG.fill(im, x, 26, 1, 90, [205, 212, 212]);
  for (let y = 32; y < 116; y += 13) PNG.fill(im, 31, y, 158, 1, [205, 212, 212]);
  if (bd >= 0) {
    const kx = ZONE[kd];
    PNG.fill(im, kx - 15, 54, 30, 44, KALE);
    PNG.daire(im, kx, 46, 11, TEN);
    PNG.fill(im, kx - 23, 56, 9, 28, KALE); PNG.fill(im, kx + 14, 56, 9, 28, KALE);
    const bx = ZONE[bd], by = gol ? 66 : 92;
    PNG.daire(im, bx, by, 9, BALL);
    PNG.fill(im, bx - 5, by - 4, 3, 3, [40, 40, 40]); PNG.fill(im, bx + 2, by + 2, 3, 3, [40, 40, 40]); PNG.fill(im, bx - 1, by - 1, 3, 3, [40, 40, 40]);
  }
  return PNG.toPng(im);
}

module.exports = function (req, res, prefix) {
  const q = {}; (req.url.split("?")[1] || "").split("&").forEach((kv) => { const i = kv.indexOf("="); if (i > 0) q[kv.slice(0, i)] = kv.slice(i + 1); });
  if (q.img === "1") {
    let bd = q.bd === undefined ? -1 : parseInt(q.bd, 10); if (isNaN(bd)) bd = -1;
    const kd = parseInt(q.kd, 10) || 0;
    const buf = ciz(bd, kd, q.r === "1");
    res.writeHead(200, { "Content-Type": "image/png", "Cache-Control": "no-cache", "Content-Length": buf.length });
    return res.end(buf);
  }
  let g = parseInt(q.g, 10) || 0, t = parseInt(q.t, 10) || 0;
  let bd = -1, kd = 0, gol = false, sonuc = "";
  if (q.m !== undefined && /^[012]$/.test(q.m)) {
    bd = parseInt(q.m, 10); kd = Math.floor(Math.random() * 3); gol = (kd !== bd); t++; if (gol) g++;
    sonuc = gol ? "GOL!" : "KALECİ KURTARDI!";
  }
  const durum = `g=${g}&t=${t}`;
  const imgUrl = bd >= 0 ? `${prefix}/?img=1&bd=${bd}&kd=${kd}&r=${gol ? 1 : 0}` : `${prefix}/?img=1`;

  const html = `<!DOCTYPE html><html lang="tr"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Gol Atma</title>
<style>body{background:#10131a;color:#fff;font-family:Arial,sans-serif;text-align:center;padding:8px}
h1{font-size:19px;margin:4px 0}.ust{font-size:15px;margin-bottom:6px}.ust b{color:#ffd24a}
.sonuc{font-size:18px;font-weight:bold;margin:8px 0}.gol{color:#4ade80}.kurt{color:#f87171}
.btn{display:inline-block;background:#2a3a52;color:#fff;text-decoration:none;font-size:17px;font-weight:bold;padding:12px 20px;border-radius:8px;margin:4px}
img{border:3px solid #ffd24a;border-radius:4px}
.not{font-size:12px;color:#8aa6bd;margin-top:10px;line-height:1.6}a{color:#9fc3e0}</style></head><body>
<h1>GOL ATMA</h1>
<div class="ust">Gol: <b>${g}</b> / Atış: <b>${t}</b></div>
<img src="${imgUrl}" width="${W}" height="${H}" alt="Kale">
${sonuc ? `<div class="sonuc ${gol ? "gol" : "kurt"}">${sonuc}</div>` : `<div class="sonuc">Nereye vuracaksın?</div>`}
<p><a class="btn" href="${prefix}/?${durum}&m=0">Sol köşe</a> <a class="btn" href="${prefix}/?${durum}&m=1">Orta</a> <a class="btn" href="${prefix}/?${durum}&m=2">Sağ köşe</a></p>
<p><a class="btn" style="background:#3a2a52" href="${prefix}/">Sıfırla</a></p>
<div class="not">Kaleci rastgele bir yöne atlar; farklı yöne vurursan gol!<br><a href="/">Uygulamalar menüsü</a></div>
</body></html>`;
  res.writeHead(200, { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-cache" });
  res.end(html);
};
