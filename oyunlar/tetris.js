// Tetris — JavaScript GEREKTİRMEZ. Hava durumu gibi sunucuda çalışır, sayfa
// yenilenerek taş düşer; Sol/Sağ/Döndür/İndir/Bırak bağlantılarıyla oynanır.
// Durum URL'de taşınır. Tuşlu telefonun tarayıcısında çalışır.
const W = 10, H = 16;
const RENK = ["#13161f", "#2ab7d6", "#d6c62a", "#a24bd6", "#3cd66b", "#d64b4b", "#4b6bd6", "#d6904b"];
const SHAPES = [
  [[1, 1, 1, 1]],
  [[1, 1], [1, 1]],
  [[0, 1, 0], [1, 1, 1]],
  [[0, 1, 1], [1, 1, 0]],
  [[1, 1, 0], [0, 1, 1]],
  [[1, 0, 0], [1, 1, 1]],
  [[0, 0, 1], [1, 1, 1]],
];

function dondur(sh) {
  const r = [];
  for (let x = 0; x < sh[0].length; x++) { r[x] = []; for (let y = sh.length - 1; y >= 0; y--) r[x].push(sh[y][x]); }
  return r;
}
function sekil(tip, rot) { let s = SHAPES[tip]; for (let i = 0; i < (rot & 3); i++) s = dondur(s); return s; }
function hucreler(tip, rot) {
  const s = sekil(tip, rot), out = [];
  for (let y = 0; y < s.length; y++) for (let x = 0; x < s[y].length; x++) if (s[y][x]) out.push([y, x]);
  return out;
}
function carp(b, tip, rot, px, py) {
  const hs = hucreler(tip, rot);
  for (const h of hs) {
    const ny = py + h[0], nx = px + h[1];
    if (nx < 0 || nx >= W || ny >= H) return true;
    if (ny >= 0 && b[ny * W + nx] !== "0") return true;
  }
  return false;
}
function yerlestir(b, tip, rot, px, py) {
  const arr = b.split("");
  for (const h of hucreler(tip, rot)) { const ny = py + h[0], nx = px + h[1]; if (ny >= 0) arr[ny * W + nx] = String(tip + 1); }
  return arr.join("");
}
function satirSil(b) {
  let rows = [];
  for (let y = 0; y < H; y++) rows.push(b.slice(y * W, y * W + W));
  let kalan = rows.filter((r) => r.indexOf("0") >= 0);
  const silinen = H - kalan.length;
  while (kalan.length < H) kalan.unshift("0000000000");
  return [kalan.join(""), silinen];
}
function randTip() { return Math.floor(Math.random() * 7); }

module.exports = function (req, res, prefix) {
  const q = {};
  (req.url.split("?")[1] || "").split("&").forEach((kv) => { const i = kv.indexOf("="); if (i > 0) q[kv.slice(0, i)] = kv.slice(i + 1); });

  let b = q.b, p = parseInt(q.p, 10), r = parseInt(q.r, 10) || 0, x = parseInt(q.x, 10), y = parseInt(q.y, 10), sc = parseInt(q.sc, 10) || 0;
  let bitti = false;
  const yeniOyun = !/^[0-7]{160}$/.test(b || "") || isNaN(p);

  if (yeniOyun) {
    b = ""; for (let i = 0; i < W * H; i++) b += "0";
    p = randTip(); r = 0; x = 3; y = 0; sc = 0;
    if (carp(b, p, r, x, y)) bitti = true;
  } else {
    const m = q.m;
    const dus = () => { // bir sıra indir; olmazsa kilitle + yeni taş
      if (!carp(b, p, r, x, y + 1)) { y++; }
      else {
        b = yerlestir(b, p, r, x, y);
        const [nb, sil] = satirSil(b); b = nb; sc += sil * 10;
        p = randTip(); r = 0; x = 3; y = 0;
        if (carp(b, p, r, x, y)) bitti = true;
      }
    };
    if (m === "l") { if (!carp(b, p, r, x - 1, y)) x--; }
    else if (m === "r") { if (!carp(b, p, r, x + 1, y)) x++; }
    else if (m === "rot") {
      const nr = (r + 1) & 3;
      if (!carp(b, p, nr, x, y)) r = nr;
      else if (!carp(b, p, nr, x - 1, y)) { r = nr; x--; }
      else if (!carp(b, p, nr, x + 1, y)) { r = nr; x++; }
    }
    else if (m === "dn" || m === "t") { dus(); }
    else if (m === "drop") { while (!carp(b, p, r, x, y + 1)) y++; dus(); }
  }

  // Çizim: yerleşmiş + mevcut taş
  const goster = b.split("");
  if (!bitti) for (const h of hucreler(p, r)) { const ny = y + h[0], nx = x + h[1]; if (ny >= 0) goster[ny * W + nx] = String(p + 1); }

  let tablo = '<table border="0" cellspacing="1" cellpadding="0" align="center" bgcolor="#000000">';
  for (let yy = 0; yy < H; yy++) {
    tablo += "<tr>";
    for (let xx = 0; xx < W; xx++) tablo += `<td width="15" height="15" bgcolor="${RENK[parseInt(goster[yy * W + xx], 10)]}"></td>`;
    tablo += "</tr>";
  }
  tablo += "</table>";

  const durum = `b=${b}&p=${p}&r=${r}&x=${x}&y=${y}&sc=${sc}`;
  let kontrol, refresh = "";
  if (bitti) {
    kontrol = `<p class="big">Oyun bitti! Puan: ${sc}</p><p><a class="btn" href="${prefix}/">Tekrar oyna</a></p>`;
  } else {
    refresh = `<meta http-equiv="refresh" content="3;url=${prefix}/?${durum}&m=t">`;
    kontrol =
      `<p><a class="btn" href="${prefix}/?${durum}&m=rot">Döndür</a></p>
<p><a class="btn" href="${prefix}/?${durum}&m=l">&lt; Sol</a> <a class="btn" href="${prefix}/?${durum}&m=r">Sağ &gt;</a></p>
<p><a class="btn" href="${prefix}/?${durum}&m=dn">İndir</a> <a class="btn" href="${prefix}/?${durum}&m=drop">Bırak</a></p>`;
  }

  const html = `<!DOCTYPE html><html lang="tr"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">${refresh}
<title>Tetris</title>
<style>body{background:#10131a;color:#fff;font-family:Arial,sans-serif;text-align:center;padding:6px}
h1{font-size:18px;margin:4px 0;letter-spacing:2px}.ust{font-size:15px;margin-bottom:6px}
.btn{display:inline-block;background:#2a3a52;color:#fff;text-decoration:none;font-size:16px;font-weight:bold;padding:10px 16px;border-radius:8px;margin:3px}
.big{font-size:18px;font-weight:bold;margin:10px}
.not{font-size:12px;color:#8aa6bd;margin-top:8px;line-height:1.5}a{color:#9fc3e0}
table{margin:0 auto}</style></head><body>
<h1>TETRIS</h1>
<div class="ust">Puan: <b>${sc}</b></div>
${tablo}
${kontrol}
<div class="not">Sayfa 3 sn'de bir taş iner. Döndür/Sol/Sağ/İndir/Bırak ile oyna.<br><a href="/">Uygulamalar menüsü</a></div>
</body></html>`;
  res.writeHead(200, { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-cache" });
  res.end(html);
};
