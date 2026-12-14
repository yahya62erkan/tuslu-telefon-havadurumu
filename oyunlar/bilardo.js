// Bilardo — JavaScript GEREKTİRMEZ. Açı + güç seçip "VUR"; sunucu fiziği hesaplar,
// topları deliğe sokarsın. Masa tek PNG resim olarak çizilir.
const path = require("path");
const PNG = require(path.join(__dirname, "png.js"));

const W = 200, H = 120, R = 6, PR = 9;
const POCKETS = [[10, 10], [100, 7], [190, 10], [10, 110], [100, 113], [190, 110]];
const COLS = [[245, 245, 245], [228, 80, 70], [240, 200, 60], [80, 150, 240], [150, 100, 220]];
const GUC = [5.5, 8, 11.5], GUCAD = ["Az", "Orta", "Çok"];

function yeniTop() { return [{ x: 46, y: 60 }, { x: 122, y: 60 }, { x: 142, y: 48 }, { x: 142, y: 72 }, { x: 162, y: 60 }].map((p, i) => ({ x: p.x, y: p.y, vx: 0, vy: 0, out: false, c: i })); }
function kodla(bs) { return bs.map((b) => b.out ? "-" : Math.round(b.x) + "_" + Math.round(b.y)).join("."); }
function coz(s) { const parts = (s || "").split("."); const bs = []; for (let i = 0; i < 5; i++) { const p = parts[i] || "-"; if (p === "-") bs.push({ x: 0, y: 0, vx: 0, vy: 0, out: true, c: i }); else { const xy = p.split("_"); bs.push({ x: parseInt(xy[0], 10) || 46, y: parseInt(xy[1], 10) || 60, vx: 0, vy: 0, out: false, c: i }); } } return bs; }

function simule(bs) {
  const FR = 0.986, STOP = 0.08;
  for (let it = 0; it < 4000; it++) {
    let hareket = false;
    for (const b of bs) {
      if (b.out) continue;
      b.x += b.vx; b.y += b.vy; b.vx *= FR; b.vy *= FR;
      if (b.x < R) { b.x = R; b.vx = -b.vx; } if (b.x > W - R) { b.x = W - R; b.vx = -b.vx; }
      if (b.y < R) { b.y = R; b.vy = -b.vy; } if (b.y > H - R) { b.y = H - R; b.vy = -b.vy; }
      if (Math.hypot(b.vx, b.vy) > STOP) hareket = true; else { b.vx = 0; b.vy = 0; }
    }
    for (let i = 0; i < bs.length; i++) for (let j = i + 1; j < bs.length; j++) {
      const a = bs[i], b = bs[j]; if (a.out || b.out) continue;
      const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy);
      if (d > 0 && d < 2 * R) { const nx = dx / d, ny = dy / d; const p = (a.vx - b.vx) * nx + (a.vy - b.vy) * ny; if (p > 0) { a.vx -= p * nx; a.vy -= p * ny; b.vx += p * nx; b.vy += p * ny; } const ov = 2 * R - d; a.x -= nx * ov / 2; a.y -= ny * ov / 2; b.x += nx * ov / 2; b.y += ny * ov / 2; }
    }
    for (const b of bs) { if (b.out) continue; for (const h of POCKETS) if (Math.hypot(b.x - h[0], b.y - h[1]) < PR) { b.out = true; b.vx = 0; b.vy = 0; } }
    if (!hareket) break;
  }
}

function ciz(bs, angle, aim) {
  const im = PNG.raw(W, H);
  PNG.fill(im, 0, 0, W, H, [92, 62, 32]);
  PNG.fill(im, 6, 6, W - 12, H - 12, [30, 100, 55]);
  for (const h of POCKETS) PNG.daire(im, h[0], h[1], PR, [14, 18, 14]);
  if (aim && !bs[0].out) { const rad = angle * Math.PI / 180; for (let d = 12; d < 48; d += 6) PNG.daire(im, bs[0].x + Math.cos(rad) * d, bs[0].y + Math.sin(rad) * d, 1, [255, 255, 255]); }
  for (const b of bs) { if (b.out) continue; PNG.daire(im, b.x, b.y, R, COLS[b.c]); if (b.c === 0) PNG.daire(im, b.x, b.y, 2, [220, 60, 60]); }
  return PNG.toPng(im);
}

module.exports = function (req, res, prefix) {
  const q = {}; (req.url.split("?")[1] || "").split("&").forEach((kv) => { const i = kv.indexOf("="); if (i > 0) q[kv.slice(0, i)] = kv.slice(i + 1); });
  let angle = parseInt(q.a, 10); if (isNaN(angle)) angle = 0;
  let bs = q.b ? coz(q.b) : yeniTop();

  if (q.img === "1") { const buf = ciz(bs, angle, true); res.writeHead(200, { "Content-Type": "image/png", "Cache-Control": "no-cache", "Content-Length": buf.length }); return res.end(buf); }

  let gi = parseInt(q.p, 10); if (isNaN(gi) || gi < 0 || gi > 2) gi = 1;
  let sc = parseInt(q.sc, 10) || 0, mesaj = "";
  const m = q.m;
  if (m === "al") angle = (angle - 12 + 360) % 360;
  else if (m === "ar") angle = (angle + 12) % 360;
  else if (m === "guc") gi = (gi + 1) % 3;
  else if (m === "vur" && !bs[0].out) {
    const rad = angle * Math.PI / 180; bs[0].vx = Math.cos(rad) * GUC[gi]; bs[0].vy = Math.sin(rad) * GUC[gi];
    const once = bs.map((b) => b.out);
    simule(bs);
    let pot = 0; for (let i = 1; i < bs.length; i++) if (bs[i].out && !once[i]) pot++;
    sc += pot;
    if (bs[0].out) { bs[0] = { x: 46, y: 60, vx: 0, vy: 0, out: false, c: 0 }; sc = Math.max(0, sc - 1); mesaj = "Beyaz topu deliğe soktun (-1)"; }
    else if (pot > 0) mesaj = pot + " top deliğe girdi (+" + pot + ")";
    else mesaj = "Iska! Tekrar dene.";
  }
  const kalan = bs.slice(1).filter((b) => !b.out).length;
  const bitti = kalan === 0;
  const durum = `b=${kodla(bs)}&a=${angle}&p=${gi}&sc=${sc}`;
  const imgUrl = `${prefix}/?img=1&b=${kodla(bs)}&a=${angle}`;

  let kontrol;
  if (bitti) kontrol = `<p class="big">Tüm toplar girdi! Puan: ${sc}</p><p><a class="btn" href="${prefix}/">Yeni oyun</a></p>`;
  else kontrol = `<p><a class="btn" href="${prefix}/?${durum}&m=al">&lt; Açı</a> <a class="btn" href="${prefix}/?${durum}&m=ar">Açı &gt;</a></p>
<p><a class="btn" style="background:#52412a" href="${prefix}/?${durum}&m=guc">Güç: ${GUCAD[gi]}</a> <a class="btn" style="background:#1f8a4c" href="${prefix}/?${durum}&m=vur">VUR</a></p>`;

  const html = `<!DOCTYPE html><html lang="tr"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Bilardo</title>
<style>body{background:#10131a;color:#fff;font-family:Arial,sans-serif;text-align:center;padding:8px}
h1{font-size:19px;margin:4px 0}.ust{font-size:14px;margin-bottom:6px}.ust b{color:#ffd24a}
.sonuc{font-size:15px;font-weight:bold;margin:7px 0;color:#9fe0b0;min-height:18px}
.btn{display:inline-block;background:#2a3a52;color:#fff;text-decoration:none;font-size:16px;font-weight:bold;padding:11px 16px;border-radius:8px;margin:4px}
.big{font-size:18px;font-weight:bold;margin:8px}
img{border:3px solid #6a4a2a;border-radius:4px}
.not{font-size:12px;color:#8aa6bd;margin-top:10px;line-height:1.6}a{color:#9fc3e0}</style></head><body>
<h1>BİLARDO</h1>
<div class="ust">Puan: <b>${sc}</b> &nbsp;·&nbsp; Kalan top: <b>${kalan}</b> &nbsp;·&nbsp; Açı: <b>${angle}&deg;</b></div>
<img src="${imgUrl}" width="${W}" height="${H}" alt="Masa">
<div class="sonuc">${mesaj || "Açıyı ayarla, gücü seç, VUR."}</div>
${kontrol}
<div class="not">Beyaz topla renkli topları deliğe sok. Beyazı sokarsan -1.<br><a href="/">Uygulamalar menüsü</a></div>
</body></html>`;
  res.writeHead(200, { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-cache" });
  res.end(html);
};
