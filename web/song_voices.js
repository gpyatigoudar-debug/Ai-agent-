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

  // ---------- 3. REAL PITCH-LOCKED SINGING VOICE SYNTHESIZER (NO TALKING!) ----------
  // Musical scales across 2 octaves so verses stay warm and choruses soar cleanly
  const SCALES = {
    C_major:    [261.63, 293.66, 329.63, 349.23, 392.00, 440.00, 493.88, 523.25],
    G_major:    [196.00, 220.00, 246.94, 261.63, 293.66, 329.63, 369.99, 392.00],
    F_major:    [174.61, 196.00, 220.00, 233.08, 261.63, 293.66, 329.63, 349.23],
    A_minor:    [220.00, 246.94, 261.63, 293.66, 329.63, 349.23, 392.00, 440.00],
    D_minor:    [146.83, 164.81, 174.61, 196.00, 220.00, 233.08, 261.63, 293.66],
    pentatonic: [261.63, 293.66, 329.63, 392.00, 440.00, 523.25, 587.33, 659.25],
    raga:       [220.00, 233.08, 277.18, 293.66, 329.63, 349.23, 415.30, 440.00]
  };

  // Real human vowel formants [F1, F2, F3] in Hz
  const VOWEL_FORMANTS = {
    a: [730, 1120, 2500],
    e: [530, 1840, 2480],
    i: [290, 2290, 3010],
    o: [560, 840,  2410],
    u: [310, 880,  2250]
  };

  // Vocal register tuning (pitch octave multiplier + formant tract scale + breathiness)
  const VOCAL_REGISTERS = {
    soprano:  { octave: 1.0,  formantScale: 1.18, breath: 0.022, vibDepth: 0.011, vibRate: 5.4, detune: 0, choir: false },
    alto:     { octave: 0.84, formantScale: 1.07, breath: 0.028, vibDepth: 0.010, vibRate: 5.1, detune: 0, choir: false },
    tenor:    { octave: 0.56, formantScale: 0.92, breath: 0.020, vibDepth: 0.009, vibRate: 5.0, detune: 0, choir: false },
    baritone: { octave: 0.50, formantScale: 0.83, breath: 0.026, vibDepth: 0.008, vibRate: 4.8, detune: 0, choir: false },
    child:    { octave: 1.18, formantScale: 1.32, breath: 0.016, vibDepth: 0.007, vibRate: 5.6, detune: 0, choir: false },
    choir:    { octave: 1.0,  formantScale: 1.12, breath: 0.032, vibDepth: 0.012, vibRate: 5.2, detune: 7, choir: true }
  };

  const GENRE_CONFIG = {
    pop:       { chords: [0, 4, 5, 3], kick: [1, 0, 0, 0, 1, 0, 0, 0], snare: [0, 0, 1, 0, 0, 0, 1, 0], hat: 0.85, padWave: "triangle", tabla: false },
    melody:    { chords: [0, 5, 3, 4], kick: [1, 0, 0, 0, 0, 0, 1, 0], snare: [0, 0, 0, 0, 1, 0, 0, 0], hat: 0.42, padWave: "sine",     tabla: false },
    indian:    { chords: [0, 1, 4, 0], kick: [1, 0, 0, 1, 0, 0, 1, 0], snare: [0, 0, 1, 0, 0, 1, 0, 1], hat: 0.75, padWave: "triangle", tabla: true },
    rap:       { chords: [0, 0, 5, 4], kick: [1, 0, 0, 1, 0, 0, 1, 0], snare: [0, 0, 1, 0, 0, 0, 1, 0], hat: 1.0,  padWave: "triangle", tabla: false },
    lofi:      { chords: [0, 3, 5, 4], kick: [1, 0, 0, 0, 0, 0, 1, 0], snare: [0, 0, 1, 0, 0, 0, 1, 0], hat: 0.48, padWave: "sine",     tabla: false },
    edm:       { chords: [0, 4, 5, 3], kick: [1, 0, 1, 0, 1, 0, 1, 0], snare: [0, 0, 1, 0, 0, 0, 1, 0], hat: 0.95, padWave: "sawtooth", tabla: false },
    rock:      { chords: [0, 3, 4, 0], kick: [1, 0, 0, 1, 1, 0, 0, 0], snare: [0, 0, 1, 0, 0, 0, 1, 0], hat: 0.85, padWave: "sawtooth", tabla: false },
    classical: { chords: [0, 4, 3, 4], kick: [0, 0, 0, 0, 0, 0, 0, 0], snare: [0, 0, 0, 0, 0, 0, 0, 0], hat: 0.14, padWave: "sine",     tabla: true },
    lullaby:   { chords: [0, 3, 4, 0], kick: [0, 0, 0, 0, 0, 0, 0, 0], snare: [0, 0, 0, 0, 0, 0, 0, 0], hat: 0.0,  padWave: "sine",     tabla: false },
    acoustic:  { chords: [0, 4, 5, 3], kick: [1, 0, 0, 0, 0, 0, 1, 0], snare: [0, 0, 0, 0, 1, 0, 0, 0], hat: 0.48, padWave: "triangle", tabla: false }
  };

  // Detect singing vowel shape from any word in English, Kannada, Hindi, Tamil, Telugu, Malayalam
  function extractSyllables(lineText) {
    const clean = String(lineText || "").trim();
    if (!clean) return [{ vowel: "a", cons: "n", hold: 1 }];
    const tokens = clean.split(/\s+/).filter(Boolean);
    const syls = [];

    for (const word of tokens) {
      // Check Indic Unicode vowel signs & independent vowels
      const chars = Array.from(word);
      let added = 0;
      for (const ch of chars) {
        const cp = ch.codePointAt(0);
        // Kannada / Telugu / Hindi / Tamil / Malayalam vowel signs
        if (/[ಾाાাாாാாಾা]|[\u0CBE\u0C3E\u093E\u0BBE\u0D3E\u0C86\u0C06\u0906\u0B86\u0D06aA]/.test(ch)) {
          syls.push({ vowel: "a", cons: added === 0 ? "m" : "", hold: 1.15 }); added++;
        } else if (/[\u0CBF\u0CC0\u0C3F\u0C40\u093F\u0940\u0BBF\u0BC0\u0D3F\u0D40\u0C87\u0C88\u0C07\u0C08\u0907\u0908iIyY]/.test(ch)) {
          syls.push({ vowel: "i", cons: added === 0 ? "l" : "", hold: 1.0 }); added++;
        } else if (/[\u0CC1\u0CC2\u0C41\u0C42\u0941\u0942\u0BC1\u0BC2\u0D41\u0D42\u0C89\u0C8A\u0C09\u0C0A\u0909\u090AuU]/.test(ch)) {
          syls.push({ vowel: "u", cons: added === 0 ? "m" : "", hold: 1.1 }); added++;
        } else if (/[\u0CC6\u0CC7\u0CC8\u0C46\u0C47\u0C48\u0947\u0948\u0BC6\u0BC7\u0BC8\u0D46\u0D47\u0C8E\u0C8F\u0C0E\u0C0F\u090F\u0910eE]/.test(ch)) {
          syls.push({ vowel: "e", cons: added === 0 ? "n" : "", hold: 1.05 }); added++;
        } else if (/[\u0CCA\u0CCB\u0CCC\u0C4A\u0C4B\u0C4C\u094B\u094C\u0BCA\u0BCB\u0D4A\u0D4B\u0C92\u0C93\u0C12\u0C13\u0913\u0914oO]/.test(ch)) {
          syls.push({ vowel: "o", cons: added === 0 ? "h" : "", hold: 1.2 }); added++;
        } else if (cp >= 0x0915 && cp <= 0x0D39 && added < 2) {
          // Inherent 'a' vowel of Indic consonants (very common in Kannada/Hindi!)
          syls.push({ vowel: (cp % 3 === 0 ? "a" : cp % 3 === 1 ? "e" : "o"), cons: "s", hold: 0.95 }); added++;
        }
        if (added >= 2) break;
      }
      if (added === 0) {
        syls.push({ vowel: ["a", "e", "o", "i", "u"][word.length % 5], cons: "h", hold: 1.0 });
      }
    }
    return syls.slice(0, 10);
  }

  // Natural glottal pulse PeriodicWave (warm singing harmonics, zero harsh buzz!)
  function createGlottalWave(ctx) {
    const harmonics = 20;
    const real = new Float32Array(harmonics + 1);
    const imag = new Float32Array(harmonics + 1);
    for (let k = 1; k <= harmonics; k++) {
      // Smooth spectral roll-off mimicking real human vocal folds
      imag[k] = Math.pow(1 / k, 1.32) * (k % 2 === 0 ? 0.85 : 1.0);
    }
    return ctx.createPeriodicWave(real, imag, { disableNormalization: false });
  }

  function createNoiseBuffer(ctx) {
    const len = Math.floor(ctx.sampleRate * 0.4);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) {
      const white = Math.random() * 2 - 1;
      // Soft pink-ish breath color
      last = (last + 0.08 * white) / 1.08;
      data[i] = last * 2.4;
    }
    return buf;
  }

  function createReverbImpulse(ctx, seconds = 2.1) {
    const len = Math.floor(ctx.sampleRate * seconds);
    const buf = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const d = buf.getChannelData(ch);
      for (let i = 0; i < len; i++) {
        d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 2.35);
      }
    }
    return buf;
  }

  // Render ONE sung vocal note with real 3-formant resonators + breath + glide + delayed vibrato
  function scheduleSungNote(ctx, dest, glottalWave, noiseBuf, opts) {
    const { t, dur, freq, prevFreq, vowel, cons, reg, isGamaka, isChorus, vol, panVal } = opts;
    if (dur < 0.04 || freq < 60) return;

    const formants = VOWEL_FORMANTS[vowel] || VOWEL_FORMANTS.a;
    const osc = ctx.createOscillator();
    osc.setPeriodicWave(glottalWave);

    // Expressive portamento glide from previous note (true singing contour!)
    const startFreq = prevFreq && prevFreq > 60 ? prevFreq : freq * 0.96;
    osc.frequency.setValueAtTime(startFreq, t);
    osc.frequency.exponentialRampToValueAtTime(freq, t + Math.min(0.065, dur * 0.28));

    // Indian gamaka / meend ornamental wave
    if (isGamaka && dur > 0.22) {
      osc.frequency.exponentialRampToValueAtTime(freq * 1.055, t + dur * 0.42);
      osc.frequency.exponentialRampToValueAtTime(freq * 0.985, t + dur * 0.65);
      osc.frequency.exponentialRampToValueAtTime(freq, t + dur * 0.85);
    }

    if (reg.detune) osc.detune.setValueAtTime(reg.detune * (Math.random() < 0.5 ? 1 : -1), t);

    // Delayed natural vibrato (kicks in gently on held notes)
    const vib = ctx.createOscillator();
    const vibG = ctx.createGain();
    vib.frequency.setValueAtTime(reg.vibRate, t);
    vibG.gain.setValueAtTime(0.0001, t);
    vibG.gain.linearRampToValueAtTime(0.0001, t + Math.min(0.16, dur * 0.32));
    vibG.gain.linearRampToValueAtTime(freq * reg.vibDepth * (isChorus ? 1.2 : 1.0), t + Math.min(0.32, dur * 0.65));
    vib.connect(vibG);
    vibG.connect(osc.frequency);

    // 3 Parallel Vocal Tract Formant Filters (sculpts glottis into real singing vowels!)
    const sum = ctx.createGain();
    sum.gain.value = 1.0;
    const fSpecs = [
      { f: formants[0] * reg.formantScale, q: 5.5, g: 1.0 },
      { f: formants[1] * reg.formantScale, q: 7.5, g: 0.72 },
      { f: formants[2] * reg.formantScale, q: 10.0, g: 0.34 }
    ];
    fSpecs.forEach((sp) => {
      const bp = ctx.createBiquadFilter();
      bp.type = "bandpass";
      bp.frequency.setValueAtTime(Math.min(4800, sp.f), t);
      bp.Q.setValueAtTime(sp.q, t);
      const fg = ctx.createGain();
      fg.gain.value = sp.g;
      osc.connect(bp);
      bp.connect(fg);
      fg.connect(sum);
    });

    // Subtle chest warmth low-pass blend
    const chest = ctx.createBiquadFilter();
    chest.type = "lowpass";
    chest.frequency.setValueAtTime(Math.min(1100, freq * 2.4), t);
    const chestG = ctx.createGain();
    chestG.gain.value = 0.24;
    osc.connect(chest);
    chest.connect(chestG);
    chestG.connect(sum);

    // Soft breath / consonant puff on syllable attack
    if (cons || reg.breath > 0.015) {
      const br = ctx.createBufferSource();
      br.buffer = noiseBuf;
      const bf = ctx.createBiquadFilter();
      bf.type = "bandpass";
      bf.frequency.setValueAtTime(cons === "s" ? 3800 : 1900, t);
      bf.Q.setValueAtTime(1.8, t);
      const bg = ctx.createGain();
      bg.gain.setValueAtTime(0.0001, t);
      bg.gain.linearRampToValueAtTime(reg.breath * (cons ? 1.5 : 0.7), t + 0.018);
      bg.gain.exponentialRampToValueAtTime(0.0001, t + Math.min(0.11, dur * 0.45));
      br.connect(bf); bf.connect(bg); bg.connect(sum);
      br.start(t); br.stop(t + Math.min(0.13, dur * 0.5));
    }

    // Smooth human amplitude envelope (soft breath attack, sustained legato, gentle release)
    const env = ctx.createGain();
    const atk = Math.min(0.048, dur * 0.2);
    const rel = Math.min(0.11, dur * 0.34);
    env.gain.setValueAtTime(0.0001, t);
    env.gain.linearRampToValueAtTime(vol, t + atk);
    env.gain.setValueAtTime(vol * 0.92, Math.max(t + atk, t + dur - rel));
    env.gain.exponentialRampToValueAtTime(0.0001, t + dur + 0.03);

    sum.connect(env);
    if (ctx.createStereoPanner && typeof panVal === "number") {
      const pn = ctx.createStereoPanner();
      pn.pan.value = Math.max(-0.8, Math.min(0.8, panVal));
      env.connect(pn); pn.connect(dest);
    } else {
      env.connect(dest);
    }

    osc.start(t); vib.start(t);
    osc.stop(t + dur + 0.045); vib.stop(t + dur + 0.045);
  }

  // Build exact note & lyric timeline shared by Live Player, Karaoke, 3D Avatar, .WAV & .LRC!
  function buildSongPlan(rawLyrics, genreKey, scaleKey, bpm) {
    const cfg = GENRE_CONFIG[genreKey] || GENRE_CONFIG.melody;
    const scale = SCALES[scaleKey] || SCALES.A_minor;
    const allLines = parseLyricLines(rawLyrics);
    const beatDur = 60 / Math.max(65, Math.min(155, bpm));
    const barDur = beatDur * 4;

    const lineTimings = [];
    const noteEvents = [];
    let currentTime = barDur; // 1-bar musical intro before vocals enter!
    let sectionName = "verse";
    let prevDeg = 0;

    // Soaring memorable vocal phrase motifs (scale degrees)
    const verseMotifs = [
      [0, 1, 2, 4, 2, 1, 0, 2],
      [2, 3, 4, 5, 4, 2, 1, 0],
      [0, 2, 4, 3, 2, 1, 0, 0]
    ];
    const chorusMotifs = [
      [4, 5, 7, 5, 4, 5, 7, 4],
      [7, 6, 5, 4, 5, 4, 2, 4],
      [5, 7, 7, 6, 5, 4, 2, 0]
    ];
    const bridgeMotifs = [
      [3, 4, 5, 6, 5, 4, 3, 2],
      [5, 4, 3, 2, 1, 2, 4, 5]
    ];

    let phraseIdx = 0;
    allLines.forEach((ln, idx) => {
      if (ln.isSection) {
        const low = ln.text.toLowerCase();
        sectionName = low.includes("chorus") || low.includes("hook") ? "chorus"
          : low.includes("bridge") ? "bridge"
          : low.includes("outro") ? "outro"
          : low.includes("intro") ? "intro"
          : "verse";
        return;
      }

      const isChorus = sectionName === "chorus";
      const isBridge = sectionName === "bridge";
      const syls = extractSyllables(ln.text);
      const lineDur = Math.max(barDur * 0.92, Math.min(barDur * 1.65, syls.length * beatDur * 0.56));
      const motifPool = isChorus ? chorusMotifs : isBridge ? bridgeMotifs : verseMotifs;
      const motif = motifPool[phraseIdx % motifPool.length];
      phraseIdx++;

      lineTimings.push({
        idx,
        text: ln.text,
        section: sectionName,
        start: currentTime,
        end: currentTime + lineDur
      });

      let cursor = currentTime;
      const totalHold = syls.reduce((acc, s) => acc + s.hold, 0) || 1;
      syls.forEach((s, si) => {
        const lastSyl = si === syls.length - 1;
        const noteDur = (s.hold / totalHold) * (lineDur * (lastSyl ? 0.96 : 0.88));
        const barIdx = Math.floor(cursor / barDur);
        const chordRoot = cfg.chords[barIdx % cfg.chords.length];
        const motifDeg = motif[si % motif.length];
        const deg = (chordRoot + motifDeg) % scale.length;
        const octaveLift = isChorus && motifDeg >= 4 ? 2.0 : 1.0;
        const freq = scale[deg] * octaveLift;
        const prevFreq = scale[prevDeg % scale.length] * (isChorus && prevDeg >= 4 ? 2.0 : 1.0);
        // Musical 3rd above harmony note for Chorus / Duet
        const harmonyFreq = scale[(deg + 2) % scale.length] * (deg + 2 >= scale.length ? 2.0 : 1.0) * octaveLift;

        noteEvents.push({
          t: cursor,
          dur: Math.max(0.11, noteDur * 1.04),
          freq,
          prevFreq,
          harmonyFreq,
          vowel: s.vowel,
          cons: s.cons,
          isChorus,
          section: sectionName
        });

        prevDeg = deg;
        cursor += (s.hold / totalHold) * lineDur;
      });

      // Musical breathing gap between vocal phrases
      currentTime += lineDur + beatDur * (isChorus ? 0.32 : 0.48);
    });

    const totalDuration = Math.max(18, Math.min(115, currentTime + barDur * 1.2));
    return { allLines, lineTimings, noteEvents, totalDuration, beatDur, barDur };
  }

  function scheduleFullSong(ctx, dest, plan, genreKey, scaleKey, bpm, vocalMode, registerKey, useHarmony, useReverb, includeVocals) {
    const cfg = GENRE_CONFIG[genreKey] || GENRE_CONFIG.melody;
    const scale = SCALES[scaleKey] || SCALES.A_minor;
    const reg = VOCAL_REGISTERS[registerKey] || VOCAL_REGISTERS.soprano;
    const noiseBuf = createNoiseBuffer(ctx);
    const glottalWave = createGlottalWave(ctx);

    // Master bus: compressor keeps vocals smooth & loud over the band!
    const master = ctx.createDynamicsCompressor ? ctx.createDynamicsCompressor() : ctx.createGain();
    if (master.threshold) {
      master.threshold.value = -16;
      master.knee.value = 18;
      master.ratio.value = 4;
      master.attack.value = 0.008;
      master.release.value = 0.16;
    }
    const outGain = ctx.createGain();
    outGain.gain.value = 0.85;
    master.connect(outGain);
    outGain.connect(dest);

    // Shared Studio Hall Reverb + Subtle Echo Delay send
    const fxSend = ctx.createGain();
    fxSend.gain.value = useReverb ? 1.0 : 0.0;
    if (useReverb && ctx.createConvolver) {
      const conv = ctx.createConvolver();
      conv.buffer = createReverbImpulse(ctx, 2.0);
      const wet = ctx.createGain();
      wet.gain.value = 0.28;
      fxSend.connect(conv);
      conv.connect(wet);
      wet.connect(master);

      if (ctx.createDelay) {
        const dly = ctx.createDelay(1.0);
        dly.delayTime.value = Math.min(0.45, plan.beatDur * 0.5);
        const fb = ctx.createGain();
        fb.gain.value = 0.22;
        const dWet = ctx.createGain();
        dWet.gain.value = 0.14;
        fxSend.connect(dly);
        dly.connect(fb);
        fb.connect(dly);
        dly.connect(dWet);
        dWet.connect(master);
      }
    }

    const musicBus = ctx.createGain();
    musicBus.gain.value = includeVocals && vocalMode !== "music_only" ? 0.58 : 0.82;
    musicBus.connect(master);
    if (useReverb) {
      const mRev = ctx.createGain();
      mRev.gain.value = 0.24;
      musicBus.connect(mRev); mRev.connect(fxSend);
    }

    // ---- 1) FULL BAND BACKING (Chords + Acoustic Arp + Walking Bass + Percussion + Intro Flute) ----
    const eighthDur = plan.beatDur / 2;
    const totalEighths = Math.ceil(plan.totalDuration / eighthDur);
    const totalBars = Math.max(1, Math.ceil(totalEighths / 8));

    for (let s = 0; s < totalEighths; s++) {
      const t = s * eighthDur;
      const barIdx = Math.floor(s / 8);
      const stepInBar = s % 8;
      const isIntro = t < plan.barDur;
      const isOutro = t > plan.totalDuration - plan.barDur * 1.15;
      const activeLine = plan.lineTimings.find((lt) => t >= lt.start && t <= lt.end);
      const isChorus = activeLine?.section === "chorus";
      const rootIdx = cfg.chords[barIdx % cfg.chords.length];
      const rootFreq = scale[rootIdx % scale.length];

      // Lush stereo electric-piano / warm pad chord
      if (stepInBar === 0) {
        const chordDur = eighthDur * 8;
        [0, 2, 4, isChorus ? 6 : 0].forEach((off, ci) => {
          const f = scale[(rootIdx + off) % scale.length] * (ci === 3 ? 2 : 1);
          const osc = ctx.createOscillator();
          const osc2 = ctx.createOscillator();
          const lp = ctx.createBiquadFilter();
          const g = ctx.createGain();
          osc.type = cfg.padWave;
          osc2.type = "sine";
          osc.frequency.setValueAtTime(f, t);
          osc2.frequency.setValueAtTime(f * 1.004, t);
          lp.type = "lowpass";
          lp.frequency.setValueAtTime(isChorus ? 2100 : (genreKey === "lofi" ? 780 : 1400), t);
          g.gain.setValueAtTime(0.0001, t);
          g.gain.linearRampToValueAtTime(isChorus ? 0.085 : 0.062, t + 0.14);
          g.gain.exponentialRampToValueAtTime(0.0001, t + chordDur);
          osc.connect(lp); osc2.connect(lp); lp.connect(g);
          if (ctx.createStereoPanner) {
            const p = ctx.createStereoPanner();
            p.pan.value = (ci % 2 === 0 ? -0.35 : 0.35);
            g.connect(p); p.connect(musicBus);
          } else { g.connect(musicBus); }
          osc.start(t); osc2.start(t);
          osc.stop(t + chordDur + 0.05); osc2.stop(t + chordDur + 0.05);
        });
      }

      // Walking Bassline (Root on beat 1, warm 5th on beat 3!)
      if (stepInBar === 0 || stepInBar === 4) {
        const bFreq = stepInBar === 0 ? rootFreq * 0.5 : scale[(rootIdx + 4) % scale.length] * 0.25;
        const bass = ctx.createOscillator();
        const blp = ctx.createBiquadFilter();
        const bg = ctx.createGain();
        bass.type = "triangle";
        bass.frequency.setValueAtTime(Math.max(55, bFreq), t);
        blp.type = "lowpass";
        blp.frequency.value = 320;
        bg.gain.setValueAtTime(0.0001, t);
        bg.gain.linearRampToValueAtTime(isChorus ? 0.30 : 0.22, t + 0.025);
        bg.gain.exponentialRampToValueAtTime(0.0001, t + eighthDur * 3.8);
        bass.connect(blp); blp.connect(bg); bg.connect(musicBus);
        bass.start(t); bass.stop(t + eighthDur * 4.0);
      }

      // Stereo plucked acoustic/harp arpeggio
      if (stepInBar % 2 === 0 || isChorus) {
        const arpSeq = [0, 2, 4, 2, 5, 4, 2, 4];
        const aFreq = scale[(rootIdx + arpSeq[stepInBar]) % scale.length] * (isChorus ? 2 : 1);
        const arp = ctx.createOscillator();
        const af = ctx.createBiquadFilter();
        const ag = ctx.createGain();
        arp.type = "triangle";
        arp.frequency.setValueAtTime(aFreq, t);
        af.type = "lowpass";
        af.frequency.setValueAtTime(2800, t);
        af.frequency.exponentialRampToValueAtTime(520, t + eighthDur * 1.45);
        ag.gain.setValueAtTime(0.0001, t);
        ag.gain.linearRampToValueAtTime(isIntro || isOutro ? 0.045 : (isChorus ? 0.072 : 0.055), t + 0.012);
        ag.gain.exponentialRampToValueAtTime(0.0001, t + eighthDur * 1.5);
        arp.connect(af); af.connect(ag);
        if (ctx.createStereoPanner) {
          const p = ctx.createStereoPanner();
          p.pan.value = Math.sin(s * 0.8) * 0.55;
          ag.connect(p); p.connect(musicBus);
        } else { ag.connect(musicBus); }
        arp.start(t); arp.stop(t + eighthDur * 1.6);
      }

      // Soft Flute / Bell Hook during Intro & Outro (makes it feel like a real produced song!)
      if ((isIntro || isOutro) && stepInBar % 2 === 0) {
        const hookDeg = [4, 5, 7, 5, 4, 2, 0, 2][(s / 2) % 8 | 0];
        const hf = scale[(rootIdx + hookDeg) % scale.length] * 2;
        const fl = ctx.createOscillator();
        const fg = ctx.createGain();
        fl.type = "sine";
        fl.frequency.setValueAtTime(hf, t);
        fg.gain.setValueAtTime(0.0001, t);
        fg.gain.linearRampToValueAtTime(0.085, t + 0.04);
        fg.gain.exponentialRampToValueAtTime(0.0001, t + eighthDur * 1.9);
        fl.connect(fg); fg.connect(musicBus);
        fl.start(t); fl.stop(t + eighthDur * 2.0);
      }

      // Punchy Kick / Tabla bayan
      if (!isIntro && !isOutro && cfg.kick[stepInBar]) {
        const k = ctx.createOscillator();
        const kg = ctx.createGain();
        if (cfg.tabla) {
          // Warm melodic tabla bass bounce
          k.frequency.setValueAtTime(118, t);
          k.frequency.exponentialRampToValueAtTime(84, t + 0.07);
          k.frequency.exponentialRampToValueAtTime(58, t + 0.22);
          kg.gain.setValueAtTime(isChorus ? 0.36 : 0.26, t);
          kg.gain.exponentialRampToValueAtTime(0.0001, t + 0.25);
        } else {
          k.frequency.setValueAtTime(genreKey === "rap" ? 152 : 128, t);
          k.frequency.exponentialRampToValueAtTime(42, t + 0.13);
          kg.gain.setValueAtTime((isChorus ? 0.44 : 0.30) * (genreKey === "melody" ? 0.72 : 1), t);
          kg.gain.exponentialRampToValueAtTime(0.0001, t + 0.17);
        }
        k.connect(kg); kg.connect(musicBus);
        k.start(t); k.stop(t + 0.26);
      }

      // Snare / Tabla dayan
      if (!isIntro && !isOutro && cfg.snare[stepInBar]) {
        if (cfg.tabla) {
          const d = ctx.createOscillator();
          const dg = ctx.createGain();
          d.type = "triangle";
          d.frequency.setValueAtTime(340, t);
          d.frequency.exponentialRampToValueAtTime(220, t + 0.09);
          dg.gain.setValueAtTime(isChorus ? 0.22 : 0.16, t);
          dg.gain.exponentialRampToValueAtTime(0.0001, t + 0.12);
          d.connect(dg); dg.connect(musicBus);
          d.start(t); d.stop(t + 0.13);
        } else {
          const sn = ctx.createBufferSource();
          sn.buffer = noiseBuf;
          const sf = ctx.createBiquadFilter();
          sf.type = "bandpass";
          sf.frequency.value = 1850;
          const sg = ctx.createGain();
          sg.gain.setValueAtTime(isChorus ? 0.22 : 0.14, t);
          sg.gain.exponentialRampToValueAtTime(0.0001, t + 0.11);
          sn.connect(sf); sf.connect(sg); sg.connect(musicBus);
          sn.start(t); sn.stop(t + 0.12);
        }
      }

      // Crisp hi-hat shimmer
      if (!isIntro && !isOutro && cfg.hat > 0 && (stepInBar % 2 === 0 || isChorus || cfg.hat >= 0.8)) {
        const hh = ctx.createBufferSource();
        hh.buffer = noiseBuf;
        const hf = ctx.createBiquadFilter();
        hf.type = "highpass";
        hf.frequency.value = 6600;
        const hg = ctx.createGain();
        hg.gain.setValueAtTime((isChorus ? 0.068 : 0.042) * cfg.hat, t);
        hg.gain.exponentialRampToValueAtTime(0.0001, t + 0.042);
        hh.connect(hf); hf.connect(hg); hg.connect(musicBus);
        hh.start(t); hh.stop(t + 0.048);
      }
    }

    // ---- 2) CLEAN FORMANT SINGING VOCALS + HARMONY CHOIR (ZERO TALKING!) ----
    if (includeVocals && vocalMode !== "music_only" && vocalMode !== "spoken_guide") {
      const vocalBus = ctx.createGain();
      vocalBus.gain.value = 1.15;
      vocalBus.connect(master);
      if (useReverb) {
        const vRev = ctx.createGain();
        vRev.gain.value = 0.56;
        vocalBus.connect(vRev); vRev.connect(fxSend);
      }

      const isGamaka = vocalMode === "indian_gamaka" || genreKey === "indian" || scaleKey === "raga";
      const useDuet = vocalMode === "duet_choir" || reg.choir || useHarmony;

      plan.noteEvents.forEach((ev) => {
        const fLead = ev.freq * reg.octave;
        const fPrev = ev.prevFreq * reg.octave;

        // Main Lead Singer (center stage!)
        scheduleSungNote(ctx, vocalBus, glottalWave, noiseBuf, {
          t: ev.t,
          dur: ev.dur,
          freq: fLead,
          prevFreq: fPrev,
          vowel: ev.vowel,
          cons: ev.cons,
          reg,
          isGamaka,
          isChorus: ev.isChorus,
          vol: ev.isChorus ? 0.42 : 0.35,
          panVal: 0
        });

        // Subtle warm double-track on Chorus (wide stereo pro vocal feel!)
        if (ev.isChorus || reg.choir) {
          scheduleSungNote(ctx, vocalBus, glottalWave, noiseBuf, {
            t: ev.t + 0.012,
            dur: ev.dur,
            freq: fLead * 1.003,
            prevFreq: fPrev * 1.003,
            vowel: ev.vowel,
            cons: "",
            reg: { ...reg, breath: reg.breath * 0.6 },
            isGamaka: false,
            isChorus: true,
            vol: 0.14,
            panVal: -0.45
          });
        }

        // Harmony Singer (3rd above in Chorus or Duet mode!)
        if (useDuet && (ev.isChorus || vocalMode === "duet_choir" || reg.choir)) {
          const harmReg = vocalMode === "duet_choir"
            ? { ...VOCAL_REGISTERS.alto, breath: 0.02 }
            : { ...reg, formantScale: reg.formantScale * 0.94 };
          scheduleSungNote(ctx, vocalBus, glottalWave, noiseBuf, {
            t: ev.t + 0.008,
            dur: ev.dur,
            freq: ev.harmonyFreq * reg.octave,
            prevFreq: 0,
            vowel: ev.vowel,
            cons: "",
            reg: harmReg,
            isGamaka: false,
            isChorus: true,
            vol: ev.isChorus ? 0.22 : 0.14,
            panVal: 0.46
          });
        }
      });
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

  function buildLrcText(plan) {
    const fmt = (sec) => {
      const m = Math.floor(sec / 60);
      const s = sec % 60;
      return `[${String(m).padStart(2, "0")}:${s.toFixed(2).padStart(5, "0")}]`;
    };
    return plan.lineTimings.map((lt) => `${fmt(lt.start)}${lt.text}`).join("\n");
  }

  // ---------- 4. LYRICS WRITER & SONG STUDIO STATE ----------
  let songPlaying = false;
  let songStopToken = 0;
  let liveSongCtx = null;
  let liveSongAnalyser = null;
  let liveSongTimer = null;
  let songVizRaf = null;
  let songKaraokeRaf = null;
  let latestRenderedUrl = null;
  let latestRenderedPlan = null;
  let latestRenderedBlob = null;

  function setSongStatus(text) {
    const pill = $("song-status-pill");
    if (pill) pill.textContent = text;
  }

  function parseLyricLines(raw) {
    return String(raw || "")
      .split(/\r?\n/)
      .map((ln) => ln.trim())
      .filter(Boolean)
      .map((ln) => ({ text: ln, isSection: /^\[.+\]$/.test(ln) }));
  }

  function renderKaraoke(lines, activeIdx = -1) {
    const box = $("song-karaoke-box");
    if (!box) return;
    box.textContent = "";
    if (!lines.length) {
      const p = document.createElement("p");
      p.className = "muted-center";
      p.textContent = "Tap Auto-Create & Sing Full Song or paste your own lyrics below!";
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
      return "";
    }
    const lang = getSelectedSongLanguage();
    const genre = $("song-genre")?.value || "melody";
    const bpm = $("song-bpm")?.value || "94";
    const btn = $("song-write-btn");
    if (btn) { btn.disabled = true; btn.textContent = "Writing Lyrics…"; }
    setSongStatus("WRITING…");

    try {
      let lyrics = "";
      if (bridge().getApiKey?.()) {
        lyrics = await bridge().callGeminiText(
          `Write an original, deeply melodious song directly connected to the user's script.\n\nScript: "${script}"\nLanguage: ${lang} (write ALL lyrics natively in ${lang}!)\nGenre: ${genre}\nTempo: ${bpm} BPM\n\nFormat STRICTLY with section headers [Verse 1], [Chorus], [Verse 2], [Bridge], [Outro]. Keep every line lyrical, singable, flowing, and rhythmic (5–8 words per line). Output ONLY the song lyrics.`
        );
      } else {
        const clean = script.replace(/[.!?]+$/, "");
        const isKn = bridge().detectScriptLangPrefix?.(script) === "kn" || lang.toLowerCase().includes("kannada");
        if (isKn) {
          lyrics = `[Verse 1]\n${clean}\nನಕ್ಷತ್ರಗಳ ಬೆಳಕಿನಲ್ಲಿ ಕನಸುಗಳ ದಾರಿ\nಹೃದಯದಲ್ಲಿ ಮಧುರ ರಾಗ ಹರಿಯುತಿದೆ ನೋಡಿ\n\n[Chorus]\nಹಾಡೋಣ ಬಾ ಈ ರಾತ್ರಿ ಮಧುರವಾಗಿ\nಕನಸುಗಳು ಅರಳಲಿ ಸುಂದರವಾಗಿ\nತಾಳದೊಂದಿಗೆ ನಗುವಿನ ಹೂವು ಅರಳಲಿ\nಸಂಗೀತದ ಲೋಕದಲ್ಲಿ ಮನವು ತೇಲಲಿ\n\n[Verse 2]\nಬೆಳಗಿನ ಕಿರಣ ತಂದಿದೆ ಹೊಸ ಆಸೆ\nಪ್ರತಿ ಹೆಜ್ಜೆಯಲ್ಲೂ ಇದೆ ಸಂತೋಷದ ಭಾಷೆ\n\n[Outro]\nಮಧುರ ಈ ಹಾಡು ಸದಾ ಹೃದಯದಲ್ಲಿ\n${clean.slice(0, 36)}`;
        } else {
          lyrics = `[Verse 1]\n${clean}\nSilver moonlight softly paints the sky\nEvery gentle dream begins to fly\n\n[Chorus]\nLet the melody carry us away\nSinging softly through the night and day\nHold the rhythm close inside your heart\nEvery shining note a brand new start\n\n[Verse 2]\nGolden whispers echo down the lane\nWashing softly through the summer rain\n\n[Outro]\nFeel the chorus echo soft and clear\n${clean.slice(0, 40)}`;
        }
        toast("Created singable song locally! Add a Gemini API key in Settings for custom AI lyrics in any language.");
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
      if (btn) { btn.disabled = false; btn.textContent = "✨ Write Lyrics Only"; }
    }
  }

  function startSongVisualizer(audioEl = null) {
    const canvas = $("song-viz-canvas");
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    const accent = getComputedStyle(document.documentElement).getPropertyValue("--primary").trim() || "#22D3EE";

    const draw = () => {
      if (!songPlaying && !(audioEl && !audioEl.paused)) {
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        return;
      }
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      const bars = 28;
      const bw = Math.floor(canvas.width / bars) - 2;
      if (liveSongAnalyser) {
        const data = new Uint8Array(liveSongAnalyser.frequencyBinCount);
        liveSongAnalyser.getByteFrequencyData(data);
        for (let i = 0; i < bars; i++) {
          const val = data[Math.min(data.length - 1, i * 2)] / 255;
          const bh = Math.max(4, Math.round(val * (canvas.height - 8)));
          ctx.fillStyle = accent;
          ctx.fillRect(i * (bw + 2) + 2, canvas.height - bh - 2, bw, bh);
        }
      } else {
        const t = performance.now() / 180;
        for (let i = 0; i < bars; i++) {
          const val = 0.25 + 0.65 * Math.abs(Math.sin(t + i * 0.42));
          const bh = Math.max(4, Math.round(val * (canvas.height - 10)));
          ctx.fillStyle = accent;
          ctx.fillRect(i * (bw + 2) + 2, canvas.height - bh - 2, bw, bh);
        }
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
    if (songKaraokeRaf) { cancelAnimationFrame(songKaraokeRaf); songKaraokeRaf = null; }
    if (liveSongCtx) { try { liveSongCtx.close(); } catch {} liveSongCtx = null; liveSongAnalyser = null; }
    const audioEl = $("song-audio-player");
    if (audioEl) { try { audioEl.pause(); } catch {} }
    bridge().stopSpeaking?.();
    if ("speechSynthesis" in window) window.speechSynthesis.cancel();
    bridge().setSpeakingVisual?.(false, 0);
    $("song-stop-btn")?.classList.add("hidden");
    $("song-play-btn")?.classList.remove("hidden");
    setSongStatus("STOPPED");
  }

  function getSongParams() {
    const rawLyrics = ($("song-lyrics-output")?.value || "").trim() || ($("song-script-input")?.value || "").trim();
    const genre = $("song-genre")?.value || "melody";
    const scale = $("song-scale")?.value || "A_minor";
    const bpm = parseInt($("song-bpm")?.value || "94", 10);
    const vocalMode = $("song-vocal-mode")?.value || "sing_clean";
    const registerKey = $("song-register")?.value || "soprano";
    const useHarmony = $("song-fx-autotune") ? $("song-fx-autotune").checked : true;
    const useReverb = $("song-fx-reverb") ? $("song-fx-reverb").checked : true;
    return { rawLyrics, genre, scale, bpm, vocalMode, registerKey, useHarmony, useReverb };
  }

  async function renderSongWavBlob(includeVocals = true) {
    const p = getSongParams();
    if (!p.rawLyrics) throw new Error("Write lyrics or enter a script first!");
    const plan = buildSongPlan(p.rawLyrics, p.genre, p.scale, p.bpm);
    const sampleRate = 44100;
    const frames = Math.ceil(sampleRate * plan.totalDuration);
    const off = new OfflineAudioContext(2, frames, sampleRate);
    scheduleFullSong(off, off.destination, plan, p.genre, p.scale, p.bpm, p.vocalMode, p.registerKey, p.useHarmony, p.useReverb, includeVocals);
    const rendered = await off.startRendering();
    return { blob: audioBufferToWavBlob(rendered), plan, params: p };
  }

  function attachKaraokeSyncToAudio(audioEl, plan, myToken) {
    let lastActive = -2;
    const tick = () => {
      if (myToken !== songStopToken) return;
      if (audioEl.paused || audioEl.ended) {
        bridge().setSpeakingVisual?.(false, 0);
        if (audioEl.ended) {
          songPlaying = false;
          $("song-stop-btn")?.classList.add("hidden");
          $("song-play-btn")?.classList.remove("hidden");
          setSongStatus("FINISHED");
        }
        return;
      }
      const cur = audioEl.currentTime;
      const active = plan.lineTimings.find((lt) => cur >= lt.start && cur <= lt.end);
      const nextIdx = active ? active.idx : -1;
      if (nextIdx !== lastActive) {
        lastActive = nextIdx;
        renderKaraoke(plan.allLines, nextIdx);
      }
      // 3D avatar lip-sync pulses strictly when a singing note is active!
      const noteNow = plan.noteEvents.find((ev) => cur >= ev.t && cur <= ev.t + ev.dur);
      bridge().setSpeakingVisual?.(Boolean(noteNow), noteNow ? (noteNow.isChorus ? 0.95 : 0.72) : 0);
      songKaraokeRaf = requestAnimationFrame(tick);
    };
    tick();
  }

  // Spoken guide fallback (only when user explicitly selects "Spoken Lyrics Guide")
  function playSpokenGuideMode(p, myToken) {
    const plan = buildSongPlan(p.rawLyrics, p.genre, p.scale, p.bpm);
    const singable = plan.allLines.map((l, idx) => ({ ...l, idx })).filter((l) => !l.isSection);
    const voiceOpts = resolveSongVoiceOptions();
    try {
      liveSongCtx = new (window.AudioContext || window.webkitAudioContext)();
      liveSongAnalyser = liveSongCtx.createAnalyser();
      liveSongAnalyser.fftSize = 128;
      liveSongAnalyser.connect(liveSongCtx.destination);
      scheduleFullSong(liveSongCtx, liveSongAnalyser, plan, p.genre, p.scale, p.bpm, "music_only", p.registerKey, false, p.useReverb, false);
      startSongVisualizer();
    } catch {}

    let step = 0;
    const next = () => {
      if (!songPlaying || myToken !== songStopToken) return;
      if (step >= singable.length) { stopSong(); setSongStatus("FINISHED"); return; }
      const item = singable[step];
      renderKaraoke(plan.allLines, item.idx);
      const detectedLang = bridge().detectScriptLangPrefix?.(item.text) || getSelectedSongLanguage();
      bridge().setSpeakingVisual?.(true, 0.85);
      bridge().speak?.(item.text, () => {
        if (!songPlaying || myToken !== songStopToken) return;
        step++;
        liveSongTimer = setTimeout(next, 240);
      }, { ...voiceOpts, lang: detectedLang });
    };
    next();
  }

  async function playSongLive() {
    const p = getSongParams();
    if (!p.rawLyrics) {
      toast("Tap Auto-Create & Sing Full Song or enter lyrics first!");
      return;
    }
    stopSong();
    const myToken = songStopToken;
    songPlaying = true;
    $("song-play-btn")?.classList.add("hidden");
    $("song-stop-btn")?.classList.remove("hidden");

    if (p.vocalMode === "spoken_guide") {
      setSongStatus("GUIDE PLAYING");
      playSpokenGuideMode(p, myToken);
      return;
    }

    // Build real studio stereo track (Clean Formant Singing + Harmony + Full Band!)
    setSongStatus("MIXING VOCAL & BAND…");
    try {
      const { blob, plan } = await renderSongWavBlob(true);
      if (myToken !== songStopToken) return;

      if (latestRenderedUrl) URL.revokeObjectURL(latestRenderedUrl);
      latestRenderedBlob = blob;
      latestRenderedPlan = plan;
      latestRenderedUrl = URL.createObjectURL(blob);

      const card = $("song-player-card");
      const audioEl = $("song-audio-player");
      if (card) card.classList.remove("hidden");
      if ($("song-player-title")) {
        const modeLabel = p.vocalMode === "music_only" ? "Instrumental Track"
          : p.vocalMode === "duet_choir" ? "Duet + Choir Master"
          : p.vocalMode === "indian_gamaka" ? "Indian Gamaka Vocal Master"
          : "Clean Singing Master";
        $("song-player-title").textContent = `🎵 ${modeLabel} (${p.genre.toUpperCase()} · ${p.bpm} BPM)`;
      }
      if ($("song-player-meta")) {
        $("song-player-meta").textContent = `44.1 kHz Stereo · ${Math.round(plan.totalDuration)}s · ${p.registerKey.toUpperCase()} · Zero Talking`;
      }
      if (audioEl) {
        audioEl.src = latestRenderedUrl;
        audioEl.currentTime = 0;
        await audioEl.play().catch(() => {});
        startSongVisualizer(audioEl);
        attachKaraokeSyncToAudio(audioEl, plan, myToken);
        setSongStatus("SINGING CLEANLY");
        toast("Clean singing master ready — zero talking!");
      }
    } catch (err) {
      toast(`Song synth error: ${err.message}`);
      stopSong();
      setSongStatus("ERROR");
    }
  }

  async function autoCreateCompleteMelodySong() {
    const scriptEl = $("song-script-input");
    let script = (scriptEl?.value || "").trim();
    if (!script) {
      const langPick = getSelectedSongLanguage().toLowerCase();
      script = langPick.includes("kannada")
        ? "ನಕ್ಷತ್ರಗಳ ಬೆಳಕಿನಲ್ಲಿ ಕನಸುಗಳ ಪಯಣ, ಹೃದಯದ ಮಧುರ ಹಾಡು"
        : "A heartfelt melodious song about chasing bright dreams under starry skies with hope and joy";
      if (scriptEl) scriptEl.value = script;
    }

    const detected = bridge().detectScriptLangPrefix?.(script) || "";
    const langSel = getSelectedSongLanguage().toLowerCase();
    const isIndic = ["kn", "hi", "ta", "te", "ml", "bn", "mr", "gu", "pa"].includes(detected)
      || /kannada|hindi|tamil|telugu|malayalam|bengali|marathi|indian/.test(langSel);

    // Fix clean singing mode, lush melody, harmony & tempo automatically without asking!
    if ($("song-vocal-mode")) $("song-vocal-mode").value = isIndic ? "indian_gamaka" : "duet_choir";
    if ($("song-genre")) $("song-genre").value = isIndic ? "indian" : "melody";
    if ($("song-scale")) $("song-scale").value = isIndic ? "raga" : "A_minor";
    if ($("song-bpm")) {
      $("song-bpm").value = isIndic ? "92" : "96";
      if ($("song-bpm-val")) $("song-bpm-val").textContent = `${$("song-bpm").value} BPM`;
    }
    if ($("song-fx-autotune")) $("song-fx-autotune").checked = true;
    if ($("song-fx-reverb")) $("song-fx-reverb").checked = true;
    $("song-tts-voice-wrap")?.classList.add("hidden");

    const btn = $("song-auto-melody-btn");
    if (btn) { btn.disabled = true; btn.textContent = "🎵 Producing Full Song…"; }
    try {
      const lyrics = await writeSongFromScript();
      if (lyrics) await playSongLive();
    } finally {
      if (btn) { btn.disabled = false; btn.textContent = "🎵 Auto-Create & Sing Full Song"; }
    }
  }

  async function triggerWavDownload(includeVocals) {
    const btnId = includeVocals ? "song-download-wav-btn" : "song-download-inst-btn";
    const btn = $(btnId);
    const prevText = btn ? btn.textContent : "";
    if (btn) { btn.disabled = true; btn.textContent = "Rendering .WAV…"; }
    setSongStatus("EXPORTING WAV…");

    try {
      let blob;
      let genre = $("song-genre")?.value || "melody";
      let bpm = $("song-bpm")?.value || "94";
      if (includeVocals && latestRenderedBlob) {
        blob = latestRenderedBlob;
      } else {
        const res = await renderSongWavBlob(includeVocals);
        blob = res.blob;
        genre = res.params.genre;
        bpm = res.params.bpm;
      }
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `Aether_${includeVocals ? "FullSong_Vocal" : "Instrumental"}_${genre}_${bpm}bpm.wav`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 4000);
      toast(`Downloaded ${includeVocals ? "Full Singing Song" : "Instrumental Backing"} (.WAV)!`);
      setSongStatus("WAV SAVED");
    } catch (err) {
      toast(`Could not render WAV: ${err.message}`);
      setSongStatus("ERROR");
    } finally {
      if (btn) { btn.disabled = false; btn.textContent = prevText; }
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
    $("song-vocal-mode")?.addEventListener("change", (e) => {
      const isSpoken = e.target.value === "spoken_guide";
      $("song-tts-voice-wrap")?.classList.toggle("hidden", !isSpoken);
      latestRenderedBlob = null;
    });
    ["song-genre", "song-scale", "song-register", "song-fx-autotune", "song-fx-reverb"].forEach((id) => {
      $(id)?.addEventListener("change", () => { latestRenderedBlob = null; });
    });
    $("song-bpm")?.addEventListener("input", (e) => {
      if ($("song-bpm-val")) $("song-bpm-val").textContent = `${e.target.value} BPM`;
      latestRenderedBlob = null;
    });
    $("song-lyrics-output")?.addEventListener("input", (e) => {
      renderKaraoke(parseLyricLines(e.target.value), -1);
      latestRenderedBlob = null;
    });

    // Keep audio player play/pause synced with karaoke & 3D avatar
    const audioEl = $("song-audio-player");
    if (audioEl) {
      audioEl.addEventListener("play", () => {
        if (latestRenderedPlan && !songPlaying) {
          songPlaying = true;
          $("song-play-btn")?.classList.add("hidden");
          $("song-stop-btn")?.classList.remove("hidden");
          setSongStatus("SINGING CLEANLY");
          startSongVisualizer(audioEl);
          attachKaraokeSyncToAudio(audioEl, latestRenderedPlan, songStopToken);
        }
      });
      audioEl.addEventListener("pause", () => {
        if (!audioEl.ended) {
          bridge().setSpeakingVisual?.(false, 0);
        }
      });
    }

    $("song-auto-melody-btn")?.addEventListener("click", autoCreateCompleteMelodySong);
    $("song-write-btn")?.addEventListener("click", writeSongFromScript);
    $("song-play-btn")?.addEventListener("click", playSongLive);
    $("song-stop-btn")?.addEventListener("click", stopSong);
    $("song-download-wav-btn")?.addEventListener("click", () => triggerWavDownload(true));
    $("song-download-inst-btn")?.addEventListener("click", () => triggerWavDownload(false));
    $("song-download-lrc-btn")?.addEventListener("click", () => {
      const p = getSongParams();
      if (!p.rawLyrics) { toast("No lyrics to export yet."); return; }
      const plan = latestRenderedPlan || buildSongPlan(p.rawLyrics, p.genre, p.scale, p.bpm);
      bridge().download?.(buildLrcText(plan), "Aether_Song_Synced.lrc", "text/plain;charset=utf-8");
      toast("Downloaded time-synced lyrics (.LRC)!");
    });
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
