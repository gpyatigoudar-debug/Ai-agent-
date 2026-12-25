(() => {
  "use strict";

  const $ = (id) => document.getElementById(id);
  const bridge = () => window.AetherBridge || {};
  const toast = (msg) => bridge().toast?.(msg);

  // ---------- 1. UNIVERSAL MULTILINGUAL LANGUAGE LIST ----------
  const WORLD_LANGUAGES = [
    ["auto", "Auto-Detect Language"],
    ["English", "English"],
    ["Hindi", "हिन्दी (Hindi)"],
    ["Kannada", "ಕನ್ನಡ (Kannada)"],
    ["Tamil", "தமிழ் (Tamil)"],
    ["Telugu", "తెలుగు (Telugu)"],
    ["Malayalam", "മലയാളം (Malayalam)"],
    ["Bengali", "বাংলা (Bengali)"],
    ["Marathi", "मराठी (Marathi)"],
    ["Gujarati", "ગુજરાતી (Gujarati)"],
    ["Punjabi", "ਪੰਜਾਬੀ (Punjabi)"],
    ["Urdu", "اردو (Urdu)"],
    ["Odia", "ଓଡ଼ିଆ (Odia)"],
    ["Assamese", "অসমীয়া (Assamese)"],
    ["Sanskrit", "संस्कृतम् (Sanskrit)"],
    ["Nepali", "नेपाली (Nepali)"],
    ["Sinhala", "සිංහල (Sinhala)"],
    ["Konkani", "कोंकणी (Konkani)"],
    ["Tulu", "ತುಳು (Tulu)"],
    ["Spanish", "Español (Spanish)"],
    ["French", "Français (French)"],
    ["German", "Deutsch (German)"],
    ["Italian", "Italiano (Italian)"],
    ["Portuguese", "Português (Portuguese)"],
    ["Dutch", "Nederlands (Dutch)"],
    ["Russian", "Русский (Russian)"],
    ["Ukrainian", "Українська (Ukrainian)"],
    ["Polish", "Polski (Polish)"],
    ["Turkish", "Türkçe (Turkish)"],
    ["Arabic", "العربية (Arabic)"],
    ["Persian", "فارسی (Persian)"],
    ["Hebrew", "עברית (Hebrew)"],
    ["Chinese (Simplified)", "中文简体 (Chinese)"],
    ["Chinese (Traditional)", "中文繁體 (Chinese Trad.)"],
    ["Japanese", "日本語 (Japanese)"],
    ["Korean", "한국어 (Korean)"],
    ["Thai", "ไทย (Thai)"],
    ["Vietnamese", "Tiếng Việt (Vietnamese)"],
    ["Indonesian", "Bahasa Indonesia"],
    ["Malay", "Bahasa Melayu"],
    ["Filipino", "Filipino / Tagalog"],
    ["Swahili", "Kiswahili (Swahili)"],
    ["Greek", "Ελληνικά (Greek)"],
    ["Swedish", "Svenska (Swedish)"],
    ["Norwegian", "Norsk (Norwegian)"],
    ["Danish", "Dansk (Danish)"],
    ["Finnish", "Suomi (Finnish)"],
    ["Czech", "Čeština (Czech)"],
    ["Hungarian", "Magyar (Hungarian)"],
    ["Romanian", "Română (Romanian)"],
    ["custom", "Other / Any Language…"]
  ];

  function populateLanguageSelectors() {
    document.querySelectorAll(".lang-select").forEach((sel) => {
      sel.textContent = "";
      WORLD_LANGUAGES.forEach(([val, label]) => {
        const opt = document.createElement("option");
        opt.value = val;
        opt.textContent = label;
        sel.appendChild(opt);
      });
      const current = bridge().getAiLanguage?.() || "auto";
      const hasOpt = WORLD_LANGUAGES.some(([v]) => v === current);
      sel.value = hasOpt ? current : (current === "auto" ? "auto" : "custom");
    });

    const syncLangChange = (val, sourceId) => {
      if (val === "custom") {
        if (sourceId === "global-lang-select") $("global-lang-custom")?.classList.remove("hidden");
        if (sourceId === "song-lang-select") $("song-lang-custom-group")?.classList.remove("hidden");
        return;
      }
      $("global-lang-custom")?.classList.add("hidden");
      $("song-lang-custom-group")?.classList.add("hidden");
      document.querySelectorAll(".lang-select").forEach((other) => { other.value = val; });
      bridge().setAiLanguage?.(val);
    };

    document.querySelectorAll(".lang-select").forEach((sel) => {
      sel.addEventListener("change", () => syncLangChange(sel.value, sel.id));
    });

    $("global-lang-custom")?.addEventListener("input", (e) => {
      const custom = e.target.value.trim();
      if (custom) {
        if ($("song-lang-custom")) $("song-lang-custom").value = custom;
        bridge().setAiLanguage?.(custom);
      }
    });
    $("song-lang-custom")?.addEventListener("input", (e) => {
      const custom = e.target.value.trim();
      if (custom) {
        if ($("global-lang-custom")) $("global-lang-custom").value = custom;
        bridge().setAiLanguage?.(custom);
      }
    });
  }

  function getSelectedSongLanguage() {
    const sel = $("song-lang-select")?.value || "auto";
    if (sel === "custom") return ($("song-lang-custom")?.value || "").trim() || "English";
    if (sel === "auto") {
      const global = bridge().getAiLanguage?.() || "auto";
      return global === "auto" ? "the same language as the script" : global;
    }
    return sel;
  }

  // ---------- 2. ALL VOICES LIBRARY (24 PRESETS + ALL OS/BROWSER VOICES) ----------
  function renderPresetVoicesGrid() {
    const grid = $("voice-presets-grid");
    if (!grid) return;
    const query = ($("all-voices-search")?.value || "").trim().toLowerCase();
    const presets = bridge().getAllVoicePresets?.() || [];
    const activeId = bridge().getVoiceProfile?.() || "girl";
    grid.textContent = "";

    const filtered = presets.filter((p) => {
      if (!query) return true;
      return `${p.label} ${p.tag || ""} ${p.id}`.toLowerCase().includes(query);
    });

    if (!filtered.length) {
      const empty = document.createElement("p");
      empty.className = "helper-text";
      empty.textContent = "No presets matched your search.";
      grid.appendChild(empty);
      return;
    }

    filtered.forEach((p) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = `preset-voice-card${p.id === activeId ? " active" : ""}`;
      const title = document.createElement("strong");
      title.textContent = p.label;
      const sub = document.createElement("span");
      sub.textContent = p.tag || `${p.rate.toFixed(2)}x · p${p.pitch.toFixed(2)}`;
      btn.append(title, sub);
      btn.onclick = () => {
        bridge().setSystemVoice?.("");
        if ($("system-voices-select")) $("system-voices-select").value = "";
        bridge().setVoiceProfile?.(p.id);
        renderPresetVoicesGrid();
        syncSongVoiceSelect();
        bridge().speak?.(p.sample || `Hello, I am ${p.label}.`);
      };
      grid.appendChild(btn);
    });
  }

  function populateSystemVoicesUI() {
    const allVoices = bridge().getSystemVoices?.() || [];
    const langFilterSel = $("all-voices-lang-filter");
    const sysSel = $("system-voices-select");
    const badge = $("sys-voices-count");

    if (badge) {
      badge.textContent = allVoices.length
        ? `24 Presets + ${allVoices.length} OS Voices`
        : "24 Presets Ready";
    }

    const langs = Array.from(new Set(allVoices.map((v) => v.lang || "unknown"))).sort();
    if (langFilterSel) {
      const prev = langFilterSel.value || "all";
      langFilterSel.textContent = "";
      const allOpt = document.createElement("option");
      allOpt.value = "all";
      allOpt.textContent = `All Installed Languages (${langs.length})`;
      langFilterSel.appendChild(allOpt);
      langs.forEach((lng) => {
        const opt = document.createElement("option");
        opt.value = lng;
        opt.textContent = `${lng} (${allVoices.filter((v) => v.lang === lng).length})`;
        langFilterSel.appendChild(opt);
      });
      if (prev === "all" || langs.includes(prev)) langFilterSel.value = prev;
    }

    const filterLang = langFilterSel?.value || "all";
    const visible = filterLang === "all" ? allVoices : allVoices.filter((v) => v.lang === filterLang);

    if (sysSel) {
      const currentName = bridge().getVoiceState?.().systemVoiceName || "";
      sysSel.textContent = "";
      const autoOpt = document.createElement("option");
      autoOpt.value = "";
      autoOpt.textContent = "Auto-Match Best Voice for Language & Preset";
      sysSel.appendChild(autoOpt);
      visible.forEach((v) => {
        const opt = document.createElement("option");
        opt.value = v.name;
        opt.textContent = `${v.name} — [${v.lang}]`;
        sysSel.appendChild(opt);
      });
      sysSel.value = currentName;
    }

    syncSongVoiceSelect();
  }

  function syncSongVoiceSelect() {
    const sel = $("song-voice-select");
    if (!sel) return;
    const prev = sel.value;
    const presets = bridge().getAllVoicePresets?.() || [];
    const sysVoices = bridge().getSystemVoices?.() || [];
    sel.textContent = "";

    const pGroup = document.createElement("optgroup");
    pGroup.label = "24 Stylized Vocal Presets";
    presets.forEach((p) => {
      const opt = document.createElement("option");
      opt.value = `preset:${p.id}`;
      opt.textContent = `${p.label} — ${p.tag || ""}`;
      pGroup.appendChild(opt);
    });
    sel.appendChild(pGroup);

    if (sysVoices.length) {
      const sGroup = document.createElement("optgroup");
      sGroup.label = `All Installed OS / Language Voices (${sysVoices.length})`;
      sysVoices.forEach((v) => {
        const opt = document.createElement("option");
        opt.value = `sys:${v.name}`;
        opt.textContent = `${v.name} [${v.lang}]`;
        sGroup.appendChild(opt);
      });
      sel.appendChild(sGroup);
    }

    if (prev && Array.from(sel.options).some((o) => o.value === prev)) {
      sel.value = prev;
    } else {
      const active = bridge().getVoiceProfile?.() || "pop_singer";
      sel.value = presets.some((p) => p.id === active) ? `preset:${active}` : (sel.options[0]?.value || "");
    }
  }

  function resolveSongVoiceOptions() {
    const val = $("song-voice-select")?.value || "";
    const presets = bridge().getAllVoicePresets?.() || [];
    if (val.startsWith("sys:")) {
      const sysName = val.slice(4);
      const basePreset = presets.find((p) => p.id === bridge().getVoiceProfile?.()) || { rate: 0.96, pitch: 1.05 };
      return { systemVoiceName: sysName, rate: basePreset.rate, pitch: basePreset.pitch };
    }
    const presetId = val.startsWith("preset:") ? val.slice(7) : (bridge().getVoiceProfile?.() || "pop_singer");
    const found = presets.find((p) => p.id === presetId) || { id: "girl", rate: 1.0, pitch: 1.24 };
    return { presetId: found.id, rate: found.rate, pitch: found.pitch };
  }

  // ---------- 3. SONG STUDIO (SCRIPT → LYRICS + REAL STEREO WAV + LIVE KARAOKE) ----------
  const SCALES = {
    C_major: [261.63, 293.66, 329.63, 349.23, 392.00, 440.00, 493.88, 523.25],
    G_major: [196.00, 220.00, 246.94, 261.63, 293.66, 329.63, 369.99, 392.00],
    F_major: [174.61, 196.00, 220.00, 233.08, 261.63, 293.66, 329.63, 349.23],
    A_minor: [220.00, 246.94, 261.63, 293.66, 329.63, 349.23, 392.00, 440.00],
    D_minor: [146.83, 164.81, 174.61, 196.00, 220.00, 233.08, 261.63, 293.66],
    pentatonic: [261.63, 293.66, 329.63, 392.00, 440.00, 523.25, 587.33, 659.25],
    raga: [220.00, 233.08, 277.18, 293.66, 329.63, 349.23, 415.30, 440.00] // Raga Bhairav flavor
  };

  const GENRE_CONFIG = {
    pop: { chords: [0, 4, 5, 3], kick: [1, 0, 0, 0, 1, 0, 0, 0], snare: [0, 0, 1, 0, 0, 0, 1, 0], hat: 1, padWave: "triangle", leadWave: "sawtooth" },
    melody: { chords: [0, 5, 3, 4], kick: [1, 0, 0, 0, 0, 0, 0, 0], snare: [0, 0, 0, 0, 1, 0, 0, 0], hat: 0.35, padWave: "sine", leadWave: "triangle" },
    indian: { chords: [0, 1, 4, 0], kick: [1, 0, 0, 1, 0, 0, 1, 0], snare: [0, 0, 1, 0, 0, 1, 0, 1], hat: 0.85, padWave: "triangle", leadWave: "sawtooth" },
    rap: { chords: [0, 0, 5, 4], kick: [1, 0, 0, 1, 0, 0, 1, 0], snare: [0, 0, 1, 0, 0, 0, 1, 0], hat: 1, padWave: "square", leadWave: "square" },
    lofi: { chords: [0, 3, 5, 4], kick: [1, 0, 0, 0, 0, 0, 1, 0], snare: [0, 0, 1, 0, 0, 0, 1, 0], hat: 0.55, padWave: "sine", leadWave: "triangle" },
    edm: { chords: [0, 4, 5, 3], kick: [1, 0, 1, 0, 1, 0, 1, 0], snare: [0, 0, 1, 0, 0, 0, 1, 0], hat: 1, padWave: "sawtooth", leadWave: "sawtooth" },
    rock: { chords: [0, 3, 4, 0], kick: [1, 0, 0, 1, 1, 0, 0, 0], snare: [0, 0, 1, 0, 0, 0, 1, 0], hat: 0.9, padWave: "sawtooth", leadWave: "square" },
    classical: { chords: [0, 4, 3, 4], kick: [0, 0, 0, 0, 0, 0, 0, 0], snare: [0, 0, 0, 0, 0, 0, 0, 0], hat: 0.15, padWave: "sine", leadWave: "triangle" },
    lullaby: { chords: [0, 3, 4, 0], kick: [0, 0, 0, 0, 0, 0, 0, 0], snare: [0, 0, 0, 0, 0, 0, 0, 0], hat: 0.0, padWave: "sine", leadWave: "sine" },
    acoustic: { chords: [0, 4, 5, 3], kick: [1, 0, 0, 0, 0, 0, 0, 0], snare: [0, 0, 0, 0, 1, 0, 0, 0], hat: 0.5, padWave: "triangle", leadWave: "triangle" }
  };

  let songPlaying = false;
  let songStopToken = 0;
  let liveSongCtx = null;
  let liveSongAnalyser = null;
  let liveSongTimer = null;
  let songVizRaf = null;

  function setSongStatus(text) {
    const pill = $("song-status-pill");
    if (pill) pill.textContent = text;
  }

  function parseLyricLines(raw) {
    return String(raw || "")
      .split(/\r?\n/)
      .map((ln) => ln.trim())
      .filter(Boolean)
      .map((ln) => ({
        text: ln,
        isSection: /^\[.+\]$/.test(ln)
      }));
  }

  function renderKaraoke(lines, activeIdx = -1) {
    const box = $("song-karaoke-box");
    if (!box) return;
    box.textContent = "";
    if (!lines.length) {
      const p = document.createElement("p");
      p.className = "muted-center";
      p.textContent = "Write lyrics from your script above (or paste your own lyrics below), then tap Sing Song Live!";
      box.appendChild(p);
      return;
    }
    lines.forEach((ln, idx) => {
      const el = document.createElement("div");
      el.className = `karaoke-line${ln.isSection ? " section" : ""}${idx === activeIdx ? " active" : ""}`;
      el.textContent = ln.text;
      box.appendChild(el);
      if (idx === activeIdx) el.scrollIntoView({ block: "nearest", behavior: "smooth" });
    });
  }

  async function writeSongFromScript() {
    const script = ($("song-script-input")?.value || "").trim();
    if (!script) {
      toast("Describe your song story or script first!");
      return;
    }
    const lang = getSelectedSongLanguage();
    const genre = $("song-genre")?.value || "pop";
    const bpm = $("song-bpm")?.value || "108";
    const btn = $("song-write-btn");
    btn.disabled = true;
    btn.textContent = "Writing Lyrics…";
    setSongStatus("WRITING…");

    try {
      let lyrics = "";
      if (bridge().getApiKey?.()) {
        lyrics = await bridge().callGeminiText(
          `Write an original, catchy, emotional song directly connected to the user's script.\n\nScript: "${script}"\nLanguage: ${lang} (write ALL lyrics natively in ${lang}!)\nGenre: ${genre}\nTempo: ${bpm} BPM\n\nFormat STRICTLY with section headers [Verse 1], [Chorus], [Verse 2], [Bridge], [Outro]. Keep every line musical, rhythmic, easy to sing (6–10 words per line). Output ONLY the song lyrics, no explanations.`
        );
      } else {
        // Offline / no-key fallback structured song built directly from user's script
        const clean = script.replace(/[.!?]+$/, "");
        lyrics = `[Verse 1]\n${clean}\nEvery step we take shines bright tonight\nHolding every dream inside the light\n\n[Chorus]\nRise up high, hear the melody call\n${clean.slice(0, 48)}\nNothing stops our rhythm as we sing\nFeel the music flowing through everything\n\n[Verse 2]\nThrough the quiet shadows into morning gold\nEvery single story waiting to be told\nKeep the beat alive, let the chorus soar\nWe are stronger now than ever before\n\n[Outro]\nOoh, hear it echo soft and clear\n${clean.slice(0, 44)}`;
        toast("Created structured song locally! Add your free Gemini API key in Settings for AI lyrics in ANY language.");
      }

      if ($("song-lyrics-output")) $("song-lyrics-output").value = lyrics;
      renderKaraoke(parseLyricLines(lyrics), -1);
      setSongStatus("LYRICS READY");
      return lyrics;
    } catch (err) {
      toast(err.message);
      setSongStatus("ERROR");
      return "";
    } finally {
      btn.disabled = false;
      btn.textContent = "✨ Write Lyrics Only";
    }
  }

  async function autoCreateCompleteMelodySong() {
    const scriptEl = $("song-script-input");
    let script = (scriptEl?.value || "").trim();
    if (!script) {
      const langPick = getSelectedSongLanguage();
      script = langPick.toLowerCase().includes("kannada")
        ? "ನಕ್ಷತ್ರಗಳ ಬೆಳಕಿನಲ್ಲಿ ಕನಸುಗಳ ಪಯಣ, ಹೃದಯದ ಮಧುರ ಹಾಡು"
        : "A heartfelt melodious song about chasing bright dreams under starry skies with hope and joy";
      if (scriptEl) scriptEl.value = script;
    }

    const detected = bridge().detectScriptLangPrefix?.(script) || "";
    const langSel = getSelectedSongLanguage().toLowerCase();
    const isIndic = ["kn", "hi", "ta", "te", "ml", "bn", "mr", "gu", "pa"].includes(detected)
      || /kannada|hindi|tamil|telugu|malayalam|bengali|marathi|indian/.test(langSel);

    // Fix lush melody, rhythm & tune automatically without asking user
    if ($("song-genre")) $("song-genre").value = isIndic ? "indian" : "melody";
    if ($("song-scale")) $("song-scale").value = isIndic ? "raga" : "A_minor";
    if ($("song-bpm")) {
      $("song-bpm").value = isIndic ? "92" : "96";
      if ($("song-bpm-val")) $("song-bpm-val").textContent = `${$("song-bpm").value} BPM`;
    }
    if ($("song-fx-autotune")) $("song-fx-autotune").checked = true;
    if ($("song-fx-reverb")) $("song-fx-reverb").checked = true;

    const btn = $("song-auto-melody-btn");
    if (btn) {
      btn.disabled = true;
      btn.textContent = "🎵 Creating Melody Song…";
    }
    try {
      const lyrics = await writeSongFromScript();
      if (lyrics) {
        toast("Fixed rhythm, chords & melody — singing your song now!");
        playSongLive();
      }
    } finally {
      if (btn) {
        btn.disabled = false;
        btn.textContent = "🎵 Auto-Create Complete Melody Song";
      }
    }
  }

  function createNoiseBuffer(ctx) {
    const buf = ctx.createBuffer(1, ctx.sampleRate * 0.25, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    return buf;
  }

  function createReverbImpulse(ctx, seconds = 1.6) {
    const len = Math.floor(ctx.sampleRate * seconds);
    const buf = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const d = buf.getChannelData(ch);
      for (let i = 0; i < len; i++) {
        d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 2.6);
      }
    }
    return buf;
  }

  function scheduleSongOnContext(ctx, destination, durationSec, genreKey, scaleKey, bpm, useLeadSynth, useReverb) {
    const cfg = GENRE_CONFIG[genreKey] || GENRE_CONFIG.pop;
    const scale = SCALES[scaleKey] || SCALES.C_major;
    const noiseBuf = createNoiseBuffer(ctx);

    const master = ctx.createGain();
    master.gain.value = 0.72;

    if (useReverb && ctx.createConvolver) {
      const conv = ctx.createConvolver();
      conv.buffer = createReverbImpulse(ctx, 1.5);
      const wet = ctx.createGain();
      wet.gain.value = 0.22;
      master.connect(conv);
      conv.connect(wet);
      wet.connect(destination);
    }
    master.connect(destination);

    const beatDur = 60 / Math.max(65, Math.min(155, bpm));
    const eighthDur = beatDur / 2;
    const totalEighths = Math.ceil(durationSec / eighthDur);
    const totalBars = Math.max(1, Math.ceil(totalEighths / 8));
    // Smooth singable motifs (Verse motif vs soaring Chorus motif)
    const verseMelody = [0, 1, 2, 4, 2, 1, 0, -1, 0, 2, 3, 2, 1, 2, 4, 2];
    const chorusMelody = [4, 5, 7, 5, 4, 2, 4, 5, 7, 6, 5, 4, 2, 4, 5, 4];

    for (let s = 0; s < totalEighths; s++) {
      const t = s * eighthDur;
      const barIdx = Math.floor(s / 8);
      const stepInBar = s % 8;
      const pct = barIdx / totalBars;
      const section = pct < 0.09 ? "intro" : pct < 0.34 ? "verse" : pct < 0.62 ? "chorus" : pct < 0.78 ? "bridge" : pct < 0.90 ? "chorus" : "outro";
      const isChorus = section === "chorus";
      const isSoft = section === "intro" || section === "outro";

      const rootIdx = cfg.chords[barIdx % cfg.chords.length];
      const rootFreq = scale[rootIdx % scale.length];

      // Lush detuned warm chord pad + sub-bass at bar start
      if (stepInBar === 0) {
        const chordDur = eighthDur * 8;
        const chordDegs = [0, 2, 4, isChorus ? 6 : 0];
        chordDegs.forEach((off, ci) => {
          const f = scale[(rootIdx + off) % scale.length] * (ci === 3 ? 2 : 1);
          const osc = ctx.createOscillator();
          const osc2 = ctx.createOscillator();
          const filter = ctx.createBiquadFilter();
          const g = ctx.createGain();
          osc.type = cfg.padWave;
          osc2.type = "sine";
          osc.frequency.setValueAtTime(f, t);
          osc2.frequency.setValueAtTime(f * 1.003, t); // warm chorus width
          filter.type = "lowpass";
          filter.frequency.value = isChorus ? 2200 : (genreKey === "lofi" ? 760 : 1500);
          g.gain.setValueAtTime(0.001, t);
          g.gain.linearRampToValueAtTime(isChorus ? 0.085 : 0.065, t + 0.14);
          g.gain.exponentialRampToValueAtTime(0.001, t + chordDur);
          osc.connect(filter); osc2.connect(filter); filter.connect(g); g.connect(master);
          osc.start(t); osc2.start(t);
          osc.stop(t + chordDur + 0.05); osc2.stop(t + chordDur + 0.05);
        });

        const bass = ctx.createOscillator();
        const bg = ctx.createGain();
        bass.type = "triangle";
        bass.frequency.setValueAtTime(rootFreq * 0.5, t);
        bg.gain.setValueAtTime(0.001, t);
        bg.gain.linearRampToValueAtTime(isChorus ? 0.28 : 0.21, t + 0.03);
        bg.gain.exponentialRampToValueAtTime(0.001, t + chordDur * 0.94);
        bass.connect(bg); bg.connect(master);
        bass.start(t); bass.stop(t + chordDur);
      }

      // Plucked melodious arpeggio backing (makes every song sound musical!)
      if (stepInBar % 2 === 0 || isChorus) {
        const arpOffsets = [0, 2, 4, 2, 5, 4, 2, 4];
        const arpFreq = scale[(rootIdx + arpOffsets[stepInBar]) % scale.length] * (isChorus ? 2 : 1);
        const arp = ctx.createOscillator();
        const af = ctx.createBiquadFilter();
        const ag = ctx.createGain();
        arp.type = "triangle";
        arp.frequency.setValueAtTime(arpFreq, t);
        af.type = "lowpass";
        af.frequency.setValueAtTime(2400, t);
        af.frequency.exponentialRampToValueAtTime(600, t + eighthDur * 1.4);
        ag.gain.setValueAtTime(0.001, t);
        ag.gain.linearRampToValueAtTime(isSoft ? 0.035 : (isChorus ? 0.065 : 0.05), t + 0.015);
        ag.gain.exponentialRampToValueAtTime(0.001, t + eighthDur * 1.5);
        arp.connect(af); af.connect(ag); ag.connect(master);
        arp.start(t); arp.stop(t + eighthDur * 1.6);
      }

      // Expressive flute/bell vocal melody lead with gentle glide & vibrato
      const pattern = isChorus ? chorusMelody : verseMelody;
      const noteStep = pattern[s % pattern.length];
      if (useLeadSynth && !isSoft && noteStep >= 0 && (stepInBar % 2 === 0 || (isChorus && s % 5 === 2))) {
        const deg = (rootIdx + noteStep) % scale.length;
        const freq = scale[deg] * (isChorus ? 2 : (genreKey === "lullaby" || genreKey === "melody" ? 1 : (stepInBar === 4 ? 2 : 1)));
        const lead = ctx.createOscillator();
        const harm = ctx.createOscillator();
        const formant = ctx.createBiquadFilter();
        const lg = ctx.createGain();
        lead.type = genreKey === "indian" || genreKey === "melody" ? "triangle" : cfg.leadWave;
        harm.type = "sine";
        lead.frequency.setValueAtTime(freq * 0.992, t);
        lead.frequency.exponentialRampToValueAtTime(freq, t + 0.05); // expressive vocal glide
        harm.frequency.setValueAtTime(freq * 0.5, t);
        const vib = ctx.createOscillator();
        const vibG = ctx.createGain();
        vib.frequency.value = 5.2;
        vibG.gain.value = freq * 0.011;
        vib.connect(vibG); vibG.connect(lead.frequency);
        formant.type = "lowpass";
        formant.frequency.value = isChorus ? 2600 : 1900;
        lg.gain.setValueAtTime(0.001, t);
        lg.gain.linearRampToValueAtTime(isChorus ? 0.13 : 0.095, t + 0.045);
        lg.gain.exponentialRampToValueAtTime(0.001, t + eighthDur * 1.95);
        lead.connect(formant); harm.connect(formant); formant.connect(lg); lg.connect(master);
        vib.start(t); vib.stop(t + eighthDur * 2);
        lead.start(t); harm.start(t);
        lead.stop(t + eighthDur * 2); harm.stop(t + eighthDur * 2);
      }

      // Dynamic percussion groove (lighter on intro/outro, full lift on chorus)
      if (!isSoft && cfg.kick[stepInBar]) {
        const k = ctx.createOscillator();
        const kg = ctx.createGain();
        k.frequency.setValueAtTime(genreKey === "rap" ? 150 : 130, t);
        k.frequency.exponentialRampToValueAtTime(42, t + 0.14);
        kg.gain.setValueAtTime((isChorus ? 0.44 : 0.28) * (genreKey === "melody" ? 0.72 : 1), t);
        kg.gain.exponentialRampToValueAtTime(0.001, t + 0.17);
        k.connect(kg); kg.connect(master);
        k.start(t); k.stop(t + 0.19);
      }

      if (!isSoft && cfg.snare[stepInBar]) {
        const sn = ctx.createBufferSource();
        sn.buffer = noiseBuf;
        const sf = ctx.createBiquadFilter();
        sf.type = "bandpass";
        sf.frequency.value = genreKey === "indian" ? 960 : 1850;
        const sg = ctx.createGain();
        sg.gain.setValueAtTime(isChorus ? 0.20 : 0.13, t);
        sg.gain.exponentialRampToValueAtTime(0.001, t + 0.11);
        sn.connect(sf); sf.connect(sg); sg.connect(master);
        sn.start(t); sn.stop(t + 0.12);
      }

      if (!isSoft && cfg.hat > 0 && (stepInBar % 2 === 0 || isChorus || cfg.hat >= 0.8)) {
        const hh = ctx.createBufferSource();
        hh.buffer = noiseBuf;
        const hf = ctx.createBiquadFilter();
        hf.type = "highpass";
        hf.frequency.value = 6600;
        const hg = ctx.createGain();
        hg.gain.setValueAtTime((isChorus ? 0.065 : 0.04) * cfg.hat, t);
        hg.gain.exponentialRampToValueAtTime(0.001, t + 0.042);
        hh.connect(hf); hf.connect(hg); hg.connect(master);
        hh.start(t); hh.stop(t + 0.048);
      }
    }
  }

  function audioBufferToWavBlob(buffer) {
    const numCh = buffer.numberOfChannels;
    const sampleRate = buffer.sampleRate;
    const numFrames = buffer.length;
    const blockAlign = numCh * 2;
    const byteRate = sampleRate * blockAlign;
    const dataSize = numFrames * blockAlign;
    const ab = new ArrayBuffer(44 + dataSize);
    const view = new DataView(ab);
    const writeStr = (off, s) => { for (let i = 0; i < s.length; i++) view.setUint8(off + i, s.charCodeAt(i)); };

    writeStr(0, "RIFF");
    view.setUint32(4, 36 + dataSize, true);
    writeStr(8, "WAVE");
    writeStr(12, "fmt ");
    view.setUint32(16, 16, true);
    view.setUint16(20, 1, true);
    view.setUint16(22, numCh, true);
    view.setUint32(24, sampleRate, true);
    view.setUint32(28, byteRate, true);
    view.setUint16(32, blockAlign, true);
    view.setUint16(34, 16, true);
    writeStr(36, "data");
    view.setUint32(40, dataSize, true);

    const channels = Array.from({ length: numCh }, (_, c) => buffer.getChannelData(c));
    let offset = 44;
    for (let i = 0; i < numFrames; i++) {
      for (let c = 0; c < numCh; c++) {
        const s = Math.max(-1, Math.min(1, channels[c][i]));
        view.setInt16(offset, s < 0 ? s * 0x8000 : s * 0x7fff, true);
        offset += 2;
      }
    }
    return new Blob([ab], { type: "audio/wav" });
  }

  function startSongVisualizer() {
    const canvas = $("song-viz-canvas");
    if (!canvas || !liveSongAnalyser) return;
    const ctx = canvas.getContext("2d");
    const data = new Uint8Array(liveSongAnalyser.frequencyBinCount);
    const accent = getComputedStyle(document.documentElement).getPropertyValue("--primary").trim() || "#22D3EE";

    const draw = () => {
      if (!songPlaying || !liveSongAnalyser) {
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        return;
      }
      liveSongAnalyser.getByteFrequencyData(data);
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      const bars = 28;
      const bw = Math.floor(canvas.width / bars) - 2;
      for (let i = 0; i < bars; i++) {
        const val = data[i * 2] / 255;
        const bh = Math.max(4, Math.round(val * (canvas.height - 8)));
        ctx.fillStyle = accent;
        ctx.fillRect(i * (bw + 2) + 2, canvas.height - bh - 2, bw, bh);
      }
      songVizRaf = requestAnimationFrame(draw);
    };
    draw();
  }

  function stopSong() {
    songStopToken++;
    songPlaying = false;
    if (liveSongTimer) { clearTimeout(liveSongTimer); liveSongTimer = null; }
    if (songVizRaf) { cancelAnimationFrame(songVizRaf); songVizRaf = null; }
    if (liveSongCtx) { try { liveSongCtx.close(); } catch {} liveSongCtx = null; liveSongAnalyser = null; }
    bridge().stopSpeaking?.();
    if ("speechSynthesis" in window) window.speechSynthesis.cancel();
    bridge().setSpeakingVisual?.(false, 0);
    $("song-stop-btn")?.classList.add("hidden");
    $("song-play-btn")?.classList.remove("hidden");
    setSongStatus("STOPPED");
  }

  function playSongLive() {
    const rawLyrics = ($("song-lyrics-output")?.value || "").trim() || ($("song-script-input")?.value || "").trim();
    if (!rawLyrics) {
      toast("Write song lyrics from your script or paste lyrics first!");
      return;
    }
    stopSong();
    const myToken = songStopToken;
    const lines = parseLyricLines(rawLyrics);
    const singable = lines.map((l, idx) => ({ ...l, idx })).filter((l) => !l.isSection);
    if (!singable.length) return;

    const genre = $("song-genre")?.value || "pop";
    const scale = $("song-scale")?.value || "C_major";
    const bpm = parseInt($("song-bpm")?.value || "108", 10);
    const useLead = $("song-fx-autotune") ? $("song-fx-autotune").checked : true;
    const useReverb = $("song-fx-reverb") ? $("song-fx-reverb").checked : true;
    const voiceOpts = resolveSongVoiceOptions();
    const estDuration = Math.max(18, singable.length * 3.8 + 4);

    songPlaying = true;
    $("song-play-btn")?.classList.add("hidden");
    $("song-stop-btn")?.classList.remove("hidden");
    setSongStatus("SINGING LIVE");

    try {
      liveSongCtx = new (window.AudioContext || window.webkitAudioContext)();
      liveSongAnalyser = liveSongCtx.createAnalyser();
      liveSongAnalyser.fftSize = 128;
      const musicGain = liveSongCtx.createGain();
      musicGain.gain.value = 0.42; // leave vocal headroom so lyrics stay crisp
      musicGain.connect(liveSongAnalyser);
      liveSongAnalyser.connect(liveSongCtx.destination);
      scheduleSongOnContext(liveSongCtx, musicGain, estDuration, genre, scale, bpm, useLead, useReverb);
      startSongVisualizer();
    } catch {
      toast("Audio synthesizer unavailable; singing lyrics aloud.");
    }

    // Sing every lyric line with expressive melodic pitch contour & 3D avatar lip-sync
    const melodyPitchCurve = [0.0, 0.12, 0.20, 0.08, 0.16, -0.06, 0.24, 0.05];
    let step = 0;

    const singNext = () => {
      if (!songPlaying || myToken !== songStopToken) return;
      if (step >= singable.length) {
        liveSongTimer = setTimeout(() => {
          if (myToken === songStopToken) {
            stopSong();
            setSongStatus("FINISHED");
          }
        }, 1400);
        return;
      }
      const item = singable[step];
      renderKaraoke(lines, item.idx);
      const pitchShift = melodyPitchCurve[step % melodyPitchCurve.length];
      const detectedLang = bridge().detectScriptLangPrefix?.(item.text) || getSelectedSongLanguage();
      bridge().setSpeakingVisual?.(true, 0.85);
      bridge().speak?.(item.text, () => {
        if (!songPlaying || myToken !== songStopToken) return;
        step++;
        liveSongTimer = setTimeout(singNext, Math.max(140, Math.round((60000 / bpm) * 0.45)));
      }, {
        ...voiceOpts,
        lang: detectedLang,
        rate: Math.max(0.72, Math.min(1.55, voiceOpts.rate * (bpm / 108))),
        pitch: Math.max(0.55, Math.min(1.85, voiceOpts.pitch + pitchShift))
      });
    };

    singNext();
  }

  async function downloadSongWav() {
    const rawLyrics = ($("song-lyrics-output")?.value || "").trim() || ($("song-script-input")?.value || "").trim();
    const lines = parseLyricLines(rawLyrics).filter((l) => !l.isSection);
    const durationSec = Math.max(20, Math.min(75, lines.length ? lines.length * 3.4 + 4 : 28));
    const genre = $("song-genre")?.value || "pop";
    const scale = $("song-scale")?.value || "C_major";
    const bpm = parseInt($("song-bpm")?.value || "108", 10);
    const useLead = $("song-fx-autotune") ? $("song-fx-autotune").checked : true;
    const useReverb = $("song-fx-reverb") ? $("song-fx-reverb").checked : true;

    const btn = $("song-download-wav-btn");
    btn.disabled = true;
    btn.textContent = "Rendering .WAV…";
    setSongStatus("EXPORTING WAV…");

    try {
      const sampleRate = 44100;
      const off = new OfflineAudioContext(2, sampleRate * durationSec, sampleRate);
      scheduleSongOnContext(off, off.destination, durationSec, genre, scale, bpm, useLead, useReverb);
      const rendered = await off.startRendering();
      const wavBlob = audioBufferToWavBlob(rendered);
      const url = URL.createObjectURL(wavBlob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `Aether_Song_${genre}_${bpm}bpm.wav`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 4000);
      toast(`Downloaded stereo ${durationSec}s song (.WAV) to your device!`);
      setSongStatus("WAV SAVED");
    } catch (err) {
      toast(`Could not render WAV: ${err.message}`);
      setSongStatus("ERROR");
    } finally {
      btn.disabled = false;
      btn.textContent = "⬇ Download Song (.WAV)";
    }
  }

  // ---------- INIT ----------
  function initSongAndVoices() {
    populateLanguageSelectors();
    renderPresetVoicesGrid();
    populateSystemVoicesUI();

    if ("speechSynthesis" in window) {
      const prevHandler = window.speechSynthesis.onvoiceschanged;
      window.speechSynthesis.onvoiceschanged = () => {
        if (typeof prevHandler === "function") prevHandler();
        populateSystemVoicesUI();
      };
      setTimeout(populateSystemVoicesUI, 600);
    }

    // One-tap 3D Voice Conversation, 3D Camera Conversation & Song Studio buttons on Voice tab
    $("voice-start-3d-call-btn")?.addEventListener("click", () => {
      bridge().switchTab?.("livecam");
      setTimeout(() => window.AetherLiveCall?.start?.("voice"), 120);
    });
    $("voice-start-cam-call-btn")?.addEventListener("click", () => {
      bridge().switchTab?.("livecam");
      setTimeout(() => window.AetherLiveCall?.start?.("camera"), 120);
    });
    $("voice-open-song-btn")?.addEventListener("click", () => {
      bridge().switchTab?.("song");
    });

    // All Voices search, language filter & OS voice test
    $("all-voices-search")?.addEventListener("input", renderPresetVoicesGrid);
    $("all-voices-lang-filter")?.addEventListener("change", populateSystemVoicesUI);
    $("system-voices-select")?.addEventListener("change", (e) => {
      bridge().setSystemVoice?.(e.target.value);
    });
    $("system-voice-test-btn")?.addEventListener("click", () => {
      const name = $("system-voices-select")?.value || "";
      bridge().setSystemVoice?.(name);
      const sysVoice = (bridge().getSystemVoices?.() || []).find((v) => v.name === name);
      const sample = sysVoice
        ? `Hello! Testing ${sysVoice.name} in ${sysVoice.lang}.`
        : "Hello! Testing automatic best voice selection for your language.";
      bridge().speak?.(sample, null, name ? { systemVoiceName: name } : {});
    });
    $("system-voice-reset-btn")?.addEventListener("click", () => {
      if ($("system-voices-select")) $("system-voices-select").value = "";
      bridge().setSystemVoice?.("");
      toast("Voice switched back to Auto-Match for any language.");
    });

    // Song Studio bindings
    $("song-bpm")?.addEventListener("input", (e) => {
      if ($("song-bpm-val")) $("song-bpm-val").textContent = `${e.target.value} BPM`;
    });
    $("song-lyrics-output")?.addEventListener("input", (e) => {
      renderKaraoke(parseLyricLines(e.target.value), -1);
    });
    $("song-auto-melody-btn")?.addEventListener("click", autoCreateCompleteMelodySong);
    $("song-write-btn")?.addEventListener("click", writeSongFromScript);
    $("song-play-btn")?.addEventListener("click", playSongLive);
    $("song-stop-btn")?.addEventListener("click", stopSong);
    $("song-download-wav-btn")?.addEventListener("click", downloadSongWav);
    $("song-download-lyrics-btn")?.addEventListener("click", () => {
      const lyrics = ($("song-lyrics-output")?.value || "").trim();
      if (!lyrics) { toast("No lyrics to download yet."); return; }
      bridge().download?.(lyrics, "Aether_Song_Lyrics.txt", "text/plain;charset=utf-8");
      toast("Saved song lyrics (.TXT)!");
    });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initSongAndVoices);
  } else {
    initSongAndVoices();
  }
})();
