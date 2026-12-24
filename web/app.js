(() => {
  "use strict";

  const STORAGE_KEY = "aether_studio_web_state_v1";
  const THEMES = [
    { id: "obsidian-cyan", name: "Obsidian Cyan", sub: "Deep midnight with electric cyan accents", bg: "#070B14", accent: "#22D3EE" },
    { id: "carbon-amber", name: "Carbon Amber", sub: "Warm studio carbon with luminous gold", bg: "#0C0A08", accent: "#F59E0B" },
    { id: "graphite-emerald", name: "Graphite Emerald", sub: "Precision dark emerald & crisp sky tones", bg: "#060E0B", accent: "#10B981" },
    { id: "nebula-violet", name: "Nebula Violet", sub: "Deep cosmos with soft ultraviolet glow", bg: "#0A0712", accent: "#A78BFA" },
    { id: "titanium-slate", name: "Titanium Slate", sub: "Monochrome graphite with steel blue accents", bg: "#090B0E", accent: "#60A5FA" }
  ];

  const TAB_META = {
    chat: ["Studio Chat", () => `${cap(state.modelMode)} · ${state.persona}`],
    imagine: ["Image & Video Studio", () => state.isGuest ? "Locked in Guest Mode" : `${state.imageModel} · ${state.videoModel}`],
    voice: ["Voice Studio", () => "3D blue bust avatar · Web Speech TTS · Mic check"],
    analyze: ["Folder & File Analysis", () => "Pick files or a folder to analyze with Gemini AI"],
    vault: ["Local Vault", () => state.isGuest ? "Saving disabled in Guest Mode" : `${state.entries.length} saved · ${state.folders.length} folder(s)`],
    insights: ["Live Insights", () => "Live chart with embedded images · Customer Q&A"]
  };

  const VOICE_PROFILES = {
    girl: { id: "girl", label: "Girl", rate: 1.0, pitch: 1.24, preferFemale: true, sample: "Hi! I am the Girl voice. Watch my mouth move as I talk with you." },
    boy: { id: "boy", label: "Boy", rate: 0.98, pitch: 0.88, preferFemale: false, sample: "Hey there! I am the Boy voice. Ready to chat and help with your work." },
    child: { id: "child", label: "Child", rate: 1.12, pitch: 1.62, preferFemale: true, sample: "Hello friend! I am the Child voice, excited to play and create together!" },
    elder: { id: "elder", label: "Elder", rate: 0.80, pitch: 0.62, preferFemale: false, sample: "Greetings. I am the Elder voice — calm, steady, and wise." }
  };

  let state = {
    profileName: "",
    isGuest: false,
    entered: false,
    activeTab: "chat",
    theme: "obsidian-cyan",
    modelMode: "balanced",
    persona: "General Assistant",
    apiKey: "",
    textModel: "gemini-3.5-flash-lite",
    imageModel: "gemini-nano-banana-2.1",
    videoModel: "veo-3.1-generate-preview",
    voiceProfile: "girl",
    voiceRate: 1.0,
    voicePitch: 1.24,
    avatarLipSync: true,
    folders: [{ id: "fld_default", name: "General", color: "#22D3EE" }],
    entries: [],
    messages: [],
    selectedFolderId: null,
    selectedType: "ALL",
    selectedChartIdx: 0
  };

  // Volatile runtime state (never persisted in Guest mode)
  let deferredInstallPrompt = null;
  let isSpeaking = false;
  let speechWordPulse = 0;
  let isListening = false;
  let isThinking = false;
  let micActive = false;
  let micLevel = 0;
  let micStream = null;
  let audioCtx = null;
  let micRaf = null;
  let recognition = null;
  let readerSentences = [];
  let readerIdx = 0;
  let readerActive = false;
  let avatarYaw = -0.28;
  let avatarPitch = 0.06;
  let toastTimer = null;
  let videoCancelled = false;
  let selectedFiles = [];
  let lastAnalysisText = "";
  const imageCache = new Map();

  const $ = (id) => document.getElementById(id);
  const cap = (s) => (s ? s[0].toUpperCase() + s.slice(1) : "");

  function loadPersisted() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return;
      const saved = JSON.parse(raw);
      if (saved && typeof saved === "object") {
        state = {
          ...state,
          ...saved,
          textModel: (!saved.textModel || saved.textModel.replace(/^models\//, "") === "gemini-2.5-flash")
            ? "gemini-3.5-flash-lite"
            : saved.textModel.replace(/^models\//, ""),
          imageModel: (!saved.imageModel || /^imagen-/i.test(saved.imageModel.replace(/^models\//, "")))
            ? "gemini-nano-banana-2.1"
            : saved.imageModel.replace(/^models\//, ""),
          isGuest: false,
          entered: false
        };
      }
    } catch {
      // Ignore corrupt storage
    }
  }

  function persist() {
    if (state.isGuest) return;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({
        profileName: state.profileName,
        theme: state.theme,
        modelMode: state.modelMode,
        persona: state.persona,
        apiKey: state.apiKey,
        textModel: state.textModel,
        imageModel: state.imageModel,
        videoModel: state.videoModel,
        voiceProfile: state.voiceProfile,
        voiceRate: state.voiceRate,
        voicePitch: state.voicePitch,
        avatarLipSync: state.avatarLipSync,
        folders: state.folders,
        entries: state.entries,
        messages: state.messages
      }));
    } catch {
      showToast("Storage full — export or delete older images.");
    }
  }

  function showToast(msg) {
    const el = $("toast");
    el.textContent = msg;
    el.classList.remove("hidden");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.add("hidden"), 3200);
  }

  function applyTheme(themeId) {
    const t = THEMES.find((x) => x.id === themeId) || THEMES[0];
    state.theme = t.id;
    document.documentElement.setAttribute("data-theme", t.id);
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute("content", t.accent);
    renderThemeList();
    if (!state.isGuest) persist();
  }

  function updateNetworkPill() {
    const pill = $("network-pill");
    const online = navigator.onLine;
    pill.textContent = online ? "LIVE" : "OFFLINE";
    pill.classList.toggle("offline", !online);
  }

  function switchTab(tab) {
    state.activeTab = tab;
    document.querySelectorAll(".tab-view").forEach((v) => v.classList.toggle("active", v.id === `tab-${tab}`));
    document.querySelectorAll(".nav-item").forEach((b) => b.classList.toggle("active", b.dataset.tab === tab));
    const [title, subFn] = TAB_META[tab] || TAB_META.chat;
    $("page-title").textContent = title;
    $("page-subtitle").textContent = subFn();
    if (tab === "insights") renderInsights();
    if (tab === "vault") renderVault();
    if (tab === "imagine") renderGallery();
  }

  function syncGuestLocks() {
    $("guest-banner").classList.toggle("hidden", !state.isGuest);
    $("imagine-lock").classList.toggle("hidden", !state.isGuest);
    $("imagine-content").classList.toggle("hidden", state.isGuest);
    $("vault-lock").classList.toggle("hidden", !state.isGuest);
    $("vault-content").classList.toggle("hidden", state.isGuest);
    $("download-guest-box").classList.toggle("hidden", !state.isGuest);
    $("download-auth-box").classList.toggle("hidden", state.isGuest);
    $("voice-speak-btn").textContent = state.isGuest ? "Speak (No Save)" : "Speak & Log";
  }

  function enterWorkspace(guest) {
    state.isGuest = guest;
    state.entered = true;
    if (guest) {
      state.entries = [];
      state.messages = [];
      state.folders = [];
    } else {
      const name = $("auth-name-input").value.trim();
      if (name) state.profileName = name;
      loadPersisted();
      state.entered = true;
      state.isGuest = false;
      if (!state.folders.length) state.folders = [{ id: "fld_default", name: "General", color: "#22D3EE" }];
      if (name) state.profileName = name;
      persist();
    }
    $("auth-gate").classList.add("hidden");
    $("app-shell").classList.remove("hidden");
    applyTheme(state.theme);
    syncGuestLocks();
    renderChat();
    renderVault();
    renderGallery();
    renderInsights();
    renderMiniCompanion();
    switchTab(state.activeTab || "chat");
    showToast(guest ? "Guest Mode active — nothing will be saved." : `Workspace ready${state.profileName ? ` (${state.profileName})` : ""}.`);
  }

  function returnToGate() {
    stopAllAudio();
    if (state.isGuest) {
      state.entries = [];
      state.messages = [];
    }
    state.entered = false;
    $("app-shell").classList.add("hidden");
    $("auth-gate").classList.remove("hidden");
  }

  // ---------- Gemini REST API (User-provided key only, zero mock AI) ----------
  async function callGeminiText(prompt, historyTurns = []) {
    if (!navigator.onLine) {
      throw new Error("You are offline. Voice Demo Check, 3D avatar, and Live Text Reader still work.");
    }
    if (!state.apiKey.trim()) {
      throw new Error("No Gemini API key set. Open Themes & Settings to enter your own key.");
    }
    const model = encodeURIComponent((state.textModel || "gemini-3.5-flash-lite").trim().replace(/^models\//, ""));
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`;
    const contents = [
      ...historyTurns.map((m) => ({
        role: m.role === "user" ? "user" : "model",
        parts: [{ text: m.text }]
      })),
      { role: "user", parts: [{ text: prompt }] }
    ];
    const sysPrefix = `Persona: ${state.persona}. Mode: ${state.modelMode}.`;
    const body = {
      systemInstruction: { parts: [{ text: sysPrefix }] },
      contents
    };
    const res = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": state.apiKey.trim()
      },
      body: JSON.stringify(body)
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data?.error?.message || `Gemini API error (${res.status})`);
    }
    const text = (data?.candidates?.[0]?.content?.parts || []).map((p) => p.text || "").join("").trim();
    if (!text) throw new Error("Empty response from Gemini API.");
    return text;
  }

  async function callGeminiImage(prompt, ratio, size) {
    if (state.isGuest) throw new Error("Sign in required to create images.");
    if (!navigator.onLine) throw new Error("Offline — reconnect to generate images.");
    if (!state.apiKey.trim()) throw new Error("Enter your Gemini API key in Themes & Settings to generate images.");
    const rawModel = (state.imageModel || "gemini-nano-banana-2.1").trim().replace(/^models\//, "");
    const model = encodeURIComponent(rawModel);
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`;
    const imageConfig = { aspectRatio: ratio };
    if (size && !rawModel.includes("flash-lite-image")) {
      imageConfig.imageSize = size;
    }
    const res = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": state.apiKey.trim()
      },
      body: JSON.stringify({
        contents: [{ role: "user", parts: [{ text: prompt }] }],
        generationConfig: {
          responseModalities: ["IMAGE", "TEXT"],
          imageConfig
        }
      })
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data?.error?.message || `Image API error (${res.status})`);
    const parts = data?.candidates?.[0]?.content?.parts || [];
    const imgPart = parts.find((p) => p.inlineData?.data || p.inline_data?.data);
    const inline = imgPart?.inlineData || imgPart?.inline_data;
    if (!inline?.data) {
      const textMsg = parts.map((p) => p.text || "").join(" ").trim();
      throw new Error(textMsg || "No image data returned by the selected image model.");
    }
    const mime = inline.mimeType || inline.mime_type || "image/png";
    return `data:${mime};base64,${inline.data}`;
  }

  // ---------- Video Studio (Veo predictLongRunning) ----------
  async function handleGenerateVideo() {
    if (state.isGuest) { showToast("Sign in required to create videos."); return; }
    if (!navigator.onLine) { showToast("Offline — reconnect to generate videos."); return; }
    if (!state.apiKey.trim()) { showToast("Enter your Gemini API key in Themes & Settings."); return; }
    const prompt = $("video-prompt").value.trim();
    if (!prompt) { showToast("Describe your video scene first."); return; }

    const ratio = $("video-ratio").value;
    const resolution = $("video-resolution").value;
    const rawModel = (state.videoModel || "veo-3.1-generate-preview").trim().replace(/^models\//, "");
    const apiKey = state.apiKey.trim();
    const baseUrl = "https://generativelanguage.googleapis.com/v1beta";

    const btn = $("video-generate-btn");
    const cancelBtn = $("video-cancel-btn");
    const stage = $("video-output");
    videoCancelled = false;
    btn.disabled = true;
    btn.textContent = "Starting Veo…";
    cancelBtn.classList.remove("hidden");
    stage.textContent = "";
    const statusP = document.createElement("p");
    statusP.className = "muted-center";
    statusP.textContent = `Sending request to ${rawModel} (${ratio}, ${resolution})…`;
    stage.appendChild(statusP);

    const start = performance.now();
    try {
      const startRes = await fetch(`${baseUrl}/models/${encodeURIComponent(rawModel)}:predictLongRunning`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-goog-api-key": apiKey
        },
        body: JSON.stringify({
          instances: [{ prompt }],
          parameters: { sampleCount: 1, aspectRatio: ratio, resolution }
        })
      });
      const startData = await startRes.json().catch(() => ({}));
      if (!startRes.ok) throw new Error(startData?.error?.message || `Video API error (${startRes.status})`);
      const opName = startData?.name;
      if (!opName) throw new Error("No operation name returned by Veo video model.");

      btn.textContent = "Rendering…";
      let videoUri = null;
      while (!videoCancelled) {
        await new Promise((r) => setTimeout(r, 8000));
        if (videoCancelled) break;
        const elapsed = Math.round((performance.now() - start) / 1000);
        statusP.textContent = `Rendering video with ${rawModel}… (${elapsed}s elapsed)`;
        const pollRes = await fetch(`${baseUrl}/${opName}`, {
          headers: { "x-goog-api-key": apiKey }
        });
        const pollData = await pollRes.json().catch(() => ({}));
        if (!pollRes.ok) throw new Error(pollData?.error?.message || `Polling error (${pollRes.status})`);
        if (pollData?.done) {
          if (pollData?.error) throw new Error(pollData.error.message || "Video generation failed.");
          videoUri =
            pollData?.response?.generateVideoResponse?.generatedSamples?.[0]?.video?.uri ||
            pollData?.response?.generatedSamples?.[0]?.video?.uri ||
            pollData?.response?.videos?.[0]?.uri;
          if (!videoUri) throw new Error("Video completed without a download URI.");
          break;
        }
      }

      if (videoCancelled) {
        statusP.textContent = "Video generation cancelled.";
        return;
      }

      statusP.textContent = "Downloading generated MP4…";
      const fileRes = await fetch(videoUri, { headers: { "x-goog-api-key": apiKey } });
      if (!fileRes.ok) throw new Error(`Failed to fetch generated video (${fileRes.status}).`);
      const blob = await fileRes.blob();
      const objUrl = URL.createObjectURL(blob);

      stage.textContent = "";
      const vid = document.createElement("video");
      vid.src = objUrl;
      vid.controls = true;
      vid.playsInline = true;
      const capEl = document.createElement("p");
      capEl.className = "helper-text";
      capEl.textContent = prompt;
      const dlBtn = document.createElement("button");
      dlBtn.type = "button";
      dlBtn.className = "btn btn-primary btn-sm";
      dlBtn.textContent = "Download MP4 Directly";
      dlBtn.onclick = () => {
        const a = document.createElement("a");
        a.href = objUrl;
        a.download = `${slug(prompt)}.mp4`;
        document.body.appendChild(a);
        a.click();
        a.remove();
        showToast("MP4 downloaded to your device!");
      };
      stage.append(vid, capEl, dlBtn);

      state.entries.unshift({
        id: uid("vid"),
        type: "VIDEO",
        title: prompt.slice(0, 56),
        prompt,
        output: `Generated ${ratio} ${resolution} MP4 video.`,
        model: rawModel,
        folderId: state.folders[0]?.id || null,
        tags: [ratio, resolution, "video"],
        category: "Videos",
        latencyMs: Math.round(performance.now() - start),
        imageData: null,
        ts: Date.now()
      });
      persist();
      renderInsights();
      renderMiniCompanion();
      showToast("Video ready! Click Download MP4 to save to your device.");
    } catch (err) {
      stage.textContent = "";
      const errP = document.createElement("p");
      errP.className = "helper-text";
      errP.textContent = `Video error: ${err.message}`;
      stage.appendChild(errP);
      showToast(err.message);
    } finally {
      btn.disabled = false;
      btn.textContent = "Create Video with Veo";
      cancelBtn.classList.add("hidden");
    }
  }

  // ---------- Folder & File Analysis ----------
  const SKIP_DIRS = /(^|\/)(node_modules|\.git|\.gradle|build|dist|__pycache__)\//i;
  const TEXT_EXT = /\.(txt|md|json|csv|xml|html?|css|js|mjs|cjs|ts|tsx|jsx|kt|kts|java|py|rb|go|rs|c|cpp|h|sh|bat|yaml|yml|toml|ini|sql|log|svg|gradle|properties)$/i;
  const IMG_EXT = /\.(png|jpe?g|webp|gif)$/i;

  function formatBytes(n) {
    if (n < 1024) return `${n} B`;
    if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
    return `${(n / (1024 * 1024)).toFixed(2)} MB`;
  }

  function handlePickedFiles(fileList) {
    const incoming = Array.from(fileList || []).filter((f) => {
      const rel = f.webkitRelativePath || f.name;
      return !SKIP_DIRS.test(rel);
    });
    if (!incoming.length) {
      showToast("No readable files found (cache/build folders skipped).");
      return;
    }
    selectedFiles = [...selectedFiles, ...incoming];
    renderSelectedFiles();
    showToast(`Loaded ${incoming.length} file(s) for AI analysis.`);
  }

  function renderSelectedFiles() {
    const sum = $("analyze-summary");
    const list = $("analyze-file-list");
    sum.textContent = "";
    list.textContent = "";
    if (!selectedFiles.length) {
      sum.classList.add("hidden");
      list.classList.add("hidden");
      return;
    }
    sum.classList.remove("hidden");
    list.classList.remove("hidden");

    const totalSize = selectedFiles.reduce((acc, f) => acc + (f.size || 0), 0);
    const extCounts = {};
    selectedFiles.forEach((f) => {
      const m = f.name.match(/\.([a-z0-9]+)$/i);
      const ext = m ? `.${m[1].toLowerCase()}` : "other";
      extCounts[ext] = (extCounts[ext] || 0) + 1;
    });

    const addPill = (txt) => {
      const p = document.createElement("span");
      p.className = "pill-chip";
      p.textContent = txt;
      sum.appendChild(p);
    };
    addPill(`${selectedFiles.length} file(s)`);
    addPill(formatBytes(totalSize));
    Object.entries(extCounts)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5)
      .forEach(([ext, count]) => addPill(`${ext}: ${count}`));

    selectedFiles.slice(0, 120).forEach((f) => {
      const row = document.createElement("div");
      row.className = "file-row";
      const name = document.createElement("span");
      name.textContent = f.webkitRelativePath || f.name;
      const sz = document.createElement("span");
      sz.className = "helper-text";
      sz.textContent = formatBytes(f.size || 0);
      row.append(name, sz);
      list.appendChild(row);
    });
  }

  function fileToBase64(file) {
    return new Promise((resolve, reject) => {
      const fr = new FileReader();
      fr.onload = () => {
        const s = String(fr.result || "");
        const idx = s.indexOf(",");
        resolve(idx >= 0 ? s.slice(idx + 1) : s);
      };
      fr.onerror = reject;
      fr.readAsDataURL(file);
    });
  }

  async function handleAnalyzeFiles() {
    if (!selectedFiles.length) { showToast("Pick one or more files or a folder first."); return; }
    if (!navigator.onLine) { showToast("Offline — reconnect to run Gemini AI analysis."); return; }
    if (!state.apiKey.trim()) { showToast("Enter your Gemini API key in Themes & Settings."); return; }

    const question = $("analyze-question-input").value.trim() ||
      "Summarize these files and folder structure, key insights, and any issues or recommendations.";
    const btn = $("analyze-run-btn");
    const card = $("analyze-result-card");
    const body = $("analyze-result-body");
    btn.disabled = true;
    btn.textContent = "Analyzing files…";
    isThinking = true;

    const start = performance.now();
    try {
      const inventory = selectedFiles
        .map((f) => `- ${f.webkitRelativePath || f.name} (${formatBytes(f.size || 0)})`)
        .join("\n");

      const parts = [];
      let textBudget = 90000;
      const snippets = [];
      let imgCount = 0;

      for (const f of selectedFiles) {
        const rel = f.webkitRelativePath || f.name;
        if (IMG_EXT.test(f.name) && f.size <= 3 * 1024 * 1024 && imgCount < 3) {
          try {
            const b64 = await fileToBase64(f);
            parts.push({ inlineData: { mimeType: f.type || "image/png", data: b64 } });
            imgCount++;
          } catch {}
        } else if ((TEXT_EXT.test(f.name) || (f.type && f.type.startsWith("text/"))) && textBudget > 0 && f.size <= 512 * 1024) {
          try {
            const raw = await f.text();
            const chunk = raw.slice(0, Math.min(12000, textBudget));
            textBudget -= chunk.length;
            snippets.push(`\n=== FILE: ${rel} ===\n${chunk}`);
          } catch {}
        }
      }

      const fullPrompt =
        `User Request: ${question}\n\nFolder / File Inventory (${selectedFiles.length} files):\n${inventory}\n\nReadable File Contents:${snippets.join("\n") || "\n(No plain-text contents extracted — analyze based on inventory & attached images.)"}`;
      parts.unshift({ text: fullPrompt });

      const model = encodeURIComponent((state.textModel || "gemini-3.5-flash-lite").trim().replace(/^models\//, ""));
      const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-goog-api-key": state.apiKey.trim()
        },
        body: JSON.stringify({
          contents: [{ role: "user", parts }]
        })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.error?.message || `Analysis API error (${res.status})`);
      const reply = (data?.candidates?.[0]?.content?.parts || []).map((p) => p.text || "").join("").trim();
      if (!reply) throw new Error("Empty analysis returned by Gemini.");

      lastAnalysisText = reply;
      body.textContent = reply;
      card.classList.remove("hidden");

      if (!state.isGuest) {
        state.entries.unshift({
          id: uid("ana"),
          type: "TEXT",
          title: `Analysis: ${selectedFiles[0].name}${selectedFiles.length > 1 ? ` (+${selectedFiles.length - 1})` : ""}`.slice(0, 56),
          prompt: question,
          output: reply,
          model: state.textModel,
          folderId: state.folders[0]?.id || null,
          tags: ["analysis", "files"],
          category: "Analysis",
          latencyMs: Math.round(performance.now() - start),
          imageData: null,
          ts: Date.now()
        });
        persist();
        renderInsights();
        renderMiniCompanion();
      }
      showToast("Analysis complete!");
    } catch (err) {
      showToast(err.message);
      body.textContent = `Error: ${err.message}`;
      card.classList.remove("hidden");
    } finally {
      btn.disabled = false;
      btn.textContent = "Analyze with Gemini AI";
      isThinking = false;
    }
  }

  // ---------- Chat ----------
  function renderChat() {
    const box = $("chat-messages");
    box.textContent = "";
    if (!state.messages.length) {
      const welcome = document.createElement("div");
      welcome.className = "card";
      const h = document.createElement("h3");
      h.textContent = "Start a conversation";
      const p = document.createElement("p");
      p.className = "helper-text";
      p.textContent = state.apiKey
        ? (state.isGuest ? "Guest session — replies stay in memory and are never saved." : "Live Gemini API connected via your key in Settings.")
        : "To enable live AI replies, open Themes & Settings and add your Gemini API key. Voice Check, 3D avatar, and Live Text Reader work right now without a key.";
      welcome.append(h, p);
      box.appendChild(welcome);
      return;
    }
    state.messages.forEach((msg) => {
      const b = document.createElement("div");
      b.className = `bubble ${msg.role}`;
      const textNode = document.createElement("div");
      textNode.textContent = msg.text;
      b.appendChild(textNode);
      if (msg.role === "model") {
        const meta = document.createElement("div");
        meta.className = "bubble-meta";
        if (msg.model) {
          const span = document.createElement("span");
          span.textContent = `${msg.model}${msg.latencyMs ? ` · ${msg.latencyMs}ms` : ""}`;
          meta.appendChild(span);
        }
        const readBtn = document.createElement("button");
        readBtn.type = "button";
        readBtn.textContent = "Read Aloud";
        readBtn.onclick = () => openReader("AI Response Reader", msg.text);
        const copyBtn = document.createElement("button");
        copyBtn.type = "button";
        copyBtn.textContent = "Copy";
        copyBtn.onclick = () => copyText(msg.text);
        meta.append(readBtn, copyBtn);
        b.appendChild(meta);
      }
      box.appendChild(b);
    });
    box.scrollTop = box.scrollHeight;
  }

  async function handleChatSend(e) {
    e.preventDefault();
    const input = $("chat-input");
    const prompt = input.value.trim();
    if (!prompt || isThinking) return;
    input.value = "";

    const start = performance.now();
    const history = [...state.messages];
    state.messages.push({ id: uid("msg"), role: "user", text: prompt, ts: Date.now() });
    renderChat();

    isThinking = true;
    try {
      const reply = await callGeminiText(prompt, history);
      const latencyMs = Math.round(performance.now() - start);
      state.messages.push({ id: uid("msg"), role: "model", text: reply, model: state.textModel, latencyMs, ts: Date.now() });
      state.entries.unshift({
        id: uid("ent"),
        type: "TEXT",
        title: prompt.slice(0, 56),
        prompt,
        output: reply,
        model: state.textModel,
        folderId: state.folders[0]?.id || null,
        tags: [state.modelMode, state.persona.toLowerCase().split(" ")[0]],
        category: state.persona,
        latencyMs,
        imageData: null,
        ts: Date.now()
      });
      if (!state.isGuest) persist();
      renderChat();
      renderMiniCompanion();
      renderInsights();
    } catch (err) {
      state.messages.push({ id: uid("err"), role: "model", text: `Error: ${err.message}`, model: "system", ts: Date.now() });
      renderChat();
      showToast(err.message);
    } finally {
      isThinking = false;
    }
  }

  // ---------- Image Studio ----------
  function renderGallery() {
    const grid = $("imagine-gallery");
    grid.textContent = "";
    const imgs = state.entries.filter((e) => e.type === "IMAGE" && e.imageData);
    if (!imgs.length) {
      const empty = document.createElement("p");
      empty.className = "helper-text";
      empty.textContent = "No images yet. Generate one above or import a photo from your PC/phone.";
      grid.appendChild(empty);
      return;
    }
    imgs.forEach((item) => {
      const card = document.createElement("div");
      card.className = "thumb-card";
      const img = document.createElement("img");
      img.src = item.imageData;
      img.alt = item.title;
      const lbl = document.createElement("div");
      lbl.className = "thumb-title";
      lbl.textContent = item.title;
      card.append(img, lbl);
      card.onclick = () => showImageInStage(item);
      grid.appendChild(card);
    });
  }

  function showImageInStage(item) {
    const stage = $("imagine-output");
    stage.textContent = "";
    const img = document.createElement("img");
    img.src = item.imageData;
    img.alt = item.title;
    const capEl = document.createElement("p");
    capEl.className = "helper-text";
    capEl.textContent = item.prompt;
    const btn = document.createElement("button");
    btn.className = "btn btn-primary btn-sm";
    btn.type = "button";
    btn.textContent = "Download PNG";
    btn.onclick = () => downloadDataUrl(item.imageData, `${slug(item.title)}.png`);
    stage.append(img, capEl, btn);
  }

  async function handleGenerateImage() {
    const prompt = $("imagine-prompt").value.trim();
    if (!prompt) return;
    const ratio = $("imagine-ratio").value;
    const size = $("imagine-size").value;
    const btn = $("imagine-generate-btn");
    const stage = $("imagine-output");
    btn.disabled = true;
    btn.textContent = "Generating…";
    stage.textContent = "";
    const msg = document.createElement("p");
    msg.className = "muted-center";
    msg.textContent = `Rendering ${ratio} ${size} image with ${state.imageModel}…`;
    stage.appendChild(msg);
    const start = performance.now();
    try {
      const dataUrl = await callGeminiImage(prompt, ratio, size);
      const entry = {
        id: uid("img"),
        type: "IMAGE",
        title: prompt.slice(0, 56),
        prompt,
        output: `Generated ${ratio} image.`,
        model: state.imageModel,
        folderId: state.folders[0]?.id || null,
        tags: [ratio, "image"],
        category: "Visuals",
        latencyMs: Math.round(performance.now() - start),
        imageData: dataUrl,
        ts: Date.now()
      };
      state.entries.unshift(entry);
      persist();
      showImageInStage(entry);
      renderGallery();
      renderInsights();
      renderMiniCompanion();
      showToast("Image ready & pinned to Live Chart.");
    } catch (err) {
      stage.textContent = "";
      const eEl = document.createElement("p");
      eEl.className = "helper-text";
      eEl.textContent = err.message;
      stage.appendChild(eEl);
      showToast(err.message);
    } finally {
      btn.disabled = false;
      btn.textContent = "Create Image with Gemini";
    }
  }

  // ---------- Vault ----------
  function renderVault() {
    if (state.isGuest) return;
    const fldWrap = $("vault-folders");
    fldWrap.textContent = "";
    const allChip = document.createElement("button");
    allChip.type = "button";
    allChip.className = `filter-chip${state.selectedFolderId === null ? " active" : ""}`;
    allChip.textContent = "All Folders";
    allChip.onclick = () => { state.selectedFolderId = null; renderVault(); };
    fldWrap.appendChild(allChip);

    state.folders.forEach((f) => {
      const c = document.createElement("button");
      c.type = "button";
      c.className = `filter-chip${state.selectedFolderId === f.id ? " active" : ""}`;
      c.textContent = f.name;
      c.onclick = () => {
        state.selectedFolderId = state.selectedFolderId === f.id ? null : f.id;
        renderVault();
      };
      fldWrap.appendChild(c);
    });

    const q = $("vault-search").value.trim().toLowerCase();
    const list = $("vault-list");
    list.textContent = "";
    const filtered = state.entries.filter((e) => {
      if (state.selectedFolderId && e.folderId !== state.selectedFolderId) return false;
      if (state.selectedType !== "ALL" && e.type !== state.selectedType) return false;
      if (q && !`${e.title} ${e.prompt} ${e.output} ${(e.tags || []).join(" ")}`.toLowerCase().includes(q)) return false;
      return true;
    });

    if (!filtered.length) {
      const empty = document.createElement("div");
      empty.className = "card";
      const p = document.createElement("p");
      p.className = "muted-center";
      p.textContent = "No saved items match yet.";
      empty.appendChild(p);
      list.appendChild(empty);
      return;
    }

    filtered.forEach((e) => {
      const card = document.createElement("div");
      card.className = "card compact-card";
      const top = document.createElement("div");
      top.className = "row-between";
      const t = document.createElement("strong");
      t.textContent = e.title;
      const badge = document.createElement("span");
      badge.className = "status-pill";
      badge.textContent = e.type;
      top.append(t, badge);

      const body = document.createElement("p");
      body.className = "helper-text";
      body.textContent = (e.output || "").slice(0, 180);

      const actions = document.createElement("div");
      actions.className = "button-row";
      const readBtn = document.createElement("button");
      readBtn.type = "button";
      readBtn.className = "btn btn-outline btn-sm";
      readBtn.textContent = "Read";
      readBtn.onclick = () => openReader(e.title, e.output || e.prompt);
      const dlBtn = document.createElement("button");
      dlBtn.type = "button";
      dlBtn.className = "btn btn-outline btn-sm";
      dlBtn.textContent = "Download MD";
      dlBtn.onclick = () => downloadText(formatEntry(e, "md"), `${slug(e.title)}.md`, "text/markdown");
      const delBtn = document.createElement("button");
      delBtn.type = "button";
      delBtn.className = "btn btn-ghost btn-sm";
      delBtn.textContent = "Delete";
      delBtn.onclick = () => {
        state.entries = state.entries.filter((x) => x.id !== e.id);
        persist();
        renderVault();
        renderInsights();
        renderGallery();
        renderMiniCompanion();
      };
      actions.append(readBtn, dlBtn, delBtn);
      card.append(top, body, actions);
      list.appendChild(card);
    });
  }

  // ---------- Live Insights Chart (with embedded images) ----------
  function renderInsights() {
    const entries = state.entries;
    const imgs = entries.filter((e) => e.type === "IMAGE");
    const qs = entries.filter((e) => e.type === "QUESTION");
    const lats = entries.map((e) => e.latencyMs).filter((n) => n > 0);
    const avg = lats.length ? lats.reduce((a, b) => a + b, 0) / lats.length / 1000 : 0;

    $("kpi-total").textContent = String(entries.length);
    $("kpi-images").textContent = String(imgs.length);
    $("kpi-questions").textContent = String(qs.length);
    $("kpi-latency").textContent = `${avg.toFixed(1)}s`;
    $("chart-run-count").textContent = entries.length ? `${entries.length} RUNS` : "READY";

    const ordered = [...entries].reverse();
    if (state.selectedChartIdx >= ordered.length) state.selectedChartIdx = Math.max(0, ordered.length - 1);
    drawLiveChart($("insights-chart-canvas"), ordered, state.selectedChartIdx, true);

    const spot = $("chart-spotlight");
    spot.textContent = "";
    const sel = ordered[state.selectedChartIdx];
    if (sel) {
      spot.classList.remove("hidden");
      if (sel.imageData) {
        const im = document.createElement("img");
        im.src = sel.imageData;
        im.alt = sel.title;
        spot.appendChild(im);
      }
      const info = document.createElement("div");
      info.className = "flex-1";
      const h = document.createElement("strong");
      h.textContent = sel.title;
      const p = document.createElement("p");
      p.className = "helper-text";
      p.textContent = `${sel.type} · ${(sel.output || "").slice(0, 120)}`;
      info.append(h, p);
      const rb = document.createElement("button");
      rb.className = "btn btn-outline btn-sm";
      rb.type = "button";
      rb.textContent = "Read";
      rb.onclick = () => openReader(sel.title, sel.output || sel.prompt);
      spot.append(info, rb);
    } else {
      spot.classList.add("hidden");
    }

    const thumbs = $("chart-thumbs");
    thumbs.textContent = "";
    ordered.forEach((pt, idx) => {
      const card = document.createElement("div");
      card.className = `thumb-card${idx === state.selectedChartIdx ? " active" : ""}`;
      if (pt.imageData) {
        const im = document.createElement("img");
        im.src = pt.imageData;
        im.alt = pt.title;
        card.appendChild(im);
      } else {
        const box = document.createElement("div");
        box.style.height = "56px";
        box.style.display = "grid";
        box.style.placeItems = "center";
        box.style.background = "var(--bg)";
        box.style.color = "var(--primary)";
        box.style.fontSize = "12px";
        box.textContent = `${((pt.latencyMs || 150) / 1000).toFixed(1)}s`;
        card.appendChild(box);
      }
      const lbl = document.createElement("div");
      lbl.className = "thumb-title";
      lbl.textContent = pt.title;
      card.appendChild(lbl);
      card.onclick = () => { state.selectedChartIdx = idx; renderInsights(); };
      thumbs.appendChild(card);
    });

    const qaList = $("qa-list");
    qaList.textContent = "";
    qs.forEach((q) => {
      const card = document.createElement("div");
      card.className = "card compact-card";
      const qEl = document.createElement("strong");
      qEl.textContent = q.prompt;
      const aEl = document.createElement("p");
      aEl.className = "helper-text";
      aEl.textContent = q.output;
      card.append(qEl, aEl);
      qaList.appendChild(card);
    });
  }

  function renderMiniCompanion() {
    const ordered = [...state.entries].reverse();
    drawLiveChart($("mini-chart-canvas"), ordered, Math.max(0, ordered.length - 1), false);
    const latestImg = state.entries.find((e) => e.imageData);
    const box = $("companion-latest-media");
    box.textContent = "";
    if (latestImg) {
      box.classList.remove("hidden");
      const im = document.createElement("img");
      im.src = latestImg.imageData;
      im.alt = latestImg.title;
      const txt = document.createElement("div");
      const s = document.createElement("strong");
      s.style.fontSize = "12px";
      s.textContent = latestImg.title;
      const sub = document.createElement("div");
      sub.className = "helper-text";
      sub.textContent = "Latest image in chart";
      txt.append(s, sub);
      box.append(im, txt);
    } else {
      box.classList.add("hidden");
    }
  }

  function drawLiveChart(canvas, ordered, selectedIdx, showImages) {
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    const w = canvas.width;
    const h = canvas.height;
    const cs = getComputedStyle(document.documentElement);
    const primary = cs.getPropertyValue("--primary").trim() || "#22D3EE";
    const grid = cs.getPropertyValue("--outline-variant").trim() || "#1E293B";
    const muted = cs.getPropertyValue("--text-muted").trim() || "#94A3B8";

    ctx.clearRect(0, 0, w, h);
    ctx.strokeStyle = grid;
    ctx.lineWidth = 1;
    for (let i = 1; i <= 3; i++) {
      const y = (h * i) / 4;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
      ctx.stroke();
    }

    if (!ordered.length) {
      ctx.fillStyle = muted;
      ctx.font = "13px system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText("Run a chat, image, or Q&A to populate live chart", w / 2, h / 2);
      return;
    }

    const values = ordered.map((e) => Math.max(0.2, (e.latencyMs || 400) / 1000));
    const maxV = Math.max(...values, 1);
    const padX = 24;
    const padY = 26;
    const pts = values.map((v, i) => ({
      x: ordered.length === 1 ? w / 2 : padX + (i * (w - padX * 2)) / (ordered.length - 1),
      y: h - padY - (v / maxV) * (h - padY * 2),
      item: ordered[i]
    }));

    // Fill area
    ctx.beginPath();
    ctx.moveTo(pts[0].x, h);
    pts.forEach((p) => ctx.lineTo(p.x, p.y));
    ctx.lineTo(pts[pts.length - 1].x, h);
    ctx.closePath();
    ctx.fillStyle = hexToRgba(primary, 0.16);
    ctx.fill();

    // Stroke line
    ctx.beginPath();
    pts.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
    ctx.strokeStyle = primary;
    ctx.lineWidth = 2.5;
    ctx.stroke();

    pts.forEach((p, i) => {
      const sel = i === selectedIdx;
      if (showImages && p.item.imageData) {
        let im = imageCache.get(p.item.id);
        if (!im) {
          im = new Image();
          im.src = p.item.imageData;
          im.onload = () => drawLiveChart(canvas, ordered, selectedIdx, showImages);
          imageCache.set(p.item.id, im);
        }
        if (im.complete) {
          const rad = sel ? 18 : 13;
          ctx.save();
          ctx.beginPath();
          ctx.arc(p.x, p.y, rad, 0, Math.PI * 2);
          ctx.clip();
          ctx.drawImage(im, p.x - rad, p.y - rad, rad * 2, rad * 2);
          ctx.restore();
          ctx.beginPath();
          ctx.arc(p.x, p.y, rad, 0, Math.PI * 2);
          ctx.strokeStyle = sel ? "#FFFFFF" : primary;
          ctx.lineWidth = sel ? 2.5 : 1.5;
          ctx.stroke();
          return;
        }
      }
      ctx.beginPath();
      ctx.arc(p.x, p.y, sel ? 6.5 : 4, 0, Math.PI * 2);
      ctx.fillStyle = sel ? "#FFFFFF" : primary;
      ctx.fill();
    });
  }

  // ---------- Voice Synthesis, Dictation & Mic Demo Check ----------
  let cachedVoices = [];
  function refreshSystemVoices() {
    if ("speechSynthesis" in window) {
      cachedVoices = window.speechSynthesis.getVoices() || [];
    }
  }
  if ("speechSynthesis" in window) {
    refreshSystemVoices();
    window.speechSynthesis.onvoiceschanged = refreshSystemVoices;
  }

  function pickSystemVoice(profile) {
    if (!cachedVoices.length) refreshSystemVoices();
    if (!cachedVoices.length) return null;
    const langPrefix = (navigator.language || "en").slice(0, 2).toLowerCase();
    const sameLang = cachedVoices.filter((v) => (v.lang || "").toLowerCase().startsWith(langPrefix));
    const pool = sameLang.length ? sameLang : cachedVoices;
    const femaleTokens = ["female", "woman", "girl", "samantha", "zira", "aria", "jenny", "eva", "karen", "moira", "tessa", "victoria", "google us english", "sfg", "tpc"];
    const maleTokens = ["male", "man", "boy", "david", "daniel", "alex", "mark", "guy", "fred", "oliver", "george", "arthur", "google uk english male", "iom", "rjs"];
    const desired = profile.preferFemale ? femaleTokens : maleTokens;
    const opposite = profile.preferFemale ? maleTokens : femaleTokens;
    return pool.find((v) => {
      const n = (v.name || "").toLowerCase();
      return desired.some((t) => n.includes(t)) && !opposite.some((t) => n.includes(t));
    }) || pool.find((v) => desired.some((t) => (v.name || "").toLowerCase().includes(t))) || pool[0] || null;
  }

  function speakText(text, onEnd) {
    if (!("speechSynthesis" in window)) {
      showToast("Speech synthesis is not supported in this browser.");
      return;
    }
    window.speechSynthesis.cancel();
    const profile = VOICE_PROFILES[state.voiceProfile] || VOICE_PROFILES.girl;
    const u = new SpeechSynthesisUtterance(text);
    const chosen = pickSystemVoice(profile);
    if (chosen) u.voice = chosen;
    u.rate = Math.max(0.6, Math.min(2.0, state.voiceRate));
    u.pitch = Math.max(0.55, Math.min(1.80, state.voicePitch));
    u.onstart = () => {
      isSpeaking = true;
      speechWordPulse = 0.82;
    };
    u.onboundary = (e) => {
      const len = Math.max(1, Math.min(10, e.charLength || 4));
      speechWordPulse = 0.48 + (len / 10) * 0.52;
    };
    u.onend = () => {
      isSpeaking = false;
      speechWordPulse = 0;
      if (onEnd) onEnd();
    };
    u.onerror = () => {
      isSpeaking = false;
      speechWordPulse = 0;
    };
    window.speechSynthesis.speak(u);
  }

  function stopAllAudio() {
    readerActive = false;
    isSpeaking = false;
    speechWordPulse = 0;
    if ("speechSynthesis" in window) window.speechSynthesis.cancel();
    if (recognition) { try { recognition.stop(); } catch {} }
    stopMicCheck();
  }

  async function toggleMicCheck() {
    if (micActive) { stopMicCheck(); return; }
    if (!navigator.mediaDevices?.getUserMedia) {
      showToast("Microphone API unavailable in this browser.");
      return;
    }
    try {
      micStream = await navigator.mediaDevices.getUserMedia({ audio: true });
      audioCtx = new (window.AudioContext || window.webkitAudioContext)();
      const src = audioCtx.createMediaStreamSource(micStream);
      const analyser = audioCtx.createAnalyser();
      analyser.fftSize = 256;
      src.connect(analyser);
      const data = new Uint8Array(analyser.frequencyBinCount);
      micActive = true;
      $("mic-check-btn").textContent = "Stop Check";
      $("mic-status-text").textContent = "Listening live — speak into your microphone to test input level.";
      const tick = () => {
        if (!micActive) return;
        analyser.getByteFrequencyData(data);
        const avg = data.reduce((a, b) => a + b, 0) / data.length;
        micLevel = Math.min(1, avg / 90);
        const db = Math.round(micLevel * 85);
        $("mic-db-label").textContent = `${db} dB`;
        $("mic-meter-fill").style.width = `${Math.max(4, micLevel * 100)}%`;
        $("voice-wave-fill").style.width = `${Math.max(4, micLevel * 100)}%`;
        micRaf = requestAnimationFrame(tick);
      };
      tick();
    } catch (err) {
      showToast(`Mic check failed: ${err.message}`);
    }
  }

  function stopMicCheck() {
    micActive = false;
    micLevel = 0;
    if (micRaf) cancelAnimationFrame(micRaf);
    if (micStream) micStream.getTracks().forEach((t) => t.stop());
    if (audioCtx) audioCtx.close().catch(() => {});
    micStream = null;
    audioCtx = null;
    $("mic-check-btn").textContent = "Check Mic";
    $("mic-db-label").textContent = "0 dB";
    $("mic-meter-fill").style.width = "4%";
  }

  function toggleDictation() {
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR) {
      showToast("Voice dictation is not supported in this browser (try Chrome or Edge).");
      return;
    }
    if (isListening && recognition) {
      recognition.stop();
      return;
    }
    recognition = new SR();
    recognition.lang = "en-US";
    recognition.interimResults = false;
    recognition.onstart = () => { isListening = true; showToast("Listening…"); };
    recognition.onend = () => { isListening = false; };
    recognition.onresult = (ev) => {
      const spoken = ev.results?.[0]?.[0]?.transcript || "";
      if (spoken) $("chat-input").value = `${$("chat-input").value} ${spoken}`.trim();
    };
    recognition.start();
  }

  // ---------- Live Text Reader ----------
  function splitSentences(text) {
    return (text.match(/[^.!?\n]+[.!?\n]*/g) || []).map((s) => s.trim()).filter(Boolean);
  }

  function openReader(title, text) {
    $("reader-title").textContent = title || "Live Text Reader";
    $("reader-text-input").value = text || "";
    readerSentences = splitSentences(text || "");
    readerIdx = 0;
    renderReaderSentences();
    $("reader-modal").classList.remove("hidden");
  }

  function renderReaderSentences() {
    const wrap = $("reader-sentences");
    wrap.textContent = "";
    readerSentences.forEach((s, i) => {
      const div = document.createElement("div");
      div.className = `reader-sentence${i === readerIdx ? " active" : ""}`;
      div.textContent = s;
      div.onclick = () => {
        readerIdx = i;
        playReaderFrom(i);
      };
      wrap.appendChild(div);
    });
    const active = wrap.querySelector(".reader-sentence.active");
    if (active) active.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }

  function playReaderFrom(index) {
    readerSentences = splitSentences($("reader-text-input").value);
    if (!readerSentences.length) {
      showToast("Paste or enter some text first.");
      return;
    }
    readerIdx = Math.max(0, Math.min(index, readerSentences.length - 1));
    readerActive = true;
    renderReaderSentences();
    speakText(readerSentences[readerIdx], () => {
      if (readerActive && readerIdx + 1 < readerSentences.length) {
        playReaderFrom(readerIdx + 1);
      } else {
        readerActive = false;
      }
    });
  }

  // ---------- Interactive 3D Talking AI Avatar ----------
  const avatarCanvases = ["voice-avatar-canvas", "companion-avatar-canvas", "reader-avatar-canvas"];
  function setupAvatarDrag(canvas) {
    let dragging = false;
    let lastX = 0;
    let lastY = 0;
    canvas.addEventListener("pointerdown", (e) => {
      dragging = true;
      lastX = e.clientX;
      lastY = e.clientY;
      canvas.setPointerCapture(e.pointerId);
    });
    canvas.addEventListener("pointermove", (e) => {
      if (!dragging) return;
      avatarYaw += (e.clientX - lastX) * 0.012;
      avatarPitch = Math.max(-0.7, Math.min(0.7, avatarPitch + (e.clientY - lastY) * 0.01));
      lastX = e.clientX;
      lastY = e.clientY;
    });
    canvas.addEventListener("pointerup", () => { dragging = false; });
    canvas.addEventListener("pointercancel", () => { dragging = false; });
  }

  // Load exact user-provided transparent blue bust image (no procedural bowl/wireframe)
  const avatarBustImg = new Image();
  avatarBustImg.src = "./avatar_bust.png";

  function drawAvatar(canvas, t) {
    if (!canvas || canvas.offsetParent === null) return;
    const ctx = canvas.getContext("2d");
    const w = canvas.width;
    const h = canvas.height;
    const cx = w / 2;
    const cy = h * 0.48;
    const r = Math.min(w, h) * 0.46;

    const cs = getComputedStyle(document.documentElement);
    const accent = cs.getPropertyValue("--primary").trim() || "#38BDF8";
    const lipSyncOn = state.avatarLipSync !== false;

    // Gentle decay of word-boundary pulse for organic mouth closing between words
    speechWordPulse = Math.max(0, speechWordPulse - 0.04);

    // Organic multi-harmonic syllable cadence
    const syllable = Math.min(1,
      0.52 * Math.abs(Math.sin(t * 11.4)) +
      0.33 * Math.abs(Math.sin(t * 18.7 + 1.1)) +
      0.15 * Math.max(0, Math.sin(t * 5.2))
    );
    const speechGate = Math.sin(t * 3.1 + 0.4) > -0.78 ? 1 : 0.18;
    const mouthOpen = (isSpeaking && lipSyncOn)
      ? Math.max(0.05, Math.min(1, ((0.18 + syllable * 0.82) * speechGate) * (speechWordPulse > 0.1 ? 0.72 : 1) + speechWordPulse * 0.28))
      : (micActive && lipSyncOn)
        ? Math.min(0.22, micLevel * 0.22)
        : 0;

    // Natural periodic eye blink (~160ms every ~4.0 seconds)
    const blinkCycle = t % 4.0;
    const blinkAmount = blinkCycle > 3.68 && blinkCycle <= 3.76
      ? (blinkCycle - 3.68) / 0.08
      : blinkCycle > 3.76 && blinkCycle < 3.85
        ? 1 - (blinkCycle - 3.76) / 0.09
        : 0;

    const energy = isSpeaking
      ? Math.min(1, 0.42 + 0.58 * Math.max(syllable, speechWordPulse))
      : micActive
        ? Math.min(1, Math.max(0.18, micLevel))
        : isThinking
          ? 0.25 + 0.14 * Math.abs(Math.sin(t * 3.0))
          : 0.08;

    ctx.clearRect(0, 0, w, h);

    // Subtle luminous halo behind bust
    const grad = ctx.createRadialGradient(cx, cy, r * 0.18, cx, cy, r * 1.85);
    grad.addColorStop(0, hexToRgba(accent, 0.18 + energy * 0.22));
    grad.addColorStop(0.55, "rgba(29, 116, 184, 0.10)");
    grad.addColorStop(1, "transparent");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    // Subtle 3D perspective tilt + natural speaking head nod
    const nodX = (isSpeaking && lipSyncOn) ? Math.sin(t * 6.4) * 2.2 + mouthOpen * 1.6 : 0;
    const nodY = (isSpeaking && lipSyncOn) ? Math.cos(t * 4.1) * 2.4 : 0;
    const yawDeg = Math.max(-22, Math.min(22, (avatarYaw * 32) + Math.sin(t * 1.1) * 3.0 + nodY));
    const pitchDeg = Math.max(-14, Math.min(14, (avatarPitch * 26) + Math.cos(t * 0.9) * 1.1 + nodX));
    canvas.style.transform = `perspective(700px) rotateY(${yawDeg.toFixed(1)}deg) rotateX(${(-pitchDeg).toFixed(1)}deg)`;

    // Draw the exact transparent user-provided blue bust image centered and crisp
    if (avatarBustImg.complete && avatarBustImg.naturalWidth > 0) {
      const floatY = Math.sin(t * 1.6) * 3.2 - energy * 2.2;
      const scalePop = 1 + energy * 0.028;
      const maxH = h * 0.82 * scalePop;
      const maxW = w * 0.86 * scalePop;
      const imgW = avatarBustImg.naturalWidth;
      const imgH = avatarBustImg.naturalHeight;
      const aspect = imgW / imgH;
      let drawH = maxH;
      let drawW = drawH * aspect;
      if (drawW > maxW) {
        drawW = maxW;
        drawH = drawW / aspect;
      }
      const dstLeft = cx - drawW / 2;
      const dstTop = cy - drawH / 2 + floatY - 6;

      // 1. Base intact bust image
      ctx.drawImage(avatarBustImg, dstLeft, dstTop, drawW, drawH);

      // 2. Realistic lower-lip & chin jaw displacement lip-sync (uses bust's own pixels!)
      if (mouthOpen > 0.015) {
        const maxDrop = drawH * 0.029 * mouthOpen;
        const mouthCx = dstLeft + drawW * 0.546;
        const mouthCy = dstTop + drawH * 0.550;
        const mouthHalfW = drawW * 0.052;
        const cavityHalfH = Math.max(1.5, maxDrop * 0.62);

        // Sculpted deep cobalt-blue oral cavity
        const cavGrad = ctx.createLinearGradient(0, mouthCy - 2, 0, mouthCy + cavityHalfH * 1.5);
        cavGrad.addColorStop(0, "#040D18");
        cavGrad.addColorStop(0.55, "#081B2E");
        cavGrad.addColorStop(1, "#0E2B44");
        ctx.fillStyle = cavGrad;
        ctx.beginPath();
        ctx.moveTo(mouthCx - mouthHalfW, mouthCy + 1);
        ctx.bezierCurveTo(
          mouthCx - mouthHalfW * 0.5, mouthCy - maxDrop * 0.12,
          mouthCx + mouthHalfW * 0.5, mouthCy - maxDrop * 0.12,
          mouthCx + mouthHalfW, mouthCy + 0.5
        );
        ctx.bezierCurveTo(
          mouthCx + mouthHalfW * 0.55, mouthCy + cavityHalfH * 1.45,
          mouthCx - mouthHalfW * 0.55, mouthCy + cavityHalfH * 1.45,
          mouthCx - mouthHalfW, mouthCy + 1
        );
        ctx.closePath();
        ctx.fill();

        // Subtle inner rim highlight just inside upper lip seam
        const toothGrad = ctx.createLinearGradient(mouthCx - mouthHalfW * 0.6, 0, mouthCx + mouthHalfW * 0.6, 0);
        toothGrad.addColorStop(0, "transparent");
        toothGrad.addColorStop(0.5, `rgba(136,194,230,${(0.28 * mouthOpen).toFixed(2)})`);
        toothGrad.addColorStop(1, "transparent");
        ctx.strokeStyle = toothGrad;
        ctx.lineWidth = Math.max(1.2, cavityHalfH * 0.28);
        ctx.beginPath();
        ctx.moveTo(mouthCx - mouthHalfW * 0.55, mouthCy + cavityHalfH * 0.26);
        ctx.lineTo(mouthCx + mouthHalfW * 0.55, mouthCy + cavityHalfH * 0.22);
        ctx.stroke();

        // Soft elliptical jaw clip moving 12 strips of the bust's own painted lower lip & chin
        ctx.save();
        ctx.beginPath();
        ctx.ellipse(
          dstLeft + drawW * 0.549,
          dstTop + drawH * 0.622 + maxDrop * 0.5,
          drawW * 0.093,
          drawH * 0.073 + maxDrop * 0.5,
          0, 0, Math.PI * 2
        );
        ctx.clip();

        const strips = 12;
        const startNormY = 0.551;
        const endNormY = 0.680;
        const bandNormH = (endNormY - startNormY) / strips;
        const sx = imgW * 0.454;
        const sw = imgW * 0.194;
        const dx = dstLeft + drawW * 0.454;
        const dw = drawW * 0.194;

        for (let i = 0; i < strips; i++) {
          const t0 = i / strips;
          const falloff = (1 - t0) * (1 - t0 * 0.35);
          const syNorm = startNormY + bandNormH * i;
          const sy = imgH * syNorm;
          const sh = imgH * bandNormH + 1;
          const dy = dstTop + drawH * syNorm + maxDrop * falloff;
          const dh = drawH * bandNormH + 1.5;
          ctx.drawImage(avatarBustImg, sx, sy, sw, sh, dx, dy, dw, dh);
        }
        ctx.restore();

        // Soft lip-corner ambient occlusion
        [[-0.96, 2, 0.015], [0.96, 1.5, 0.013]].forEach(([mul, oy, radN]) => {
          const px = mouthCx + mouthHalfW * mul;
          const py = mouthCy + oy;
          const rad = Math.max(4, drawW * radN);
          const cornerGrad = ctx.createRadialGradient(px, py, 0, px, py, rad);
          cornerGrad.addColorStop(0, `rgba(10,30,51,${(0.38 * mouthOpen).toFixed(2)})`);
          cornerGrad.addColorStop(1, "transparent");
          ctx.fillStyle = cornerGrad;
          ctx.beginPath();
          ctx.arc(px, py, rad, 0, Math.PI * 2);
          ctx.fill();
        });
      }

      // 3. Natural sculpted eyelid blinks matched to the bust's exact blue tones
      if (blinkAmount > 0.02) {
        const eyes = [
          { nx: 0.485, ny: 0.351, rxN: 0.041, ryN: 0.017, color: "29,57,83" },
          { nx: 0.602, ny: 0.350, rxN: 0.023, ryN: 0.015, color: "33,72,105" }
        ];
        eyes.forEach((eye) => {
          const ecx = dstLeft + drawW * eye.nx;
          const ecy = dstTop + drawH * eye.ny;
          const rx = drawW * eye.rxN;
          const ry = drawH * eye.ryN;
          const lidH = Math.max(1.5, ry * 2 * blinkAmount);
          ctx.fillStyle = `rgba(${eye.color},${(0.92 * blinkAmount).toFixed(2)})`;
          ctx.beginPath();
          ctx.ellipse(ecx, ecy - ry + lidH / 2, rx, lidH / 2, 0, 0, Math.PI * 2);
          ctx.fill();
          if (blinkAmount > 0.5) {
            ctx.strokeStyle = `rgba(10,29,47,${(0.72 * blinkAmount).toFixed(2)})`;
            ctx.lineWidth = Math.max(1.1, ry * 0.16);
            ctx.beginPath();
            ctx.moveTo(ecx - rx * 0.85, ecy - ry + lidH * 0.92);
            ctx.lineTo(ecx + rx * 0.85, ecy - ry + lidH * 0.92);
            ctx.stroke();
          }
        });
      }
    }

    // Audio-reactive bar indicator cleanly underneath shoulders
    const bars = 13;
    const span = Math.min(w * 0.50, 190);
    const gap = span / (bars - 1);
    const baseY = h * 0.92;
    for (let i = 0; i < bars; i++) {
      const norm = (i - (bars - 1) / 2) / ((bars - 1) / 2);
      const weight = 1 - norm * norm * 0.7;
      const wave = Math.abs(Math.sin(t * 11 + i * 0.65));
      const bh = (isSpeaking || micActive || isThinking)
        ? 3 + 15 * energy * weight * (0.35 + 0.65 * wave)
        : 2.5 + 1.5 * weight;
      const bx = cx + (i - (bars - 1) / 2) * gap;
      ctx.fillStyle = hexToRgba(accent, 0.35 + energy * 0.6);
      ctx.fillRect(bx - 2.2, baseY - bh / 2, 4.4, bh);
    }
  }

  function startAvatarLoop() {
    const start = performance.now();
    const frame = (now) => {
      const t = (now - start) / 1000;
      avatarCanvases.forEach((id) => drawAvatar($(id), t));
      if (isSpeaking) {
        const fake = 25 + 65 * Math.abs(Math.sin(t * 12));
        $("voice-wave-fill").style.width = `${fake}%`;
      } else if (!micActive) {
        $("voice-wave-fill").style.width = "4%";
      }
      requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
  }

  // ---------- Exports / Downloads ----------
  function formatEntry(e, fmt) {
    const date = new Date(e.ts).toISOString();
    if (fmt === "md") return `# ${e.title}\n\n- Type: ${e.type}\n- Model: ${e.model}\n- Date: ${date}\n\n## Prompt\n${e.prompt}\n\n## Output\n${e.output}\n`;
    if (fmt === "txt") return `${e.title} (${e.type})\n${date}\n\nPROMPT:\n${e.prompt}\n\nOUTPUT:\n${e.output}\n`;
    if (fmt === "json") return JSON.stringify(e, null, 2);
    const esc = (v) => `"${String(v ?? "").replace(/"/g, '""').replace(/\n/g, " ")}"`;
    return `id,type,title,model,latencyMs,prompt,output,date\n${[e.id, e.type, e.title, e.model, e.latencyMs, e.prompt, e.output, date].map(esc).join(",")}`;
  }

  function exportAll(fmt) {
    if (state.isGuest) { showToast("Unlock workspace to download files."); return; }
    if (!state.entries.length) { showToast("Generate a chat, image, or Q&A first."); return; }
    let content = "";
    let mime = "text/plain";
    if (fmt === "json") { content = JSON.stringify(state.entries, null, 2); mime = "application/json"; }
    else if (fmt === "csv") {
      const esc = (v) => `"${String(v ?? "").replace(/"/g, '""').replace(/\n/g, " ")}"`;
      content = "id,type,title,model,latencyMs,prompt,output,date\n" + state.entries.map((e) =>
        [e.id, e.type, e.title, e.model, e.latencyMs, e.prompt, e.output, new Date(e.ts).toISOString()].map(esc).join(",")
      ).join("\n");
      mime = "text/csv";
    } else {
      content = state.entries.map((e) => formatEntry(e, fmt)).join("\n\n---\n\n");
      mime = fmt === "md" ? "text/markdown" : "text/plain";
    }
    downloadText(content, `aether_studio_export.${fmt}`, mime);
    showToast(`Downloaded aether_studio_export.${fmt}`);
  }

  function downloadText(content, filename, mime) {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function downloadDataUrl(dataUrl, filename) {
    const a = document.createElement("a");
    a.href = dataUrl;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    showToast(`Downloaded ${filename}`);
  }

  function copyText(text) {
    navigator.clipboard?.writeText(text).then(() => showToast("Copied to clipboard.")).catch(() => showToast("Copy failed."));
  }

  // ---------- Fullscreen & PWA Install ----------
  function toggleFullscreen() {
    const shell = $("app-shell");
    const isFocus = shell.classList.toggle("focus-fullscreen");
    if (!document.fullscreenElement && isFocus) {
      document.documentElement.requestFullscreen?.().catch(() => {});
    } else if (document.fullscreenElement && !isFocus) {
      document.exitFullscreen?.().catch(() => {});
    }
  }

  async function triggerInstall() {
    if (deferredInstallPrompt) {
      deferredInstallPrompt.prompt();
      const res = await deferredInstallPrompt.userChoice;
      deferredInstallPrompt = null;
      if (res?.outcome === "accepted") showToast("Aether Studio installed!");
    } else {
      showToast("To install: use Chrome/Edge address-bar Install icon (PC/Android) or Share → Add to Home Screen (iOS).");
    }
  }

  function downloadSelfWebsite() {
    const hasInlineStyle = Boolean(document.querySelector("head style")) && !document.querySelector('link[href="./styles.css"]');
    if (hasInlineStyle || !/^https?:$/.test(location.protocol)) {
      const clone = document.documentElement.cloneNode(true);
      clone.querySelector("#auth-gate")?.classList.remove("hidden");
      clone.querySelector("#app-shell")?.classList.add("hidden");
      clone.querySelector("#reader-modal")?.classList.add("hidden");
      clone.querySelector("#download-modal")?.classList.add("hidden");
      clone.querySelector("#settings-modal")?.classList.add("hidden");
      clone.querySelector("#toast")?.classList.add("hidden");
      const keyField = clone.querySelector("#api-key-input");
      if (keyField) keyField.removeAttribute("value");
      downloadText("<!DOCTYPE html>\n" + clone.outerHTML, "AetherStudio_Website.html", "text/html;charset=utf-8");
      showToast("Saved AetherStudio_Website.html directly to your device Downloads!");
      return;
    }

    Promise.all([
      fetch("./styles.css").then((r) => r.text()),
      fetch("./app.js").then((r) => r.text()),
      fetch("./icon.svg").then((r) => r.text()).catch(() => ""),
      fetch("./avatar_bust.png").then((r) => r.blob()).then((b) => new Promise((res) => {
        const fr = new FileReader();
        fr.onload = () => res(String(fr.result || ""));
        fr.readAsDataURL(b);
      })).catch(() => "")
    ])
      .then(([css, js, svg, bustDataUrl]) => {
        const clone = document.documentElement.cloneNode(true);
        clone.querySelector('link[href="./styles.css"]')?.remove();
        clone.querySelector('link[href="./manifest.json"]')?.remove();
        clone.querySelector('script[src="./app.js"]')?.remove();
        clone.querySelector("#auth-gate")?.classList.remove("hidden");
        clone.querySelector("#app-shell")?.classList.add("hidden");
        clone.querySelector("#reader-modal")?.classList.add("hidden");
        clone.querySelector("#download-modal")?.classList.add("hidden");
        clone.querySelector("#settings-modal")?.classList.add("hidden");
        clone.querySelector("#toast")?.classList.add("hidden");

        if (svg) {
          const iconDataUrl = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg);
          clone.querySelectorAll('img[src="./icon.svg"]').forEach((img) => img.setAttribute("src", iconDataUrl));
          clone.querySelectorAll('link[href="./icon.svg"]').forEach((lnk) => lnk.setAttribute("href", iconDataUrl));
        }

        if (bustDataUrl) {
          js = js.replace("./avatar_bust.png", bustDataUrl);
        }

        const styleEl = document.createElement("style");
        styleEl.textContent = css;
        clone.querySelector("head")?.appendChild(styleEl);

        const scriptEl = document.createElement("script");
        scriptEl.textContent = js;
        clone.querySelector("body")?.appendChild(scriptEl);

        downloadText("<!DOCTYPE html>\n" + clone.outerHTML, "AetherStudio_Website.html", "text/html;charset=utf-8");
        showToast("Saved AetherStudio_Website.html directly to your device Downloads!");
      })
      .catch(() => {
        downloadText("<!DOCTYPE html>\n" + document.documentElement.outerHTML, "AetherStudio_Website.html", "text/html;charset=utf-8");
        showToast("Saved AetherStudio_Website.html directly to your device Downloads!");
      });
  }

  function openDownloadModal() {
    const latestImg = state.entries.find((e) => e.imageData);
    const imgBtn = $("download-latest-img-btn");
    imgBtn.classList.toggle("hidden", state.isGuest || !latestImg);
    imgBtn.onclick = () => latestImg && downloadDataUrl(latestImg.imageData, `${slug(latestImg.title)}.png`);
    $("download-modal").classList.remove("hidden");
  }

  function renderThemeList() {
    const wrap = $("theme-list");
    wrap.textContent = "";
    THEMES.forEach((t) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = `theme-row${state.theme === t.id ? " active" : ""}`;
      const left = document.createElement("div");
      left.style.display = "flex";
      left.style.alignItems = "center";
      left.style.gap = "10px";
      const sw = document.createElement("span");
      sw.className = "theme-swatch";
      sw.style.background = t.bg;
      sw.style.borderColor = t.accent;
      const txt = document.createElement("div");
      const n = document.createElement("strong");
      n.style.display = "block";
      n.style.fontSize = "13px";
      n.textContent = t.name;
      const s = document.createElement("span");
      s.className = "helper-text";
      s.textContent = t.sub;
      txt.append(n, s);
      left.append(sw, txt);
      btn.appendChild(left);
      btn.onclick = () => applyTheme(t.id);
      wrap.appendChild(btn);
    });
  }

  function uid(prefix) {
    return `${prefix}_${Math.random().toString(36).slice(2, 10)}`;
  }
  function slug(s) {
    return (s || "aether").toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "").slice(0, 36) || "aether";
  }
  function hexToRgba(hex, alpha) {
    const clean = hex.replace("#", "");
    if (clean.length !== 6) return `rgba(34,211,238,${alpha})`;
    const r = parseInt(clean.slice(0, 2), 16);
    const g = parseInt(clean.slice(2, 4), 16);
    const b = parseInt(clean.slice(4, 6), 16);
    return `rgba(${r},${g},${b},${alpha})`;
  }

  // ---------- Wire Events ----------
  function init() {
    loadPersisted();
    applyTheme(state.theme);
    $("auth-name-input").value = state.profileName || "";
    $("api-key-input").value = state.apiKey || "";
    $("text-model-input").value = state.textModel || "gemini-3.5-flash-lite";
    $("image-model-input").value = state.imageModel || "gemini-nano-banana-2.1";
    if ($("video-model-input")) $("video-model-input").value = state.videoModel || "veo-3.1-generate-preview";
    $("persona-select").value = state.persona || "General Assistant";
    document.querySelectorAll("#tab-chat .filter-chip").forEach((c) => {
      c.classList.toggle("active", c.dataset.mode === state.modelMode);
    });
    $("voice-rate-slider").value = String(state.voiceRate ?? 1.0);
    $("voice-rate-val").textContent = `${Number(state.voiceRate ?? 1.0).toFixed(2)}x`;
    $("voice-pitch-slider").value = String(state.voicePitch ?? 1.24);
    $("voice-pitch-val").textContent = Number(state.voicePitch ?? 1.24).toFixed(2);
    document.querySelectorAll("#voice-profile-grid .voice-card").forEach((c) => {
      c.classList.toggle("active", c.dataset.voice === (state.voiceProfile || "girl"));
    });
    const lsBtn = $("avatar-mode-lipsync");
    const calmBtn = $("avatar-mode-calm");
    if (lsBtn && calmBtn) {
      lsBtn.classList.toggle("active", state.avatarLipSync !== false);
      calmBtn.classList.toggle("active", state.avatarLipSync === false);
    }

    avatarCanvases.forEach((id) => setupAvatarDrag($(id)));
    startAvatarLoop();

    if ("serviceWorker" in navigator && /^https?:$/.test(location.protocol)) {
      navigator.serviceWorker.register("./sw.js").catch(() => {});
    }

    window.addEventListener("beforeinstallprompt", (e) => {
      e.preventDefault();
      deferredInstallPrompt = e;
    });
    window.addEventListener("online", updateNetworkPill);
    window.addEventListener("offline", updateNetworkPill);
    updateNetworkPill();

    $("btn-enter-workspace").onclick = () => enterWorkspace(false);
    $("btn-enter-guest").onclick = () => enterWorkspace(true);
    $("guest-banner-signin").onclick = returnToGate;
    document.querySelectorAll(".unlock-trigger").forEach((b) => b.onclick = returnToGate);

    document.querySelectorAll(".nav-item").forEach((b) => {
      b.onclick = () => switchTab(b.dataset.tab);
    });

    document.querySelectorAll("#tab-chat .filter-chip").forEach((b) => {
      b.onclick = () => {
        state.modelMode = b.dataset.mode;
        document.querySelectorAll("#tab-chat .filter-chip").forEach((c) => c.classList.toggle("active", c === b));
        $("page-subtitle").textContent = TAB_META.chat[1]();
        if (!state.isGuest) persist();
      };
    });
    $("persona-select").onchange = (e) => {
      state.persona = e.target.value;
      $("page-subtitle").textContent = TAB_META.chat[1]();
      if (!state.isGuest) persist();
    };
    $("chat-clear-btn").onclick = () => {
      state.messages = [];
      if (!state.isGuest) persist();
      renderChat();
    };
    $("chat-form").onsubmit = handleChatSend;
    $("chat-input").addEventListener("keydown", (e) => {
      if (e.key === "Enter" && !e.shiftKey) {
        e.preventDefault();
        $("chat-form").requestSubmit();
      }
    });
    $("chat-mic-btn").onclick = toggleDictation;

    $("imagine-generate-btn").onclick = handleGenerateImage;
    $("imagine-import-input").onchange = (e) => {
      const file = e.target.files?.[0];
      if (!file || state.isGuest) return;
      const fr = new FileReader();
      fr.onload = () => {
        const entry = {
          id: uid("img"),
          type: "IMAGE",
          title: file.name.replace(/\.[^.]+$/, ""),
          prompt: "Imported image",
          output: "Local image added to Vault & Live Chart.",
          model: "local-import",
          folderId: state.folders[0]?.id || null,
          tags: ["imported", "image"],
          category: "Visuals",
          latencyMs: 120,
          imageData: String(fr.result),
          ts: Date.now()
        };
        state.entries.unshift(entry);
        persist();
        showImageInStage(entry);
        renderGallery();
        renderInsights();
        renderMiniCompanion();
      };
      fr.readAsDataURL(file);
    };

    // 4 Voice Profiles (Girl, Boy, Child, Elder)
    document.querySelectorAll("#voice-profile-grid .voice-card").forEach((card) => {
      card.onclick = () => {
        const key = card.dataset.voice;
        const profile = VOICE_PROFILES[key] || VOICE_PROFILES.girl;
        state.voiceProfile = profile.id;
        state.voiceRate = profile.rate;
        state.voicePitch = profile.pitch;
        $("voice-rate-slider").value = String(profile.rate);
        $("voice-rate-val").textContent = `${profile.rate.toFixed(2)}x`;
        $("voice-pitch-slider").value = String(profile.pitch);
        $("voice-pitch-val").textContent = profile.pitch.toFixed(2);
        document.querySelectorAll("#voice-profile-grid .voice-card").forEach((c) => c.classList.toggle("active", c === card));
        if (!state.isGuest) persist();
        speakText(profile.sample);
      };
    });

    // 2 Avatar Motion Modes (Mouth Sync / Calm)
    const setAvatarMode = (lipSync) => {
      state.avatarLipSync = lipSync;
      $("avatar-mode-lipsync")?.classList.toggle("active", lipSync);
      $("avatar-mode-calm")?.classList.toggle("active", !lipSync);
      if (!state.isGuest) persist();
    };
    if ($("avatar-mode-lipsync")) $("avatar-mode-lipsync").onclick = () => setAvatarMode(true);
    if ($("avatar-mode-calm")) $("avatar-mode-calm").onclick = () => setAvatarMode(false);

    $("voice-rate-slider").oninput = (e) => {
      state.voiceRate = parseFloat(e.target.value);
      $("voice-rate-val").textContent = `${state.voiceRate.toFixed(2)}x`;
      if (!state.isGuest) persist();
    };
    $("voice-pitch-slider").oninput = (e) => {
      state.voicePitch = parseFloat(e.target.value);
      $("voice-pitch-val").textContent = state.voicePitch.toFixed(2);
      if (!state.isGuest) persist();
    };
    $("voice-speak-btn").onclick = () => {
      const txt = $("voice-script-input").value.trim();
      if (!txt) return;
      speakText(txt);
      if (!state.isGuest) {
        state.entries.unshift({
          id: uid("vox"),
          type: "VOICE",
          title: $("voice-script-title").value.trim() || txt.slice(0, 48),
          prompt: txt,
          output: txt,
          model: `browser-tts (${state.voiceProfile})`,
          folderId: state.folders[0]?.id || null,
          tags: ["voice", "tts", state.voiceProfile],
          category: "Audio",
          latencyMs: 180,
          imageData: null,
          ts: Date.now()
        });
        persist();
        renderInsights();
      }
    };
    $("voice-stop-btn").onclick = stopAllAudio;
    $("voice-reader-btn").onclick = () => openReader("Voice Script Reader", $("voice-script-input").value);
    $("mic-check-btn").onclick = toggleMicCheck;
    $("speaker-test-btn").onclick = () => {
      const profile = VOICE_PROFILES[state.voiceProfile] || VOICE_PROFILES.girl;
      speakText(profile.sample);
    };

    $("vault-search").oninput = renderVault;
    $("vault-new-folder-btn").onclick = () => {
      if (state.isGuest) return;
      const name = prompt("New folder name:");
      if (!name || !name.trim()) return;
      state.folders.push({ id: uid("fld"), name: name.trim().slice(0, 32), color: "#22D3EE" });
      persist();
      renderVault();
    };
    $("vault-export-btn").onclick = openDownloadModal;
    document.querySelectorAll("#vault-types .filter-chip").forEach((b) => {
      b.onclick = () => {
        state.selectedType = b.dataset.type;
        document.querySelectorAll("#vault-types .filter-chip").forEach((c) => c.classList.toggle("active", c === b));
        renderVault();
      };
    });

    $("qa-submit-btn").onclick = async () => {
      const q = $("qa-input").value.trim();
      if (!q) return;
      $("qa-input").value = "";
      const start = performance.now();
      isThinking = true;
      try {
        const answer = await callGeminiText(`Answer this customer question clearly and concisely:\n${q}`);
        state.entries.unshift({
          id: uid("qa"),
          type: "QUESTION",
          title: q.slice(0, 56),
          prompt: q,
          output: answer,
          model: state.textModel,
          folderId: state.folders[0]?.id || null,
          tags: ["qa", "support"],
          category: "Support",
          latencyMs: Math.round(performance.now() - start),
          imageData: null,
          ts: Date.now()
        });
        if (!state.isGuest) persist();
        renderInsights();
        renderMiniCompanion();
      } catch (err) {
        showToast(err.message);
      } finally {
        isThinking = false;
      }
    };

    const bindClick = (id, fn) => {
      const el = $(id);
      if (el) el.onclick = fn;
    };

    // Reader controls
    bindClick("header-reader-btn", () => openReader("Live Text Reader", state.entries[0]?.output || ""));
    bindClick("companion-reader-btn", () => openReader("Live Text Reader", state.entries[0]?.output || ""));
    bindClick("reader-close-btn", () => { stopAllAudio(); $("reader-modal").classList.add("hidden"); });
    bindClick("reader-play-btn", () => playReaderFrom(readerIdx));
    bindClick("reader-stop-btn", () => { readerActive = false; window.speechSynthesis?.cancel(); });
    bindClick("reader-prev-btn", () => playReaderFrom(Math.max(0, readerIdx - 1)));
    bindClick("reader-next-btn", () => playReaderFrom(readerIdx + 1));

    // Direct one-tap website downloads (saves immediately to device Downloads)
    bindClick("landing-download-btn", downloadSelfWebsite);
    bindClick("header-direct-download-btn", downloadSelfWebsite);
    bindClick("strip-download-btn", downloadSelfWebsite);
    bindClick("companion-direct-download-btn", downloadSelfWebsite);
    bindClick("modal-direct-html-btn", downloadSelfWebsite);

    // Export modal & PWA install controls
    bindClick("header-export-btn", openDownloadModal);
    bindClick("companion-download-btn", openDownloadModal);
    bindClick("download-close-btn", () => $("download-modal").classList.add("hidden"));
    document.querySelectorAll("[data-export]").forEach((b) => {
      b.onclick = () => exportAll(b.dataset.export);
    });
    bindClick("header-install-btn", triggerInstall);
    bindClick("modal-install-btn", triggerInstall);

    // Fullscreen controls
    bindClick("header-fullscreen-btn", toggleFullscreen);
    bindClick("companion-fullscreen-btn", toggleFullscreen);

    // Imagine Image/Video mode toggle & Veo controls
    document.querySelectorAll("[data-media-mode]").forEach((b) => {
      b.onclick = () => {
        const mode = b.dataset.mediaMode;
        document.querySelectorAll("[data-media-mode]").forEach((c) => c.classList.toggle("active", c === b));
        $("imagine-image-panel")?.classList.toggle("hidden", mode !== "image");
        $("imagine-video-panel")?.classList.toggle("hidden", mode !== "video");
      };
    });
    bindClick("video-generate-btn", handleGenerateVideo);
    bindClick("video-cancel-btn", () => { videoCancelled = true; });

    // Folder & File Analysis controls
    const filesIn = $("analyze-files-input");
    if (filesIn) filesIn.onchange = (e) => { handlePickedFiles(e.target.files); e.target.value = ""; };
    const folderIn = $("analyze-folder-input");
    if (folderIn) folderIn.onchange = (e) => { handlePickedFiles(e.target.files); e.target.value = ""; };
    bindClick("analyze-clear-btn", () => {
      selectedFiles = [];
      lastAnalysisText = "";
      renderSelectedFiles();
      $("analyze-result-card")?.classList.add("hidden");
    });
    document.querySelectorAll("[data-analyze-prompt]").forEach((b) => {
      b.onclick = () => {
        $("analyze-question-input").value = b.dataset.analyzePrompt;
      };
    });
    bindClick("analyze-run-btn", handleAnalyzeFiles);
    bindClick("analyze-read-btn", () => openReader("Analysis Reader", lastAnalysisText));
    bindClick("analyze-copy-btn", () => lastAnalysisText && copyText(lastAnalysisText));
    bindClick("analyze-download-btn", () => {
      if (lastAnalysisText) downloadText(lastAnalysisText, "aether_analysis_report.md", "text/markdown");
    });

    // Settings controls
    bindClick("header-settings-btn", () => {
      renderThemeList();
      $("settings-modal").classList.remove("hidden");
    });
    $("settings-close-btn").onclick = () => $("settings-modal").classList.add("hidden");
    $("save-settings-btn").onclick = () => {
      state.apiKey = $("api-key-input").value.trim();
      state.textModel = $("text-model-input").value.trim().replace(/^models\//, "") || "gemini-3.5-flash-lite";
      state.imageModel = $("image-model-input").value.trim().replace(/^models\//, "") || "gemini-nano-banana-2.1";
      if ($("video-model-input")) {
        state.videoModel = $("video-model-input").value.trim().replace(/^models\//, "") || "veo-3.1-generate-preview";
      }
      if (!state.isGuest) persist();
      renderChat();
      $("settings-modal").classList.add("hidden");
      showToast("Settings saved locally in this browser.");
    };
    $("switch-profile-btn").onclick = () => {
      $("settings-modal").classList.add("hidden");
      returnToGate();
    };
  }

  document.addEventListener("DOMContentLoaded", init);
})();
