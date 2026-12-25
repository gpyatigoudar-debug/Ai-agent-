(() => {
  "use strict";

  const $ = (id) => document.getElementById(id);
  const bridge = () => window.AetherBridge || {};
  const toast = (msg) => bridge().toast?.(msg);

  let lastGeneratedHtml = "";
  let lastGeneratedTitle = "Aether_Game";
  let lastGeneratedSpec = null;
  let lastSavedFolder = "";

  const THEMES = {
    forest: { name: "Forest", bgTop: "#052e16", bgBot: "#14532d", accent: "#4ade80", player: "#22c55e", enemy: "#ef4444", item: "#facc15", grid: "rgba(74,222,128,0.22)" },
    space:  { name: "Deep Space", bgTop: "#020617", bgBot: "#0f172a", accent: "#38bdf8", player: "#22d3ee", enemy: "#f43f5e", item: "#fbbf24", grid: "rgba(56,189,248,0.22)" },
    desert: { name: "Sunset Desert", bgTop: "#451a03", bgBot: "#b45309", accent: "#fde047", player: "#fb923c", enemy: "#dc2626", item: "#38bdf8", grid: "rgba(253,224,71,0.24)" },
    cyber:  { name: "Cyber City", bgTop: "#090418", bgBot: "#1e1b4b", accent: "#a855f7", player: "#22d3ee", enemy: "#fb7185", item: "#34d399", grid: "rgba(168,85,247,0.25)" },
    ocean:  { name: "Ocean Wave", bgTop: "#042f2e", bgBot: "#0c4a6e", accent: "#2dd4bf", player: "#38bdf8", enemy: "#f97316", item: "#fef08a", grid: "rgba(45,212,191,0.22)" }
  };

  function slugify(str) {
    return String(str || "game").toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "").slice(0, 28) || "custom_game";
  }

  function escHtml(s) {
    return String(s || "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;" }[c]));
  }

  // ---------- STAGE 1: MULTILINGUAL PROMPT ANALYZER (EN / KN / Kanglish / HI) ----------
  function offlineAnalyzePrompt(prompt, force3dToggle) {
    const raw = String(prompt || "").trim();
    const low = raw.toLowerCase();
    const has = (re) => re.test(low) || re.test(raw);

    let genre = "arena";
    if (has(/car|race|racing|highway|road|bike|truck|gadi|drive|runner|run|dash|subway|ಕಾರು|ರೇಸಿಂಗ್|ರೇಸ್|ಬೈಕ್|ಗಾಡಿ|ಓಟ|रन|कार|रेस/)) {
      genre = "racing";
    } else if (has(/shoot|laser|rocket|alien|space|fighter|bullet|zombie|war|battle|gun|ಶೂಟ್|ರಾಕೆಟ್|ಬಾಹ್ಯಾಕಾಶ|ಏಲಿಯನ್|ಯುದ್ಧ|ಜಾಂಬಿ|शूट|रॉकेट/)) {
      genre = "shooter";
    } else if (has(/jump|platform|mario|climb|hop|temple|bounce|parkour|ಜಂಪ್|ಹಾರ|ಪ್ಲಾಟ್‌ಫಾರ್ಮ್|जंप/)) {
      genre = "platformer";
    } else if (has(/catch|collect|fall|fruit|apple|mango|coin|star|basket|rain|ಹಣ್ಣು|ಮಾವು|ಮ್ಯಾಂಗೋ|ಸೇಬು|ನಾಣ್ಯ|ಕಾಯಿನ್|ಫ್ರೂಟ್|ಕ್ಯಾಚ್|ಸಂಗ್ರಹ|फल|सिक्के/)) {
      genre = "collector";
    }

    let theme = "cyber";
    const noCollectWord = raw.replace(/ಸಂಗ್ರಹ[ಾ-೿]*/g, "");
    if (has(/forest|tree|jungle|nature|green|park|farm|leaf|ಕಾಡ|ಮರ|ಹಸಿರು|ಪ್ರಕೃತಿ|जंगल|पेड़/)) theme = "forest";
    else if (has(/space|galaxy|planet|star|moon|rocket|alien|ಬಾಹ್ಯಾಕಾಶ|ಚಂದ್ರ|ನಕ್ಷತ್ರ|अंतरिक्ष/) || /(?<![ಀ-೿])ಗ್ರಹ/.test(noCollectWord)) theme = "space";
    else if (has(/desert|sand|sunset|fire|lava|sun|ಮರುಭೂಮಿ|ಸೂರ್ಯ|ಬೆಂಕಿ|रेगिस्तान/)) theme = "desert";
    else if (has(/ocean|water|sea|fish|river|boat|ಸಮುದ್ರ|ನೀರು|ಮೀನು|ದೋಣಿ|समुद्र/)) theme = "ocean";

    const asks3d = has(/\b3d\b|3-d|three\s*d|ತ್ರೀಡಿ|ತ್ರಿಡಿ|unity|model|mesh|cube|world|360/);
    const asks2d = has(/\b2d\b|2-d|two\s*d|arcade|pixel|retro|ಟುಡಿ/);
    const dimension = asks2d && !asks3d ? "2d" : (asks3d || force3dToggle ? "3d" : (genre === "racing" || genre === "arena" ? "3d" : "2d"));

    const labelMap = {
      racing:     { title: "Turbo Road Rush", player: "Speed Racer", enemy: "Traffic & Barriers", item: "Gold Coins & Boost", goal: "Dodge traffic, grab coins & survive top speed", controls: "← → / A D to Steer · ▲ Boost" },
      shooter:    { title: "Star Defender",   player: "Plasma Fighter", enemy: "Alien Drones", item: "Shield & Power Stars", goal: "Blast incoming enemies before they break through", controls: "Move: WASD / Arrows · Fire: Space / Auto-Fire" },
      platformer: { title: "Sky Jumper",      player: "Agile Hero", enemy: "Red Spikes & Bots", item: "Gems & Coins", goal: "Leap across platforms & collect every gem", controls: "← → / A D to Move · Space / ▲ Double-Jump" },
      collector:  { title: "Harvest Catch",   player: "Magic Basket", enemy: "Falling Hazards", item: "Fresh Fruits & Stars", goal: "Catch treasures for combos, dodge hazards", controls: "← → / A D or Touch Drag" },
      arena:      { title: "Crystal Quest",   player: "Explorer Hero", enemy: "Shadow Chasers", item: "Energy Crystals", goal: "Collect all crystals while dodging chasers", controls: "WASD / Arrows / On-Screen D-Pad" }
    };
    const meta = labelMap[genre];

    // Refine labels from prompt specifics if recognizable
    let player = meta.player;
    if (has(/car|ಕಾರು|ಗಾಡಿ|कार/)) player = "Sports Car";
    else if (has(/bike|ಬೈಕ್/)) player = "Super Bike";
    else if (has(/tree|ಮರ/)) player = "Guardian Tree";
    else if (has(/robot|ರೋಬೋಟ್/)) player = "Cyber Robot";
    else if (has(/face|person|man|woman|boy|girl|human|ಮನುಷ್ಯ|ಮುಖ/)) player = "3D Avatar Hero";
    else if (has(/rocket|spaceship|ರಾಕೆಟ್/)) player = "Starfighter Ship";

    let item = meta.item;
    if (has(/mango|ಮಾವು/)) item = "Golden Mangoes";
    else if (has(/apple|ಸೇಬು/)) item = "Fresh Apples";
    else if (has(/coin|ನಾಣ್ಯ/)) item = "Gold Coins";
    else if (has(/fruit|ಹಣ್ಣು/)) item = "Juicy Fruits";
    else if (has(/crystal|diamond|ವಜ್ರ/)) item = "Glowing Crystals";

    const shortPrompt = raw.length > 36 ? raw.slice(0, 36).trim() + "…" : raw;
    const title = dimension === "3d" ? `${meta.title} 3D` : meta.title;
    return {
      title,
      promptSummary: shortPrompt,
      dimension,
      genre,
      theme,
      player,
      enemy: meta.enemy,
      collectible: item,
      goal: meta.goal,
      controls: meta.controls,
      speed: has(/fast|hard|pro|turbo|ವೇಗ/) ? 1.35 : has(/easy|slow|kid|ಸುಲಭ/) ? 0.8 : 1.0,
      source: "offline_analyzer"
    };
  }

  async function analyzeGamePrompt(prompt, force3dToggle) {
    const base = offlineAnalyzePrompt(prompt, force3dToggle);
    const hasKey = Boolean(bridge().getApiKey?.());
    if (!hasKey || !bridge().callGeminiText) return base;

    try {
      const sysPrompt = `Analyze this game request (may be in English, Kannada, Kanglish, or Hindi):
"${prompt}"

Return ONLY raw JSON (no markdown fences) with keys:
{"title":"short catchy English title","dimension":"3d" or "2d","genre":"racing"|"shooter"|"platformer"|"collector"|"arena","theme":"forest"|"space"|"desert"|"cyber"|"ocean","player":"short player name","enemy":"short obstacle/enemy name","collectible":"short collectible name","goal":"1 concise sentence goal","controls":"concise control hint","speed":0.8 to 1.4}
Rule: If user asks for 3D or 3D model, set dimension="3d". Otherwise pick the best fit.`;
      const reply = await bridge().callGeminiText(sysPrompt, []);
      const cleaned = String(reply || "").replace(/^```(?:json)?\s*/i, "").replace(/```\s*$/, "").trim();
      const s = cleaned.indexOf("{"), e = cleaned.lastIndexOf("}");
      if (s === -1 || e <= s) return base;
      const parsed = JSON.parse(cleaned.slice(s, e + 1));
      const genreOk = ["racing", "shooter", "platformer", "collector", "arena"].includes(parsed.genre) ? parsed.genre : base.genre;
      const themeOk = THEMES[parsed.theme] ? parsed.theme : base.theme;
      const dimOk = parsed.dimension === "3d" || parsed.dimension === "2d" ? parsed.dimension : base.dimension;
      return {
        ...base,
        title: String(parsed.title || base.title).slice(0, 42),
        dimension: force3dToggle ? "3d" : dimOk,
        genre: genreOk,
        theme: themeOk,
        player: String(parsed.player || base.player).slice(0, 32),
        enemy: String(parsed.enemy || base.enemy).slice(0, 36),
        collectible: String(parsed.collectible || base.collectible).slice(0, 36),
        goal: String(parsed.goal || base.goal).slice(0, 120),
        controls: String(parsed.controls || base.controls).slice(0, 72),
        speed: Math.max(0.7, Math.min(1.5, Number(parsed.speed) || base.speed)),
        source: "ai_analyzer"
      };
    } catch {
      return base;
    }
  }

  function renderAnalysisCard(spec, modelInfo) {
    const card = $("pg-analysis-card");
    if (!card) return;
    card.classList.remove("hidden");
    const grid = $("pg-analysis-grid");
    if (!grid) return;
    grid.textContent = "";

    const pills = [
      ["Game", spec.title],
      ["Mode", spec.dimension === "3d" ? "3D Scene Game" : "2D Arcade Canvas"],
      ["Genre", spec.genre.toUpperCase()],
      ["Theme", THEMES[spec.theme]?.name || spec.theme],
      ["Player", modelInfo ? `${spec.player} (${modelInfo.name})` : spec.player],
      ["Enemies", spec.enemy],
      ["Collectibles", spec.collectible],
      ["Controls", spec.controls]
    ];
    pills.forEach(([k, v]) => {
      const div = document.createElement("div");
      div.className = "pg-spec-pill";
      const lbl = document.createElement("span");
      lbl.textContent = k;
      const val = document.createElement("strong");
      val.textContent = v;
      div.append(lbl, val);
      grid.appendChild(div);
    });
    const goalEl = $("pg-analysis-goal");
    if (goalEl) {
      goalEl.textContent = `Goal: ${spec.goal} · Analyzer: ${spec.source === "ai_analyzer" ? "Gemini Smart Spec" : "Offline Multilingual Engine"}`;
    }
  }

  // Safely compact a 3D mesh for smooth 60fps iframe gameplay
  function compactMeshForGame(mesh, maxFaces = 720) {
    if (!mesh || !Array.isArray(mesh.verts) || !Array.isArray(mesh.faces) || !mesh.faces.length) return null;
    const step = mesh.faces.length > maxFaces ? Math.ceil(mesh.faces.length / maxFaces) : 1;
    const picked = step === 1 ? mesh.faces : mesh.faces.filter((_, i) => i % step === 0);
    // Re-index only used vertices to keep HTML lightweight
    const remap = new Map();
    const verts = [];
    const faces = [];
    const idxOf = (oldIdx) => {
      if (remap.has(oldIdx)) return remap.get(oldIdx);
      const v = mesh.verts[oldIdx];
      if (!v) return 0;
      const ni = verts.length;
      verts.push([Number(v[0].toFixed(3)), Number(v[1].toFixed(3)), Number(v[2].toFixed(3))]);
      remap.set(oldIdx, ni);
      return ni;
    };
    for (const f of picked) {
      const col = f.color ? [f.color[0] | 0, f.color[1] | 0, f.color[2] | 0] : null;
      faces.push({ i: [idxOf(f.i[0]), idxOf(f.i[1]), idxOf(f.i[2])], c: col });
    }
    return { verts, faces };
  }

  // ---------- STAGE 2A: CUSTOM 3D GAME GENERATOR (EMBEDS USER'S CONVERTED 3D MODEL!) ----------
  function build3dGameFiles(spec, playerMesh) {
    const th = THEMES[spec.theme] || THEMES.cyber;
    const meshJson = playerMesh ? JSON.stringify(playerMesh) : "null";

    const css = `*{margin:0;padding:0;box-sizing:border-box}
body{background:${th.bgTop};color:#fff;font-family:system-ui,sans-serif;overflow:hidden;user-select:none;touch-action:none}
canvas{display:block;width:100vw;height:100vh}
.hud{position:fixed;top:10px;left:10px;right:10px;display:flex;justify-content:space-between;align-items:center;pointer-events:none;gap:8px;flex-wrap:wrap}
.pill{background:rgba(4,10,24,0.78);border:1px solid ${th.accent};border-radius:999px;padding:6px 12px;font-size:12px;font-weight:700;backdrop-filter:blur(6px)}
.dpad{position:fixed;bottom:14px;left:50%;transform:translateX(-50%);display:flex;gap:8px;z-index:5}
.dpad button{width:52px;height:48px;border-radius:12px;border:1px solid ${th.accent};background:rgba(4,10,24,0.72);color:#fff;font-size:18px;font-weight:700;cursor:pointer}
.overlay{position:fixed;inset:0;background:rgba(2,6,18,0.82);display:flex;flex-direction:column;align-items:center;justify-content:center;gap:12px;text-align:center;padding:20px;z-index:10}
.overlay.hidden{display:none}
.btn{background:${th.accent};color:#041018;border:none;border-radius:999px;padding:10px 24px;font-weight:800;font-size:14px;cursor:pointer}`;

    const html = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8"/>
<meta name="viewport" content="width=device-width,initial-scale=1"/>
<title>${escHtml(spec.title)}</title>
<link rel="stylesheet" href="./style.css"/>
</head>
<body>
<div class="hud">
  <div class="pill">${escHtml(spec.title)} · Score: <span id="score">0</span></div>
  <div class="pill">Lives: <span id="lives">3</span> · Level: <span id="level">1</span></div>
</div>
<canvas id="c"></canvas>
<div class="dpad">
  <button id="bl" type="button">◀</button>
  <button id="bu" type="button">▲</button>
  <button id="bd" type="button">▼</button>
  <button id="br" type="button">▶</button>
</div>
<div id="over" class="overlay hidden">
  <h2 id="over-title">Game Over!</h2>
  <p id="over-msg">Final Score: 0</p>
  <button class="btn" id="retry-btn" type="button">Play Again</button>
</div>
<script src="./game.js"></script>
</body>
</html>`;

    const js = `// Generated by Aether Studio Prompt-to-Game (Creator: Likhith MP, 25/12/2026)
const SPEC = ${JSON.stringify(spec)};
const THEME = ${JSON.stringify(th)};
const PLAYER_MESH = ${meshJson};
const c = document.getElementById("c"), x = c.getContext("2d");
let W=800,H=500;function rs(){W=c.width=innerWidth;H=c.height=innerHeight}addEventListener("resize",rs);rs();

let actx=null;function beep(freq,dur=0.09,type="sine"){try{if(!actx)actx=new(AudioContext||webkitAudioContext)();const o=actx.createOscillator(),g=actx.createGain();o.type=type;o.frequency.value=freq;g.gain.setValueAtTime(0.08,actx.currentTime);g.gain.exponentialRampToValueAtTime(0.001,actx.currentTime+dur);o.connect(g);g.connect(actx.destination);o.start();o.stop(actx.currentTime+dur)}catch{}}

function hexRgb(h){const n=parseInt(h.replace("#",""),16)||0x22d3ee;return[(n>>16)&255,(n>>8)&255,n&255]}
function makeBox(s){const h=s/2;const v=[[-h,-h,-h],[h,-h,-h],[h,h,-h],[-h,h,-h],[-h,-h,h],[h,-h,h],[h,h,h],[-h,h,h]];const q=[[0,3,2,1],[4,5,6,7],[0,1,5,4],[2,3,7,6],[0,4,7,3],[1,2,6,5]];const f=[];q.forEach(([a,b,cc,d])=>{f.push({i:[a,b,cc],c:null});f.push({i:[a,cc,d],c:null})});return{verts:v,faces:f}}
const activePlayerMesh = PLAYER_MESH || makeBox(1.4);
const coinMesh = makeBox(0.55);
const enemyMesh = makeBox(0.95);

const keys=new Set();
addEventListener("keydown",e=>{keys.add(e.key.toLowerCase())});
addEventListener("keyup",e=>{keys.delete(e.key.toLowerCase())});
const bind=(id,k)=>{const b=document.getElementById(id);if(!b)return;b.onpointerdown=e=>{e.preventDefault();keys.add(k)};b.onpointerup=()=>keys.delete(k);b.onpointerleave=()=>keys.delete(k);b.onpointercancel=()=>keys.delete(k)};
bind("bl","arrowleft");bind("br","arrowright");bind("bu","arrowup");bind("bd","arrowdown");

let yaw=0,pitch=0.36,drag=false,lx=0,ly=0;
c.onpointerdown=e=>{drag=true;lx=e.clientX;ly=e.clientY};addEventListener("pointerup",()=>drag=false);
addEventListener("pointermove",e=>{if(!drag)return;yaw+=(e.clientX-lx)*0.006;pitch=Math.max(0.15,Math.min(1.05,pitch+(e.clientY-ly)*0.006));lx=e.clientX;ly=e.clientY});

let px=0,pz=2.8,score=0,lives=3,level=1,invuln=0,gameOver=false,items=[],enemies=[],stars=[];
for(let i=0;i<60;i++)stars.push({x:(Math.random()-0.5)*30,y:Math.random()*14+2,z:-12-Math.random()*12});
function spawnItem(){return{x:(Math.random()-0.5)*9.2,z:-7-Math.random()*8,y:0.65,spin:Math.random()*6}}
function spawnEnemy(){return{x:(Math.random()-0.5)*9.2,z:-9-Math.random()*10,y:0.55,vx:(Math.random()-0.5)*0.03}}
function reset(){px=0;pz=2.6;score=0;lives=3;level=1;invuln=0;gameOver=false;items=[];enemies=[];for(let i=0;i<5;i++)items.push(spawnItem());for(let i=0;i<4;i++)enemies.push(spawnEnemy());document.getElementById("over").classList.add("hidden");updateHud()}
function updateHud(){document.getElementById("score").textContent=score;document.getElementById("lives").textContent=lives;document.getElementById("level").textContent=level}
document.getElementById("retry-btn").onclick=reset;
reset();

function rot(p,yw,pt){const cy=Math.cos(yw),sy=Math.sin(yw),cp=Math.cos(pt),sp=Math.sin(pt);const x1=p[0]*cy-p[2]*sy,z1=p[0]*sy+p[2]*cy;return[x1,p[1]*cp-z1*sp,p[1]*sp+z1*cp]}
let lastT=performance.now();
function loop(now){
  requestAnimationFrame(loop);
  const dt=Math.min(0.05,(now-lastT)/1000);lastT=now;
  const spd=6.2*SPEC.speed*(1+(level-1)*0.12);
  if(!gameOver){
    if(keys.has("a")||keys.has("arrowleft"))px-=spd*dt;
    if(keys.has("d")||keys.has("arrowright"))px+=spd*dt;
    if(keys.has("w")||keys.has("arrowup"))pz-=spd*dt;
    if(keys.has("s")||keys.has("arrowdown"))pz+=spd*dt;
    px=Math.max(-5,Math.min(5,px));pz=Math.max(-4.5,Math.min(4.8,pz));
    if(invuln>0)invuln-=dt;
    const fallSpd=(SPEC.genre==="racing"?6.4:3.6)*SPEC.speed*(1+(level-1)*0.14);
    for(const it of items){
      it.z+=fallSpd*0.72*dt;it.spin+=3*dt;
      if(Math.hypot(it.x-px,it.z-pz)<1.25){score+=10;beep(660,0.08);level=1+Math.floor(score/60);Object.assign(it,spawnItem());updateHud()}
      else if(it.z>6.5)Object.assign(it,spawnItem());
    }
    for(const en of enemies){
      en.z+=fallSpd*dt;
      if(SPEC.genre==="arena"){en.x+=(px-en.x)*0.65*dt}else{en.x+=en.vx*60*dt;if(en.x<-5||en.x>5)en.vx*=-1}
      if(invuln<=0&&Math.hypot(en.x-px,en.z-pz)<1.15){lives--;invuln=1.2;beep(160,0.22,"sawtooth");Object.assign(en,spawnEnemy());updateHud();if(lives<=0){gameOver=true;document.getElementById("over-msg").textContent="Final Score: "+score+" · Level "+level;document.getElementById("over").classList.remove("hidden")}}
      else if(en.z>6.5)Object.assign(en,spawnEnemy());
    }
  }
  const g=x.createLinearGradient(0,0,0,H);g.addColorStop(0,THEME.bgTop);g.addColorStop(1,THEME.bgBot);x.fillStyle=g;x.fillRect(0,0,W,H);
  const camZ=9.4,f=Math.min(W,H)*0.96;
  const proj=v=>{const r=rot(v,yaw,pitch);const d=camZ-r[2];if(d<0.4)return null;const s=f/d;return[W/2+r[0]*s,H/2-r[1]*s]};
  x.fillStyle="rgba(255,255,255,0.45)";stars.forEach(s=>{const p=proj([s.x,s.y,s.z]);if(p)x.fillRect(p[0],p[1],2,2)});
  x.strokeStyle=THEME.grid;x.lineWidth=1;
  for(let k=-6;k<=6;k++){const a=proj([k,0,-10]),b=proj([k,0,6]);if(a&&b){x.beginPath();x.moveTo(a[0],a[1]);x.lineTo(b[0],b[1]);x.stroke()}}
  for(let k=-10;k<=6;k+=2){const a=proj([-6,0,k]),b=proj([6,0,k]);if(a&&b){x.beginPath();x.moveTo(a[0],a[1]);x.lineTo(b[0],b[1]);x.stroke()}}

  const tris=[];
  const pushMesh=(mesh,ox,oy,oz,sc,yw,baseHex)=>{
    const base=hexRgb(baseHex);
    const tv=mesh.verts.map(v=>{const rv=yw?rot(v,yw,0):v;return rot([rv[0]*sc+ox,rv[1]*sc+oy,rv[2]*sc+oz],yaw,pitch)});
    for(const fc of mesh.faces){
      const a=tv[fc.i[0]],b=tv[fc.i[1]],cc=tv[fc.i[2]];if(!a||!b||!cc)continue;
      const z=(a[2]+b[2]+cc[2])/3;if(camZ-z<0.5)continue;
      const ux=b[0]-a[0],uy=b[1]-a[1],uz=b[2]-a[2],vx=cc[0]-a[0],vy=cc[1]-a[1],vz=cc[2]-a[2];
      let nx=uy*vz-uz*vy,ny=uz*vx-ux*vz,nz=ux*vy-uy*vx;const ln=Math.hypot(nx,ny,nz)||1;
      const lit=Math.min(1.06,0.34+Math.max(0,(nx*0.4+ny*0.7+nz*0.58)/ln)*0.68);
      const cl=fc.c||base;
      tris.push({a,b,cc,z,col:"rgb("+Math.min(255,Math.round(cl[0]*lit))+","+Math.min(255,Math.round(cl[1]*lit))+","+Math.min(255,Math.round(cl[2]*lit))+")"});
    }
  };
  if(invuln<=0||Math.floor(invuln*12)%2===0)pushMesh(activePlayerMesh,px,0.85,pz,0.78,PLAYER_MESH?Math.sin(now/500)*0.25:0,THEME.player);
  items.forEach(it=>pushMesh(coinMesh,it.x,it.y+Math.sin(it.spin)*0.18,it.z,0.9,it.spin,THEME.item));
  enemies.forEach(en=>pushMesh(enemyMesh,en.x,en.y,en.z,0.88,now/900,THEME.enemy));
  tris.sort((a,b)=>a.z-b.z);
  for(const d of tris){
    const s1=f/(camZ-d.a[2]),s2=f/(camZ-d.b[2]),s3=f/(camZ-d.cc[2]);
    x.fillStyle=d.col;x.strokeStyle=d.col;x.lineWidth=0.6;
    x.beginPath();x.moveTo(W/2+d.a[0]*s1,H/2-d.a[1]*s1);x.lineTo(W/2+d.b[0]*s2,H/2-d.b[1]*s2);x.lineTo(W/2+d.cc[0]*s3,H/2-d.cc[1]*s3);x.closePath();x.fill();x.stroke();
  }
}
requestAnimationFrame(loop);`;

    return { "index.html": html, "style.css": css, "game.js": js, "design_spec.json": JSON.stringify(spec, null, 2) };
  }

  // ---------- STAGE 2B: CUSTOM 2D ARCADE GAME GENERATOR (5 DISTINCT GENRES!) ----------
  function build2dGameFiles(spec) {
    const th = THEMES[spec.theme] || THEMES.cyber;
    const css = `*{margin:0;padding:0;box-sizing:border-box}
body{background:${th.bgTop};color:#fff;font-family:system-ui,sans-serif;overflow:hidden;user-select:none;touch-action:none}
canvas{display:block;width:100vw;height:100vh}
.hud{position:fixed;top:10px;left:10px;right:10px;display:flex;justify-content:space-between;pointer-events:none;gap:8px;flex-wrap:wrap}
.pill{background:rgba(4,10,24,0.8);border:1px solid ${th.accent};border-radius:999px;padding:6px 12px;font-size:12px;font-weight:700}
.dpad{position:fixed;bottom:14px;left:50%;transform:translateX(-50%);display:flex;gap:10px;z-index:5}
.dpad button{min-width:56px;height:48px;border-radius:12px;border:1px solid ${th.accent};background:rgba(4,10,24,0.75);color:#fff;font-size:17px;font-weight:700}
.overlay{position:fixed;inset:0;background:rgba(2,6,18,0.84);display:flex;flex-direction:column;align-items:center;justify-content:center;gap:12px;text-align:center;z-index:10}
.overlay.hidden{display:none}
.btn{background:${th.accent};color:#041018;border:none;border-radius:999px;padding:10px 24px;font-weight:800;font-size:14px;cursor:pointer}`;

    const html = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8"/>
<meta name="viewport" content="width=device-width,initial-scale=1"/>
<title>${escHtml(spec.title)}</title>
<link rel="stylesheet" href="./style.css"/>
</head>
<body>
<div class="hud">
  <div class="pill">${escHtml(spec.title)} · Score: <span id="score">0</span></div>
  <div class="pill">Lives: <span id="lives">3</span> · Level: <span id="level">1</span></div>
</div>
<canvas id="c"></canvas>
<div class="dpad">
  <button id="bl" type="button">◀</button>
  <button id="ba" type="button">${spec.genre === "platformer" ? "JUMP" : spec.genre === "shooter" ? "FIRE" : "▲"}</button>
  <button id="br" type="button">▶</button>
</div>
<div id="over" class="overlay hidden">
  <h2>Game Over!</h2>
  <p id="over-msg">Score: 0</p>
  <button id="retry-btn" class="btn" type="button">Play Again</button>
</div>
<script src="./game.js"></script>
</body>
</html>`;

    const js = `// Generated by Aether Studio Prompt-to-Game (Creator: Likhith MP, 25/12/2026)
const SPEC = ${JSON.stringify(spec)};
const TH = ${JSON.stringify(th)};
const c = document.getElementById("c"), ctx = c.getContext("2d");
let W=800,H=500;function rs(){W=c.width=innerWidth;H=c.height=innerHeight}addEventListener("resize",rs);rs();

let actx=null;function beep(f,d=0.08,t="sine"){try{if(!actx)actx=new(AudioContext||webkitAudioContext)();const o=actx.createOscillator(),g=actx.createGain();o.type=t;o.frequency.value=f;g.gain.setValueAtTime(0.08,actx.currentTime);g.gain.exponentialRampToValueAtTime(0.001,actx.currentTime+d);o.connect(g);g.connect(actx.destination);o.start();o.stop(actx.currentTime+d)}catch{}}

const keys=new Set();
addEventListener("keydown",e=>{keys.add(e.key.toLowerCase());if(e.key===" ")e.preventDefault()});
addEventListener("keyup",e=>keys.delete(e.key.toLowerCase()));
const bind=(id,k)=>{const b=document.getElementById(id);if(!b)return;b.onpointerdown=e=>{e.preventDefault();keys.add(k)};b.onpointerup=()=>keys.delete(k);b.onpointerleave=()=>keys.delete(k);b.onpointercancel=()=>keys.delete(k)};
bind("bl","arrowleft");bind("br","arrowright");bind("ba",SPEC.genre==="platformer"||SPEC.genre==="shooter"?" ":"arrowup");

let score=0,lives=3,level=1,over=false,tAcc=0,px=0,py=0,vy=0,jumps=0,cd=0;
let bullets=[],enemies=[],items=[],plats=[],particles=[],roadOff=0;
function hud(){document.getElementById("score").textContent=score;document.getElementById("lives").textContent=lives;document.getElementById("level").textContent=level}
function boom(x,y,col){for(let i=0;i<10;i++)particles.push({x,y,vx:(Math.random()-0.5)*220,vy:(Math.random()-0.5)*220,l:0.45,c:col})}

function reset(){
  score=0;lives=3;level=1;over=false;bullets=[];enemies=[];items=[];particles=[];
  px=W/2;py=SPEC.genre==="platformer"?H*0.5:H-92;vy=0;jumps=0;
  plats=[{x:W*0.1,y:H-90,w:W*0.8,h:18},{x:W*0.18,y:H-180,w:150,h:16},{x:W*0.58,y:H-240,w:150,h:16},{x:W*0.35,y:H-320,w:160,h:16}];
  document.getElementById("over").classList.add("hidden");hud();
}
document.getElementById("retry-btn").onclick=reset;
reset();

function hit(){
  lives--;beep(160,0.22,"sawtooth");boom(px,py,TH.enemy);hud();
  if(lives<=0){over=true;document.getElementById("over-msg").textContent="Final Score: "+score+" · Level "+level;document.getElementById("over").classList.remove("hidden")}
}

let last=performance.now();
function loop(now){
  requestAnimationFrame(loop);
  const dt=Math.min(0.05,(now-last)/1000);last=now;
  tAcc+=dt;cd=Math.max(0,cd-dt);
  const spd=300*SPEC.speed*(1+(level-1)*0.1);

  const bg=ctx.createLinearGradient(0,0,0,H);bg.addColorStop(0,TH.bgTop);bg.addColorStop(1,TH.bgBot);ctx.fillStyle=bg;ctx.fillRect(0,0,W,H);

  if(!over){
    if(keys.has("a")||keys.has("arrowleft"))px-=spd*dt;
    if(keys.has("d")||keys.has("arrowright"))px+=spd*dt;
    if(SPEC.genre==="arena"){
      if(keys.has("w")||keys.has("arrowup"))py-=spd*dt;
      if(keys.has("s")||keys.has("arrowdown"))py+=spd*dt;
      py=Math.max(40,Math.min(H-40,py));
    }
    px=Math.max(26,Math.min(W-26,px));

    // Spawners tuned to exact genre
    if(Math.random()<dt*(1.3+level*0.25)){
      if(SPEC.genre==="racing")enemies.push({x:W*0.22+Math.random()*W*0.56,y:-34,w:38,h:56,vy:230*SPEC.speed+level*24});
      else if(SPEC.genre==="shooter")enemies.push({x:30+Math.random()*(W-60),y:-28,w:34,h:30,vy:120*SPEC.speed+level*16});
      else if(SPEC.genre==="collector")enemies.push({x:30+Math.random()*(W-60),y:-24,w:26,h:26,vy:190*SPEC.speed+level*18});
      else if(SPEC.genre==="arena")enemies.push({x:Math.random()<0.5?20:W-20,y:Math.random()*H,w:26,h:26,vy:90*SPEC.speed});
      else enemies.push({x:W+20,y:H-110,w:28,h:28,vy:0,vx:-150*SPEC.speed});
    }
    if(Math.random()<dt*1.15){
      items.push({x:40+Math.random()*(W-80),y:SPEC.genre==="platformer"?H-140-Math.random()*200:-20,r:13,vy:150*SPEC.speed});
    }

    if(SPEC.genre==="shooter"&&(keys.has(" ")||tAcc%0.26<dt)){
      if(cd<=0){bullets.push({x:px,y:py-22,vy:-520});beep(820,0.04,"triangle");cd=0.18}
    }
    if(SPEC.genre==="platformer"){
      if((keys.has(" ")||keys.has("arrowup")||keys.has("w"))&&jumps<2&&cd<=0){vy=-470;jumps++;cd=0.22;beep(460,0.07)}
      vy+=1100*dt;py+=vy*dt;
      for(const p of plats){if(vy>0&&px>p.x-14&&px<p.x+p.w+14&&py+18>=p.y&&py+18<=p.y+28){py=p.y-18;vy=0;jumps=0}}
      if(py>H+40){py=H*0.35;vy=0;hit()}
    }

    // Road stripes for racing
    roadOff=(roadOff+280*SPEC.speed*dt)%60;

    bullets.forEach(b=>b.y+=b.vy*dt);bullets=bullets.filter(b=>b.y>-20);
    items.forEach(it=>{if(SPEC.genre!=="platformer"&&SPEC.genre!=="arena")it.y+=it.vy*dt});
    for(let i=items.length-1;i>=0;i--){
      const it=items[i];
      if(Math.hypot(it.x-px,it.y-py)<32){score+=10;level=1+Math.floor(score/80);beep(660,0.08);boom(it.x,it.y,TH.item);items.splice(i,1);hud()}
      else if(it.y>H+40)items.splice(i,1);
    }
    for(let i=enemies.length-1;i>=0;i--){
      const e=enemies[i];
      if(SPEC.genre==="arena"){const dx=px-e.x,dy=py-e.y,d=Math.hypot(dx,dy)||1;e.x+=(dx/d)*95*dt;e.y+=(dy/d)*95*dt}
      else if(SPEC.genre==="platformer"){e.x+=e.vx*dt}
      else e.y+=e.vy*dt;
      let killed=false;
      for(let j=bullets.length-1;j>=0;j--){
        if(Math.hypot(bullets[j].x-e.x,bullets[j].y-e.y)<26){score+=15;beep(520,0.07);boom(e.x,e.y,TH.accent);bullets.splice(j,1);enemies.splice(i,1);hud();killed=true;break}
      }
      if(killed)continue;
      if(Math.hypot(e.x-px,e.y-py)<28){enemies.splice(i,1);hit();continue}
      if(e.y>H+60||e.x<-60)enemies.splice(i,1);
    }
  }

  // Draw themed world
  if(SPEC.genre==="racing"){
    ctx.fillStyle="rgba(10,14,26,0.7)";ctx.fillRect(W*0.18,0,W*0.64,H);
    ctx.strokeStyle=TH.accent;ctx.lineWidth=4;ctx.strokeRect(W*0.18,0,W*0.64,H);
    ctx.fillStyle="rgba(255,255,255,0.45)";
    for(let y=roadOff-60;y<H;y+=60){ctx.fillRect(W*0.5-3,y,6,30)}
  }
  if(SPEC.genre==="platformer"){ctx.fillStyle=TH.accent;plats.forEach(p=>{ctx.fillRect(p.x,p.y,p.w,p.h)})}

  // Collectibles
  items.forEach(it=>{ctx.fillStyle=TH.item;ctx.beginPath();ctx.arc(it.x,it.y,it.r,0,Math.PI*2);ctx.fill();ctx.strokeStyle="#fff";ctx.lineWidth=1.5;ctx.stroke()});
  // Bullets
  ctx.fillStyle="#fff";bullets.forEach(b=>ctx.fillRect(b.x-3,b.y-12,6,16));
  // Enemies
  ctx.fillStyle=TH.enemy;enemies.forEach(e=>{ctx.beginPath();ctx.roundRect(e.x-e.w/2,e.y-e.h/2,e.w,e.h,8);ctx.fill()});
  // Player
  ctx.fillStyle=TH.player;ctx.beginPath();ctx.roundRect(px-18,py-20,36,40,10);ctx.fill();ctx.fillStyle="#fff";ctx.fillRect(px-8,py-11,5,5);ctx.fillRect(px+3,py-11,5,5);
  // Particles
  for(let i=particles.length-1;i>=0;i--){const p=particles[i];p.x+=p.vx*dt;p.y+=p.vy*dt;p.l-=dt;ctx.globalAlpha=Math.max(0,p.l*2);ctx.fillStyle=p.c;ctx.fillRect(p.x,p.y,4,4);if(p.l<=0)particles.splice(i,1)}
  ctx.globalAlpha=1;
}
requestAnimationFrame(loop);`;

    return { "index.html": html, "style.css": css, "game.js": js, "design_spec.json": JSON.stringify(spec, null, 2) };
  }

  function mergeGameFilesToHtml(filesMap) {
    return filesMap["index.html"]
      .replace('<link rel="stylesheet" href="./style.css"/>', `<style>\n${filesMap["style.css"]}\n</style>`)
      .replace('<script src="./game.js"></script>', `<script>\n${filesMap["game.js"]}\n</script>`);
  }

  async function runPromptToGame() {
    const prompt = ($("pg-prompt-input")?.value || "").trim();
    if (!prompt) {
      toast("Describe the game you want to build (English or Kannada)!");
      return;
    }
    const useConverted = Boolean($("pg-use-converted-check")?.checked);
    const btn = $("pg-generate-btn");
    const status = $("pg-status");
    if (btn) { btn.disabled = true; btn.textContent = "Analyzing Prompt…"; }
    if (status) { status.classList.remove("hidden"); status.textContent = "Stage 1/2: Understanding your game idea…"; }

    try {
      const spec = await analyzeGamePrompt(prompt, useConverted);
      let playerMesh = null;
      let modelInfo = null;
      if (spec.dimension === "3d" && useConverted && window.Aether3D?.getActiveMesh) {
        const rawMesh = window.Aether3D.getActiveMesh();
        if (rawMesh) {
          playerMesh = compactMeshForGame(rawMesh, 720);
          modelInfo = window.Aether3D.getActiveModelInfo?.() || { name: "Converted 3D Model" };
        }
      }

      lastGeneratedSpec = spec;
      renderAnalysisCard(spec, modelInfo);

      if (btn) btn.textContent = "Building Game Files…";
      if (status) status.textContent = `Stage 2/2: Coding custom ${spec.dimension.toUpperCase()} ${spec.genre} game & launching…`;

      const files = spec.dimension === "3d"
        ? build3dGameFiles(spec, playerMesh)
        : build2dGameFiles(spec);

      const folder = `games/${slugify(spec.title)}`;
      lastSavedFolder = folder;
      if (window.AetherBuilder?.saveProject) {
        window.AetherBuilder.saveProject(folder, files, "index.html");
      }

      lastGeneratedHtml = mergeGameFilesToHtml(files);
      lastGeneratedTitle = slugify(spec.title);

      const frame = $("pg-game-iframe");
      const stage = $("pg-stage-wrap");
      if (frame && stage) {
        stage.classList.remove("hidden");
        frame.srcdoc = lastGeneratedHtml;
      }

      if (status) {
        status.textContent = `✅ Ready! "${spec.title}" (${spec.dimension.toUpperCase()} ${spec.genre}) saved to Builder → ${folder}/ and launched below.`;
      }
      toast(`Launched "${spec.title}"!`);
    } catch (err) {
      if (status) status.textContent = `⚠ Could not build game: ${err.message}`;
      toast("Game generation failed — try a simpler prompt.");
    } finally {
      if (btn) { btn.disabled = false; btn.textContent = "🚀 Create & Play Game Now"; }
    }
  }

  function initGameGen() {
    $("pg-generate-btn")?.addEventListener("click", runPromptToGame);

    document.querySelectorAll("[data-pg-example]").forEach((chip) => {
      chip.addEventListener("click", () => {
        const inp = $("pg-prompt-input");
        if (inp) inp.value = chip.dataset.pgExample || "";
      });
    });

    $("pg-restart-btn")?.addEventListener("click", () => {
      const frame = $("pg-game-iframe");
      if (frame && lastGeneratedHtml) frame.srcdoc = lastGeneratedHtml;
    });
    $("pg-download-html-btn")?.addEventListener("click", () => {
      if (!lastGeneratedHtml) { toast("Create a game first!"); return; }
      bridge().download?.(lastGeneratedHtml, `${lastGeneratedTitle}.html`, "text/html;charset=utf-8");
      toast(`Downloaded ${lastGeneratedTitle}.html!`);
    });
    $("pg-open-builder-btn")?.addEventListener("click", () => {
      bridge().switchTab?.("builder");
      document.querySelector('[data-builder-sub="files"]')?.click();
      if (lastSavedFolder) window.AetherBuilder?.previewFolder?.(lastSavedFolder);
      toast(lastSavedFolder ? `Opened ${lastSavedFolder}/ in Builder!` : "Opened Builder!");
    });
    $("pg-export-unity-btn")?.addEventListener("click", () => {
      window.Aether3D?.exportUnityCSharpScript?.();
    });
  }

  // Expose for Node sanity tests
  window.AetherGameGen = { offlineAnalyzePrompt, build3dGameFiles, build2dGameFiles, runPromptToGame };

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initGameGen);
  } else {
    initGameGen();
  }
})();
