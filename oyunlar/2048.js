// 2048 — JavaScript GEREKTİRMEZ. Her hamle (Yukarı/Aşağı/Sol/Sağ) bağlantıya basınca
// sayfa yenilenir, sunucu yeni durumu çizer. Durum URL'de taşınır. Tuşlu telefonda çalışır.
// Aynı sayılar birleşir; 2048'e ulaşmaya çalış. (Tetris telefonun tarayıcısında JS
// gerektirdiği için çalışmıyordu; bu oyun yenilenerek çalışır.)
const N = 4;
const RENK = { 0: "#2b2f36", 1: "#3c4350", 2: "#4a5aa0", 3: "#4a86a0", 4: "#4aa06e", 5: "#8aa04a", 6: "#a0864a", 7: "#a05a4a", 8: "#a04a7e", 9: "#7e4aa0", 10: "#4a4aa0", 11: "#d6b23a" };

function bosla() { const b = []; for (let i = 0; i < N * N; i++) b.push(0); return b; }
function kodla(b) { return b.map((e) => e.toString(36)).join(""); }
function coz(s) { const b = bosla(); for (let i = 0; i < N * N && i < s.length; i++) { const v = parseInt(s[i], 36); b[i] = isNaN(v) ? 0 : v; } return b; }
function ekle(b) { const bos = []; for (let i = 0; i < b.length; i++) if (!b[i]) bos.push(i); if (!bos.length) return false; b[bos[Math.floor(Math.random() * bos.length)]] = Math.random() < 0.9 ? 1 : 2; return true; }

// Bir satırı sola kaydır+birleştir; [yeniSatır, puan, degisti]
function kaydir(satir) {
  const a = satir.filter((x) => x > 0);
  let puan = 0;
  for (let i = 0; i < a.length - 1; i++) if (a[i] === a[i + 1]) { a[i]++; puan += Math.pow(2, a[i]); a.splice(i + 1, 1); }
  while (a.length < N) a.push(0);
  const degisti = a.join(",") !== satir.join(",");
  return [a, puan, degisti];
}
function satirAl(b, r) { const s = []; for (let c = 0; c < N; c++) s.push(b[r * N + c]); return s; }
function satirKoy(b, r, s) { for (let c = 0; c < N; c++) b[r * N + c] = s[c]; }
function sutunAl(b, c) { const s = []; for (let r = 0; r < N; r++) s.push(b[r * N + c]); return s; }
function sutunKoy(b, c, s) { for (let r = 0; r < N; r++) b[r * N + c] = s[r]; }

function hamle(b, yon) {
  let puan = 0, degisti = false;
  if (yon === "l" || yon === "r") {
    for (let r = 0; r < N; r++) {
      let s = satirAl(b, r); if (yon === "r") s.reverse();
      const [ns, p, d] = kaydir(s); if (yon === "r") ns.reverse();
      satirKoy(b, r, ns); puan += p; degisti = degisti || d;
    }
  } else {
    for (let c = 0; c < N; c++) {
      let s = sutunAl(b, c); if (yon === "d") s.reverse();
      const [ns, p, d] = kaydir(s); if (yon === "d") ns.reverse();
      sutunKoy(b, c, ns); puan += p; degisti = degisti || d;
    }
  }
  return [puan, degisti];
}
function biterMi(b) {
  for (let i = 0; i < b.length; i++) if (!b[i]) return false;
  for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) {
    const v = b[r * N + c];
    if (c < N - 1 && v === b[r * N + c + 1]) return false;
    if (r < N - 1 && v === b[(r + 1) * N + c]) return false;
  }
  return true;
}

module.exports = function (req, res, prefix) {
  const q = {};
  (req.url.split("?")[1] || "").split("&").forEach((kv) => { const i = kv.indexOf("="); if (i > 0) q[kv.slice(0, i)] = kv.slice(i + 1); });

  let b, sc = parseInt(q.sc, 10) || 0;
  const yeni = !/^[0-9a-z]{16}$/.test(q.b || "");
  if (yeni) { b = bosla(); ekle(b); ekle(b); sc = 0; }
  else {
    b = coz(q.b);
    if (q.m) {
      const [puan, degisti] = hamle(b, q.m);
      if (degisti) { sc += puan; ekle(b); }
    }
  }
  const bitti = biterMi(b);

  let tablo = '<table border="0" cellspacing="4" cellpadding="0" align="center">';
  for (let r = 0; r < N; r++) {
    tablo += "<tr>";
    for (let c = 0; c < N; c++) {
      const e = b[r * N + c];
      const renk = RENK[e] || "#d6b23a";
      const yazi = e ? Math.pow(2, e) : "";
      const boyut = e >= 7 ? 18 : 22;
      tablo += `<td width="60" height="60" bgcolor="${renk}" align="center"><font color="#ffffff" size="4"><b style="font-size:${boyut}px">${yazi}</b></font></td>`;
    }
    tablo += "</tr>";
  }
  tablo += "</table>";

  const durum = `b=${kodla(b)}&sc=${sc}`;
  let kontrol;
  if (bitti) {
    kontrol = `<p class="big">Oyun bitti! Puan: ${sc}</p><p><a class="btn" href="${prefix}/">Tekrar oyna</a></p>`;
  } else {
    kontrol = `<p><a class="btn" href="${prefix}/?${durum}&m=u">Yukarı</a></p>
<p><a class="btn" href="${prefix}/?${durum}&m=l">&lt; Sol</a> <a class="btn" href="${prefix}/?${durum}&m=r">Sağ &gt;</a></p>
<p><a class="btn" href="${prefix}/?${durum}&m=d">Aşağı</a></p>`;
  }

  const html = `<!DOCTYPE html><html lang="tr"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>2048</title>
<style>body{background:#10131a;color:#fff;font-family:Arial,sans-serif;text-align:center;padding:8px}
h1{font-size:20px;margin:4px 0}.ust{font-size:15px;margin-bottom:8px}
.btn{display:inline-block;background:#2a3a52;color:#fff;text-decoration:none;font-size:18px;font-weight:bold;padding:12px 22px;border-radius:8px;margin:3px}
.big{font-size:18px;font-weight:bold;margin:10px}
.not{font-size:12px;color:#8aa6bd;margin-top:10px;line-height:1.6}a{color:#9fc3e0}
table{margin:0 auto}</style></head><body>
<h1>2048</h1>
<div class="ust">Puan: <b>${sc}</b></div>
${tablo}
${kontrol}
<div class="not">Aynı sayılar birleşir. 2048'e ulaşmaya çalış.<br><a href="/">Uygulamalar menüsü</a></div>
</body></html>`;
  res.writeHead(200, { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-cache" });
  res.end(html);
};
