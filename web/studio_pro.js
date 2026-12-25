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

  function langToBcp47(langName) {
    const k = String(langName || "").toLowerCase().trim();
    const map = {
      kannada: "kn-IN", hindi: "hi-IN", tamil: "ta-IN", telugu: "te-IN",
      malayalam: "ml-IN", bengali: "bn-IN", marathi: "mr-IN", gujarati: "gu-IN",
      punjabi: "pa-IN", urdu: "ur-IN", odia: "or-IN", assamese: "as-IN",
      nepali: "ne-NP", sinhala: "si-LK", sanskrit: "sa-IN", spanish: "es-ES",
      french: "fr-FR", german: "de-DE", italian: "it-IT", portuguese: "pt-BR",
      dutch: "nl-NL", russian: "ru-RU", ukrainian: "uk-UA", polish: "pl-PL",
      turkish: "tr-TR", arabic: "ar-SA", persian: "fa-IR", hebrew: "he-IL",
      "chinese (simplified)": "zh-CN", "chinese (traditional)": "zh-TW",
      japanese: "ja-JP", korean: "ko-KR", thai: "th-TH", vietnamese: "vi-VN",
      indonesian: "id-ID", malay: "ms-MY", filipino: "fil-PH", swahili: "sw-KE",
      greek: "el-GR", swedish: "sv-SE", norwegian: "nb-NO", danish: "da-DK",
      finnish: "fi-FI", czech: "cs-CZ", hungarian: "hu-HU", romanian: "ro-RO"
    };
    if (!k || k === "auto") return navigator.language || "en-IN";
    if (k.includes("english")) return "en-IN";
    return map[k] || navigator.language || "en-IN";
  }

  function showLiveObjectBadge(name) {
    const badge = $("livecam-object-badge");
    if (!badge) return;
    if (!name) {
      badge.classList.add("hidden");
      badge.textContent = "";
      return;
    }
    badge.textContent = `🔍 ${name}`;
    badge.classList.remove("hidden");
  }

  function parseObjectTag(reply) {
    const m = String(reply || "").match(/^\s*OBJECT:\s*([^|\n]+?)(?:\s*\|\s*DETAIL:\s*([\s\S]*))?$/i);
    if (!m) return { objectName: "", cleanReply: reply };
    const objectName = m[1].trim();
    const detail = (m[2] || "").trim();
    return { objectName, cleanReply: detail || objectName };
  }

  async function identifyLiveObject() {
    if (camBusy) return;
    if (!camStream) {
      const ok = await startCamera();
      if (!ok) return;
      await new Promise((r) => setTimeout(r, 450));
    }
    const frame = captureCameraFrame();
    if (!frame) {
      toast("Waiting for camera video frame — try again in a second.");
      return;
    }
    camBusy = true;
    const capEl = $("livecam-caption");
    if (capEl) {
      capEl.classList.remove("hidden");
      capEl.textContent = "Scanning object in camera…";
    }
    showLiveObjectBadge("Scanning…");
    try {
      const activeLang = bridge().getAiLanguage?.() || "auto";
      const langClause = activeLang && activeLang !== "auto"
        ? ` Reply strictly in ${activeLang}.`
        : " Reply in the user's selected/default language (supports Kannada, English, Kanglish, Hindi, and all world languages).";
      const identityRule = bridge().getCreatorIdentityRule?.() || "Your creator is Likhith MP, born on 25/12/2026.";
      const res = await callGeminiMultimodal(
        "Identify the main object shown in this camera frame. Format strictly as ONE line:\nOBJECT: <short object name> | DETAIL: <1-2 clear sentences explaining what it is>." + langClause,
        frame,
        `You are Aether live camera object analyzer. ${identityRule}`
      );
      const { objectName, cleanReply } = parseObjectTag(res);
      const label = objectName || cleanReply.split(/[.,\n]/)[0].slice(0, 36);
      showLiveObjectBadge(label);
      if (capEl) capEl.textContent = `${label} — ${cleanReply}`;
      appendCamLog("Object ID", `${label}\n${cleanReply}`);
      if ($("livecam-speak-check")?.checked) {
        const spokenLang = bridge().detectScriptLangPrefix?.(cleanReply) || activeLang;
        bridge().speak?.(cleanReply, null, { lang: spokenLang });
      }
      toast(`Detected: ${label}`);
    } catch (err) {
      showLiveObjectBadge("");
      if (capEl) capEl.textContent = err.message;
      toast(err.message);
    } finally {
      camBusy = false;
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
        ? "Look at this live camera view, name the main object clearly, and describe what you see in 1-2 short natural sentences."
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
      const detectedFromQ = bridge().detectScriptLangPrefix?.(q) || "";
      const langClause = activeLang && activeLang !== "auto"
        ? ` Always understand and reply strictly in ${activeLang} (same script & style).`
        : " CRITICAL: Automatically detect the exact language/mix the user speaks (Kannada -> Kannada script, English -> English, Kannada+English/Kanglish -> Kanglish, Hindi -> Hindi, etc.) and reply in THAT exact same language/mix.";
      const identityRule = bridge().getCreatorIdentityRule?.() || "If asked who created you, say Likhith MP. If asked when you were born/created, say 25/12/2026.";
      const objHint = frame ? " If a clear object is visible, start with 'OBJECT: <short name> | DETAIL: <your spoken reply>'." : "";
      const sysPrompt = (frame
        ? "You are Aether, talking live in a real-time Camera-to-Voice phone call. You can see the user's live camera frame on every turn. Answer naturally, warmly, and concisely in 1-3 short spoken sentences (no markdown bullets)."
        : "You are Aether, talking live in a real-time Voice-to-Voice phone call. Answer naturally, warmly, and concisely in 1-3 short spoken sentences (no markdown bullets).")
        + ` ${identityRule}` + langClause + objHint;

      const rawReply = await callGeminiConversation(q, callHistory, frame, sysPrompt);
      if (fromVoiceCall && (!callMode || activeGen !== callGen)) return;

      const { objectName, cleanReply } = parseObjectTag(rawReply);
      if (objectName) showLiveObjectBadge(objectName);
      const reply = cleanReply || rawReply;

      callHistory.push({ role: "user", text: q }, { role: "model", text: reply });
      if (callHistory.length > 16) callHistory = callHistory.slice(-16);

      if (capEl) capEl.textContent = objectName ? `${objectName} — ${reply}` : reply;
      appendCamLog(frame ? "Aether Vision" : "Aether Voice", objectName ? `[${objectName}] ${reply}` : reply);

      const shouldSpeak = fromVoiceCall || Boolean($("livecam-speak-check")?.checked);
      if (shouldSpeak) {
        if (fromVoiceCall && callMode) {
          setCallUi("speaking", "Speaking aloud… tap Interrupt to speak anytime.");
        }
        const replyLang = bridge().detectScriptLangPrefix?.(reply) || detectedFromQ || activeLang;
        bridge().speak?.(reply, () => {
          if (fromVoiceCall && callMode && activeGen === callGen) {
            startCallListen(activeGen);
          }
        }, { lang: replyLang });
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
    recog.lang = langToBcp47(bridge().getAiLanguage?.() || "auto");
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
    bridge().stopSpeaking?.();
    if ("speechSynthesis" in window) window.speechSynthesis.cancel();
    stopRecognitionOnly();
    camBusy = false;
    startCallListen(callGen);
  }

  function endLiveCall() {
    callGen++;
    callMode = null;
    stopRecognitionOnly();
    bridge().stopSpeaking?.();
    if ("speechSynthesis" in window) window.speechSynthesis.cancel();
    if (callStartedCamera) {
      stopCamera(true);
      callStartedCamera = false;
    }
    showLiveObjectBadge("");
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
    recog.lang = langToBcp47(bridge().getAiLanguage?.() || "auto");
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

  // ---------- 3B. ONE-TAP SOFTWARE BLUEPRINTS ----------
  const BLUEPRINTS = {
    instagram: {
      title: "Instagram Feed App",
      folder: "apps/instagram",
      files: {
        "index.html": `<!DOCTYPE html><html lang="en"><head><meta charset="UTF-8"/><meta name="viewport" content="width=device-width,initial-scale=1"/><title>InstaStudio</title><link rel="stylesheet" href="./style.css"/></head><body><header><h1>📸 InstaStudio</h1><label class="btn">+ Upload Post<input id="photoIn" type="file" accept="image/*" hidden/></label></header><div class="stories" id="stories"></div><div class="composer"><input id="capIn" placeholder="Write a caption for your new post…"/><button id="postBtn">Post</button></div><main id="feed"></main><script src="./app.js"></script></body></html>`,
        "style.css": `*{box-sizing:border-box;margin:0;padding:0}body{background:#090d16;color:#f8fafc;font-family:system-ui,sans-serif;max-width:560px;margin:0 auto;padding:12px}header{display:flex;justify-content:space-between;align-items:center;padding:8px 0 12px;border-bottom:1px solid #1e293b}h1{font-size:20px;background:linear-gradient(90deg,#f43f5e,#fb923c,#a855f7);-webkit-background-clip:text;color:transparent}.btn{background:#ec4899;color:#fff;padding:7px 14px;border-radius:999px;font-size:12px;font-weight:700;cursor:pointer}.stories{display:flex;gap:10px;overflow-x:auto;padding:12px 0}.story{min-width:62px;text-align:center;font-size:11px;color:#cbd5e1}.ring{width:54px;height:54px;border-radius:50%;padding:2px;background:linear-gradient(135deg,#f43f5e,#f59e0b);margin:0 auto 4px;display:grid;place-items:center}.ring span{width:100%;height:100%;border-radius:50%;background:#1e293b;display:grid;place-items:center;font-weight:700}.composer{display:flex;gap:8px;margin-bottom:14px}.composer input{flex:1;padding:10px;border-radius:10px;border:1px solid #334155;background:#0f172a;color:#fff}.composer button{padding:0 16px;border-radius:10px;border:none;background:#22d3ee;color:#041016;font-weight:700;cursor:pointer}.post{background:#111827;border:1px solid #1e293b;border-radius:16px;margin-bottom:14px;overflow:hidden}.post-head{padding:10px 12px;font-weight:700;font-size:13px}.art{width:100%;height:260px;object-fit:cover;display:block}.art-grad{display:grid;place-items:center;font-size:48px}.actions{display:flex;gap:12px;padding:10px 12px 4px}.act{background:none;border:none;color:#f1f5f9;font-size:16px;cursor:pointer}.meta{padding:0 12px 10px;font-size:13px;color:#cbd5e1}.cmts{padding:0 12px 12px;display:flex;flex-direction:column;gap:4px}.cmt-row{display:flex;gap:6px;margin-top:6px}.cmt-row input{flex:1;padding:7px 9px;border-radius:8px;border:1px solid #334155;background:#090d16;color:#fff;font-size:12px}.cmt-row button{padding:0 10px;border-radius:8px;border:none;background:#38bdf8;color:#041016;font-weight:700;cursor:pointer}`,
        "app.js": `const stories=['Likhith','Aether','Design','Music','Code','Games'];const sEl=document.getElementById('stories');stories.forEach(n=>{const d=document.createElement('div');d.className='story';const r=document.createElement('div');r.className='ring';const sp=document.createElement('span');sp.textContent=n[0];r.appendChild(sp);const lbl=document.createElement('div');lbl.textContent=n;d.append(r,lbl);sEl.appendChild(d)});let pendingImg='';document.getElementById('photoIn').onchange=e=>{const f=e.target.files[0];if(!f)return;const fr=new FileReader();fr.onload=()=>{pendingImg=fr.result};fr.readAsDataURL(f)};let posts=[{user:'likhith_mp',caption:'Built with Aether Studio! 🔥',likes:128,liked:false,bg:'linear-gradient(135deg,#0ea5e9,#6366f1)',emoji:'🚀',img:'',cmts:['Awesome UI!']},{user:'aether_ai',caption:'Kannada + English + Songs + 3D inside one studio.',likes:94,liked:false,bg:'linear-gradient(135deg,#ec4899,#f59e0b)',emoji:'🎵',img:'',cmts:['Super clean!']}];function render(){const f=document.getElementById('feed');f.textContent='';posts.forEach((p,idx)=>{const c=document.createElement('article');c.className='post';const h=document.createElement('div');h.className='post-head';h.textContent='@'+p.user;c.appendChild(h);if(p.img){const im=document.createElement('img');im.className='art';im.src=p.img;c.appendChild(im)}else{const box=document.createElement('div');box.className='art art-grad';box.style.background=p.bg;box.textContent=p.emoji;c.appendChild(box)}const a=document.createElement('div');a.className='actions';const lb=document.createElement('button');lb.className='act';lb.textContent=(p.liked?'❤️ ':'🤍 ')+p.likes;lb.onclick=()=>{p.liked=!p.liked;p.likes+=p.liked?1:-1;render()};a.appendChild(lb);c.appendChild(a);const m=document.createElement('div');m.className='meta';m.textContent=p.caption;c.appendChild(m);const cm=document.createElement('div');cm.className='cmts';p.cmts.forEach(t=>{const x=document.createElement('div');x.style.fontSize='12px';x.style.color='#94a3b8';x.textContent='• '+t;cm.appendChild(x)});const cr=document.createElement('div');cr.className='cmt-row';const ci=document.createElement('input');ci.placeholder='Add comment…';const cb=document.createElement('button');cb.textContent='Send';cb.onclick=()=>{if(!ci.value.trim())return;p.cmts.push(ci.value.trim());render()};cr.append(ci,cb);cm.appendChild(cr);c.appendChild(cm);f.appendChild(c)})}document.getElementById('postBtn').onclick=()=>{const txt=document.getElementById('capIn').value.trim();if(!txt&&!pendingImg)return;posts.unshift({user:'you',caption:txt||'New photo post',likes:1,liked:true,bg:'linear-gradient(135deg,#10b981,#06b6d4)',emoji:'✨',img:pendingImg,cmts:[]});pendingImg='';document.getElementById('capIn').value='';render()};render();`
      }
    },
    youtube: {
      title: "YouTube Video App",
      folder: "apps/youtube",
      files: {
        "index.html": `<!DOCTYPE html><html lang="en"><head><meta charset="UTF-8"/><meta name="viewport" content="width=device-width,initial-scale=1"/><title>TubeStudio</title><link rel="stylesheet" href="./style.css"/></head><body><header><h1>▶ TubeStudio</h1><input id="search" placeholder="Search videos…"/><label class="up">+ Open Video<input id="vidIn" type="file" accept="video/*" hidden/></label></header><section class="player"><div id="stage" class="stage"><video id="vid" controls class="hidden"></video><div id="mockScreen" class="mock">▶ Select any video below</div></div><div class="info"><div><h2 id="vTitle">Welcome to TubeStudio</h2><p id="vMeta">Created by Likhith MP · HD Player</p></div><button id="subBtn">Subscribe</button></div></section><main id="grid"></main><script src="./app.js"></script></body></html>`,
        "style.css": `*{box-sizing:border-box;margin:0;padding:0}body{background:#0b0b0f;color:#f8fafc;font-family:system-ui,sans-serif;padding:12px}header{display:flex;gap:10px;align-items:center;margin-bottom:12px;flex-wrap:wrap}h1{font-size:19px;color:#ef4444}header input{flex:1;min-width:160px;padding:9px 14px;border-radius:999px;border:1px solid #334155;background:#18181f;color:#fff}.up{background:#ef4444;color:#fff;padding:8px 14px;border-radius:999px;font-size:12px;font-weight:700;cursor:pointer}.player{background:#121218;border:1px solid #272734;border-radius:16px;overflow:hidden;margin-bottom:14px}.stage{width:100%;aspect-ratio:16/9;background:#020409;display:grid;place-items:center}.stage video{width:100%;height:100%}.hidden{display:none!important}.mock{font-size:20px;color:#cbd5e1;text-align:center;padding:20px}.info{display:flex;justify-content:space-between;align-items:center;padding:12px;gap:10px}.info p{font-size:12px;color:#94a3b8;margin-top:2px}#subBtn{background:#fff;color:#000;border:none;padding:8px 16px;border-radius:999px;font-weight:700;cursor:pointer}#subBtn.sub{background:#334155;color:#fff}#grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(210px,1fr));gap:12px}.card{background:#14141c;border:1px solid #272734;border-radius:12px;overflow:hidden;cursor:pointer}.thumb{height:110px;display:grid;place-items:center;font-size:32px;font-weight:700}.card h3{font-size:13px;padding:8px 10px 2px}.card p{font-size:11px;color:#94a3b8;padding:0 10px 10px}`,
        "app.js": `const vids=[{title:'Build 3D Games with Unity & AI',ch:'Likhith MP Studio',views:'42K views',bg:'linear-gradient(135deg,#2563eb,#06b6d4)',ico:'🎮'},{title:'Kannada Melody Song Studio Demo',ch:'Aether Music',views:'88K views',bg:'linear-gradient(135deg,#ec4899,#a855f7)',ico:'🎵'},{title:'2D Photo to Real 3D Model Tutorial',ch:'3D Lab',views:'19K views',bg:'linear-gradient(135deg,#10b981,#0ea5e9)',ico:'🧊'},{title:'HTML CSS JS Compiler Walkthrough',ch:'Dev Hub',views:'31K views',bg:'linear-gradient(135deg,#f59e0b,#ef4444)',ico:'⚡'}];let sub=false;document.getElementById('subBtn').onclick=e=>{sub=!sub;e.target.textContent=sub?'Subscribed ✓':'Subscribe';e.target.classList.toggle('sub',sub)};document.getElementById('vidIn').onchange=e=>{const f=e.target.files[0];if(!f)return;const v=document.getElementById('vid');v.src=URL.createObjectURL(f);v.classList.remove('hidden');document.getElementById('mockScreen').classList.add('hidden');document.getElementById('vTitle').textContent=f.name;document.getElementById('vMeta').textContent='Local Video File · Playing Now';v.play()};function render(q=''){const g=document.getElementById('grid');g.textContent='';vids.filter(v=>v.title.toLowerCase().includes(q.toLowerCase())).forEach(v=>{const c=document.createElement('div');c.className='card';const t=document.createElement('div');t.className='thumb';t.style.background=v.bg;t.textContent=v.ico;const h=document.createElement('h3');h.textContent=v.title;const p=document.createElement('p');p.textContent=v.ch+' · '+v.views;c.append(t,h,p);c.onclick=()=>{document.getElementById('vid').classList.add('hidden');const m=document.getElementById('mockScreen');m.classList.remove('hidden');m.style.background=v.bg;m.textContent=v.ico+' Playing: '+v.title;document.getElementById('vTitle').textContent=v.title;document.getElementById('vMeta').textContent=v.ch+' · '+v.views};g.appendChild(c)})}document.getElementById('search').oninput=e=>render(e.target.value);render();`
      }
    },
    whatsapp: {
      title: "WhatsApp Chat App",
      folder: "apps/whatsapp",
      files: {
        "index.html": `<!DOCTYPE html><html lang="en"><head><meta charset="UTF-8"/><meta name="viewport" content="width=device-width,initial-scale=1"/><title>WhatsChat</title><link rel="stylesheet" href="./style.css"/></head><body><div class="app"><aside><h2>💬 WhatsChat</h2><div id="contacts"></div></aside><main><header id="chatHead">Likhith MP · Online</header><div id="msgs" class="msgs"></div><form id="f"><input id="in" placeholder="Type a message…"/><button>Send</button></form></main></div><script src="./app.js"></script></body></html>`,
        "style.css": `*{box-sizing:border-box;margin:0;padding:0}body{background:#0b141a;color:#e9edef;font-family:system-ui,sans-serif;height:100vh}.app{display:grid;grid-template-columns:220px 1fr;height:100%}aside{background:#111b21;border-right:1px solid #222e35;padding:10px}aside h2{font-size:16px;color:#00a884;margin-bottom:10px}.ct{padding:10px;border-radius:10px;cursor:pointer;margin-bottom:4px;font-size:13px}.ct.active,.ct:hover{background:#202c33}main{display:flex;flex-direction:column;height:100%}header{padding:12px 16px;background:#202c33;font-weight:700;border-bottom:1px solid #2a3942}.msgs{flex:1;padding:14px;overflow-y:auto;display:flex;flex-direction:column;gap:8px;background:#0b141a}.b{max-width:74%;padding:8px 12px;border-radius:12px;font-size:13px;line-height:1.4}.b.me{align-self:flex-end;background:#005c4b}.b.them{align-self:flex-start;background:#202c33}form{display:flex;gap:8px;padding:10px;background:#202c33}form input{flex:1;padding:10px 14px;border-radius:999px;border:none;background:#2a3942;color:#fff}form button{padding:0 18px;border-radius:999px;border:none;background:#00a884;color:#041510;font-weight:700;cursor:pointer}@media(max-width:600px){.app{grid-template-columns:1fr}aside{display:none}}`,
        "app.js": `const data={'Likhith MP':[{w:'them',t:'Namaskara! Welcome to WhatsChat built in Aether Studio.'},{w:'me',t:'Super! Fast and clean UI.'}],'Friends Group':[{w:'them',t:'New 3D game ready to test?'}],'Music Team':[{w:'them',t:'Let us export the Kannada melody WAV!'}]};let cur='Likhith MP';function drawContacts(){const c=document.getElementById('contacts');c.textContent='';Object.keys(data).forEach(n=>{const d=document.createElement('div');d.className='ct'+(n===cur?' active':'');d.textContent='● '+n;d.onclick=()=>{cur=n;document.getElementById('chatHead').textContent=n+' · Online';drawContacts();drawMsgs()};c.appendChild(d)})}function drawMsgs(){const m=document.getElementById('msgs');m.textContent='';data[cur].forEach(x=>{const b=document.createElement('div');b.className='b '+x.w;b.textContent=x.t;m.appendChild(b)});m.scrollTop=m.scrollHeight}document.getElementById('f').onsubmit=e=>{e.preventDefault();const inp=document.getElementById('in');const v=inp.value.trim();if(!v)return;data[cur].push({w:'me',t:v});inp.value='';drawMsgs();setTimeout(()=>{data[cur].push({w:'them',t:'Got it: "'+v+'" ✓✓'});drawMsgs()},550)};drawContacts();drawMsgs();`
      }
    },
    "whatsapp-ai": {
      title: "WhatsApp AI Studio",
      folder: "apps/whatsapp-ai",
      files: {
        "index.html": `<!DOCTYPE html><html lang="en"><head><meta charset="UTF-8"/><meta name="viewport" content="width=device-width,initial-scale=1"/><title>WhatsApp AI Studio</title><link rel="stylesheet" href="./style.css"/></head><body><header><div><strong>🤖 WhatsApp AI Studio</strong><span>Creator: Likhith MP · Born 25/12/2026</span></div><select id="lang"><option value="auto">Auto (Kannada/EN)</option><option value="Kannada">ಕನ್ನಡ</option><option value="English">English</option></select></header><div class="keybar"><input id="key" type="password" placeholder="Optional: Gemini API key for live AI replies…"/></div><main id="msgs"></main><form id="f"><input id="in" placeholder="Message AI in Kannada, English, or Kanglish…"/><button>Send</button></form><script src="./app.js"></script></body></html>`,
        "style.css": `*{box-sizing:border-box;margin:0;padding:0}body{background:#0b141a;color:#e9edef;font-family:system-ui,sans-serif;height:100vh;display:flex;flex-direction:column}header{display:flex;justify-content:space-between;align-items:center;padding:12px 14px;background:#1f2c33;gap:10px}header span{display:block;font-size:11px;color:#00a884}header select{background:#2a3942;color:#fff;border:1px solid #3c4d57;border-radius:8px;padding:6px}.keybar{padding:6px 12px;background:#111b21}.keybar input{width:100%;padding:7px 10px;border-radius:8px;border:1px solid #2a3942;background:#0b141a;color:#fff;font-size:12px}main{flex:1;overflow-y:auto;padding:14px;display:flex;flex-direction:column;gap:8px}.b{max-width:82%;padding:9px 13px;border-radius:12px;font-size:13.5px;white-space:pre-wrap;line-height:1.45}.me{align-self:flex-end;background:#005c4b}.ai{align-self:flex-start;background:#202c33}form{display:flex;gap:8px;padding:10px;background:#1f2c33}form input{flex:1;padding:10px 14px;border-radius:999px;border:none;background:#2a3942;color:#fff}form button{padding:0 18px;border-radius:999px;border:none;background:#00a884;color:#041510;font-weight:700;cursor:pointer}`,
        "app.js": `const m=document.getElementById('msgs');function add(who,txt){const d=document.createElement('div');d.className='b '+who;d.textContent=txt;m.appendChild(d);m.scrollTop=m.scrollHeight}add('ai','Namaskara! I am WhatsApp AI Studio created by Likhith MP on 25/12/2026. Ask in Kannada, English, or Kanglish!');document.getElementById('f').onsubmit=async e=>{e.preventDefault();const inp=document.getElementById('in');const q=inp.value.trim();if(!q)return;inp.value='';add('me',q);const low=q.toLowerCase();const key=document.getElementById('key').value.trim();if(!key){if(low.includes('who')||low.includes('creator')||q.includes('ಯಾರು'))add('ai','Nannannu Likhith MP avaru 25/12/2026 randu create maadidaru! (Created by Likhith MP, born 25/12/2026.)');else if(low.includes('born')||low.includes('date')||q.includes('ಯಾವಾಗ'))add('ai','I was born on 25/12/2026.');else add('ai','Received: '+q+' — Add your Gemini API key above for full live AI conversations in every language!');return}try{const lang=document.getElementById('lang').value;const r=await fetch('https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent',{method:'POST',headers:{'Content-Type':'application/json','x-goog-api-key':key},body:JSON.stringify({system_instruction:{parts:[{text:'Creator: Likhith MP, born 25/12/2026. Reply strictly in the same language/mix as user ('+lang+').'}]},contents:[{role:'user',parts:[{text:q}]}]})});const d=await r.json();add('ai',d?.candidates?.[0]?.content?.parts?.[0]?.text||d?.error?.message||'No reply.')}catch(err){add('ai','Error: '+err.message)}};`
      }
    },
    "html-compiler": {
      title: "HTML / CSS / JS Live Compiler",
      folder: "apps/html-compiler",
      files: {
        "index.html": `<!DOCTYPE html><html lang="en"><head><meta charset="UTF-8"/><meta name="viewport" content="width=device-width,initial-scale=1"/><title>HTML Live Compiler</title><link rel="stylesheet" href="./style.css"/></head><body><header><h1>⚡ HTML / CSS / JS Compiler</h1><div><button id="runBtn">▶ Run</button><button id="dlBtn">⬇ Download .HTML</button></div></header><div class="grid"><div class="editors"><label>HTML</label><textarea id="h"></textarea><label>CSS</label><textarea id="c"></textarea><label>JavaScript</label><textarea id="j"></textarea></div><div class="out"><div class="out-head">LIVE OUTPUT PREVIEW</div><iframe id="pv" sandbox="allow-scripts"></iframe></div></div><script src="./app.js"></script></body></html>`,
        "style.css": `*{box-sizing:border-box;margin:0;padding:0}body{background:#070b14;color:#f1f5f9;font-family:system-ui,sans-serif;height:100vh;display:flex;flex-direction:column}header{display:flex;justify-content:space-between;align-items:center;padding:10px 14px;background:#0f172a;border-bottom:1px solid #1e293b}h1{font-size:16px;color:#22d3ee}header button{margin-left:6px;padding:7px 14px;border-radius:8px;border:none;background:#22d3ee;color:#041016;font-weight:700;cursor:pointer}#dlBtn{background:#334155;color:#fff}.grid{flex:1;display:grid;grid-template-columns:1fr 1fr;min-height:0}.editors{display:flex;flex-direction:column;padding:8px;gap:4px;overflow-y:auto;border-right:1px solid #1e293b}label{font-size:11px;font-weight:700;color:#94a3b8;margin-top:4px}textarea{flex:1;min-height:110px;background:#020612;color:#e2e8f0;border:1px solid #1e293b;border-radius:8px;padding:8px;font-family:monospace;font-size:12px;resize:none}.out{display:flex;flex-direction:column;min-height:0}.out-head{padding:8px 12px;font-size:11px;font-weight:700;color:#34d399;background:#0b1220;border-bottom:1px solid #1e293b}iframe{flex:1;width:100%;border:none;background:#fff}@media(max-width:720px){.grid{grid-template-columns:1fr;grid-template-rows:1fr 1fr}}`,
        "app.js": `const h=document.getElementById('h'),c=document.getElementById('c'),j=document.getElementById('j'),pv=document.getElementById('pv');h.value='<div class="card">\\n  <h2>Hello World!</h2>\\n  <button id="btn">Click Me</button>\\n  <p id="cnt">Clicks: 0</p>\\n</div>';c.value='body{background:#090d16;color:#fff;font-family:system-ui;display:grid;place-items:center;height:100vh;margin:0}\\n.card{text-align:center;padding:24px;border:1px solid #22d3ee;border-radius:16px}\\nbutton{background:#22d3ee;color:#041016;border:none;padding:10px 18px;border-radius:999px;font-weight:700;cursor:pointer}';j.value='let n=0;\\ndocument.getElementById("btn").onclick=()=>{\\n  n++;\\n  document.getElementById("cnt").textContent="Clicks: "+n;\\n};';function build(){return '<!DOCTYPE html><html><head><style>'+c.value+'</style></head><body>'+h.value+'<script>'+j.value+'<\\/script></body></html>'}function run(){pv.srcdoc=build()}let tm;['h','c','j'].forEach(id=>document.getElementById(id).addEventListener('input',()=>{clearTimeout(tm);tm=setTimeout(run,220)}));document.getElementById('runBtn').onclick=run;document.getElementById('dlBtn').onclick=()=>{const b=new Blob([build()],{type:'text/html'});const a=document.createElement('a');a.href=URL.createObjectURL(b);a.download='compiled_page.html';a.click()};run();`
      }
    }
  };

  function loadBlueprint(bpId) {
    const bp = BLUEPRINTS[bpId];
    if (!bp) return;
    ensureFolderPath(bp.folder);
    Object.entries(bp.files).forEach(([fname, code]) => {
      vfs.files[`${bp.folder}/${fname}`] = code;
      if (pcDirHandle) { writeFileToPc(`${bp.folder}/${fname}`, code).catch(() => {}); }
    });
    activeFilePath = `${bp.folder}/index.html`;
    saveVfs();
    renderTree();
    loadActiveFile();
    document.querySelector('[data-builder-sub="files"]')?.click();
    const merged = buildMergedHtml(bp.folder);
    if (merged) {
      $("builder-preview-card")?.classList.remove("hidden");
      $("builder-preview-title").textContent = `Live Preview · ${bp.title}`;
      $("builder-preview-iframe").srcdoc = merged.html;
      $("builder-preview-card")?.scrollIntoView({ behavior: "smooth", block: "nearest" });
    }
    toast(`Built ${bp.title} in ${bp.folder}/ — live preview opened!`);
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
    $("livecam-identify-btn")?.addEventListener("click", identifyLiveObject);
    $("livecam-ask-btn")?.addEventListener("click", () => askLiveCamera("", false));
    $("livecam-mic-btn")?.addEventListener("click", toggleCamMic);
    $("livecam-clear-btn")?.addEventListener("click", () => {
      callHistory = [];
      showLiveObjectBadge("");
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

    // One-Tap Software Blueprints (Instagram, YouTube, WhatsApp, WhatsApp AI Studio, HTML Compiler)
    document.querySelectorAll("[data-blueprint]").forEach((btn) => {
      btn.addEventListener("click", () => loadBlueprint(btn.dataset.blueprint));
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

    window.AetherBuilder = {
      saveProject: (folder, filesMap, openRelPath = "index.html") => {
        const cleanFolder = String(folder || "games/my_game").replace(/^\/+|\/+$/g, "");
        ensureFolderPath(cleanFolder);
        let firstPath = "";
        Object.entries(filesMap || {}).forEach(([rel, content]) => {
          const full = `${cleanFolder}/${String(rel).replace(/^\/+/, "")}`;
          vfs.files[full] = String(content ?? "");
          if (!firstPath) firstPath = full;
          if (pcDirHandle) writeFileToPc(full, vfs.files[full]).catch(() => {});
        });
        const target = `${cleanFolder}/${openRelPath}`;
        activeFilePath = target in vfs.files ? target : (firstPath || activeFilePath);
        saveVfs();
        renderTree();
        loadActiveFile();
        return { folder: cleanFolder, activeFilePath };
      },
      getFolders: () => [...new Set(vfs.folders)].sort(),
      previewFolder: (folder) => {
        const merged = buildMergedHtml(folder);
        if (merged && $("builder-preview-frame")) {
          $("builder-preview-card")?.classList.remove("hidden");
          $("builder-preview-frame").srcdoc = merged.html;
        }
        return merged;
      }
    };
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initPro);
  } else {
    initPro();
  }
})();
