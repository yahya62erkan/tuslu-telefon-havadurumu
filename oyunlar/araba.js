// Araba Yarışı — JavaScript GEREKTİRMEZ. Sayfa kendini yeniler (meta refresh),
// her yenilemede arabalar bir sıra iner. Sol/Sağ bağlantılarıyla şerit değiştirilir.
// Durum URL'de taşınır (çerez/JS gerekmez) -> en basit telefonlarda bile çalışır.
const COLS = 3, ROWS = 7;
const YOL = "#3a3f48", ENGEL = "#e03b3b", BEN = "#3b7de0", CARP = "#ff8c3b";

module.exports = function (req, res, prefix) {
  const q = {};
  (req.url.split("?")[1] || "").split("&").forEach((kv) => { const i = kv.indexOf("="); if (i > 0) q[kv.slice(0, i)] = kv.slice(i + 1); });

  let lane = parseInt(q.l, 10); if (isNaN(lane)) lane = 1;
  let rows = (q.r || "");
  let sc = parseInt(q.sc, 10) || 0;
  const yeni = !/^[.\d]{7}$/.test(rows);
  let bitti = false;

  if (yeni) { rows = "......."; lane = 1; sc = 0; }
  else {
    if (q.m === "l" && lane > 0) lane--;
    if (q.m === "r" && lane < COLS - 1) lane++;
    const a = rows.split("");
    for (let i = ROWS - 1; i >= 1; i--) a[i] = a[i - 1];
    a[0] = Math.random() < 0.55 ? String(Math.floor(Math.random() * COLS)) : ".";
    rows = a.join("");
    sc++;
    const alt = rows[ROWS - 1];
    if (alt !== "." && parseInt(alt, 10) === lane) bitti = true;
  }

  // Tablo çiz
  let tablo = '<table border="0" cellspacing="3" cellpadding="0" align="center">';
  for (let i = 0; i < ROWS; i++) {
    tablo += "<tr>";
    for (let c = 0; c < COLS; c++) {
      let renk = YOL;
      const engelVar = rows[i] !== "." && parseInt(rows[i], 10) === c;
      const benVar = i === ROWS - 1 && c === lane;
      if (benVar && engelVar) renk = CARP;
      else if (benVar) renk = BEN;
      else if (engelVar) renk = ENGEL;
      tablo += `<td width="48" height="40" bgcolor="${renk}"></td>`;
    }
    tablo += "</tr>";
  }
  tablo += "</table>";

  const durum = `l=${lane}&r=${rows}&sc=${sc}`;
  let kontrol, refresh = "";
  if (bitti) {
    kontrol = `<p class="big">Çarptın! Puan: ${sc}</p><p><a class="btn" href="${prefix}/">Tekrar oyna</a></p>`;
  } else {
    refresh = `<meta http-equiv="refresh" content="2;url=${prefix}/?${durum}">`;
    kontrol = `<p><a class="btn" href="${prefix}/?${durum}&m=l">&lt; Sol</a> &nbsp; <a class="btn" href="${prefix}/?${durum}&m=r">Sağ &gt;</a></p>`;
  }

  const html = `<!DOCTYPE html><html lang="tr"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">${refresh}
<title>Araba Yarışı</title>
<style>body{background:#10131a;color:#fff;font-family:Arial,sans-serif;text-align:center;padding:8px}
h1{font-size:18px;margin:4px 0}.ust{font-size:15px;margin-bottom:8px}
.btn{display:inline-block;background:#2a3a52;color:#fff;text-decoration:none;font-size:18px;font-weight:bold;padding:12px 20px;border-radius:8px;margin:4px}
.big{font-size:18px;font-weight:bold;margin:10px}
.not{font-size:12px;color:#8aa6bd;margin-top:10px;line-height:1.6}a{color:#9fc3e0}
table{margin:0 auto}</style></head><body>
<h1>ARABA YARIŞI</h1>
<div class="ust">Puan: <b>${sc}</b></div>
${tablo}
${kontrol}
<div class="not">Sayfa 2 saniyede bir iner. Arabalara çarpmadan Sol/Sağ ile şerit değiştir.<br><a href="/">Uygulamalar menüsü</a></div>
</body></html>`;
  res.writeHead(200, { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-cache" });
  res.end(html);
};
