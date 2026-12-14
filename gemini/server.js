// Gemini Sohbet — sunucu, Google Gemini API'sine bağlanır, cevabı telefona getirir.
// API anahtari: Render'da GEMINI_API_KEY ortam degiskenine konur (koda yazilmaz).
const http = require("http"), https = require("https");

const PORT = process.env.PORT || 3002;
const KEY = process.env.GEMINI_API_KEY || "";

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

function govde(req) {
  return new Promise((res) => { let d = ""; req.on("data", (c) => { d += c; if (d.length > 1e5) req.destroy(); }); req.on("end", () => res(d)); });
}

// Bilinen hızlı modeller (ListModels turuna gerek kalmadan doğrudan denenir)
const ADAYLAR = ["gemini-3.5-flash-lite", "gemini-3.5-flash", "gemini-flash-latest", "gemini-2.0-flash", "gemini-1.5-flash"];
let calisanModel = process.env.GEMINI_MODEL || null; // ilk çalışan model burada tutulur

function listele() {
  return new Promise((resolve, reject) => {
    const r = https.get("https://generativelanguage.googleapis.com/v1beta/models?key=" + encodeURIComponent(KEY), (resp) => {
      let d = ""; resp.on("data", (c) => d += c);
      resp.on("end", () => { try { resolve(JSON.parse(d)); } catch { reject(new Error("Model listesi okunamadı")); } });
    });
    r.on("error", reject); r.setTimeout(12000, () => r.destroy(new Error("Model listesi zaman aşımı")));
  });
}
async function kesfet() { // adaylar tutmazsa: Google'dan listeyi çek
  const j = await listele();
  if (j.error) throw new Error(j.error.message || "Anahtar hatası");
  const names = (j.models || []).filter((m) => (m.supportedGenerationMethods || []).indexOf("generateContent") >= 0).map((m) => m.name.replace(/^models\//, ""));
  if (!names.length) throw new Error("Kullanılabilir model yok (anahtarı kontrol et)");
  const skor = (n) => { let s = 0; if (/-latest$/.test(n)) s += 1000; if (/^gemini-\d+(\.\d+)?-flash$/.test(n)) s += 500; const m = n.match(/gemini-(\d+)(?:\.(\d+))?/); if (m) s += parseInt(m[1]) * 10 + parseInt(m[2] || 0); if (/flash/i.test(n)) s += 30; if (/exp|preview|thinking|vision|image|tts|embedding|lite|8b/i.test(n)) s -= 100; return s; };
  names.sort((a, b) => skor(b) - skor(a));
  return names.slice(0, 4);
}

function istek(model, soru) {
  return new Promise((resolve, reject) => {
    const data = JSON.stringify({ contents: [{ parts: [{ text: soru }] }], generationConfig: { maxOutputTokens: 800 } });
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
        try { const t = j.candidates[0].content.parts.map((p) => p.text || "").join(""); resolve(t || "(boş cevap)"); }
        catch { reject(new Error("Cevap çözülemedi")); }
      });
    });
    r.on("error", reject);
    r.setTimeout(30000, () => r.destroy(new Error("Zaman aşımı")));
    r.write(data); r.end();
  });
}

const bekle = (ms) => new Promise((r) => setTimeout(r, ms));
const yogun = (m) => /high demand|overloaded|unavailable|try again|temporarily|503|rate limit|quota|resource.?exhaust/i.test(m || "");
const yokHata = (m) => /not found|not supported|404|unsupported|no longer available|not available|deprecat|newer version|update your code|use models\//i.test(m || "");
// Hata mesajı "... use models/gemini-X ..." diyorsa önerilen modeli çıkar
const oneri = (m) => {
  m = m || "";
  const u = m.match(/use\s+(?:the\s+)?models\/([a-zA-Z0-9.\-]+)/i); if (u) return u[1]; // "...use models/X..."
  const all = m.match(/models\/([a-zA-Z0-9.\-]+)/g); if (all && all.length) return all[all.length - 1].replace("models/", ""); // yoksa sonuncu
  return "";
};

// Önce çalışan/bilinen model (tek tur); 404 ise diğer aday; yoğunsa bir kez bekle-dene.
async function deneDizi(dizi, soru) {
  const kuyruk = dizi.slice(), denendi = {}; let son = "", hepsiYok = true;
  while (kuyruk.length) {
    const model = kuyruk.shift(); if (denendi[model]) continue; denendi[model] = 1;
    for (let d = 0; d < 2; d++) {
      try { const c = await istek(model, soru); if (!process.env.GEMINI_MODEL) calisanModel = model; return { ok: c }; }
      catch (e) {
        son = e.message || String(e);
        const rec = oneri(son); if (rec && !denendi[rec]) kuyruk.unshift(rec); // Google'ın önerdiği modeli dene
        if (yogun(son)) { hepsiYok = false; if (d < 1) { await bekle(1200); continue; } break; }
        if (yokHata(son) || rec) break;      // sıradaki modele geç
        hepsiYok = false; return { son };    // başka hata (anahtar/ağ) -> dur
      }
    }
  }
  return { son, hepsiYok };
}
async function sor(soru) {
  const ilk = process.env.GEMINI_MODEL ? [process.env.GEMINI_MODEL] : (calisanModel ? [calisanModel] : ADAYLAR.slice());
  let r = await deneDizi(ilk, soru);
  if (r.ok != null) return r.ok;
  // bilinen adaylar hep 404 verdiyse Google listesinden keşfet
  if (r.hepsiYok && !process.env.GEMINI_MODEL) {
    try { const liste = await kesfet(); const r2 = await deneDizi(liste, soru); if (r2.ok != null) return r2.ok; if (r2.son) r.son = r2.son; }
    catch (e) { r.son = e.message || String(e); }
  }
  if (yogun(r.son)) throw new Error("Gemini şu an çok yoğun. Biraz sonra tekrar dene.");
  throw new Error(r.son || "Cevap alınamadı");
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
.tabs{display:flex;gap:6px;margin-bottom:12px}.tab{flex:1;padding:9px;border-radius:9px;background:#1b2a22;color:#9fc3e0;font-weight:700;font-size:14px}.tab.on{background:#1f8a4c;color:#fff}
</style></head><body>
<h1>Gemini</h1>
<div class="tabs"><a class="tab on" href="/">Sohbet</a><a class="tab" href="?mod=resim">Resim</a></div>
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

/* ---------- RESİM oluşturma ---------- */
const RESIM_MODELLER = ["gemini-3-pro-image-preview", "gemini-3-pro-image", "gemini-3-flash-image", "gemini-3.5-flash-image", "gemini-2.5-flash-image", "gemini-2.5-flash-image-preview", "imagen-4.0-generate-001", "gemini-2.0-flash-preview-image-generation"];
let resimModelCache = process.env.GEMINI_RESIM_MODEL || null;
const resimler = {}; // id -> {buf, mime, at}
function yeniId() { return Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4); }
setInterval(() => { const n = Date.now(); for (const k in resimler) if (n - resimler[k].at > 30 * 60000) delete resimler[k]; }, 600000);

function resimIstek(model, prompt) {
  return new Promise((resolve, reject) => {
    const data = JSON.stringify({ contents: [{ parts: [{ text: prompt }] }], generationConfig: { responseModalities: ["IMAGE", "TEXT"] } });
    const opt = { host: "generativelanguage.googleapis.com", path: "/v1beta/models/" + model + ":generateContent?key=" + encodeURIComponent(KEY), method: "POST", headers: { "Content-Type": "application/json", "Content-Length": Buffer.byteLength(data) } };
    const r = https.request(opt, (resp) => {
      let d = ""; resp.on("data", (c) => d += c);
      resp.on("end", () => {
        let j; try { j = JSON.parse(d); } catch { return reject(new Error("Yanıt okunamadı (HTTP " + resp.statusCode + ")")); }
        if (j.error) return reject(new Error(j.error.message || ("API hatası HTTP " + resp.statusCode)));
        try {
          const parts = j.candidates[0].content.parts || [];
          for (const p of parts) { const inl = p.inlineData || p.inline_data; if (inl && inl.data) return resolve({ mime: inl.mimeType || inl.mime_type || "image/png", b64: inl.data }); }
          reject(new Error("Model resim döndürmedi"));
        } catch { reject(new Error("Resim çözülemedi")); }
      });
    });
    r.on("error", (e) => reject(new Error("Bağlantı: " + (e.code || e.message))));
    r.setTimeout(60000, () => r.destroy(new Error("Zaman aşımı (resim uzun sürdü)")));
    r.write(data); r.end();
  });
}
async function resimYap(prompt) {
  const kuyruk = resimModelCache ? [resimModelCache] : RESIM_MODELLER.slice();
  const denendi = {}; let son = "", hepsiYok = true;
  while (kuyruk.length) {
    const model = kuyruk.shift(); if (denendi[model]) continue; denendi[model] = 1;
    for (let d = 0; d < 2; d++) {
      try { const im = await resimIstek(model, prompt); if (!process.env.GEMINI_RESIM_MODEL) resimModelCache = model; return im; }
      catch (e) {
        son = e.message || String(e);
        const rec = oneri(son); if (rec && !denendi[rec]) kuyruk.unshift(rec);
        if (yogun(son)) { hepsiYok = false; if (d < 1) { await bekle(1500); continue; } break; }
        if (yokHata(son) || rec) break;
        hepsiYok = false; throw e;
      }
    }
  }
  // bilinen adaylar tutmadı: Google'dan model listesini al
  try {
    const j = await listele();
    if (j.error) throw new Error(j.error.message || "Anahtar hatası");
    const tum = (j.models || []).map((m) => m.name.replace(/^models\//, ""));
    const imgAdlar = tum.filter((n) => /image|imagen/i.test(n) && !/embedding/i.test(n));
    for (const model of imgAdlar) {
      if (denendi[model]) continue; denendi[model] = 1;
      try { const im = await resimIstek(model, prompt); resimModelCache = model; return im; }
      catch (e) { son = e.message || String(e); if (!yokHata(son) && !oneri(son) && !yogun(son)) break; }
    }
    if (yogun(son)) throw new Error("Resim alınamadı (meşgul/kota). Google mesajı: " + (son || "").slice(0, 200));
    // hiç resim modeli çalışmadı -> mevcut modelleri göster (teşhis için)
    throw new Error("Resim üretilemedi. Bu anahtarda görünen modeller: " + tum.slice(0, 40).join(", "));
  } catch (e) { son = e.message || String(e); }
  throw new Error(son || "Resim üretilemedi");
}

function resimSayfa(soru, imgId, hataMsg) {
  let kutu = "";
  if (hataMsg) kutu = `<div class="hata">${esc(hataMsg)}</div>`;
  else if (imgId) kutu = `<div class="soru">${esc(soru)}</div><img src="?foto=${imgId}" alt="resim" style="width:100%;border-radius:12px;margin:6px 0"><div><a class="indir" href="?indir=${imgId}">Resmi indir (telefona kaydet)</a></div>`;
  const anahtarNot = KEY ? "" : `<div class="hata">Gemini anahtarı yok (GEMINI_API_KEY).</div>`;
  return `<!DOCTYPE html><html lang="tr"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Gemini Resim</title>
<style>*{box-sizing:border-box;margin:0;padding:0}
body{background:#121a16;color:#fff;font-family:Arial,sans-serif;padding:10px;text-align:center}
h1{font-size:19px;margin:6px 0 10px}
.tabs{display:flex;gap:6px;margin-bottom:12px}.tab{flex:1;padding:9px;border-radius:9px;background:#1b2a22;color:#9fc3e0;font-weight:700;font-size:14px}.tab.on{background:#1f8a4c;color:#fff}
.soru{background:#1f4a3a;border-radius:12px;padding:10px 12px;margin-bottom:6px;text-align:left;font-size:15px}
.hata{background:#5a1d1d;border-radius:10px;padding:10px;margin-bottom:12px;font-size:13px}
.indir{display:inline-block;background:#2a4a52;color:#fff;padding:12px 18px;border-radius:10px;margin-top:10px;font-weight:bold;text-decoration:none}
textarea{width:100%;height:64px;padding:10px;font-size:16px;border-radius:10px;border:0;resize:none}
button{width:100%;margin-top:8px;padding:13px;font-size:16px;font-weight:bold;border:0;border-radius:10px;color:#fff;background:#1f8a4c}
.not{font-size:11px;color:#7fa8c9;margin-top:12px;line-height:1.6}a{color:#9fc3e0;text-decoration:none}
</style></head><body>
<h1>Gemini</h1>
<div class="tabs"><a class="tab" href="/">Sohbet</a><a class="tab on" href="?mod=resim">Resim</a></div>
${anahtarNot}${kutu}
<form method="POST" action="/">
  <input type="hidden" name="mod" value="resim">
  <textarea name="soru" placeholder="Ne çizeyim? (ör. deniz kenarında gün batımı)"></textarea>
  <button type="submit">Resim yap</button>
</form>
<div class="not">Resim 10-30 sn sürebilir. Üretince "Resmi indir" ile telefona kaydedebilirsin.<br><a href="/">Uygulamalar menüsü</a></div>
</body></html>`;
}

const handler = async (req, res) => {
  const html = (s) => { res.writeHead(200, { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-cache" }); res.end(s); };
  if (req.url === "/favicon.ico") { res.writeHead(204); return res.end(); }
  const qs = new URLSearchParams(req.url.split("?")[1] || "");
  const fid = qs.get("foto"), did = qs.get("indir");
  if (fid && resimler[fid]) { const im = resimler[fid]; res.writeHead(200, { "Content-Type": im.mime, "Content-Length": im.buf.length, "Cache-Control": "no-cache" }); return res.end(im.buf); }
  if (did && resimler[did]) { const im = resimler[did]; const ext = im.mime.indexOf("jpeg") >= 0 ? "jpg" : "png"; res.writeHead(200, { "Content-Type": im.mime, "Content-Disposition": 'attachment; filename="gemini-resim.' + ext + '"', "Content-Length": im.buf.length }); return res.end(im.buf); }
  if (req.method === "POST") {
    const b = await govde(req); const p = new URLSearchParams(b);
    const soru = (p.get("soru") || "").trim(), mod = p.get("mod") || "";
    if (mod === "resim") {
      if (!soru) return html(resimSayfa("", "", ""));
      if (!KEY) return html(resimSayfa(soru, "", "Gemini anahtarı yok (GEMINI_API_KEY)."));
      try { const im = await resimYap(soru); const id = yeniId(); resimler[id] = { buf: Buffer.from(im.b64, "base64"), mime: im.mime, at: Date.now() }; html(resimSayfa(soru, id, "")); }
      catch (e) { html(resimSayfa(soru, "", e.message || "Hata")); }
      return;
    }
    if (!soru) return html(sayfa("", "", ""));
    if (!KEY) return html(sayfa(soru, "", "Gemini anahtarı yok (GEMINI_API_KEY)."));
    try { const c = await sor(soru); html(sayfa(soru, c, "")); }
    catch (e) { html(sayfa(soru, "", e.message || "Hata")); }
    return;
  }
  if (qs.get("mod") === "resim") return html(resimSayfa("", "", ""));
  html(sayfa("", "", ""));
};
if (require.main === module) http.createServer(handler).listen(PORT, () => console.log(`Gemini calisiyor: http://localhost:${PORT}`));
else module.exports = handler;
