// Gemini Sohbet — sunucu, Google Gemini API'sine bağlanır, cevabı telefona getirir.
// API anahtari: Render'da GEMINI_API_KEY ortam degiskenine konur (koda yazilmaz).
const http = require("http"), https = require("https");

const PORT = process.env.PORT || 3002;
const KEY = process.env.GEMINI_API_KEY || "";

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

function govde(req) {
  return new Promise((res) => { let d = ""; req.on("data", (c) => { d += c; if (d.length > 1e5) req.destroy(); }); req.on("end", () => res(d)); });
}

// Google'daki modelleri listele, en uygun (flash) olani otomatik sec
let modelCache = process.env.GEMINI_MODEL || null;
function listele() {
  return new Promise((resolve, reject) => {
    https.get("https://generativelanguage.googleapis.com/v1beta/models?key=" + encodeURIComponent(KEY), (r) => {
      let d = ""; r.on("data", (c) => d += c);
      r.on("end", () => { try { resolve(JSON.parse(d)); } catch { reject(new Error("Model listesi okunamadı")); } });
    }).on("error", reject);
  });
}
async function modelListesi() {
  if (process.env.GEMINI_MODEL) return [process.env.GEMINI_MODEL];
  if (modelCache) return modelCache;
  const j = await listele();
  if (j.error) throw new Error(j.error.message || "Anahtar hatası");
  const names = (j.models || [])
    .filter((m) => (m.supportedGenerationMethods || []).indexOf("generateContent") >= 0)
    .map((m) => m.name.replace(/^models\//, ""));
  if (!names.length) throw new Error("Kullanılabilir model yok (anahtarı kontrol et)");
  const skor = (n) => {
    let s = 0;
    if (/-latest$/.test(n)) s += 1000;
    if (/^gemini-\d+(\.\d+)?-flash$/.test(n)) s += 500;
    const m = n.match(/gemini-(\d+)(?:\.(\d+))?/); if (m) s += parseInt(m[1]) * 10 + parseInt(m[2] || 0);
    if (/flash/i.test(n)) s += 30;
    if (/exp|preview|thinking|vision|image|tts|embedding|lite|8b/i.test(n)) s -= 100;
    return s;
  };
  names.sort((a, b) => skor(b) - skor(a));
  modelCache = names.slice(0, 4); // en iyi birkaç model (yoğunlukta sırayla denenir)
  return modelCache;
}

function istek(model, soru) {
  return new Promise((resolve, reject) => {
    const data = JSON.stringify({ contents: [{ parts: [{ text: soru }] }] });
    const opt = {
      host: "generativelanguage.googleapis.com",
      path: "/v1beta/models/" + model + ":generateContent?key=" + encodeURIComponent(KEY),
      method: "POST",
      headers: { "Content-Type": "application/json", "Content-Length": Buffer.byteLength(data) },
    };
    const r = https.request(opt, (resp) => {
      let d = ""; resp.on("data", (c) => d += c);
      resp.on("end", () => {
        let j;
        try { j = JSON.parse(d); } catch { return reject(new Error("Yanıt okunamadı (HTTP " + resp.statusCode + ")")); }
        if (j.error) return reject(new Error(j.error.message || ("API hatası HTTP " + resp.statusCode)));
        try {
          const t = j.candidates[0].content.parts.map((p) => p.text || "").join("");
          resolve(t || "(boş cevap)");
        } catch { reject(new Error("Cevap çözülemedi")); }
      });
    });
    r.on("error", reject);
    r.setTimeout(25000, () => r.destroy(new Error("Zaman aşımı (25 sn)")));
    r.write(data); r.end();
  });
}

const bekle = (ms) => new Promise((r) => setTimeout(r, ms));
const yogun = (m) => /high demand|overloaded|unavailable|try again|temporarily|503|rate limit|quota|resource.?exhaust/i.test(m || "");
const yokHata = (m) => /not found|not supported|404|unsupported/i.test(m || "");

// Model otomatik; yoğunsa (503) birkaç kez tekrar dener, olmazsa sıradaki modele geçer.
async function sor(soru) {
  let liste = await modelListesi();
  let son = "Bilinmeyen hata";
  for (let mi = 0; mi < liste.length; mi++) {
    const model = liste[mi];
    for (let deneme = 0; deneme < 3; deneme++) {
      try { return await istek(model, soru); }
      catch (e) {
        son = e.message || String(e);
        if (yogun(son)) { if (deneme < 2) { await bekle(1500); continue; } break; } // sıradaki model
        if (yokHata(son)) { if (!process.env.GEMINI_MODEL) { modelCache = null; } break; } // sıradaki model
        throw e; // başka hata (ör. anahtar) -> dur
      }
    }
  }
  if (yogun(son)) throw new Error("Gemini şu an çok yoğun. Birkaç dakika sonra tekrar dene.");
  throw new Error(son);
}

function sayfa(soru, cevap, hataMsg) {
  let kutu = "";
  if (hataMsg) kutu = `<div class="hata">${esc(hataMsg)}</div>`;
  else if (cevap) kutu = `<div class="soru">${esc(soru)}</div><div class="cevap">${esc(cevap).replace(/\n/g, "<br>")}</div>`;
  const anahtarNot = KEY ? "" : `<div class="hata">Gemini anahtarı ayarlı değil. Render → Environment → GEMINI_API_KEY ekle.</div>`;
  return `<!DOCTYPE html><html lang="tr"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Gemini Sohbet</title>
<style>*{box-sizing:border-box;margin:0;padding:0}
body{background:#121a16;color:#fff;font-family:Arial,sans-serif;padding:10px;text-align:center}
h1{font-size:19px;margin:6px 0 10px}
.soru{background:#1f4a3a;border-radius:12px 12px 12px 2px;padding:10px 12px;margin:0 0 6px auto;max-width:90%;text-align:left;font-size:15px}
.cevap{background:#20303a;border-radius:12px 12px 2px 12px;padding:12px;margin:0 auto 12px 0;max-width:95%;text-align:left;font-size:15px;line-height:1.5}
.hata{background:#5a1d1d;border-radius:10px;padding:10px;margin-bottom:12px;font-size:13px}
textarea{width:100%;height:64px;padding:10px;font-size:16px;border-radius:10px;border:0;resize:none}
.satir{display:flex;gap:6px;margin-top:8px}
button{flex:1;padding:13px;font-size:16px;font-weight:bold;border:0;border-radius:10px;color:#fff;cursor:pointer}
.sor{background:#1f8a4c}.mik{background:#2a4a52;flex:0 0 96px}
.not{font-size:11px;color:#7fa8c9;margin-top:12px;line-height:1.6}
a{color:#9fc3e0;text-decoration:none}
</style></head><body>
<h1>Gemini Sohbet</h1>
${anahtarNot}
${kutu}
<form method="POST" action="/">
  <textarea id="soru" name="soru" placeholder="Sorunu yaz..." autofocus></textarea>
  <div class="satir">
    <button type="button" class="mik" onclick="mikrofon()">Konuş</button>
    <button type="submit" class="sor">Sor</button>
  </div>
</form>
<div class="not" id="durum"></div>
<div class="not"><a href="/">&#8962; Uygulamalar menüsü</a></div>
<script>
function mikrofon(){
  var SR=window.SpeechRecognition||window.webkitSpeechRecognition;
  if(!SR){document.getElementById("durum").textContent="Bu telefonun tarayıcısı sesle konuşmayı desteklemiyor. Yazarak sor.";return;}
  try{
    var r=new SR();r.lang="tr-TR";r.interimResults=false;
    document.getElementById("durum").textContent="Dinliyorum... konuş";
    r.onresult=function(e){document.getElementById("soru").value=e.results[0][0].transcript;document.getElementById("durum").textContent="Yazıldı. 'Sor'a bas.";};
    r.onerror=function(ev){document.getElementById("durum").textContent="Mikrofon çalışmadı ("+ev.error+"). Yazarak sor.";};
    r.start();
  }catch(err){document.getElementById("durum").textContent="Mikrofon açılamadı. Yazarak sor.";}
}
</script>
</body></html>`;
}

const handler = async (req, res) => {
  const html = (s) => { res.writeHead(200, { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-cache" }); res.end(s); };
  if (req.url === "/favicon.ico") { res.writeHead(204); return res.end(); }
  if (req.method === "POST") {
    const b = await govde(req);
    const soru = (new URLSearchParams(b).get("soru") || "").trim();
    if (!soru) return html(sayfa("", "", ""));
    if (!KEY) return html(sayfa(soru, "", "Gemini anahtarı yok (GEMINI_API_KEY)."));
    try { const c = await sor(soru); html(sayfa(soru, c, "")); }
    catch (e) { html(sayfa(soru, "", e.message || "Hata")); }
    return;
  }
  html(sayfa("", "", ""));
};
if (require.main === module) http.createServer(handler).listen(PORT, () => console.log(`Gemini calisiyor: http://localhost:${PORT}`));
else module.exports = handler;
