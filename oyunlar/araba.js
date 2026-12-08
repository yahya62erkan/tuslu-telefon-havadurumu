// Araba Yarışı — JavaScript GEREKTİRMEZ. Yol tek PNG resim olarak sunulur.
// Sayfa 2 sn'de bir yeniler (arabalar iner); Sol/Sağ ile şerit değiştirilir.
const path = require("path");
const PNG = require(path.join(__dirname, "png.js"));

const COLS = 3, ROWS = 7, CELL = 48;
const PAL = ["#3a3f48", "#e03b3b", "#3b7de0", "#ff8c3b"]; // 0 yol,1 engel,2 ben,3 çarptı

function grid(rows, lane, bitti) {
  const g = [];
  for (let i = 0; i < COLS * ROWS; i++) g.push(0);
  for (let i = 0; i < ROWS; i++) if (rows[i] !== ".") g[i * COLS + parseInt(rows[i], 10)] = 1;
  const benHucre = (ROWS - 1) * COLS + lane;
  g[benHucre] = (bitti && g[benHucre] === 1) ? 3 : 2;
  return g;
}

module.exports = function (req, res, prefix) {
  const q = {};
  (req.url.split("?")[1] || "").split("&").forEach((kv) => { const i = kv.indexOf("="); if (i > 0) q[kv.slice(0, i)] = kv.slice(i + 1); });

  if (q.img === "1") {
    const rows = /^[.\d]{7}$/.test(q.r || "") ? q.r : ".......";
    let lane = parseInt(q.l, 10); if (isNaN(lane)) lane = 1;
    const buf = PNG.board(grid(rows, lane, q.bitti === "1"), COLS, ROWS, CELL, PAL, "#ffd24a");
    res.writeHead(200, { "Content-Type": "image/png", "Cache-Control": "no-cache", "Content-Length": buf.length });
    return res.end(buf);
  }

  let lane = parseInt(q.l, 10); if (isNaN(lane)) lane = 1;
  let rows = q.r || "", sc = parseInt(q.sc, 10) || 0, bitti = false;
  const yeni = !/^[.\d]{7}$/.test(rows);
  if (yeni) { rows = "......."; lane = 1; sc = 0; }
  else {
    if (q.m === "l" && lane > 0) lane--;
    if (q.m === "r" && lane < COLS - 1) lane++;
    const a = rows.split("");
    for (let i = ROWS - 1; i >= 1; i--) a[i] = a[i - 1];
    a[0] = Math.random() < 0.55 ? String(Math.floor(Math.random() * COLS)) : ".";
    rows = a.join(""); sc++;
    const alt = rows[ROWS - 1];
    if (alt !== "." && parseInt(alt, 10) === lane) bitti = true;
  }

  const durum = `l=${lane}&r=${rows}&sc=${sc}`;
  let kontrol;
  if (bitti) kontrol = `<p class="big">Çarptın! Puan: ${sc}</p><p><a class="btn" href="${prefix}/">Tekrar oyna</a></p>`;
  else {
    kontrol = `<p><a class="btn" accesskey="4" href="${prefix}/?${durum}&m=l">4 &lt; Sol</a> <a class="btn" accesskey="5" href="${prefix}/?${durum}">5 İleri</a> <a class="btn" accesskey="6" href="${prefix}/?${durum}&m=r">Sağ &gt; 6</a></p>`;
  }
  const imgUrl = `${prefix}/?l=${lane}&r=${rows}${bitti ? "&bitti=1" : ""}&img=1`;

  const html = `<!DOCTYPE html><html lang="tr"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Araba Yarışı</title>
<style>body{background:#10131a;color:#fff;font-family:Arial,sans-serif;text-align:center;padding:8px}
h1{font-size:18px;margin:4px 0}.ust{font-size:15px;margin-bottom:8px}
.btn{display:inline-block;background:#2a3a52;color:#fff;text-decoration:none;font-size:18px;font-weight:bold;padding:12px 20px;border-radius:8px;margin:4px}
.big{font-size:18px;font-weight:bold;margin:10px}img{border:3px solid #ffd24a}
.not{font-size:12px;color:#8aa6bd;margin-top:10px;line-height:1.6}a{color:#9fc3e0}</style></head><body>
<h1>ARABA YARIŞI</h1>
<div class="ust">Puan: <b>${sc}</b></div>
<img src="${imgUrl}" width="${COLS * CELL}" height="${ROWS * CELL}" alt="Yol">
${kontrol}
<div class="not">Telefonun rakam tuşlarına bas: 4 sol, 6 sağ, 5 ileri. Her basışta arabalar bir sıra iner.<br><a href="/">Uygulamalar menüsü</a></div>
</body></html>`;
  res.writeHead(200, { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-cache" });
  res.end(html);
};
