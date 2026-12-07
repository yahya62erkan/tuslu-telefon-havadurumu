// Okul Tatili — resmî takvim + kar tatili (tuşlu telefon için basit web sayfası)
// Resmî tatiller tatiller.json dosyasından okunur (oradan düzenle).
// Kar tatili: valilik duyurusu olunca, sunucuyu çalıştıran kişi /yonet sayfasından işaretler.
const http = require("http"), fs = require("fs"), path = require("path"), url = require("url");

const PORT = process.env.PORT || 3001;
const PIN = process.env.PIN || "1234"; // /yonet sayfasının şifresi — istersen değiştir
const TATIL_DOSYA = path.join(__dirname, "tatiller.json");
const KAR_DOSYA = path.join(__dirname, "kar.json"); // kar tatili durumu burada saklanır

const GUNLER = ["Pazar", "Pazartesi", "Salı", "Çarşamba", "Perşembe", "Cuma", "Cumartesi"];
const AYLAR = ["Ocak", "Şubat", "Mart", "Nisan", "Mayıs", "Haziran", "Temmuz", "Ağustos", "Eylül", "Ekim", "Kasım", "Aralık"];
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

// İstanbul saatine göre bugünün tarihi (YYYY-AA-GG)
function bugunISO(ekGun = 0) {
  const now = new Date(Date.now() + ekGun * 86400e3);
  const s = now.toLocaleDateString("en-CA", { timeZone: "Europe/Istanbul" }); // 2026-12-07
  return s;
}
const parse = (iso) => { const [y, m, d] = iso.split("-").map(Number); return new Date(y, m - 1, d); };
function uzunTarih(iso) { const d = parse(iso); return `${d.getDate()} ${AYLAR[d.getMonth()]} ${GUNLER[d.getDay()]}`; }
function gunFarki(iso) { const a = parse(bugunISO()), b = parse(iso); return Math.round((b - a) / 86400e3); }

function tatilleriOku() {
  try { return JSON.parse(fs.readFileSync(TATIL_DOSYA, "utf8")).tatiller || []; } catch { return []; }
}
function karOku() {
  try { return JSON.parse(fs.readFileSync(KAR_DOSYA, "utf8")); } catch { return { gunler: [] }; }
}
function karYaz(o) { fs.writeFileSync(KAR_DOSYA, JSON.stringify(o, null, 2)); }
const karMi = (iso) => karOku().gunler.includes(iso);

// Hafta sonu mu?
function haftaSonu(iso) { const g = parse(iso).getDay(); return g === 0 || g === 6; }
// O gün hangi resmî tatile denk geliyor? (yoksa null)
function resmiTatil(iso) {
  for (const t of tatilleriOku()) if (iso >= t.bas && iso <= t.bit) return t.ad;
  return null;
}
// Bir günün durumu: {tip, ad}  tip: kar | resmi | haftasonu | okul
function gunDurum(iso) {
  if (karMi(iso)) return { tip: "kar", ad: "Kar Tatili" };
  const r = resmiTatil(iso); if (r) return { tip: "resmi", ad: r };
  if (haftaSonu(iso)) return { tip: "haftasonu", ad: "Hafta sonu" };
  return { tip: "okul", ad: "Okul var" };
}

// Sonraki tatili bul (bugünden sonra okulun kapalı olacağı ilk gün — hafta sonu hariç)
function sonrakiTatil() {
  const bugun = bugunISO();
  for (const t of tatilleriOku().slice().sort((a, b) => a.bas.localeCompare(b.bas))) {
    if (t.bit >= bugun) return t;
  }
  return null;
}

function anaSayfa() {
  const bugun = bugunISO(), yarin = bugunISO(1);
  const bd = gunDurum(bugun), yd = gunDurum(yarin);

  // Büyük durum kutusu (bugün)
  let renk, baslik, altyazi;
  if (bd.tip === "kar") { renk = "#b1122a"; baslik = "BUGÜN OKULLAR TATİL"; altyazi = "❄️ Kar Tatili"; }
  else if (bd.tip === "resmi") { renk = "#1d5fb0"; baslik = "Bugün okul yok"; altyazi = bd.ad; }
  else if (bd.tip === "haftasonu") { renk = "#1d5fb0"; baslik = "Bugün okul yok"; altyazi = "Hafta sonu"; }
  else { renk = "#1f8a4c"; baslik = "Bugün okul VAR"; altyazi = "Normal gün"; }

  // Yarın satırı
  let yarinKutu = "";
  if (yd.tip === "kar") yarinKutu = `<div class="yarin kar">Yarın: ❄️ KAR TATİLİ</div>`;
  else if (yd.tip === "resmi") yarinKutu = `<div class="yarin yok">Yarın: Okul yok (${esc(yd.ad)})</div>`;
  else if (yd.tip === "haftasonu") yarinKutu = `<div class="yarin yok">Yarın: Hafta sonu</div>`;
  else yarinKutu = `<div class="yarin var">Yarın: Okul var</div>`;

  // Sonraki tatil
  const st = sonrakiTatil();
  let sonraki = "";
  if (st) {
    const kalan = gunFarki(st.bas);
    const ne = kalan <= 0 ? "şu an sürüyor" : kalan === 1 ? "yarın başlıyor" : kalan + " gün sonra";
    sonraki = `<div class="kart"><div class="kbaslik">Sonraki resmî tatil</div>
      <div class="ktatil">${esc(st.ad)}</div>
      <div class="ktarih">${uzunTarih(st.bas)}${st.bas !== st.bit ? " – " + uzunTarih(st.bit) : ""}</div>
      <div class="kkalan">${ne}</div></div>`;
  }

  // Yaklaşan tatiller listesi
  const bugunISO_ = bugun;
  const yaklasan = tatilleriOku().filter((t) => t.bit >= bugunISO_).sort((a, b) => a.bas.localeCompare(b.bas)).slice(0, 6);
  let liste = "";
  for (const t of yaklasan) {
    liste += `<tr><td class="lt">${esc(t.ad)}</td><td class="lg">${uzunTarih(t.bas)}</td></tr>`;
  }

  return `<!DOCTYPE html><html lang="tr"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="refresh" content="3600">
<title>Okul Tatili</title>
<style>
*{box-sizing:border-box;margin:0;padding:0}
body{background:#12212e;color:#fff;font-family:Arial,sans-serif;padding:10px;text-align:center}
.tarih{font-size:14px;color:#9fc3e0;margin-bottom:8px}
.durum{background:${renk};border-radius:14px;padding:18px 10px;margin-bottom:10px}
.durum .b{font-size:22px;font-weight:bold;line-height:1.2}
.durum .a{font-size:17px;margin-top:6px;color:#eaf4ff}
.yarin{border-radius:12px;padding:12px;margin-bottom:12px;font-size:17px;font-weight:bold}
.yarin.kar{background:#b1122a}
.yarin.yok{background:#1d5fb0}
.yarin.var{background:#1f8a4c}
.kart{background:#1b3447;border-radius:14px;padding:14px;margin-bottom:12px}
.kbaslik{font-size:13px;color:#9fc3e0}
.ktatil{font-size:19px;font-weight:bold;margin:4px 0}
.ktarih{font-size:14px;color:#cfe4f5}
.kkalan{font-size:15px;color:#ffd37a;font-weight:bold;margin-top:6px}
table{width:100%;border-collapse:collapse;background:#1b3447;border-radius:14px;overflow:hidden}
td{padding:9px 10px;font-size:14px;border-top:1px solid #244763;text-align:left}
tr:first-child td{border-top:0}
.lg{text-align:right;color:#cfe4f5;white-space:nowrap}
.baslik{font-size:20px;font-weight:bold;margin-bottom:10px}
.not{font-size:11px;color:#7fa8c9;margin-top:12px;line-height:1.5}
</style></head><body>
<div class="baslik">Okul Tatili</div>
<div class="tarih">Bugün ${uzunTarih(bugun)}</div>
<div class="durum"><div class="b">${baslik}</div><div class="a">${esc(altyazi)}</div></div>
${yarinKutu}
${sonraki}
<div class="baslik" style="font-size:16px;margin:4px 0 8px">Yaklaşan Tatiller</div>
<table>${liste || '<tr><td>Kayıtlı tatil yok</td></tr>'}</table>
<div class="not">Kar tatilleri otomatik bilinmez; valilik duyurunca sunucuyu açan kişi işaretler.<br>Sayfa saatte bir kendini yeniler.</div>
</body></html>`;
}

/* ---- Yönetim sayfası: kar tatilini işaretle ---- */
function yonetSayfa(mesaj) {
  const bugun = bugunISO(), yarin = bugunISO(1);
  const bKar = karMi(bugun), yKar = karMi(yarin);
  return `<!DOCTYPE html><html lang="tr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Yönetim</title>
<style>*{box-sizing:border-box;margin:0;padding:0}body{background:#12212e;color:#fff;font-family:Arial;padding:14px;text-align:center}
.baslik{font-size:20px;font-weight:bold;margin-bottom:4px}.alt{font-size:13px;color:#9fc3e0;margin-bottom:16px}
form{margin-bottom:14px}input[type=password]{padding:10px;font-size:16px;border-radius:8px;border:0;width:100%;max-width:260px}
.d{font-size:15px;margin:12px 0}
button{display:block;width:100%;max-width:300px;margin:8px auto;padding:14px;font-size:16px;font-weight:bold;border:0;border-radius:10px;color:#fff;cursor:pointer}
.ac{background:#b1122a}.kapat{background:#555}
.mesaj{background:#1f8a4c;border-radius:8px;padding:10px;margin-bottom:14px;font-size:14px}
.geri{color:#9fc3e0;font-size:14px;display:inline-block;margin-top:14px}
</style></head><body>
<div class="baslik">Kar Tatili Yönetimi</div>
<div class="alt">Valilik tatil duyurunca buradan işaretle.</div>
${mesaj ? `<div class="mesaj">${esc(mesaj)}</div>` : ""}
<div class="d">Bugün (${uzunTarih(bugun)}): <b>${bKar ? "KAR TATİLİ ❄️" : "okul var"}</b></div>
<form method="POST" action="/yonet">
  <input type="hidden" name="gun" value="bugun"><input type="hidden" name="yeni" value="${bKar ? "0" : "1"}">
  <input type="password" name="pin" placeholder="Şifre" required>
  <button class="${bKar ? "kapat" : "ac"}">${bKar ? "Bugünü OKUL VAR yap" : "Bugünü KAR TATİLİ yap"}</button>
</form>
<div class="d">Yarın (${uzunTarih(yarin)}): <b>${yKar ? "KAR TATİLİ ❄️" : "okul var"}</b></div>
<form method="POST" action="/yonet">
  <input type="hidden" name="gun" value="yarin"><input type="hidden" name="yeni" value="${yKar ? "0" : "1"}">
  <input type="password" name="pin" placeholder="Şifre" required>
  <button class="${yKar ? "kapat" : "ac"}">${yKar ? "Yarını OKUL VAR yap" : "Yarını KAR TATİLİ yap"}</button>
</form>
<a class="geri" href="/">&larr; Ana sayfayı gör</a>
</body></html>`;
}

function govde(req) {
  return new Promise((res) => { let d = ""; req.on("data", (c) => { d += c; if (d.length > 1e4) req.destroy(); }); req.on("end", () => res(d)); });
}

const handler = async (req, res) => {
  const u = url.parse(req.url).pathname;
  const html = (s, code = 200) => { res.writeHead(code, { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-cache" }); res.end(s); };
  if (u === "/favicon.ico") { res.writeHead(204); return res.end(); }
  if (u === "/yonet") {
    if (req.method === "POST") {
      const b = await govde(req); const p = new URLSearchParams(b);
      if (p.get("pin") !== PIN) return html(yonetSayfa("Şifre yanlış."));
      const gun = p.get("gun") === "yarin" ? bugunISO(1) : bugunISO();
      const o = karOku(); o.gunler = o.gunler || [];
      if (p.get("yeni") === "1") { if (!o.gunler.includes(gun)) o.gunler.push(gun); }
      else o.gunler = o.gunler.filter((x) => x !== gun);
      // Geçmiş günleri temizle
      o.gunler = o.gunler.filter((x) => x >= bugunISO());
      karYaz(o);
      return html(yonetSayfa("Kaydedildi ✓"));
    }
    return html(yonetSayfa(""));
  }
  html(anaSayfa());
};
if (require.main === module) http.createServer(handler).listen(PORT, () => console.log(`Okul Tatili calisiyor: http://localhost:${PORT}`));
else module.exports = handler;
