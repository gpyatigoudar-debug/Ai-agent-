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
    imagine: ["Image Studio", () => state.isGuest ? "Locked in Guest Mode" : `${state.imageModel} · Direct PNG download`],
    voice: ["Voice Studio", () => "3D talking avatar · Web Speech TTS · Mic check"],
    vault: ["Local Vault", () => state.isGuest ? "Saving disabled in Guest Mode" : `${state.entries.length} saved · ${state.folders.length} folder(s)`],
    insights: ["Live Insights", () => "Live chart with embedded images · Customer Q&A"]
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
    textModel: "gemini-2.5-flash",
    imageModel: "imagen-3.0-generate-002",
    voiceRate: 1.0,
    voicePitch: 1.0,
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
  let avatarYaw = 0.25;
  let avatarPitch = 0.08;
  let toastTimer = null;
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
        voiceRate: state.voiceRate,
        voicePitch: state.voicePitch,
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
    const model = encodeURIComponent((state.textModel || "gemini-2.5-flash").trim());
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

  async function callGeminiImage(prompt, ratio) {
    if (state.isGuest) throw new Error("Sign in required to create images.");
    if (!navigator.onLine) throw new Error("Offline — reconnect to generate images.");
    if (!state.apiKey.trim()) throw new Error("Enter your Gemini API key in Themes & Settings to generate images.");
    const model = encodeURIComponent((state.imageModel || "imagen-3.0-generate-002").trim());
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:predict`;
    const res = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": state.apiKey.trim()
      },
      body: JSON.stringify({
        instances: [{ prompt }],
        parameters: { sampleCount: 1, aspectRatio: ratio }
      })
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data?.error?.message || `Image API error (${res.status})`);
    const b64 = data?.predictions?.[0]?.bytesBase64Encoded;
    if (!b64) throw new Error("No image data returned by the selected image model.");
    return `data:image/png;base64,${b64}`;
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
    const btn = $("imagine-generate-btn");
    const stage = $("imagine-output");
    btn.disabled = true;
    btn.textContent = "Generating…";
    stage.textContent = "";
    const msg = document.createElement("p");
    msg.className = "muted-center";
    msg.textContent = `Rendering ${ratio} image with ${state.imageModel}…`;
    stage.appendChild(msg);
    const start = performance.now();
    try {
      const dataUrl = await callGeminiImage(prompt, ratio);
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
  function speakText(text, onEnd) {
    if (!("speechSynthesis" in window)) {
      showToast("Speech synthesis is not supported in this browser.");
      return;
    }
    window.speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.rate = state.voiceRate;
    u.pitch = state.voicePitch;
    u.onstart = () => { isSpeaking = true; };
    u.onend = () => {
      isSpeaking = false;
      if (onEnd) onEnd();
    };
    u.onerror = () => { isSpeaking = false; };
    window.speechSynthesis.speak(u);
  }

  function stopAllAudio() {
    readerActive = false;
    isSpeaking = false;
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

  function drawAvatar(canvas, t) {
    if (!canvas || canvas.offsetParent === null) return;
    const ctx = canvas.getContext("2d");
    const w = canvas.width;
    const h = canvas.height;
    const cx = w / 2;
    const cy = h / 2;
    const r = Math.min(w, h) * 0.31;
    const cs = getComputedStyle(document.documentElement);
    const primary = cs.getPropertyValue("--primary").trim() || "#22D3EE";
    const secondary = cs.getPropertyValue("--secondary").trim() || "#818CF8";

    ctx.clearRect(0, 0, w, h);

    // Glow halo
    const grad = ctx.createRadialGradient(cx, cy, r * 0.2, cx, cy, r * 1.9);
    grad.addColorStop(0, hexToRgba(primary, isSpeaking ? 0.26 : 0.14));
    grad.addColorStop(1, "transparent");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    const yaw = avatarYaw + Math.sin(t * 0.55) * 0.14;
    const pitch = avatarPitch + Math.cos(t * 0.45) * 0.06;
    const project = (x, y, z) => {
      const x1 = x * Math.cos(yaw) + z * Math.sin(yaw);
      const z1 = -x * Math.sin(yaw) + z * Math.cos(yaw);
      const y2 = y * Math.cos(pitch) - z1 * Math.sin(pitch);
      const z2 = y * Math.sin(pitch) + z1 * Math.cos(pitch);
      const scale = 3.2 / (3.2 - z2 * 0.7);
      return { x: cx + x1 * r * scale, y: cy + y2 * r * scale, z: z2 };
    };

    // Gyroscopic rings
    ctx.strokeStyle = hexToRgba(secondary, 0.45);
    ctx.lineWidth = 1.5;
    for (let ring = 0; ring < 2; ring++) {
      ctx.beginPath();
      for (let i = 0; i <= 48; i++) {
        const a = (i / 48) * Math.PI * 2;
        const speed = t * (ring === 0 ? 0.6 : -0.45);
        const rx = Math.cos(a) * 1.48;
        const ry = Math.sin(a) * (ring === 0 ? 0.42 : 1.15) * Math.sin(speed);
        const rz = Math.sin(a) * 1.48;
        const p = project(rx, ry, rz);
        i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y);
      }
      ctx.stroke();
    }

    // Wireframe geodesic sphere head
    ctx.strokeStyle = hexToRgba(primary, 0.42);
    ctx.lineWidth = 1.1;
    for (let lat = -2; lat <= 2; lat++) {
      const phi = (lat / 3) * (Math.PI / 2);
      ctx.beginPath();
      for (let i = 0; i <= 28; i++) {
        const th = (i / 28) * Math.PI * 2;
        const p = project(Math.cos(phi) * Math.cos(th), Math.sin(phi) * 1.08, Math.cos(phi) * Math.sin(th));
        i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y);
      }
      ctx.stroke();
    }
    for (let lon = 0; lon < 8; lon++) {
      const th = (lon / 8) * Math.PI * 2;
      ctx.beginPath();
      for (let i = 0; i <= 20; i++) {
        const phi = -Math.PI / 2 + (i / 20) * Math.PI;
        const p = project(Math.cos(phi) * Math.cos(th), Math.sin(phi) * 1.08, Math.cos(phi) * Math.sin(th));
        i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y);
      }
      ctx.stroke();
    }

    // Blinking visor eyes
    const blink = (Math.sin(t * 0.9) > 0.985) ? 0.12 : 1;
    const leftEye = project(-0.32, -0.15, 0.96);
    const rightEye = project(0.32, -0.15, 0.96);
    ctx.fillStyle = isThinking ? secondary : primary;
    [leftEye, rightEye].forEach((eye) => {
      if (eye.z < -0.2) return;
      ctx.beginPath();
      ctx.ellipse(eye.x, eye.y, r * 0.13, r * 0.08 * blink, 0, 0, Math.PI * 2);
      ctx.fill();
    });

    // Articulated 9-bar lip-sync mouth
    const amp = isSpeaking
      ? 0.45 + 0.55 * Math.abs(Math.sin(t * 14))
      : micActive
        ? Math.max(0.12, micLevel)
        : 0.08;
    for (let i = -4; i <= 4; i++) {
      const mx = i * 0.1;
      const barH = (0.04 + amp * (0.2 - Math.abs(i) * 0.02)) * (0.8 + 0.2 * Math.sin(t * 18 + i));
      const pTop = project(mx, 0.34 - barH, 0.95);
      const pBot = project(mx, 0.34 + barH, 0.95);
      if (pTop.z < -0.2) continue;
      ctx.strokeStyle = primary;
      ctx.lineWidth = Math.max(2, r * 0.045);
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(pTop.x, pTop.y);
      ctx.lineTo(pBot.x, pBot.y);
      ctx.stroke();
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
      fetch("./icon.svg").then((r) => r.text()).catch(() => "")
    ])
      .then(([css, js, svg]) => {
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
    $("text-model-input").value = state.textModel || "gemini-2.5-flash";
    $("image-model-input").value = state.imageModel || "imagen-3.0-generate-002";
    $("persona-select").value = state.persona || "General Assistant";
    document.querySelectorAll("#tab-chat .filter-chip").forEach((c) => {
      c.classList.toggle("active", c.dataset.mode === state.modelMode);
    });
    $("voice-rate-slider").value = String(state.voiceRate ?? 1.0);
    $("voice-rate-val").textContent = `${Number(state.voiceRate ?? 1.0).toFixed(2)}x`;
    $("voice-pitch-slider").value = String(state.voicePitch ?? 1.0);
    $("voice-pitch-val").textContent = Number(state.voicePitch ?? 1.0).toFixed(2);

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
          model: "browser-tts",
          folderId: state.folders[0]?.id || null,
          tags: ["voice", "tts"],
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
    $("speaker-test-btn").onclick = () => speakText("Aether Studio voice check complete. Speed, pitch, and speakers are working.");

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

    // Settings controls
    bindClick("header-settings-btn", () => {
      renderThemeList();
      $("settings-modal").classList.remove("hidden");
    });
    $("settings-close-btn").onclick = () => $("settings-modal").classList.add("hidden");
    $("save-settings-btn").onclick = () => {
      state.apiKey = $("api-key-input").value.trim();
      state.textModel = $("text-model-input").value.trim() || "gemini-2.5-flash";
      state.imageModel = $("image-model-input").value.trim() || "imagen-3.0-generate-002";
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
