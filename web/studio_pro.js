(() => {
  "use strict";

  const WORKSPACE_KEY = "aether_studio_builder_v1";
  const AGENTS_KEY = "aether_studio_agents_v1";

  const $ = (id) => document.getElementById(id);
  const bridge = () => window.AetherBridge || {};
  const toast = (msg) => bridge().toast?.(msg);

  // ---------- Gemini helper (shared by Live Cam, Builder Queue, File Analyzer, Custom Agents) ----------
  async function callGeminiMultimodal(promptText, imageDataUrl = null, systemInstruction = "", modelOverride = "") {
    const apiKey = bridge().getApiKey?.() || "";
    if (!apiKey) throw new Error("Enter your Gemini API key in Themes & Settings (top right palette icon).");
    if (!navigator.onLine) throw new Error("Offline — reconnect to use Gemini AI.");
    const model = (modelOverride || bridge().getTextModel?.() || "gemini-3.5-flash-lite").trim().replace(/^models\//, "");
    const parts = [{ text: promptText }];
    if (imageDataUrl && imageDataUrl.includes(",")) {
      const [meta, b64] = imageDataUrl.split(",", 2);
      const mimeMatch = meta.match(/data:([^;]+);/);
      parts.push({ inline_data: { mime_type: mimeMatch ? mimeMatch[1] : "image/jpeg", data: b64 } });
    }
    const body = { contents: [{ role: "user", parts }] };
    if (systemInstruction) {
      body.system_instruction = { parts: [{ text: systemInstruction }] };
    }
    const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
      body: JSON.stringify(body)
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data?.error?.message || `Gemini API error (${res.status})`);
    const text = (data?.candidates?.[0]?.content?.parts || []).map((p) => p.text || "").join("").trim();
    if (!text) throw new Error("Empty response from Gemini API.");
    return text;
  }

  async function callGeminiConversation(promptText, historyTurns = [], imageDataUrl = null, systemInstruction = "", modelOverride = "") {
    const apiKey = bridge().getApiKey?.() || "";
    if (!apiKey) throw new Error("Enter your Gemini API key in Themes & Settings (top right palette icon).");
    if (!navigator.onLine) throw new Error("Offline — reconnect to use Gemini Live Call.");
    const model = (modelOverride || bridge().getTextModel?.() || "gemini-3.5-flash-lite").trim().replace(/^models\//, "");
    const contents = historyTurns.slice(-8).map((t) => ({
      role: t.role === "user" ? "user" : "model",
      parts: [{ text: t.text }]
    }));
    const latestParts = [{ text: promptText }];
    if (imageDataUrl && imageDataUrl.includes(",")) {
      const [meta, b64] = imageDataUrl.split(",", 2);
      const mimeMatch = meta.match(/data:([^;]+);/);
      latestParts.push({ inline_data: { mime_type: mimeMatch ? mimeMatch[1] : "image/jpeg", data: b64 } });
    }
    contents.push({ role: "user", parts: latestParts });
    const body = { contents };
    if (systemInstruction) {
      body.system_instruction = { parts: [{ text: systemInstruction }] };
    }
    const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
      body: JSON.stringify(body)
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data?.error?.message || `Gemini API error (${res.status})`);
    const text = (data?.candidates?.[0]?.content?.parts || []).map((p) => p.text || "").join("").trim();
    if (!text) throw new Error("Empty response from Gemini API.");
    return text;
  }

  // ---------- 1. DIRECT HANDS-FREE LIVE CALL (VOICE-TO-VOICE & CAMERA-TO-VOICE) ----------
  let camStream = null;
  let camFacing = "environment";
  let camBusy = false;
  let camRecog = null;
  let callMode = null; // null | "voice" | "camera"
  let callState = "idle"; // "idle" | "listening" | "thinking" | "speaking"
  let callHistory = [];
  let callGen = 0;
  let callRetryTimer = null;
  let callStartedCamera = false;

  function setCallUi(nextState, hintText = "") {
    callState = nextState;
    const pill = $("livecall-state-pill");
    if (pill) {
      const labels = {
        idle: "READY",
        listening: callMode === "camera" ? "CAM LISTENING…" : "LISTENING…",
        thinking: "THINKING…",
        speaking: "SPEAKING…"
      };
      pill.textContent = labels[nextState] || "READY";
    }
    const active = callMode !== null;
    $("livecall-end-btn")?.classList.toggle("hidden", !active);
    $("livecall-interrupt-btn")?.classList.toggle("hidden", !(active && (nextState === "speaking" || nextState === "thinking")));
    if ($("livecall-voice-btn")) {
      $("livecall-voice-btn").disabled = active;
      $("livecall-voice-btn").textContent = callMode === "voice" ? "📞 Voice Call Active" : "📞 Start Voice-to-Voice Call";
    }
    if ($("livecall-cam-btn")) {
      $("livecall-cam-btn").disabled = active;
      $("livecall-cam-btn").textContent = callMode === "camera" ? "🎥 Camera Call Active" : "🎥 Start Camera-to-Voice Call";
    }
    if (hintText && $("livecall-hint")) $("livecall-hint").textContent = hintText;
  }

  async function startCamera() {
    if (!navigator.mediaDevices?.getUserMedia) {
      toast("Camera API unavailable in this browser. Use http://localhost:8090.");
      return false;
    }
    stopCamera(true);
    try {
      camStream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: camFacing, width: { ideal: 960 }, height: { ideal: 540 } },
        audio: false
      });
      const vid = $("livecam-video");
      if (vid) vid.srcObject = camStream;
      $("livecam-placeholder")?.classList.add("hidden");
      $("livecam-stop-btn")?.classList.remove("hidden");
      if ($("livecam-start-btn")) $("livecam-start-btn").textContent = "Camera Live";
      return true;
    } catch (err) {
      toast(`Camera access error: ${err.message}`);
      return false;
    }
  }

  function stopCamera(silent = false) {
    if (camStream) {
      camStream.getTracks().forEach((t) => t.stop());
      camStream = null;
    }
    const vid = $("livecam-video");
    if (vid) vid.srcObject = null;
    $("livecam-placeholder")?.classList.remove("hidden");
    $("livecam-stop-btn")?.classList.add("hidden");
    if ($("livecam-start-btn")) $("livecam-start-btn").textContent = "Camera Only";
    if (!silent) toast("Camera stopped.");
  }

  function captureCameraFrame() {
    const vid = $("livecam-video");
    if (!vid || !camStream || !vid.videoWidth) return null;
    const maxW = 640;
    const scale = Math.min(1, maxW / vid.videoWidth);
    const c = document.createElement("canvas");
    c.width = Math.round(vid.videoWidth * scale);
    c.height = Math.round(vid.videoHeight * scale);
    c.getContext("2d").drawImage(vid, 0, 0, c.width, c.height);
    return c.toDataURL("image/jpeg", 0.72);
  }

  function appendCamLog(speaker, text) {
    const box = $("livecam-log");
    if (!box) return;
    if (box.querySelector(".muted-center")) box.textContent = "";
    const row = document.createElement("div");
    row.className = "tree-row";
    row.style.flexDirection = "column";
    row.style.alignItems = "flex-start";
    const s = document.createElement("strong");
    s.style.color = speaker === "You" ? "var(--text-muted)" : "var(--primary)";
    s.style.fontSize = "11px";
    s.textContent = speaker;
    const p = document.createElement("div");
    p.style.whiteSpace = "pre-wrap";
    p.style.fontSize = "13px";
    p.textContent = text;
    row.append(s, p);
    box.prepend(row);
  }

  function stopRecognitionOnly() {
    if (callRetryTimer) { clearTimeout(callRetryTimer); callRetryTimer = null; }
    if (camRecog) {
      const r = camRecog;
      camRecog = null;
      r.onresult = null;
      r.onerror = null;
      r.onend = null;
      try { r.stop(); } catch {}
    }
  }

  async function askLiveCamera(questionText = "", fromVoiceCall = false, expectedGen = null) {
    if (camBusy) return;
    const activeGen = expectedGen === null ? callGen : expectedGen;
    const attachFrame = callMode === "camera" || Boolean(camStream);
    const frame = attachFrame ? captureCameraFrame() : null;

    if (!fromVoiceCall && !questionText && !frame) {
      toast("Type a question or start a Voice / Camera call.");
      return;
    }

    const q = (questionText || $("livecam-input")?.value || "").trim() ||
      (frame
        ? "Look at this live camera view and describe clearly what you see in 1-2 short natural sentences."
        : "");
    if (!q) return;
    if (!fromVoiceCall && $("livecam-input")) $("livecam-input").value = "";

    camBusy = true;
    const capEl = $("livecam-caption");
    if (capEl) {
      capEl.classList.remove("hidden");
      capEl.textContent = frame ? "Watching camera & thinking…" : "Thinking…";
    }
    if (fromVoiceCall && callMode) {
      setCallUi("thinking", frame ? "Analyzing what the camera sees + your voice…" : "Thinking of a natural reply…");
    }
    appendCamLog("You", frame ? `[Camera] ${q}` : q);

    try {
      const activeLang = bridge().getAiLanguage?.() || "auto";
      const langClause = activeLang && activeLang !== "auto"
        ? ` Always speak and write your reply strictly in ${activeLang}.`
        : " Match the language the user speaks in (supports every world language).";
      const sysPrompt = (frame
        ? "You are Aether, talking live in a real-time Camera-to-Voice phone call. You can see the user's live camera frame on every turn. Answer naturally, warmly, and concisely in 1-3 short spoken sentences (no markdown bullets)."
        : "You are Aether, talking live in a real-time Voice-to-Voice phone call. Answer naturally, warmly, and concisely in 1-3 short spoken sentences (no markdown bullets).") + langClause;

      const reply = await callGeminiConversation(q, callHistory, frame, sysPrompt);
      if (fromVoiceCall && (!callMode || activeGen !== callGen)) return;

      callHistory.push({ role: "user", text: q }, { role: "model", text: reply });
      if (callHistory.length > 16) callHistory = callHistory.slice(-16);

      if (capEl) capEl.textContent = reply;
      appendCamLog(frame ? "Aether Vision" : "Aether Voice", reply);

      const shouldSpeak = fromVoiceCall || Boolean($("livecam-speak-check")?.checked);
      if (shouldSpeak) {
        if (fromVoiceCall && callMode) {
          setCallUi("speaking", "Speaking aloud… tap Interrupt to speak anytime.");
        }
        bridge().speak?.(reply, () => {
          if (fromVoiceCall && callMode && activeGen === callGen) {
            startCallListen(activeGen);
          }
        });
      } else if (fromVoiceCall && callMode && activeGen === callGen) {
        startCallListen(activeGen);
      }
    } catch (err) {
      if (capEl) capEl.textContent = err.message;
      toast(err.message);
      if (fromVoiceCall && callMode && activeGen === callGen) {
        setCallUi("idle", err.message);
        callMode = null;
        setCallUi("idle", "Check your Gemini API key in Settings, then start the call again.");
      }
    } finally {
      camBusy = false;
    }
  }

  function startCallListen(expectedGen) {
    if (!callMode || expectedGen !== callGen) return;
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR) {
      toast("Voice recognition is unavailable in this browser. Try Chrome or Edge on localhost:8090.");
      endLiveCall();
      return;
    }
    stopRecognitionOnly();
    let gotResult = false;
    const recog = new SR();
    recog.lang = navigator.language || "en-US";
    recog.continuous = false;
    recog.interimResults = false;
    camRecog = recog;

    setCallUi(
      "listening",
      callMode === "camera"
        ? "Show anything to the camera and speak — I will answer aloud and listen again."
        : "Speak naturally — I will reply aloud and automatically listen again."
    );

    recog.onresult = (ev) => {
      if (expectedGen !== callGen || !callMode) return;
      const spoken = (ev.results?.[0]?.[0]?.transcript || "").trim();
      if (spoken) {
        gotResult = true;
        if ($("livecam-input")) $("livecam-input").value = "";
        stopRecognitionOnly();
        askLiveCamera(spoken, true, expectedGen);
      }
    };

    recog.onerror = (ev) => {
      if (expectedGen !== callGen) return;
      if (ev?.error === "not-allowed" || ev?.error === "service-not-allowed") {
        toast("Microphone permission blocked. Allow mic access at http://localhost:8090.");
        endLiveCall();
      }
    };

    recog.onend = () => {
      if (camRecog === recog) camRecog = null;
      if (!callMode || expectedGen !== callGen || gotResult || camBusy || callState === "speaking") return;
      callRetryTimer = setTimeout(() => {
        if (callMode && expectedGen === callGen && !camBusy && callState === "listening") {
          startCallListen(expectedGen);
        }
      }, 420);
    };

    try {
      recog.start();
    } catch {
      callRetryTimer = setTimeout(() => {
        if (callMode && expectedGen === callGen) startCallListen(expectedGen);
      }, 650);
    }
  }

  async function startLiveCall(mode) {
    if (!(bridge().getApiKey?.() || "")) {
      toast("Enter your Gemini API key in Themes & Settings first (free tier works!).");
      return;
    }
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR) {
      toast("Live Voice Call requires Chrome or Edge on http://localhost:8090.");
      return;
    }
    callGen++;
    const myGen = callGen;
    stopRecognitionOnly();
    if ("speechSynthesis" in window) window.speechSynthesis.cancel();
    callStartedCamera = false;

    if (mode === "camera") {
      if (!camStream) {
        const ok = await startCamera();
        if (!ok || myGen !== callGen) return;
        callStartedCamera = true;
      }
    }
    callMode = mode;
    if ($("livecam-caption")) {
      $("livecam-caption").classList.remove("hidden");
      $("livecam-caption").textContent = mode === "camera"
        ? "Camera-to-Voice Call connected — listening…"
        : "Voice-to-Voice Call connected — listening…";
    }
    toast(mode === "camera" ? "Camera-to-Voice Call started!" : "Voice-to-Voice Call started!");
    startCallListen(myGen);
  }

  function interruptLiveCall() {
    if (!callMode) return;
    callGen++;
    if ("speechSynthesis" in window) window.speechSynthesis.cancel();
    stopRecognitionOnly();
    camBusy = false;
    startCallListen(callGen);
  }

  function endLiveCall() {
    callGen++;
    callMode = null;
    stopRecognitionOnly();
    if ("speechSynthesis" in window) window.speechSynthesis.cancel();
    if (callStartedCamera) {
      stopCamera(true);
      callStartedCamera = false;
    }
    setCallUi("idle", "Hands-free mode automatically listens → thinks → speaks → listens again.");
    if ($("livecam-caption")) $("livecam-caption").textContent = "Call ended.";
    toast("Live Call ended.");
  }

  function toggleCamMic() {
    if (callMode) {
      interruptLiveCall();
      return;
    }
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR) { toast("Voice dictation unavailable in this browser."); return; }
    if (camRecog) { stopRecognitionOnly(); return; }
    const recog = new SR();
    recog.lang = navigator.language || "en-US";
    camRecog = recog;
    recog.onresult = (ev) => {
      const spoken = ev.results?.[0]?.[0]?.transcript || "";
      if (spoken) {
        if ($("livecam-input")) $("livecam-input").value = spoken;
        askLiveCamera(spoken, false);
      }
    };
    recog.onend = () => { if (camRecog === recog) camRecog = null; };
    recog.start();
    toast("Listening… ask a question!");
  }

  // ---------- 2. THREE REALISTIC PLAYABLE BROWSER DEMO GAMES ----------
  const DEMO_GAMES = {
    "cyber-runner": {
      title: "Cyber Runner 3D",
      folder: "games/cyber-runner",
      files: {
        "index.html": `<!DOCTYPE html>
<html lang="en">
<head><meta charset="UTF-8" /><meta name="viewport" content="width=device-width,initial-scale=1" /><title>Cyber Runner 3D</title><link rel="stylesheet" href="./style.css" /></head>
<body>
  <div class="hud"><span id="score">SCORE 0</span><span id="combo">x1</span><button id="restart">Restart</button></div>
  <canvas id="c"></canvas>
  <div class="touch"><button id="leftBtn">◀</button><button id="rightBtn">▶</button></div>
  <script src="./game.js"></script>
</body></html>`,
        "style.css": `*{box-sizing:border-box;margin:0;padding:0}
body{background:#040814;color:#e2e8f0;font-family:system-ui,sans-serif;overflow:hidden;height:100vh;display:flex;flex-direction:column}
.hud{position:fixed;top:12px;left:16px;right:16px;display:flex;justify-content:space-between;align-items:center;z-index:5;font-weight:700;letter-spacing:1px}
#restart{padding:6px 14px;border-radius:999px;border:1px solid #22d3ee;background:rgba(34,211,238,.18);color:#22d3ee;font-weight:700;cursor:pointer}
canvas{width:100%;height:100%;display:block}
.touch{position:fixed;bottom:16px;left:0;right:0;display:flex;justify-content:center;gap:26px;z-index:5}
.touch button{width:68px;height:48px;border-radius:14px;border:1px solid #22d3ee;background:rgba(6,18,36,.75);color:#fff;font-size:20px;cursor:pointer}`,
        "game.js": `const c=document.getElementById('c'),x=c.getContext('2d');
let W,H,lane=1,targetX=0,px=0,speed=0.015,score=0,combo=1,alive=true,objs=[],parts=[],gridT=0;
function resize(){W=c.width=innerWidth;H=c.height=innerHeight}
addEventListener('resize',resize);resize();
function reset(){lane=1;speed=0.016;score=0;combo=1;alive=true;objs=[];parts=[];document.getElementById('combo').textContent='x1'}
document.getElementById('restart').onclick=reset;
const moveL=()=>{if(alive&&lane>0)lane--},moveR=()=>{if(alive&&lane<2)lane++};
document.getElementById('leftBtn').onclick=moveL;
document.getElementById('rightBtn').onclick=moveR;
addEventListener('keydown',e=>{if(e.key==='ArrowLeft'||e.key==='a')moveL();if(e.key==='ArrowRight'||e.key==='d')moveR();if(e.key==='r')reset()});
function spawn(){const l=Math.floor(Math.random()*3);const type=Math.random()<0.34?'core':'block';objs.push({lane:l,z:1,type})}
let lastSpawn=0;
function proj(lx,z){const p=1/(1.15-z*0.95);return{x:W/2+lx*(W*0.18)*p*0.45,y:H*0.30+(H*0.64)*(1-z)*1.08,s:p*0.48}}
function burst(bx,by,col){for(let i=0;i<18;i++){const a=Math.random()*6.28,v=2+Math.random()*6;parts.push({x:bx,y:by,vx:Math.cos(a)*v,vy:Math.sin(a)*v,life:1,col})}}
function loop(t){
  requestAnimationFrame(loop);
  x.fillStyle='#040814';x.fillRect(0,0,W,H);
  const hz=H*0.30;
  const sky=x.createLinearGradient(0,0,0,hz);sky.addColorStop(0,'#060a1e');sky.addColorStop(1,'#1e2952');
  x.fillStyle=sky;x.fillRect(0,0,W,hz);
  const sun=x.createRadialGradient(W/2,hz,10,W/2,hz,140);sun.addColorStop(0,'rgba(34,211,238,.95)');sun.addColorStop(0.5,'rgba(167,139,250,.45)');sun.addColorStop(1,'transparent');
  x.fillStyle=sun;x.fillRect(0,0,W,hz+40);
  // Perspective grid highway
  gridT=(gridT+speed*4)%1;
  x.strokeStyle='rgba(34,211,238,.36)';x.lineWidth=1.5;
  for(let i=0;i<14;i++){const z=((i+gridT)/14);const y=hz+(H-hz)*Math.pow(1-z,2.1);x.beginPath();x.moveTo(0,y);x.lineTo(W,y);x.stroke()}
  [-2.6,-0.9,0.9,2.6].forEach(lx=>{x.beginPath();x.moveTo(W/2+lx*22,hz);x.lineTo(W/2+lx*W*0.26,H);x.stroke()});
  if(alive){
    if(t-lastSpawn>Math.max(420,950-score*1.2)){spawn();lastSpawn=t}
    score+=1;speed=Math.min(0.038,0.016+score*0.000015);
    document.getElementById('score').textContent='SCORE '+score;
  }
  targetX=(lane-1)*1.7;px+=(targetX-px)*0.22;
  const pPos=proj(px,0.05);
  // Objects
  objs.forEach(o=>{
    if(alive)o.z-=speed;
    const g=proj((o.lane-1)*1.7,o.z);const sz=Math.max(6,54*g.s);
    if(o.type==='core'){
      x.fillStyle='#22d3ee';x.shadowColor='#22d3ee';x.shadowBlur=18;
      x.beginPath();x.arc(g.x,g.y-sz*0.4,sz*0.42,0,6.28);x.fill();x.shadowBlur=0;
      if(alive&&o.z<0.12&&o.z>-0.02&&Math.abs(o.lane-lane)<0.4){o.hit=true;score+=100*combo;combo=Math.min(8,combo+1);document.getElementById('combo').textContent='x'+combo;burst(g.x,g.y-sz*0.3,'#22d3ee')}
    }else{
      x.fillStyle='#f43f5e';x.shadowColor='#f43f5e';x.shadowBlur=16;
      x.fillRect(g.x-sz*0.58,g.y-sz*0.95,sz*1.16,sz*0.95);x.shadowBlur=0;
      x.fillStyle='rgba(255,255,255,.25)';x.fillRect(g.x-sz*0.58,g.y-sz*0.95,sz*1.16,sz*0.18);
      if(alive&&o.z<0.10&&o.z>-0.01&&Math.abs(o.lane-lane)<0.4){alive=false;burst(pPos.x,pPos.y-20,'#f43f5e')}
    }
  });
  objs=objs.filter(o=>o.z>-0.08&&!o.hit);
  // Ship/runner hovercraft
  x.fillStyle=alive?'#38bdf8':'#64748b';x.shadowColor='#38bdf8';x.shadowBlur=24;
  x.beginPath();x.moveTo(pPos.x,pPos.y-36);x.lineTo(pPos.x-30,pPos.y+8);x.lineTo(pPos.x+30,pPos.y+8);x.closePath();x.fill();x.shadowBlur=0;
  // Particles
  parts.forEach(pt=>{pt.x+=pt.vx;pt.y+=pt.vy;pt.life-=0.03;x.globalAlpha=Math.max(0,pt.life);x.fillStyle=pt.col;x.fillRect(pt.x,pt.y,5,5)});
  x.globalAlpha=1;parts=parts.filter(pt=>pt.life>0);
  if(!alive){x.fillStyle='rgba(4,8,20,.65)';x.fillRect(0,0,W,H);x.fillStyle='#fff';x.font='bold 34px system-ui';x.textAlign='center';x.fillText('GAME OVER — TAP RESTART',W/2,H/2)}
}
requestAnimationFrame(loop);`
      }
    },
    "solar-defender": {
      title: "Solar Defender",
      folder: "games/solar-defender",
      files: {
        "index.html": `<!DOCTYPE html>
<html lang="en">
<head><meta charset="UTF-8" /><meta name="viewport" content="width=device-width,initial-scale=1" /><title>Solar Defender</title><link rel="stylesheet" href="./style.css" /></head>
<body>
  <div class="hud"><span id="score">SCORE 0</span><span id="wave">WAVE 1</span><span id="hp">SHIELD 100%</span><button id="restart">Restart</button></div>
  <canvas id="c"></canvas>
  <script src="./game.js"></script>
</body></html>`,
        "style.css": `*{margin:0;padding:0;box-sizing:border-box}
body{background:#020612;color:#e2e8f0;font-family:system-ui,sans-serif;overflow:hidden;height:100vh}
.hud{position:fixed;top:12px;left:16px;right:16px;display:flex;justify-content:space-between;align-items:center;z-index:5;font-size:13px;font-weight:700}
#restart{padding:5px 12px;border-radius:999px;border:1px solid #10b981;background:rgba(16,185,129,.2);color:#34d399;cursor:pointer}
canvas{width:100%;height:100%;display:block;touch-action:none}`,
        "game.js": `const c=document.getElementById('c'),x=c.getContext('2d');
let W,H,px,py,hp=100,score=0,wave=1,stars=[],shots=[],enemies=[],parts=[],alive=true,lastFire=0;
function resize(){W=c.width=innerWidth;H=c.height=innerHeight;px=px||W/2;py=H-72}
addEventListener('resize',resize);resize();
for(let i=0;i<90;i++)stars.push({x:Math.random()*W,y:Math.random()*H,v:0.5+Math.random()*2.5,s:Math.random()*2+0.5});
function spawnWave(){const n=5+wave*2;for(let i=0;i<n;i++)enemies.push({x:60+(i%(Math.ceil(n/2)+1))*((W-120)/Math.max(1,Math.ceil(n/2))),y:-40-Math.floor(i/Math.ceil(n/2))*62,hp:1+Math.floor(wave/3),vx:(Math.random()<0.5?-1:1)*(1+wave*0.2)})}
function reset(){hp=100;score=0;wave=1;shots=[];enemies=[];parts=[];alive=true;px=W/2;spawnWave();hud()}
function hud(){document.getElementById('score').textContent='SCORE '+score;document.getElementById('wave').textContent='WAVE '+wave;document.getElementById('hp').textContent='SHIELD '+Math.max(0,hp)+'%'}
document.getElementById('restart').onclick=reset;spawnWave();
const setPos=cx=>{px=Math.max(28,Math.min(W-28,cx))};
c.addEventListener('pointermove',e=>setPos(e.clientX));
const keys={};addEventListener('keydown',e=>keys[e.key]=true);addEventListener('keyup',e=>keys[e.key]=false);
function boom(bx,by,col){for(let i=0;i<14;i++){const a=Math.random()*6.28,v=1.5+Math.random()*4.5;parts.push({x:bx,y:by,vx:Math.cos(a)*v,vy:Math.sin(a)*v,life:1,col})}}
function loop(t){
  requestAnimationFrame(loop);x.fillStyle='#020612';x.fillRect(0,0,W,H);
  stars.forEach(s=>{s.y+=s.v;if(s.y>H){s.y=0;s.x=Math.random()*W}x.fillStyle='rgba(255,255,255,.7)';x.fillRect(s.x,s.y,s.s,s.s)});
  if(alive){
    if(keys['ArrowLeft']||keys['a'])setPos(px-7);
    if(keys['ArrowRight']||keys['d'])setPos(px+7);
    if(t-lastFire>170){shots.push({x:px,y:py-22});lastFire=t}
    if(enemies.length===0){wave++;spawnWave();hud()}
  }
  shots.forEach(b=>{b.y-=10;x.fillStyle='#34d399';x.shadowColor='#34d399';x.shadowBlur=12;x.fillRect(b.x-2.5,b.y,5,16);x.shadowBlur=0});
  shots=shots.filter(b=>b.y>-20);
  enemies.forEach(e=>{
    e.x+=e.vx;if(e.x<32||e.x>W-32)e.vx*=-1;e.y+=0.45+wave*0.08;
    x.fillStyle='#f59e0b';x.shadowColor='#f59e0b';x.shadowBlur=14;
    x.beginPath();x.arc(e.x,e.y,17,0,6.28);x.fill();x.shadowBlur=0;
    x.fillStyle='#0f172a';x.beginPath();x.arc(e.x,e.y,8,0,6.28);x.fill();
    shots.forEach(b=>{if(Math.hypot(b.x-e.x,b.y-e.y)<21){b.dead=true;e.hp--;boom(e.x,e.y,'#fbbf24');if(e.hp<=0){e.dead=true;score+=50;hud()}}});
    if(alive&&(e.y>H-30||Math.hypot(e.x-px,e.y-py)<32)){e.dead=true;hp-=25;boom(px,py,'#f43f5e');hud();if(hp<=0)alive=false}
  });
  shots=shots.filter(b=>!b.dead);enemies=enemies.filter(e=>!e.dead);
  if(alive){x.fillStyle='#38bdf8';x.shadowColor='#38bdf8';x.shadowBlur=22;x.beginPath();x.moveTo(px,py-24);x.lineTo(px-22,py+14);x.lineTo(px+22,py+14);x.closePath();x.fill();x.shadowBlur=0}
  parts.forEach(p=>{p.x+=p.vx;p.y+=p.vy;p.life-=0.035;x.globalAlpha=Math.max(0,p.life);x.fillStyle=p.col;x.fillRect(p.x,p.y,4,4)});
  x.globalAlpha=1;parts=parts.filter(p=>p.life>0);
  if(!alive){x.fillStyle='rgba(2,6,18,.68)';x.fillRect(0,0,W,H);x.fillStyle='#fff';x.font='bold 32px system-ui';x.textAlign='center';x.fillText('SHIELD DEPLETED — RESTART',W/2,H/2)}
}
requestAnimationFrame(loop);`
      }
    },
    "quantum-drift": {
      title: "Quantum Drift Arena",
      folder: "games/quantum-drift",
      files: {
        "index.html": `<!DOCTYPE html>
<html lang="en">
<head><meta charset="UTF-8" /><meta name="viewport" content="width=device-width,initial-scale=1" /><title>Quantum Drift Arena</title><link rel="stylesheet" href="./style.css" /></head>
<body>
  <div class="hud"><span id="score">SCORE 0</span><span id="lvl">LEVEL 1</span><button id="restart">Restart</button></div>
  <canvas id="c"></canvas>
  <script src="./game.js"></script>
</body></html>`,
        "style.css": `*{margin:0;padding:0;box-sizing:border-box}
body{background:#090616;color:#f1f5f9;font-family:system-ui,sans-serif;overflow:hidden;height:100vh}
.hud{position:fixed;top:12px;left:16px;right:16px;display:flex;justify-content:space-between;align-items:center;z-index:5;font-weight:700}
#restart{padding:5px 12px;border-radius:999px;border:1px solid #a78bfa;background:rgba(167,139,250,.22);color:#c4b5fd;cursor:pointer}
canvas{width:100%;height:100%;display:block;touch-action:none}`,
        "game.js": `const c=document.getElementById('c'),x=c.getContext('2d');
let W,H,padX,padW=120,bx,by,vx=5,vy=-5,score=0,lvl=1,bricks=[],trail=[],parts=[];
function resize(){W=c.width=innerWidth;H=c.height=innerHeight;padX=W/2}
addEventListener('resize',resize);resize();
function buildBricks(){bricks=[];const cols=Math.max(5,Math.floor((W-80)/86)),rows=3+Math.min(3,lvl);const bw=(W-80-(cols-1)*10)/cols;
  const colsHex=['#a78bfa','#22d3ee','#34d399','#f59e0b','#f43f5e'];
  for(let r=0;r<rows;r++)for(let k=0;k<cols;k++)bricks.push({x:40+k*(bw+10),y:66+r*32,w:bw,h:22,col:colsHex[r%colsHex.length]})}
function reset(){score=0;lvl=1;bx=W/2;by=H-110;vx=5;vy=-5.5;trail=[];buildBricks();hud()}
function hud(){document.getElementById('score').textContent='SCORE '+score;document.getElementById('lvl').textContent='LEVEL '+lvl}
reset();
c.addEventListener('pointermove',e=>{padX=Math.max(padW/2,Math.min(W-padW/2,e.clientX))});
addEventListener('keydown',e=>{if(e.key==='ArrowLeft'||e.key==='a')padX=Math.max(padW/2,padX-34);if(e.key==='ArrowRight'||e.key==='d')padX=Math.min(W-padW/2,padX+34)});
document.getElementById('restart').onclick=reset;
function burst(px,py,col){for(let i=0;i<10;i++){const a=Math.random()*6.28,s=1+Math.random()*4;parts.push({x:px,y:py,vx:Math.cos(a)*s,vy:Math.sin(a)*s,life:1,col})}}
function loop(){
  requestAnimationFrame(loop);x.fillStyle='rgba(9,6,22,.42)';x.fillRect(0,0,W,H);
  bx+=vx;by+=vy;
  if(bx<10||bx>W-10)vx*=-1;
  if(by<10)vy*=-1;
  if(by>H-42&&by<H-20&&Math.abs(bx-padX)<padW/2+10&&vy>0){vy=-Math.abs(vy);vx+=((bx-padX)/(padW/2))*2.4;vx=Math.max(-9,Math.min(9,vx))}
  if(by>H+18){bx=W/2;by=H-110;vy=-5.5;score=Math.max(0,score-20);hud()}
  bricks.forEach(b=>{if(bx>b.x-8&&bx<b.x+b.w+8&&by>b.y-8&&by<b.y+b.h+8){vy*=-1;b.dead=true;score+=25;burst(bx,by,b.col);hud()}});
  bricks=bricks.filter(b=>!b.dead);
  if(bricks.length===0){lvl++;vx*=1.08;vy*=1.08;buildBricks();hud()}
  bricks.forEach(b=>{x.fillStyle=b.col;x.shadowColor=b.col;x.shadowBlur=12;x.fillRect(b.x,b.y,b.w,b.h);x.shadowBlur=0});
  trail.push({x:bx,y:by});if(trail.length>14)trail.shift();
  trail.forEach((pt,i)=>{x.fillStyle='rgba(34,211,238,'+(i/trail.length*0.45)+')';x.beginPath();x.arc(pt.x,pt.y,4+i*0.35,0,6.28);x.fill()});
  x.fillStyle='#fff';x.shadowColor='#22d3ee';x.shadowBlur=20;x.beginPath();x.arc(bx,by,9,0,6.28);x.fill();x.shadowBlur=0;
  x.fillStyle='#a78bfa';x.shadowColor='#a78bfa';x.shadowBlur=18;x.fillRect(padX-padW/2,H-36,padW,12);x.shadowBlur=0;
  parts.forEach(p=>{p.x+=p.vx;p.y+=p.vy;p.life-=0.04;x.globalAlpha=Math.max(0,p.life);x.fillStyle=p.col;x.fillRect(p.x,p.y,4,4)});
  x.globalAlpha=1;parts=parts.filter(p=>p.life>0);
}
requestAnimationFrame(loop);`
      }
    }
  };

  // ---------- 3. VIRTUAL + REAL PC FOLDER BUILDER & AI QUEUE ----------
  let vfs = { folders: ["src", "games"], files: { "src/index.html": "<!DOCTYPE html>\n<html><head><meta charset='UTF-8'/><title>My App</title></head><body style='background:#070b14;color:#fff;font-family:system-ui;padding:32px'><h1>Hello from Aether Builder!</h1><p>Edit files on the left or run the AI Queue above.</p></body></html>" } };
  let activeFilePath = "src/index.html";
  let pcDirHandle = null;
  let activeGameId = null;

  function loadVfs() {
    try {
      const saved = JSON.parse(localStorage.getItem(WORKSPACE_KEY) || "null");
      if (saved && saved.files && typeof saved.files === "object") {
        vfs = { folders: Array.isArray(saved.folders) ? saved.folders : [], files: saved.files };
      }
    } catch {}
    if (!vfs.files[activeFilePath]) activeFilePath = Object.keys(vfs.files)[0] || "";
  }

  function saveVfs() {
    try { localStorage.setItem(WORKSPACE_KEY, JSON.stringify(vfs)); } catch {}
  }

  function ensureFolderPath(folderPath) {
    const clean = folderPath.replace(/^\/+|\/+$/g, "");
    if (!clean) return;
    const parts = clean.split("/");
    let acc = "";
    parts.forEach((part) => {
      acc = acc ? `${acc}/${part}` : part;
      if (!vfs.folders.includes(acc)) vfs.folders.push(acc);
    });
  }

  async function writeFileToPc(relPath, content) {
    if (!pcDirHandle) return;
    const parts = relPath.replace(/^\/+/, "").split("/").filter(Boolean);
    let dir = pcDirHandle;
    for (let i = 0; i < parts.length - 1; i++) {
      dir = await dir.getDirectoryHandle(parts[i], { create: true });
    }
    const fh = await dir.getFileHandle(parts[parts.length - 1], { create: true });
    const writable = await fh.createWritable();
    await writable.write(content);
    await writable.close();
  }

  async function deleteFileFromPc(relPath) {
    if (!pcDirHandle) return;
    const parts = relPath.replace(/^\/+/, "").split("/").filter(Boolean);
    let dir = pcDirHandle;
    for (let i = 0; i < parts.length - 1; i++) {
      dir = await dir.getDirectoryHandle(parts[i]);
    }
    await dir.removeEntry(parts[parts.length - 1]);
  }

  function renderTree() {
    const tree = $("builder-tree");
    if (!tree) return;
    tree.textContent = "";

    const folders = [...new Set(vfs.folders)].sort();
    folders.forEach((f) => {
      const row = document.createElement("div");
      row.className = "tree-row";
      const label = document.createElement("span");
      label.textContent = `📁 ${f}/`;
      const del = document.createElement("button");
      del.className = "tree-del-btn";
      del.type = "button";
      del.title = "Delete folder and its files";
      del.textContent = "🗑";
      del.onclick = (e) => {
        e.stopPropagation();
        if (!confirm(`Delete folder "${f}" and all files inside it?`)) return;
        vfs.folders = vfs.folders.filter((x) => x !== f && !x.startsWith(`${f}/`));
        Object.keys(vfs.files).forEach((fp) => {
          if (fp.startsWith(`${f}/`)) delete vfs.files[fp];
        });
        if (activeFilePath.startsWith(`${f}/`)) activeFilePath = Object.keys(vfs.files)[0] || "";
        saveVfs();
        renderTree();
        loadActiveFile();
        toast(`Removed folder ${f}`);
      };
      row.append(label, del);
      tree.appendChild(row);
    });

    Object.keys(vfs.files).sort().forEach((fp) => {
      const row = document.createElement("div");
      row.className = `tree-row${fp === activeFilePath ? " active" : ""}`;
      row.onclick = () => {
        activeFilePath = fp;
        renderTree();
        loadActiveFile();
      };
      const label = document.createElement("span");
      label.textContent = `📄 ${fp}`;
      const del = document.createElement("button");
      del.className = "tree-del-btn";
      del.type = "button";
      del.title = "Delete file";
      del.textContent = "✕";
      del.onclick = async (e) => {
        e.stopPropagation();
        if (pcDirHandle) {
          if (!confirm(`Delete "${fp}" from both workspace and connected PC folder?`)) return;
          try { await deleteFileFromPc(fp); } catch {}
        }
        delete vfs.files[fp];
        if (activeFilePath === fp) activeFilePath = Object.keys(vfs.files)[0] || "";
        saveVfs();
        renderTree();
        loadActiveFile();
        toast(`Deleted ${fp}`);
      };
      row.append(label, del);
      tree.appendChild(row);
    });
  }

  function loadActiveFile() {
    const pathEl = $("builder-active-path");
    const ed = $("builder-editor");
    if (!pathEl || !ed) return;
    if (!activeFilePath || !(activeFilePath in vfs.files)) {
      pathEl.textContent = "Select or create a file";
      ed.value = "";
      return;
    }
    pathEl.textContent = activeFilePath;
    ed.value = vfs.files[activeFilePath];
  }

  function buildMergedHtml(folderPrefix = "") {
    const prefix = folderPrefix ? `${folderPrefix.replace(/\/+$/, "")}/` : "";
    const allKeys = Object.keys(vfs.files).filter((k) => !prefix || k.startsWith(prefix));
    const htmlKey = allKeys.find((k) => k.endsWith("index.html")) || allKeys.find((k) => k.endsWith(".html"));
    if (!htmlKey) return null;
    let html = vfs.files[htmlKey];
    const baseDir = htmlKey.includes("/") ? htmlKey.slice(0, htmlKey.lastIndexOf("/") + 1) : "";

    html = html.replace(/<link[^>]+href=["'](?:\.\/)?([^"']+\.css)["'][^>]*>/gi, (m, href) => {
      const target = vfs.files[baseDir + href] || vfs.files[href];
      return target ? `<style>\n${target}\n</style>` : m;
    });
    html = html.replace(/<script[^>]+src=["'](?:\.\/)?([^"']+\.js)["'][^>]*><\/script>/gi, (m, src) => {
      const target = vfs.files[baseDir + src] || vfs.files[src];
      return target ? `<script>\n${target}\n</script>` : m;
    });
    return { html, title: htmlKey };
  }

  function showQueue(items) {
    const box = $("builder-queue-list");
    if (!box) return;
    box.classList.remove("hidden");
    box.textContent = "";
    items.forEach((it) => {
      const row = document.createElement("div");
      row.className = "queue-item";
      const left = document.createElement("span");
      left.textContent = it.path;
      const right = document.createElement("strong");
      right.style.color = it.status === "Done" ? "#34D399" : it.status === "Building…" ? "var(--primary)" : "var(--text-muted)";
      right.textContent = it.status;
      row.append(left, right);
      box.appendChild(row);
    });
  }

  async function runAiBuildQueue() {
    const prompt = $("builder-prompt-input")?.value.trim();
    if (!prompt) { toast("Describe the website, folder, or game to build."); return; }
    const btn = $("builder-ai-run-btn");
    btn.disabled = true;
    btn.textContent = "Planning Files…";
    showQueue([{ path: "Asking Gemini AI for folder & file plan…", status: "Building…" }]);
    try {
      const raw = await callGeminiMultimodal(
        `Build a complete, working project for this request:\n"${prompt}"\n\nReturn ONLY a raw JSON array (no markdown fences) where each item is {"path":"folder/file.ext","content":"full file text"}. Include index.html, style.css, and script.js (or extra folders/files as needed). Keep code clean, dark-themed, responsive, and completely working offline in a browser.`,
        null,
        "You are an expert full-stack web & game developer. Return strictly valid JSON array of file objects."
      );
      const cleaned = raw.replace(/^```(?:json)?\s*/i, "").replace(/```\s*$/, "").trim();
      const firstBracket = cleaned.indexOf("[");
      const lastBracket = cleaned.lastIndexOf("]");
      if (firstBracket === -1 || lastBracket <= firstBracket) {
        throw new Error("AI did not return a valid file list JSON. Try a clearer prompt.");
      }
      const filesArr = JSON.parse(cleaned.slice(firstBracket, lastBracket + 1));
      if (!Array.isArray(filesArr) || !filesArr.length) throw new Error("Empty project plan returned.");

      const qState = filesArr.map((f) => ({ path: String(f.path || "index.html"), status: "Queued" }));
      showQueue(qState);

      for (let i = 0; i < filesArr.length; i++) {
        qState[i].status = "Building…";
        showQueue(qState);
        const rel = String(filesArr[i].path || "file.txt").replace(/^\/+/, "");
        const content = String(filesArr[i].content || "");
        if (rel.includes("/")) ensureFolderPath(rel.slice(0, rel.lastIndexOf("/")));
        vfs.files[rel] = content;
        if (pcDirHandle) {
          try { await writeFileToPc(rel, content); } catch {}
        }
        await new Promise((r) => setTimeout(r, 120));
        qState[i].status = "Done";
        showQueue(qState);
      }

      activeFilePath = String(filesArr[0].path || "").replace(/^\/+/, "");
      saveVfs();
      renderTree();
      loadActiveFile();

      const merged = buildMergedHtml(activeFilePath.includes("/") ? activeFilePath.slice(0, activeFilePath.lastIndexOf("/")) : "");
      if (merged) {
        $("builder-preview-card")?.classList.remove("hidden");
        $("builder-preview-title").textContent = `Live Preview · ${merged.title}`;
        $("builder-preview-iframe").srcdoc = merged.html;
      }
      toast(`Created ${filesArr.length} file(s)${pcDirHandle ? " on your PC folder!" : " in workspace!"}`);
    } catch (err) {
      showQueue([{ path: err.message, status: "Error" }]);
      toast(err.message);
    } finally {
      btn.disabled = false;
      btn.textContent = "Queue & Build with AI";
    }
  }

  async function connectRealPcFolder() {
    if (!window.showDirectoryPicker) {
      toast("Real PC folder sync requires Chrome or Edge on desktop PC.");
      return;
    }
    try {
      pcDirHandle = await window.showDirectoryPicker({ mode: "readwrite" });
      $("builder-pc-status").textContent = `PC: ${pcDirHandle.name}`;
      $("builder-pc-status").classList.add("live");
      $("builder-sync-pc-btn")?.classList.remove("hidden");
      // Read existing top-level & nested text files (up to 40 files)
      let loaded = 0;
      async function scan(handle, prefix) {
        for await (const [name, entry] of handle.entries()) {
          if (loaded >= 40) return;
          if (["node_modules", ".git", "build", ".gradle", "dist"].includes(name)) continue;
          const rel = prefix ? `${prefix}/${name}` : name;
          if (entry.kind === "directory") {
            ensureFolderPath(rel);
            await scan(entry, rel);
          } else if (/\.(html?|css|js|ts|json|md|txt|py|java|kt|svg|xml)$/i.test(name)) {
            const f = await entry.getFile();
            if (f.size < 200_000) {
              vfs.files[rel] = await f.text();
              loaded++;
            }
          }
        }
      }
      await scan(pcDirHandle, "");
      saveVfs();
      renderTree();
      loadActiveFile();
      toast(`Connected PC folder "${pcDirHandle.name}" (${loaded} files loaded).`);
    } catch (err) {
      if (err?.name !== "AbortError") toast(`Folder error: ${err.message}`);
    }
  }

  function loadAndPlayGame(gameId) {
    const game = DEMO_GAMES[gameId];
    if (!game) return;
    activeGameId = gameId;
    ensureFolderPath(game.folder);
    Object.entries(game.files).forEach(([fname, code]) => {
      vfs.files[`${game.folder}/${fname}`] = code;
    });
    saveVfs();
    renderTree();

    const merged = buildMergedHtml(game.folder);
    if (merged) {
      $("game-play-card")?.classList.remove("hidden");
      $("game-play-title").textContent = `Playing · ${game.title}`;
      $("game-play-iframe").srcdoc = merged.html;
      toast(`${game.title} loaded into ${game.folder}/ — ready to play!`);
    }
  }

  // ---------- 4. CUSTOM AI AGENTS / MODEL PROFILES ----------
  let agents = [
    { id: "agt_game", name: "Game Architect AI", voice: "boy", model: "gemini-3.5-flash-lite", system: "You are an expert HTML5 Canvas game developer. Write concise, playable code." },
    { id: "agt_teacher", name: "Friendly Tutor AI", voice: "girl", model: "gemini-3.5-flash-lite", system: "Explain every concept simply with short examples like a patient teacher." }
  ];
  let activeAgent = null;

  function loadAgents() {
    try {
      const saved = JSON.parse(localStorage.getItem(AGENTS_KEY) || "null");
      if (Array.isArray(saved) && saved.length) agents = saved;
    } catch {}
  }

  function saveAgents() {
    try { localStorage.setItem(AGENTS_KEY, JSON.stringify(agents)); } catch {}
  }

  function renderAgents() {
    const list = $("agent-list");
    if (!list) return;
    list.textContent = "";
    agents.forEach((ag) => {
      const card = document.createElement("div");
      card.className = "agent-card";
      const left = document.createElement("div");
      const h = document.createElement("strong");
      h.textContent = `${ag.name} (${ag.voice.toUpperCase()})`;
      const m = document.createElement("p");
      m.className = "helper-text";
      m.textContent = `${ag.model} · ${ag.system.slice(0, 120)}`;
      left.append(h, m);

      const right = document.createElement("div");
      right.className = "button-row";
      const useBtn = document.createElement("button");
      useBtn.className = "btn btn-primary btn-sm";
      useBtn.type = "button";
      useBtn.textContent = "Chat";
      useBtn.onclick = () => {
        activeAgent = ag;
        bridge().setVoiceProfile?.(ag.voice);
        $("agent-chat-card")?.classList.remove("hidden");
        $("agent-chat-title").textContent = `Talking with ${ag.name}`;
        $("agent-chat-log").textContent = "";
      };
      const delBtn = document.createElement("button");
      delBtn.className = "btn btn-ghost btn-sm";
      delBtn.type = "button";
      delBtn.textContent = "Delete";
      delBtn.onclick = () => {
        agents = agents.filter((x) => x.id !== ag.id);
        saveAgents();
        renderAgents();
      };
      right.append(useBtn, delBtn);
      card.append(left, right);
      list.appendChild(card);
    });
  }

  async function sendAgentMessage() {
    if (!activeAgent) return;
    const msg = $("agent-chat-input")?.value.trim();
    if (!msg) return;
    $("agent-chat-input").value = "";
    const log = $("agent-chat-log");
    const addLine = (who, txt) => {
      const d = document.createElement("div");
      d.className = "tree-row";
      d.style.flexDirection = "column";
      d.style.alignItems = "flex-start";
      const b = document.createElement("strong");
      b.style.color = "var(--primary)";
      b.textContent = who;
      const p = document.createElement("div");
      p.style.whiteSpace = "pre-wrap";
      p.textContent = txt;
      d.append(b, p);
      log.appendChild(d);
    };
    addLine("You", msg);
    try {
      const reply = await callGeminiMultimodal(msg, null, activeAgent.system, activeAgent.model);
      addLine(activeAgent.name, reply);
      bridge().speak?.(reply);
    } catch (err) {
      addLine("Error", err.message);
    }
  }

  // ---------- WIRE EVENTS ----------
  function initPro() {
    loadVfs();
    renderTree();
    loadActiveFile();
    loadAgents();
    renderAgents();

    // Direct Hands-Free Live Call & Camera events
    $("livecall-voice-btn")?.addEventListener("click", () => startLiveCall("voice"));
    $("livecall-cam-btn")?.addEventListener("click", () => startLiveCall("camera"));
    $("livecall-end-btn")?.addEventListener("click", endLiveCall);
    $("livecall-interrupt-btn")?.addEventListener("click", interruptLiveCall);
    $("livecam-start-btn")?.addEventListener("click", () => { startCamera(); });
    $("livecam-stop-btn")?.addEventListener("click", () => {
      if (callMode === "camera") endLiveCall();
      else stopCamera(false);
    });
    $("livecam-flip-btn")?.addEventListener("click", () => {
      camFacing = camFacing === "environment" ? "user" : "environment";
      if (camStream) startCamera();
    });
    $("livecam-ask-btn")?.addEventListener("click", () => askLiveCamera("", false));
    $("livecam-mic-btn")?.addEventListener("click", toggleCamMic);
    $("livecam-clear-btn")?.addEventListener("click", () => {
      callHistory = [];
      if ($("livecam-log")) $("livecam-log").textContent = "";
    });

    // Builder sub-tabs
    document.querySelectorAll("[data-builder-sub]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const sub = btn.dataset.builderSub;
        document.querySelectorAll("[data-builder-sub]").forEach((b) => b.classList.toggle("active", b === btn));
        $("builder-sub-files")?.classList.toggle("hidden", sub !== "files");
        $("builder-sub-games")?.classList.toggle("hidden", sub !== "games");
        $("builder-sub-agents")?.classList.toggle("hidden", sub !== "agents");
      });
    });

    // File manager CRUD
    $("builder-new-folder-btn")?.addEventListener("click", () => {
      const name = prompt("New folder path (e.g. website/assets):");
      if (!name || !name.trim()) return;
      ensureFolderPath(name.trim());
      saveVfs();
      renderTree();
      toast(`Created folder ${name.trim()}`);
    });
    $("builder-new-file-btn")?.addEventListener("click", () => {
      const fp = prompt("New file path (e.g. src/app.js or index.html):", "src/new.html");
      if (!fp || !fp.trim()) return;
      const clean = fp.trim().replace(/^\/+/, "");
      if (clean.includes("/")) ensureFolderPath(clean.slice(0, clean.lastIndexOf("/")));
      if (!(clean in vfs.files)) vfs.files[clean] = "";
      activeFilePath = clean;
      saveVfs();
      renderTree();
      loadActiveFile();
    });
    $("builder-save-file-btn")?.addEventListener("click", async () => {
      if (!activeFilePath) { toast("Select or create a file first."); return; }
      const content = $("builder-editor").value;
      vfs.files[activeFilePath] = content;
      saveVfs();
      if (pcDirHandle) {
        try { await writeFileToPc(activeFilePath, content); } catch (e) { toast(`PC write error: ${e.message}`); return; }
      }
      toast(`Saved ${activeFilePath}${pcDirHandle ? " to PC folder!" : ""}`);
    });
    $("builder-delete-file-btn")?.addEventListener("click", async () => {
      if (!activeFilePath) return;
      if (pcDirHandle) {
        if (!confirm(`Delete "${activeFilePath}" from connected PC folder?`)) return;
        try { await deleteFileFromPc(activeFilePath); } catch {}
      }
      delete vfs.files[activeFilePath];
      activeFilePath = Object.keys(vfs.files)[0] || "";
      saveVfs();
      renderTree();
      loadActiveFile();
      toast("File deleted.");
    });
    $("builder-download-file-btn")?.addEventListener("click", () => {
      if (!activeFilePath) return;
      bridge().download?.($("builder-editor").value, activeFilePath.split("/").pop(), "text/plain;charset=utf-8");
    });
    $("builder-analyze-file-btn")?.addEventListener("click", async () => {
      if (!activeFilePath) { toast("Select a file first."); return; }
      const note = $("builder-ai-note");
      note.classList.remove("hidden");
      note.textContent = `Analyzing ${activeFilePath} with Gemini…`;
      try {
        const res = await callGeminiMultimodal(
          `Analyze this file (${activeFilePath}). Briefly explain what it does, spot any bugs, and suggest 2 improvements:\n\n${$("builder-editor").value.slice(0, 12000)}`
        );
        note.textContent = res;
      } catch (err) {
        note.textContent = err.message;
      }
    });

    // AI Builder Queue, Preview, Export & Real PC Sync
    $("builder-ai-run-btn")?.addEventListener("click", runAiBuildQueue);
    $("builder-connect-pc-btn")?.addEventListener("click", connectRealPcFolder);
    $("builder-sync-pc-btn")?.addEventListener("click", async () => {
      if (!pcDirHandle) return;
      let count = 0;
      for (const [fp, content] of Object.entries(vfs.files)) {
        try { await writeFileToPc(fp, content); count++; } catch {}
      }
      toast(`Saved ${count} files directly into PC folder "${pcDirHandle.name}"!`);
    });
    $("builder-preview-btn")?.addEventListener("click", () => {
      const folder = activeFilePath.includes("/") ? activeFilePath.slice(0, activeFilePath.lastIndexOf("/")) : "";
      const merged = buildMergedHtml(folder) || buildMergedHtml("");
      if (!merged) { toast("Create an index.html file first."); return; }
      $("builder-preview-card")?.classList.remove("hidden");
      $("builder-preview-title").textContent = `Live Preview · ${merged.title}`;
      $("builder-preview-iframe").srcdoc = merged.html;
    });
    $("builder-preview-close-btn")?.addEventListener("click", () => {
      $("builder-preview-card")?.classList.add("hidden");
      $("builder-preview-iframe").srcdoc = "";
    });
    $("builder-download-merged-btn")?.addEventListener("click", () => {
      const folder = activeFilePath.includes("/") ? activeFilePath.slice(0, activeFilePath.lastIndexOf("/")) : "";
      const merged = buildMergedHtml(folder) || buildMergedHtml("");
      if (!merged) { toast("Create an index.html file first."); return; }
      bridge().download?.(merged.html, "Aether_Built_Project.html", "text/html;charset=utf-8");
      toast("Downloaded standalone HTML project!");
    });

    // 3 Playable Demo Games
    document.querySelectorAll("[data-load-game]").forEach((btn) => {
      btn.addEventListener("click", () => loadAndPlayGame(btn.dataset.loadGame));
    });
    $("game-close-btn")?.addEventListener("click", () => {
      $("game-play-card")?.classList.add("hidden");
      $("game-play-iframe").srcdoc = "";
    });
    $("game-edit-files-btn")?.addEventListener("click", () => {
      if (!activeGameId || !DEMO_GAMES[activeGameId]) return;
      activeFilePath = `${DEMO_GAMES[activeGameId].folder}/game.js`;
      document.querySelector('[data-builder-sub="files"]')?.click();
      renderTree();
      loadActiveFile();
    });
    $("game-download-btn")?.addEventListener("click", () => {
      if (!activeGameId || !DEMO_GAMES[activeGameId]) return;
      const merged = buildMergedHtml(DEMO_GAMES[activeGameId].folder);
      if (merged) {
        bridge().download?.(merged.html, `${activeGameId}.html`, "text/html;charset=utf-8");
        toast(`Downloaded ${activeGameId}.html!`);
      }
    });

    // Custom AI Agents
    $("agent-save-btn")?.addEventListener("click", () => {
      const name = $("agent-name-input")?.value.trim();
      const system = $("agent-system-input")?.value.trim();
      if (!name || !system) { toast("Enter an Agent Name and System Instructions."); return; }
      agents.unshift({
        id: `agt_${Date.now()}`,
        name,
        voice: $("agent-voice-select")?.value || "girl",
        model: $("agent-model-input")?.value.trim() || "gemini-3.5-flash-lite",
        system
      });
      $("agent-name-input").value = "";
      $("agent-system-input").value = "";
      saveAgents();
      renderAgents();
      toast(`Created AI Agent "${name}"!`);
    });
    $("agent-chat-close-btn")?.addEventListener("click", () => $("agent-chat-card")?.classList.add("hidden"));
    $("agent-chat-send-btn")?.addEventListener("click", sendAgentMessage);

    window.AetherLiveCall = {
      start: (mode) => startLiveCall(mode),
      end: () => endLiveCall(),
      isActive: () => callMode !== null
    };
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initPro);
  } else {
    initPro();
  }
})();
