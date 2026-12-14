// Araba Yarışı — JavaScript GEREKTİRMEZ. Yol tek PNG resim olarak çizilir (gerçek
// araba şekilleri, hareket hissi veren şerit çizgileri). Tuşa bastıkça ilerler:
// 4 sol, 6 sağ, 5 ileri. Her basışta arabalar bir sıra iner, zorluk artar.
const path = require("path");
const PNG = require(path.join(__dirname, "png.js"));

const COLS = 3, ROWS = 7, CW = 52, CH = 40;
const W = COLS * CW, H = ROWS * CH;
const ZEMIN = [54, 59, 68], BANT = [255, 210, 74], CIZGI = [228, 228, 234];
const BEN = [59, 125, 224], CARP = [255, 140, 59];
const ENGEL = [[224, 59, 59], [226, 196, 64], [60, 200, 110], [196, 90, 214], [228, 130, 70]];

function ciz(rows, lane, bitti, score) {
  const im = PNG.raw(W, H);
  PNG.fill(im, 0, 0, W, H, ZEMIN);
  // kenar bantları
  PNG.fill(im, 0, 0, 4, H, BANT); PNG.fill(im, W - 4, 0, 4, H, BANT);
  // şerit çizgileri — score ile kayar (ilerleme hissi)
  const phase = (score * 12) % 30;
  for (let l = 1; l < COLS; l++) {
    const x = l * CW - 1;
    for (let y = -30 + phase; y < H; y += 30) PNG.fill(im, x, y, 2, 16, CIZGI);
  }
  // engel arabaları
  for (let i = 0; i < ROWS; i++) {
    if (rows[i] !== ".") { const ln = parseInt(rows[i], 10); araba(im, ln * CW, i * CH, ENGEL[(i + ln) % ENGEL.length]); }
  }
  // benim arabam (alt sıra)
  const crash = bitti && rows[ROWS - 1] !== "." && parseInt(rows[ROWS - 1], 10) === lane;
  araba(im, lane * CW, (ROWS - 1) * CH, crash ? CARP : BEN);
  return PNG.toPng(im);
}
function araba(im, x, y, c) {
  // tekerlekler
  PNG.fill(im, x + 1, y + 7, 4, 9, [18, 18, 22]); PNG.fill(im, x + CW - 5, y + 7, 4, 9, [18, 18, 22]);
  PNG.fill(im, x + 1, y + CH - 16, 4, 9, [18, 18, 22]); PNG.fill(im, x + CW - 5, y + CH - 16, 4, 9, [18, 18, 22]);
  // gövde
  PNG.fill(im, x + 5, y + 3, CW - 10, CH - 6, c);
  // camlar
  PNG.fill(im, x + 9, y + 6, CW - 18, 7, [225, 238, 248]);
  PNG.fill(im, x + 9, y + CH - 13, CW - 18, 7, [205, 220, 232]);
}

module.exports = function (req, res, prefix) {
  const q = {};
  (req.url.split("?")[1] || "").split("&").forEach((kv) => { const i = kv.indexOf("="); if (i > 0) q[kv.slice(0, i)] = kv.slice(i + 1); });

  if (q.img === "1") {
    const rows = /^[.\d]{7}$/.test(q.r || "") ? q.r : ".......";
    let lane = parseInt(q.l, 10); if (isNaN(lane)) lane = 1;
    const sc = parseInt(q.sc, 10) || 0;
    const buf = ciz(rows, lane, q.bitti === "1", sc);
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
    // zorluk: skor arttıkça daha çok araba (ama satırda en çok 1 -> hep kaçış şeridi var)
    const olasilik = Math.min(0.8, 0.42 + sc * 0.004);
    a[0] = Math.random() < olasilik ? String(Math.floor(Math.random() * COLS)) : ".";
    rows = a.join(""); sc++;
    const alt = rows[ROWS - 1];
    if (alt !== "." && parseInt(alt, 10) === lane) bitti = true;
  }

  const mesafe = sc * 10, hiz = 1 + Math.floor(sc / 15);
  const durum = `l=${lane}&r=${rows}&sc=${sc}`;
  let kontrol;
  if (bitti) kontrol = `<p class="big">Çarptın! 💥</p><p class="big2">Mesafe: ${mesafe} m</p><p><a class="btn" href="${prefix}/">Tekrar yarış</a></p>`;
  else kontrol = `<p><a class="btn" accesskey="4" href="${prefix}/?${durum}&m=l">4 &lt; Sol</a> <a class="btn" accesskey="5" href="${prefix}/?${durum}">5 İleri</a> <a class="btn" accesskey="6" href="${prefix}/?${durum}&m=r">Sağ &gt; 6</a></p>`;
  const imgUrl = `${prefix}/?l=${lane}&r=${rows}&sc=${sc}${bitti ? "&bitti=1" : ""}&img=1`;

  const html = `<!DOCTYPE html><html lang="tr"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Araba Yarışı</title>
<style>body{background:#10131a;color:#fff;font-family:Arial,sans-serif;text-align:center;padding:8px}
h1{font-size:18px;margin:4px 0}.ust{font-size:14px;margin-bottom:8px;color:#cfe0ec}
.ust b{color:#fff;font-size:16px}
.btn{display:inline-block;background:#2a3a52;color:#fff;text-decoration:none;font-size:18px;font-weight:bold;padding:12px 18px;border-radius:8px;margin:4px}
.big{font-size:20px;font-weight:bold;margin:8px}.big2{font-size:16px;margin:4px;color:#ffd24a}
img{border:3px solid #ffd24a;border-radius:4px}
.not{font-size:12px;color:#8aa6bd;margin-top:10px;line-height:1.6}a{color:#9fc3e0}</style></head><body>
<h1>🏁 ARABA YARIŞI</h1>
<div class="ust">Mesafe: <b>${mesafe} m</b> &nbsp;·&nbsp; Hız: <b>${hiz}</b></div>
<img src="${imgUrl}" width="${W}" height="${H}" alt="Yol">
${kontrol}
<div class="not">Düğmelere bas: Sol / İleri / Sağ. (Telefonun destekliyorsa 4/5/6 tuşları da çalışır.)<br><a href="/">Uygulamalar menüsü</a></div>
</body></html>`;
  res.writeHead(200, { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-cache" });
  res.end(html);
};
