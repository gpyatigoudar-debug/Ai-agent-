(() => {
  "use strict";

  const HF_TOKEN_KEY = "aether_hf_token_v1";
  const LOCAL_URL_KEY = "aether_local_song_url_v1";
  const CUSTOM_SPACE_KEY = "aether_custom_song_space_v1";

  const MODEL_SPACES = {
    acestep: {
      label: "ACE-Step 1.5 (50+ Languages · Kannada / Hindi / English)",
      spaceUrl: "https://ace-step-ace-step.hf.space",
      pageUrl: "https://huggingface.co/spaces/ACE-Step/ACE-Step"
    },
    acestep15: {
      label: "ACE-Step v1.5 Mirror (Fast Multilingual Singing)",
      spaceUrl: "https://ace-step-ace-step-v1-5.hf.space",
      pageUrl: "https://huggingface.co/spaces/ACE-Step/Ace-Step-v1.5"
    },
    diffrhythm: {
      label: "DiffRhythm (Full-Length LRC Lyrics-to-Song)",
      spaceUrl: "https://aslp-lab-diffrhythm.hf.space",
      pageUrl: "https://huggingface.co/spaces/ASLP-lab/DiffRhythm"
    },
    diffrhythm2: {
      label: "DiffRhythm 2 (High-Clarity Singing Vocals)",
      spaceUrl: "https://aslp-lab-diffrhythm2.hf.space",
      pageUrl: "https://huggingface.co/spaces/ASLP-lab/DiffRhythm2"
    },
    local: {
      label: "Local PC / Free Google Colab Server (http://localhost:8765)",
      spaceUrl: "",
      pageUrl: "https://huggingface.co/ACE-Step"
    },
    custom: {
      label: "Custom Hugging Face Space URL",
      spaceUrl: "",
      pageUrl: "https://huggingface.co/spaces?search=song"
    }
  };

  const $ = (id) => document.getElementById(id);
  const bridge = () => window.AetherBridge || {};
  const toast = (msg) => bridge().toast?.(msg);

  let latestAiAudioUrl = null;
  let latestAiAudioExt = "wav";

  function getHfToken() {
    try { return (localStorage.getItem(HF_TOKEN_KEY) || "").trim(); } catch { return ""; }
  }

  function setHfToken(val) {
    const clean = String(val || "").trim();
    try { localStorage.setItem(HF_TOKEN_KEY, clean); } catch {}
    if ($("ai-song-hf-token") && $("ai-song-hf-token").value !== clean) $("ai-song-hf-token").value = clean;
    if ($("hf-token-input") && $("hf-token-input").value !== clean) $("hf-token-input").value = clean;
  }

  function setAiSongStatus(msg, isBusy = false) {
    const box = $("ai-song-status");
    if (!box) return;
    box.classList.remove("hidden");
    box.textContent = msg;
    const btn = $("ai-song-generate-btn");
    if (btn) btn.disabled = isBusy;
  }

  function buildStylePrompt() {
    const genre = $("song-genre")?.value || "melody";
    const scale = $("song-scale")?.value || "A_minor";
    const bpm = $("song-bpm")?.value || "94";
    const reg = $("song-register")?.value || "soprano";
    const langSel = $("song-lang-select")?.value || "auto";
    const script = ($("song-script-input")?.value || "").trim();
    const detected = bridge().detectScriptLangPrefix?.(script) || "";

    const voiceMap = {
      soprano: "sweet female soprano lead vocals",
      alto: "warm emotional female alto vocals",
      tenor: "clear male tenor lead vocals",
      baritone: "deep soulful male baritone vocals",
      child: "bright gentle youthful vocals",
      choir: "lush layered duet and choir harmony vocals"
    };
    const genreMap = {
      indian: "Indian cinematic melodic song, tabla, bansuri flute, lush strings, acoustic guitar",
      melody: "emotional melodic ballad, warm piano, acoustic guitar, soft strings, clean studio mix",
      pop: "modern pop anthem, catchy chorus, punchy drums, warm synth pads, radio mix",
      rap: "melodic hip-hop, crisp 808 bass, clean trap hi-hats, expressive flow",
      lofi: "lo-fi chill R&B, dusty Rhodes piano, soft beat, dreamy atmosphere",
      edm: "energetic melodic EDM, soaring synth chords, driving bass, festival chorus",
      rock: "modern melodic rock, electric guitars, live drums, anthemic chorus",
      classical: "classical devotional Indian music, tanpura drone, flute, gentle rhythm",
      lullaby: "sweet soft lullaby, gentle music box, acoustic harp, soothing voice",
      acoustic: "warm unplugged acoustic song, fingerstyle guitar, soft percussion"
    };

    const langTag = langSel && langSel !== "auto" && langSel !== "custom"
      ? `${langSel} vocals`
      : detected === "kn" ? "Kannada vocals"
      : detected === "hi" ? "Hindi vocals"
      : detected === "ta" ? "Tamil vocals"
      : detected === "te" ? "Telugu vocals"
      : detected === "ml" ? "Malayalam vocals"
      : "clear natural singing vocals";

    return [
      langTag,
      voiceMap[reg] || "clean singing vocals",
      genreMap[genre] || genre,
      `${bpm} bpm`,
      scale.replace("_", " "),
      "high quality studio recording, clean vocals, crisp instruments"
    ].join(", ");
  }

  function toLrcFallback(rawLyrics, bpm) {
    const lines = String(rawLyrics || "").split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    const beatSec = 60 / Math.max(65, Math.min(155, parseInt(bpm, 10) || 94));
    let t = 4.0;
    const out = [];
    for (const ln of lines) {
      if (/^\[.+\]$/.test(ln)) {
        t += beatSec * 1.2;
        continue;
      }
      const m = Math.floor(t / 60);
      const s = t % 60;
      out.push(`[${String(m).padStart(2, "0")}:${s.toFixed(2).padStart(5, "0")}]${ln}`);
      t += Math.max(3.2, beatSec * 5.2);
    }
    return out.join("\n");
  }

  function getActiveLyricsAndScript() {
    const rawLyrics = ($("song-lyrics-output")?.value || "").trim();
    const script = ($("song-script-input")?.value || "").trim();
    if (rawLyrics) return rawLyrics;
    if (script) return `[Verse 1]\n${script}`;
    return "";
  }

  function getSelectedModelConfig() {
    const key = $("ai-song-engine")?.value || "acestep";
    const preset = MODEL_SPACES[key] || MODEL_SPACES.acestep;
    if (key === "custom") {
      const custom = ($("ai-song-custom-url")?.value || "").trim().replace(/\/+$/, "");
      return { key, label: preset.label, spaceUrl: custom, pageUrl: custom || preset.pageUrl };
    }
    if (key === "local") {
      const localUrl = ($("ai-song-local-url")?.value || "http://localhost:8765").trim().replace(/\/+$/, "");
      return { key, label: preset.label, spaceUrl: localUrl, pageUrl: preset.pageUrl };
    }
    return { key, ...preset };
  }

  // Extract first playable audio URL or file descriptor from Gradio SSE completion payload
  function findAudioRefInGradioOutput(obj) {
    if (!obj) return null;
    if (typeof obj === "string") {
      if (/\.(wav|mp3|ogg|flac|m4a)(\?|$)/i.test(obj) || obj.startsWith("data:audio/")) return obj;
      return null;
    }
    if (Array.isArray(obj)) {
      for (const item of obj) {
        const hit = findAudioRefInGradioOutput(item);
        if (hit) return hit;
      }
      return null;
    }
    if (typeof obj === "object") {
      if (obj.url && typeof obj.url === "string") return obj.url;
      if (obj.path && typeof obj.path === "string") return obj.path;
      for (const v of Object.values(obj)) {
        const hit = findAudioRefInGradioOutput(v);
        if (hit) return hit;
      }
    }
    return null;
  }

  // Dynamically map prompt/lyrics/duration to any Gradio Space's real /info schema
  function pickGradioEndpointAndData(infoJson, stylePrompt, rawLyrics, lrcLyrics, durationSec) {
    const named = infoJson?.named_endpoints || {};
    const entries = Object.entries(named);
    if (!entries.length) throw new Error("This Space did not expose a public Gradio API schema.");

    // Prefer music/song generation endpoints
    const preferred = entries.sort(([ka, va], [kb, vb]) => {
      const score = (k, v) => {
        const kl = k.toLowerCase();
        let s = 0;
        if (/infer|generate|predict|music|song|create|compose|run/.test(kl)) s += 5;
        if (/lora|train|upload|load|preset|clear|reset|stop|cancel|tab|sample/.test(kl)) s -= 10;
        if (Array.isArray(v?.parameters) && v.parameters.length >= 2) s += 3;
        return s;
      };
      return score(kb, vb) - score(ka, va);
    })[0];

    const [apiName, spec] = preferred;
    const params = Array.isArray(spec?.parameters) ? spec.parameters : [];
    const data = params.map((p) => {
      const hint = `${p.parameter_name || ""} ${p.label || ""} ${p.component || ""}`.toLowerCase();
      const typeStr = String(p.python_type?.type || p.type?.type || "").toLowerCase();
      const def = p.parameter_default;

      if (hint.includes("lyric") || hint.includes("lrc") || hint.includes("text_to_sing")) {
        return hint.includes("lrc") ? lrcLyrics : rawLyrics;
      }
      if (hint.includes("prompt") || hint.includes("tag") || hint.includes("style") || hint.includes("caption") || hint.includes("genre")) {
        return stylePrompt;
      }
      if (hint.includes("duration") || hint.includes("second") || hint.includes("length")) {
        if (typeStr.includes("int") || typeStr.includes("float") || typeStr.includes("number")) {
          return durationSec;
        }
        return def !== undefined && def !== null ? def : `${durationSec}s`;
      }
      if (def !== undefined) return def;
      if (typeStr.includes("bool")) return false;
      if (typeStr.includes("int") || typeStr.includes("float") || typeStr.includes("number")) return 0;
      if (typeStr.includes("str")) return "";
      return null;
    });

    return { apiName, data };
  }

  async function parseGradioSseStream(res, onProgress) {
    const reader = res.body?.getReader();
    if (!reader) {
      const text = await res.text();
      return parseGradioSseText(text);
    }
    const dec = new TextDecoder();
    let buf = "";
    let lastEvent = "";
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buf += dec.decode(value, { stream: true });
      const blocks = buf.split(/\r?\n\r?\n/);
      buf = blocks.pop() || "";
      for (const block of blocks) {
        const lines = block.split(/\r?\n/);
        let evName = lastEvent;
        let dataLine = "";
        for (const ln of lines) {
          if (ln.startsWith("event:")) evName = ln.slice(6).trim();
          else if (ln.startsWith("data:")) dataLine += ln.slice(5).trim();
        }
        lastEvent = evName;
        if (evName === "heartbeat" || evName === "generating") {
          onProgress?.("Neural singing model is composing vocals & band… (please wait ~20–60s)");
        }
        if (evName === "error") {
          throw new Error(`Model server error: ${dataLine || "Queue busy or ZeroGPU limit reached."}`);
        }
        if (evName === "complete" && dataLine) {
          return JSON.parse(dataLine);
        }
      }
    }
    if (buf.trim()) return parseGradioSseText(buf);
    throw new Error("Stream ended before the model returned audio.");
  }

  function parseGradioSseText(text) {
    const lines = String(text || "").split(/\r?\n/);
    let lastEv = "";
    for (const ln of lines) {
      if (ln.startsWith("event:")) lastEv = ln.slice(6).trim();
      if (ln.startsWith("data:") && lastEv === "complete") {
        return JSON.parse(ln.slice(5).trim());
      }
      if (ln.startsWith("data:") && lastEv === "error") {
        throw new Error(`Model error: ${ln.slice(5).trim()}`);
      }
    }
    throw new Error("No completed audio event returned by the Space.");
  }

  async function playRenderedAiAudio(blob, label, ext = "wav") {
    if (latestAiAudioUrl) URL.revokeObjectURL(latestAiAudioUrl);
    latestAiAudioUrl = URL.createObjectURL(blob);
    latestAiAudioExt = ext;

    const card = $("song-player-card");
    const audioEl = $("song-audio-player");
    if (card) card.classList.remove("hidden");
    if ($("song-player-title")) $("song-player-title").textContent = `🤖 ${label}`;
    if ($("song-player-meta")) $("song-player-meta").textContent = `Real AI Neural Singing · .${ext.toUpperCase()} · Ready to Play & Download`;
    if (audioEl) {
      audioEl.src = latestAiAudioUrl;
      audioEl.currentTime = 0;
      await audioEl.play().catch(() => {});
    }
    const dlBtn = $("ai-song-dl-btn");
    if (dlBtn) {
      dlBtn.classList.remove("hidden");
      dlBtn.textContent = `⬇ Download Real AI Song (.${ext.toUpperCase()})`;
    }
    const pill = $("song-status-pill");
    if (pill) pill.textContent = "REAL AI READY";
    toast("Real AI singing song generated!");
  }

  async function generateViaLocalServer(baseUrl, stylePrompt, rawLyrics, lrcLyrics, token) {
    setAiSongStatus(`Connecting to local/Colab AI song server at ${baseUrl}…`, true);
    const res = await fetch(`${baseUrl}/generate`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(token ? { Authorization: `Bearer ${token}` } : {})
      },
      body: JSON.stringify({
        style: stylePrompt,
        lyrics: rawLyrics,
        lrc_lyrics: lrcLyrics,
        duration: 60,
        bpm: parseInt($("song-bpm")?.value || "94", 10),
        model: "ACE-Step/ACE-Step"
      })
    });
    if (!res.ok) {
      const errTxt = await res.text().catch(() => "");
      throw new Error(`Local server error (${res.status}): ${errTxt.slice(0, 180)}`);
    }
    const cType = res.headers.get("content-type") || "";
    if (cType.startsWith("audio/") || cType.includes("octet-stream")) {
      const blob = await res.blob();
      const ext = cType.includes("mpeg") || cType.includes("mp3") ? "mp3" : "wav";
      await playRenderedAiAudio(blob, "Real AI Song (Local/Colab Model)", ext);
      return;
    }
    const json = await res.json();
    if (json.audio_base64) {
      const ext = json.ext || "wav";
      const bin = atob(json.audio_base64);
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      await playRenderedAiAudio(new Blob([bytes], { type: `audio/${ext}` }), "Real AI Song (Local/Colab Model)", ext);
      return;
    }
    throw new Error(json.error || "Local server did not return audio.");
  }

  async function generateWithFreeAiModel() {
    const cfg = getSelectedModelConfig();
    if (!cfg.spaceUrl) {
      toast("Enter a valid Hugging Face Space URL or Local Server URL first.");
      return;
    }
    let rawLyrics = getActiveLyricsAndScript();
    if (!rawLyrics) {
      toast("Write a song story or lyrics first (even 1 line works)!");
      return;
    }

    const token = getHfToken();
    const stylePrompt = buildStylePrompt();
    const bpm = $("song-bpm")?.value || "94";
    const lrcLyrics = toLrcFallback(rawLyrics, bpm);
    const openLink = $("ai-song-open-space-btn");
    if (openLink) {
      openLink.href = cfg.pageUrl;
      openLink.classList.remove("hidden");
    }

    if (cfg.key === "local") {
      try {
        await generateViaLocalServer(cfg.spaceUrl, stylePrompt, rawLyrics, lrcLyrics, token);
        setAiSongStatus("Done! Real AI-sung song loaded in the player above — click Download anytime.", false);
      } catch (err) {
        setAiSongStatus(
          `Could not reach ${cfg.spaceUrl}. Download "run_free_song_ai.py" below, run it on your PC or free Google Colab GPU, then tap Generate again! (${err.message})`,
          false
        );
        toast("Local server not running yet — see instructions below.");
      }
      return;
    }

    const headers = token ? { Authorization: `Bearer ${token}` } : {};
    try {
      setAiSongStatus(`Connecting to free open-source model: ${cfg.label}…`, true);
      let infoRes = await fetch(`${cfg.spaceUrl}/gradio_api/info`, { headers }).catch(() => null);
      let apiPrefix = "/gradio_api";
      if (!infoRes || !infoRes.ok) {
        infoRes = await fetch(`${cfg.spaceUrl}/info`, { headers }).catch(() => null);
        apiPrefix = "";
      }
      if (!infoRes || !infoRes.ok) {
        throw new Error(`Could not fetch API info from ${cfg.spaceUrl} (Space may be sleeping, busy, or blocked by browser CORS).`);
      }

      const infoJson = await infoRes.json();
      const { apiName, data } = pickGradioEndpointAndData(infoJson, stylePrompt, rawLyrics, lrcLyrics, 60);
      setAiSongStatus(`Submitting song job (${apiName}) to free GPU queue…`, true);

      const postRes = await fetch(`${cfg.spaceUrl}${apiPrefix}/call${apiName}`, {
        method: "POST",
        headers: { "Content-Type": "application/json", ...headers },
        body: JSON.stringify({ data })
      });
      if (!postRes.ok) {
        const errTxt = await postRes.text().catch(() => "");
        throw new Error(`Space queue rejected (${postRes.status}): ${errTxt.slice(0, 140)}`);
      }
      const { event_id } = await postRes.json();
      if (!event_id) throw new Error("Space did not return a job event_id.");

      setAiSongStatus("Job queued on free Hugging Face GPU! Generating real AI singing vocals (~25–75s)…", true);
      const streamRes = await fetch(`${cfg.spaceUrl}${apiPrefix}/call${apiName}/${encodeURIComponent(event_id)}`, { headers });
      if (!streamRes.ok) throw new Error(`Could not stream job result (${streamRes.status}).`);

      const outData = await parseGradioSseStream(streamRes, (msg) => setAiSongStatus(msg, true));
      let audioRef = findAudioRefInGradioOutput(outData);
      if (!audioRef) throw new Error("Model finished but no audio file URL was returned.");
      if (!/^https?:\/\//i.test(audioRef) && !audioRef.startsWith("data:")) {
        audioRef = `${cfg.spaceUrl}${apiPrefix}/file=${audioRef.replace(/^\/+/, "")}`;
      }

      setAiSongStatus("Downloading generated real AI singing track into player…", true);
      const audioRes = await fetch(audioRef, { headers });
      if (!audioRes.ok) throw new Error(`Audio fetch failed (${audioRes.status}).`);
      const blob = await audioRes.blob();
      const ext = /\.mp3/i.test(audioRef) || blob.type.includes("mpeg") ? "mp3" : "wav";
      await playRenderedAiAudio(blob, cfg.label, ext);
      setAiSongStatus("Done! Real AI-sung song loaded in the player above — click Play or Download!", false);
    } catch (err) {
      setAiSongStatus(
        `${err.message}\n\nTip (100% Free, Zero CORS Errors):\n1) Paste your FREE Hugging Face token (hf_...) above.\n2) OR click "Download Free PC / Colab Server (.py)" below to run ACE-Step / DiffRhythm cleanly with no browser restrictions.\n3) OR click "Open Free Model Space ↗" to generate directly on the model's free web UI and play/download there!`,
        false
      );
      toast("Free Space busy or blocked by CORS — try the Local/Colab .py launcher or Open Space button!");
    }
  }

  function downloadFreeLocalPythonServer() {
    const tokenHint = getHfToken() ? "# Token already copied! Or set HF_TOKEN env var" : "# Get FREE token at https://huggingface.co/settings/tokens";
    const pyScript = `# Aether Studio — FREE Real AI Song Server (ACE-Step / DiffRhythm)
# Created for Aether Studio (Creator: Likhith MP, 25/12/2026)
#
# HOW TO RUN (100% FREE on PC or Free Google Colab T4 GPU):
#   1. pip install gradio_client flask flask-cors
#   2. (Optional, removes queue limits) set HF_TOKEN=hf_your_free_token
#   3. python run_free_song_ai.py
#   4. In Aether Studio -> Songs -> Real AI Singing Model -> pick "Local PC / Free Colab Server"
#
# ${tokenHint}

import os
import mimetypes
from flask import Flask, request, jsonify, send_file
from flask_cors import CORS
from gradio_client import Client

app = Flask(__name__)
CORS(app)

HF_TOKEN = os.environ.get("HF_TOKEN", "").strip() or None
DEFAULT_SPACE = os.environ.get("SONG_SPACE", "ACE-Step/ACE-Step")

@app.route("/health", methods=["GET"])
def health():
    return jsonify({"ok": True, "space": DEFAULT_SPACE})

@app.route("/generate", methods=["POST"])
def generate():
    data = request.get_json(force=True) or {}
    style = str(data.get("style") or "emotional melodic ballad, clear vocals")
    lyrics = str(data.get("lyrics") or "[verse]\\nHello world")
    lrc = str(data.get("lrc_lyrics") or lyrics)
    duration = int(data.get("duration") or 60)
    auth = request.headers.get("Authorization", "")
    token = auth.replace("Bearer ", "").strip() if auth.startswith("Bearer ") else HF_TOKEN

    # Try ACE-Step first (50+ languages including Kannada, Hindi, English), fallback DiffRhythm
    last_err = None
    for space_id in [DEFAULT_SPACE, "ACE-Step/Ace-Step-v1.5", "ASLP-lab/DiffRhythm"]:
        try:
            print(f"[Aether Song AI] Connecting to free model Space: {space_id} ...")
            client = Client(space_id, hf_token=token) if token else Client(space_id)
            api_info = client.view_api(return_format="dict")
            named = (api_info or {}).get("named_endpoints", {})
            if not named:
                continue
            target = next((k for k in named if any(w in k.lower() for w in ["infer", "generate", "predict", "music", "song"])), list(named.keys())[0])
            params = named[target].get("parameters", [])
            kwargs = {}
            for p in params:
                pname = p.get("parameter_name", "")
                label = f"{pname} {p.get('label', '')}".lower()
                if "lyric" in label or "lrc" in label:
                    kwargs[pname] = lrc if "lrc" in label else lyrics
                elif any(w in label for w in ["prompt", "tag", "style", "caption", "genre"]):
                    kwargs[pname] = style
                elif "duration" in label or "second" in label:
                    kwargs[pname] = duration
            print(f"[Aether Song AI] Calling {space_id} -> {target} ...")
            result = client.predict(**kwargs, api_name=target) if kwargs else client.predict(style, lyrics, api_name=target)
            audio_path = find_audio(result)
            if audio_path and os.path.exists(audio_path):
                mime = mimetypes.guess_type(audio_path)[0] or "audio/wav"
                return send_file(audio_path, mimetype=mime, as_attachment=False)
        except Exception as e:
            last_err = str(e)
            print(f"[Aether Song AI] {space_id} failed: {last_err}")

    return jsonify({"error": last_err or "All free model Spaces are busy. Try again shortly."}), 502

def find_audio(obj):
    if isinstance(obj, str) and os.path.exists(obj) and any(obj.lower().endswith(e) for e in [".wav", ".mp3", ".ogg", ".flac", ".m4a"]):
        return obj
    if isinstance(obj, dict):
        for v in obj.values():
            hit = find_audio(v)
            if hit: return hit
    if isinstance(obj, (list, tuple)):
        for v in obj:
            hit = find_audio(v)
            if hit: return hit
    return None

if __name__ == "__main__":
    print("Aether Free Real AI Song Server running on http://localhost:8765")
    app.run(host="0.0.0.0", port=8765, debug=False)
`;
    bridge().download?.(pyScript, "run_free_song_ai.py", "text/x-python;charset=utf-8");
    toast("Downloaded run_free_song_ai.py! Run with Python on PC or free Google Colab GPU.");
  }

  function initSongAiModels() {
    const savedTok = getHfToken();
    if ($("ai-song-hf-token")) $("ai-song-hf-token").value = savedTok;
    if ($("hf-token-input")) $("hf-token-input").value = savedTok;

    try {
      const savedLocal = localStorage.getItem(LOCAL_URL_KEY);
      if (savedLocal && $("ai-song-local-url")) $("ai-song-local-url").value = savedLocal;
      const savedCustom = localStorage.getItem(CUSTOM_SPACE_KEY);
      if (savedCustom && $("ai-song-custom-url")) $("ai-song-custom-url").value = savedCustom;
    } catch {}

    $("ai-song-hf-token")?.addEventListener("input", (e) => setHfToken(e.target.value));
    $("hf-token-input")?.addEventListener("input", (e) => setHfToken(e.target.value));
    $("save-settings-btn")?.addEventListener("click", () => {
      if ($("hf-token-input")) setHfToken($("hf-token-input").value);
    });
    $("ai-song-local-url")?.addEventListener("input", (e) => {
      try { localStorage.setItem(LOCAL_URL_KEY, e.target.value.trim()); } catch {}
    });
    $("ai-song-custom-url")?.addEventListener("input", (e) => {
      try { localStorage.setItem(CUSTOM_SPACE_KEY, e.target.value.trim()); } catch {}
    });

    const syncEngineFields = () => {
      const val = $("ai-song-engine")?.value || "acestep";
      $("ai-song-local-wrap")?.classList.toggle("hidden", val !== "local");
      $("ai-song-custom-wrap")?.classList.toggle("hidden", val !== "custom");
      const openLink = $("ai-song-open-space-btn");
      const cfg = getSelectedModelConfig();
      if (openLink) openLink.href = cfg.pageUrl;
    };
    $("ai-song-engine")?.addEventListener("change", syncEngineFields);
    syncEngineFields();

    $("ai-song-generate-btn")?.addEventListener("click", generateWithFreeAiModel);
    $("ai-song-dl-server-btn")?.addEventListener("click", downloadFreeLocalPythonServer);
    $("ai-song-dl-btn")?.addEventListener("click", () => {
      if (!latestAiAudioUrl) { toast("Generate a real AI song first."); return; }
      const a = document.createElement("a");
      a.href = latestAiAudioUrl;
      a.download = `Aether_RealAI_Song.${latestAiAudioExt}`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      toast(`Downloaded Aether_RealAI_Song.${latestAiAudioExt}!`);
    });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initSongAiModels);
  } else {
    initSongAiModels();
  }
})();
