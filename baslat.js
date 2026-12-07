// Başlatıcı: iki uygulamayı + ön kapıyı açar, sonra telefonun açacağı adresi verir.
//
// KALICI ADRES (önerilen): AYAR.txt dosyasını doldurursan ngrok ile HER ZAMAN AYNI
//   adres çıkar (ör. https://senin-adin.ngrok-free.app). Telefona bir kere yazarsın,
//   sunucuyu kapatıp açsan bile adres değişmez.
// AYARLANMAZSA: cloudflare ile geçici adres çıkar (her açılışta DEĞİŞİR) — yine çalışır
//   ama telefona her seferinde yeni adres yazman gerekir.
// Her durumda aynı WiFi'daki yerel adres (192.168.x.x:PORT) de verilir.
const { spawn } = require("child_process");
const fs = require("fs"), path = require("path"), https = require("https"), os = require("os");

const FRONT = process.env.FRONT_PORT || 8080;
const WIN = process.platform === "win32";
const TOOLS = path.join(__dirname, "araclar");
const say = (...a) => console.log(...a);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const kids = [];
function box(lines) { const w = Math.max(...lines.map((l) => l.length)) + 4, bar = "=".repeat(w); say("\n" + bar); for (const l of lines) say("  " + l); say(bar + "\n"); }
function quit() { for (const k of kids) try { k.kill(); } catch {} process.exit(0); }
process.on("SIGINT", quit);

function yerelIP() {
  for (const liste of Object.values(os.networkInterfaces())) for (const a of liste || [])
    if (a.family === "IPv4" && !a.internal && /^(192\.168|10\.|172\.)/.test(a.address)) return a.address;
  return null;
}
function inPath(cmd) { try { return require("child_process").execSync((WIN ? "where " : "command -v ") + cmd, { stdio: ["ignore", "pipe", "ignore"] }).toString().trim().split(/\r?\n/)[0] || null; } catch { return null; } }
function indir(url, dest, hop = 0) {
  return new Promise((res, rej) => https.get(url, { headers: { "User-Agent": "baslat" } }, (r) => {
    if (r.statusCode >= 300 && r.statusCode < 400 && r.headers.location && hop < 6) { r.resume(); return indir(r.headers.location, dest, hop + 1).then(res, rej); }
    if (r.statusCode !== 200) { r.resume(); return rej(new Error("sunucu " + r.statusCode)); }
    const f = fs.createWriteStream(dest); r.pipe(f); f.on("finish", () => f.close(res)); f.on("error", rej);
  }).on("error", rej));
}

/* ---- AYAR.txt oku: ngrok authtoken + domain ---- */
function ayarOku() {
  try {
    const t = fs.readFileSync(path.join(__dirname, "AYAR.txt"), "utf8");
    const tok = (t.match(/authtoken\s*[:=]\s*(\S+)/i) || [])[1];
    let dom = (t.match(/(?:domain|adres)\s*[:=]\s*(\S+)/i) || [])[1];
    if (!tok || !dom) return null;
    if (/BURAYA|xxxx|ornek|example/i.test(tok) || /BURAYA|xxxx|ornek|example/i.test(dom)) return null;
    dom = dom.replace(/^https?:\/\//, "").replace(/\/+$/, "");
    return { tok, dom };
  } catch { return null; }
}

/* ---- ngrok'u bul / indir ---- */
async function ngrokBul() {
  const exe = path.join(TOOLS, WIN ? "ngrok.exe" : "ngrok");
  if (fs.existsSync(exe)) return exe;
  const sys = inPath("ngrok"); if (sys) return sys;
  const plat = WIN ? "windows" : (process.platform === "darwin" ? "darwin" : "linux");
  const arch = process.arch === "arm64" ? "arm64" : (process.arch === "ia32" ? "386" : "amd64");
  const url = `https://bin.equinox.io/c/bNyj1mQVY4c/ngrok-v3-stable-${plat}-${arch}.zip`;
  say("ngrok indiriliyor (bir kere yapılır)...");
  fs.mkdirSync(TOOLS, { recursive: true });
  const zip = path.join(TOOLS, "ngrok.zip");
  try {
    await indir(url, zip);
    // Zip'i aç
    if (WIN) require("child_process").execSync(`powershell -NoProfile -Command "Expand-Archive -Force '${zip}' '${TOOLS}'"`, { stdio: "ignore" });
    else require("child_process").execSync(`unzip -o "${zip}" -d "${TOOLS}"`, { stdio: "ignore" });
    try { fs.unlinkSync(zip); } catch {}
    if (!WIN) try { fs.chmodSync(exe, 0o755); } catch {}
    if (fs.existsSync(exe)) return exe;
  } catch (e) { say("ngrok inmedi: " + e.message); }
  say("ngrok.exe'yi ngrok.com/download adresinden indirip 'araclar' klasörüne koyabilirsin.");
  return null;
}

/* ---- ngrok ile KALICI adres ---- */
async function ngrokBaslat(ayar) {
  const exe = await ngrokBul(); if (!exe) return false;
  const kalici = "https://" + ayar.dom;
  const cf = spawn(exe, ["http", "--url=" + ayar.dom, String(FRONT), "--log=stdout"],
    { stdio: ["ignore", "pipe", "pipe"], env: { ...process.env, NGROK_AUTHTOKEN: ayar.tok } });
  kids.push(cf);
  let bitti = false, buf = "";
  const bak = (d) => {
    buf += d.toString();
    if (!bitti && /url=https|started tunnel/i.test(buf)) { bitti = true; goster(kalici, true); }
    const m = buf.match(/(ERR_NGROK[^\s"]*|authentication failed|not authorized|domain[^\n]*not[^\n]*)/i);
    if (m && !bitti) { bitti = true; say("\nngrok hatası: " + m[0]); say("AYAR.txt içindeki authtoken ve domain'i kontrol et."); }
  };
  cf.stdout.on("data", bak); cf.stderr.on("data", bak);
  await sleep(4000);
  if (!bitti) { goster(kalici, true); } // adres zaten belli, yine de göster
  return true;
}

/* ---- cloudflared ile GEÇİCİ adres (yedek) ---- */
async function cloudflaredBul() {
  const local = path.join(TOOLS, WIN ? "cloudflared.exe" : "cloudflared");
  if (fs.existsSync(local)) return local;
  const sys = inPath("cloudflared"); if (sys) return sys;
  if (process.platform === "darwin") { say("cloudflared yok. Mac'te: brew install cloudflared"); return null; }
  const arch = WIN ? (process.arch === "ia32" ? "386" : "amd64") : ({ x64: "amd64", arm64: "arm64" }[process.arch] || "amd64");
  const url = `https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-${WIN ? "windows" : "linux"}-${arch}${WIN ? ".exe" : ""}`;
  say("cloudflared indiriliyor (bir kere yapılır)...");
  fs.mkdirSync(TOOLS, { recursive: true });
  const tmp = local + ".tmp";
  try { await indir(url, tmp); fs.renameSync(tmp, local); if (!WIN) fs.chmodSync(local, 0o755); return local; }
  catch (e) { say("cloudflared indirilemedi: " + e.message); return null; }
}
async function cloudflaredBaslat() {
  const exe = await cloudflaredBul(); if (!exe) { say("Not: İnternet adresi kurulamadı. Sadece aynı WiFi'dan yerel adresle girebilirsin."); return; }
  say("Geçici internet adresi hazırlanıyor (10-30 sn)...");
  const cf = spawn(exe, ["tunnel", "--no-autoupdate", "--url", "http://localhost:" + FRONT], { stdio: ["ignore", "pipe", "pipe"] });
  kids.push(cf);
  let url = null, buf = "";
  const feed = (d) => { buf += d; const m = !url && buf.match(/https:\/\/(?!api\.)[a-z0-9-]+\.trycloudflare\.com/); if (m) { url = m[0]; goster(url, false); } };
  cf.stdout.on("data", feed); cf.stderr.on("data", feed);
  setTimeout(() => { if (!url) say("(İnternet adresi gelmedi; yerel adresi kullanabilirsin.)"); }, 45000);
}

function goster(disURL, kalici) {
  const ip = yerelIP();
  const satir = ["TELEFONUN TARAYICISINA YAZ:", ""];
  if (disURL) satir.push((kalici ? "KALICI adres (hep aynı): " : "Geçici adres (her açılışta değişir): ") + disURL);
  if (ip) satir.push("Aynı WiFi'da:  " + ip + ":" + FRONT);
  satir.push("", kalici
    ? "Bu adres hep aynı. Telefona bir kere yaz, yer imine ekle."
    : "Kalıcı adres için AYAR.txt dosyasını doldur.");
  satir.push("Bu pencereyi KAPATMA.");
  box(satir);
}

(async () => {
  // Ön kapı + iki uygulama
  const s = spawn(process.execPath, [path.join(__dirname, "sunucu.js")], { stdio: "inherit", env: { ...process.env, FRONT_PORT: FRONT } });
  kids.push(s);
  s.on("exit", (c) => { if (c) { say("\nSunucu kapandı. Pencereyi kapatıp tekrar aç."); quit(); } });
  await sleep(1200);
  const ip = yerelIP();
  if (ip) box(["Sunucu açıldı.", "", "Aynı WiFi'daki telefondan şimdi açabilirsin:", "   " + ip + ":" + FRONT, "", "İnternet adresi hazırlanıyor, birazdan aşağıda çıkacak..."]);

  const ayar = ayarOku();
  if (ayar) { const ok = await ngrokBaslat(ayar); if (!ok) await cloudflaredBaslat(); }
  else {
    say("\n(KALICI adres yok: AYAR.txt boş. Şimdilik geçici adres veriyorum.)");
    await cloudflaredBaslat();
  }
})();
