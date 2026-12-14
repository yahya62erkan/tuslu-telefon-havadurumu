// Tetris — JavaScript GEREKTİRMEZ. Tahta tek PNG resim olarak sunulur (her
// telefonda görünür); Sol/Sağ/Döndür/İndir/Bırak bağlantılarıyla oynanır.
const path = require("path");
const PNG = require(path.join(__dirname, "png.js"));

const W = 10, H = 16, CELL = 15;
const RENK = ["#11141c", "#2ab7d6", "#d6c62a", "#a24bd6", "#3cd66b", "#d64b4b", "#4b6bd6", "#d6904b"];
const SHAPES = [
  [[1, 1, 1, 1]], [[1, 1], [1, 1]], [[0, 1, 0], [1, 1, 1]],
  [[0, 1, 1], [1, 1, 0]], [[1, 1, 0], [0, 1, 1]], [[1, 0, 0], [1, 1, 1]], [[0, 0, 1], [1, 1, 1]],
  [[1]],                 // tekli
  [[1, 1]],              // 2'li
  [[1, 1, 1]],           // 3'lü düz
  [[1, 1], [1, 0]],      // 3'lü köşe
];
// Her şeklin rengi (1-7 arası; tahta hücresi tek haneli olmalı)
const SHAPECOL = [1, 2, 3, 4, 5, 6, 7, 7, 4, 2, 6];
function dondur(sh) { const r = []; for (let x = 0; x < sh[0].length; x++) { r[x] = []; for (let y = sh.length - 1; y >= 0; y--) r[x].push(sh[y][x]); } return r; }
function sekil(tip, rot) { let s = SHAPES[tip]; for (let i = 0; i < (rot & 3); i++) s = dondur(s); return s; }
function hucreler(tip, rot) { const s = sekil(tip, rot), o = []; for (let y = 0; y < s.length; y++) for (let x = 0; x < s[y].length; x++) if (s[y][x]) o.push([y, x]); return o; }
function carp(b, tip, rot, px, py) {
  for (const h of hucreler(tip, rot)) { const ny = py + h[0], nx = px + h[1]; if (nx < 0 || nx >= W || ny >= H) return true; if (ny >= 0 && b[ny * W + nx] !== "0") return true; }
  return false;
}
function yerlestir(b, tip, rot, px, py) { const a = b.split(""); const col = String(SHAPECOL[tip] || 1); for (const h of hucreler(tip, rot)) { const ny = py + h[0], nx = px + h[1]; if (ny >= 0) a[ny * W + nx] = col; } return a.join(""); }
function satirSil(b) {
  let rows = []; for (let y = 0; y < H; y++) rows.push(b.slice(y * W, y * W + W));
  let kalan = rows.filter((r) => r.indexOf("0") >= 0); const sil = H - kalan.length;
  while (kalan.length < H) kalan.unshift("0000000000");
  return [kalan.join(""), sil];
}
const rand = () => Math.floor(Math.random() * SHAPES.length);
function parseState(q) { return { b: q.b, p: parseInt(q.p, 10), r: parseInt(q.r, 10) || 0, x: parseInt(q.x, 10), y: parseInt(q.y, 10), sc: parseInt(q.sc, 10) || 0 }; }
function gosterGrid(b, p, r, x, y, bitti) {
  const g = b.split("").map((c) => parseInt(c, 10));
  if (!bitti && !isNaN(p) && p >= 0 && p < SHAPES.length) for (const h of hucreler(p, r)) { const ny = y + h[0], nx = x + h[1]; if (ny >= 0 && ny < H && nx >= 0 && nx < W) g[ny * W + nx] = SHAPECOL[p]; }
  return g;
}

module.exports = function (req, res, prefix) {
  const q = {};
  (req.url.split("?")[1] || "").split("&").forEach((kv) => { const i = kv.indexOf("="); if (i > 0) q[kv.slice(0, i)] = kv.slice(i + 1); });

  // Tahta resmi (PNG)
  if (q.img === "1") {
    let b = /^[0-7]{160}$/.test(q.b || "") ? q.b : "0".repeat(160);
    const s = parseState(q);
    const grid = gosterGrid(b, s.p, s.r, s.x, s.y, false);
    const buf = PNG.board(grid, W, H, CELL, RENK, "#000000");
    res.writeHead(200, { "Content-Type": "image/png", "Cache-Control": "no-cache", "Content-Length": buf.length });
    return res.end(buf);
  }

  let { b, p, r, x, y, sc } = parseState(q);
  let bitti = false;
  const yeni = !/^[0-7]{160}$/.test(b || "") || isNaN(p);
  if (yeni) { b = "0".repeat(160); p = rand(); r = 0; x = 3; y = 0; sc = 0; if (carp(b, p, r, x, y)) bitti = true; }
  else {
    const m = q.m;
    const dus = () => {
      if (!carp(b, p, r, x, y + 1)) y++;
      else { b = yerlestir(b, p, r, x, y); const [nb, k] = satirSil(b); b = nb; sc += k * 10; p = rand(); r = 0; x = 3; y = 0; if (carp(b, p, r, x, y)) bitti = true; }
    };
    if (m === "l") { if (!carp(b, p, r, x - 1, y)) x--; }
    else if (m === "r") { if (!carp(b, p, r, x + 1, y)) x++; }
    else if (m === "rot") { const nr = (r + 1) & 3; if (!carp(b, p, nr, x, y)) r = nr; else if (!carp(b, p, nr, x - 1, y)) { r = nr; x--; } else if (!carp(b, p, nr, x + 1, y)) { r = nr; x++; } }
    else if (m === "dn" || m === "t") dus();
    else if (m === "drop") { while (!carp(b, p, r, x, y + 1)) y++; dus(); }
  }

  const durum = `b=${b}&p=${p}&r=${r}&x=${x}&y=${y}&sc=${sc}`;
  let kontrol;
  if (bitti) kontrol = `<p class="big">Oyun bitti! Puan: ${sc}</p><p><a class="btn" href="${prefix}/">Tekrar oyna</a></p>`;
  else {
    kontrol = `<p><a class="btn" accesskey="5" href="${prefix}/?${durum}&m=rot">5 Döndür</a></p>
<p><a class="btn" accesskey="4" href="${prefix}/?${durum}&m=l">4 &lt; Sol</a> <a class="btn" accesskey="6" href="${prefix}/?${durum}&m=r">Sağ &gt; 6</a></p>
<p><a class="btn" accesskey="8" href="${prefix}/?${durum}&m=dn">8 İndir</a> <a class="btn" accesskey="0" href="${prefix}/?${durum}&m=drop">0 Bırak</a></p>`;
  }
  const imgUrl = `${prefix}/?${durum}&img=1`;

  const html = `<!DOCTYPE html><html lang="tr"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Tetris</title>
<style>body{background:#10131a;color:#fff;font-family:Arial,sans-serif;text-align:center;padding:6px}
h1{font-size:18px;margin:4px 0;letter-spacing:2px}.ust{font-size:15px;margin-bottom:6px}
.btn{display:inline-block;background:#2a3a52;color:#fff;text-decoration:none;font-size:16px;font-weight:bold;padding:10px 16px;border-radius:8px;margin:3px}
.big{font-size:18px;font-weight:bold;margin:10px}
img{border:2px solid #2a3550}
.not{font-size:12px;color:#8aa6bd;margin-top:8px;line-height:1.5}a{color:#9fc3e0}</style></head><body>
<h1>TETRIS</h1>
<div class="ust">Puan: <b>${sc}</b></div>
<img src="${imgUrl}" width="${W * CELL}" height="${H * CELL}" alt="Tetris">
${kontrol}
<div class="not">Düğmelere bas: Döndür / Sol / Sağ / İndir / Bırak. (Telefonun destekliyorsa 4/6/5/8/0 tuşları da çalışır.)<br><a href="/">Uygulamalar menüsü</a></div>
</body></html>`;
  res.writeHead(200, { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-cache" });
  res.end(html);
};
