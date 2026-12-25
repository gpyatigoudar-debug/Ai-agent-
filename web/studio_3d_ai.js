(() => {
  "use strict";

  const HF_TOKEN_KEY = "aether_hf_token_v1";
  const LOCAL_3D_URL_KEY = "aether_local_3d_url_v1";
  const CUSTOM_3D_SPACE_KEY = "aether_custom_3d_space_v1";

  const SPACES_3D = {
    trellis: {
      label: "Microsoft TRELLIS (Best 360° Full-Color .GLB · MIT Free)",
      spaceId: "trellis-community/TRELLIS",
      spaceUrl: "https://trellis-community-trellis.hf.space",
      pageUrl: "https://huggingface.co/spaces/trellis-community/TRELLIS"
    },
    hunyuan3d: {
      label: "Tencent Hunyuan3D-2 (Sharp Solid Mesh .GLB · Open Source)",
      spaceId: "tencent/Hunyuan3D-2",
      spaceUrl: "https://tencent-hunyuan3d-2.hf.space",
      pageUrl: "https://huggingface.co/spaces/tencent/Hunyuan3D-2"
    },
    instantmesh: {
      label: "InstantMesh (Fast Multi-View .OBJ/.GLB · Apache 2.0)",
      spaceId: "TencentARC/InstantMesh",
      spaceUrl: "https://tencentarc-instantmesh.hf.space",
      pageUrl: "https://huggingface.co/spaces/TencentARC/InstantMesh"
    },
    triposr: {
      label: "TripoSR (Ultra-Fast Single-Photo 3D · MIT Free)",
      spaceId: "stabilityai/TripoSR",
      spaceUrl: "https://stabilityai-triposr.hf.space",
      pageUrl: "https://huggingface.co/spaces/stabilityai/TripoSR"
    },
    local: {
      label: "Local PC / Free Colab Python Server (http://localhost:8766)",
      spaceId: "",
      spaceUrl: "",
      pageUrl: "https://huggingface.co/spaces/trellis-community/TRELLIS"
    },
    custom: {
      label: "Custom Hugging Face 3D Space URL",
      spaceId: "",
      spaceUrl: "",
      pageUrl: "https://huggingface.co/spaces?search=image+to+3d"
    }
  };

  const $ = (id) => document.getElementById(id);
  const bridge = () => window.AetherBridge || {};
  const toast = (msg) => bridge().toast?.(msg);

  let latestAiGlbBlob = null;
  let latestAiFilename = "Aether_AI_3D_Model.glb";

  function getHfToken() {
    try { return (localStorage.getItem(HF_TOKEN_KEY) || "").trim(); } catch { return ""; }
  }

  function setHfToken(val) {
    const clean = String(val || "").trim();
    try { localStorage.setItem(HF_TOKEN_KEY, clean); } catch {}
    if ($("s3d-hf-token") && $("s3d-hf-token").value !== clean) $("s3d-hf-token").value = clean;
    if ($("ai-song-hf-token") && $("ai-song-hf-token").value !== clean) $("ai-song-hf-token").value = clean;
    if ($("hf-token-input") && $("hf-token-input").value !== clean) $("hf-token-input").value = clean;
  }

  function setStatus(msg, busy = false) {
    const el = $("s3d-ai-status");
    if (el) {
      el.classList.remove("hidden");
      el.textContent = msg;
    }
    const btn = $("s3d-ai-generate-btn");
    if (btn) btn.disabled = busy;
  }

  function getSelectedConfig() {
    const key = $("s3d-ai-engine")?.value || "trellis";
    const preset = SPACES_3D[key] || SPACES_3D.trellis;
    if (key === "local") {
      const url = ($("s3d-ai-local-url")?.value || "http://localhost:8766").trim().replace(/\/+$/, "");
      return { key, ...preset, spaceUrl: url };
    }
    if (key === "custom") {
      const url = ($("s3d-ai-custom-url")?.value || "").trim().replace(/\/+$/, "");
      return { key, ...preset, spaceUrl: url, pageUrl: url || preset.pageUrl };
    }
    return { key, ...preset };
  }

  // ---------- PURE BINARY glTF 2.0 (.GLB) PARSER ----------
  function linToSrgbByte(c) {
    const v = Math.max(0, Math.min(1, c));
    const s = v <= 0.0031308 ? v * 12.92 : 1.055 * Math.pow(v, 1 / 2.4) - 0.055;
    return Math.round(Math.max(0, Math.min(255, s * 255)));
  }

  function readAccessor(gltf, binBuffer, accIdx) {
    const acc = gltf.accessors?.[accIdx];
    if (!acc) return null;
    const bv = gltf.bufferViews?.[acc.bufferView];
    if (!bv) return null;
    const compType = acc.componentType;
    const typeCounts = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 };
    const nComp = typeCounts[acc.type] || 1;
    const count = acc.count || 0;
    const byteOffset = (bv.byteOffset || 0) + (acc.byteOffset || 0);
    const bytesPerElem = compType === 5126 || compType === 5125 ? 4 : compType === 5123 || compType === 5122 ? 2 : 1;
    const stride = bv.byteStride || nComp * bytesPerElem;
    const dv = new DataView(binBuffer);

    const readVal = (off) => {
      if (compType === 5126) return dv.getFloat32(off, true);
      if (compType === 5125) return dv.getUint32(off, true);
      if (compType === 5123) return dv.getUint16(off, true);
      if (compType === 5122) return dv.getInt16(off, true);
      if (compType === 5121) return dv.getUint8(off);
      return dv.getInt8(off);
    };

    return { count, nComp, compType, normalized: Boolean(acc.normalized), byteOffset, stride, readVal };
  }

  function parseGlbArrayBuffer(arrayBuffer) {
    if (!arrayBuffer || arrayBuffer.byteLength < 20) {
      throw new Error("Invalid GLB file (too small).");
    }
    const dv = new DataView(arrayBuffer);
    const magic = dv.getUint32(0, true);
    if (magic !== 0x46546c67) {
      throw new Error("Not a valid binary .GLB (glTF 2.0) file.");
    }
    const version = dv.getUint32(4, true);
    if (version !== 2) {
      throw new Error(`Unsupported glTF version: ${version}`);
    }

    let pos = 12;
    let gltfJson = null;
    let binChunk = null;
    while (pos + 8 <= arrayBuffer.byteLength) {
      const chunkLen = dv.getUint32(pos, true);
      const chunkType = dv.getUint32(pos + 4, true);
      const chunkStart = pos + 8;
      if (chunkType === 0x4e4f534a) {
        const text = new TextDecoder().decode(new Uint8Array(arrayBuffer, chunkStart, chunkLen));
        gltfJson = JSON.parse(text);
      } else if (chunkType === 0x004e4942) {
        binChunk = arrayBuffer.slice(chunkStart, chunkStart + chunkLen);
      }
      pos = chunkStart + chunkLen;
    }
    if (!gltfJson || !binChunk) {
      throw new Error("GLB is missing JSON or BIN chunk.");
    }

    const verts = [];
    const faces = [];
    const meshes = gltfJson.meshes || [];
    for (const m of meshes) {
      for (const prim of (m.primitives || [])) {
        const mode = prim.mode === undefined ? 4 : prim.mode;
        if (mode !== 4) continue; // TRIANGLES only
        const posAcc = readAccessor(gltfJson, binChunk, prim.attributes?.POSITION);
        if (!posAcc || posAcc.count === 0) continue;

        const colAcc = prim.attributes?.COLOR_0 !== undefined
          ? readAccessor(gltfJson, binChunk, prim.attributes.COLOR_0)
          : null;
        const idxAcc = prim.indices !== undefined
          ? readAccessor(gltfJson, binChunk, prim.indices)
          : null;

        const matBase = gltfJson.materials?.[prim.material]?.pbrMetallicRoughness?.baseColorFactor;
        const fallbackCol = Array.isArray(matBase) && matBase.length >= 3
          ? [linToSrgbByte(matBase[0]), linToSrgbByte(matBase[1]), linToSrgbByte(matBase[2])]
          : null;

        const baseVert = verts.length;
        const vCols = colAcc ? new Array(posAcc.count) : null;
        for (let i = 0; i < posAcc.count; i++) {
          const off = posAcc.byteOffset + i * posAcc.stride;
          verts.push([posAcc.readVal(off), posAcc.readVal(off + 4), posAcc.readVal(off + 8)]);
          if (colAcc && i < colAcc.count) {
            const co = colAcc.byteOffset + i * colAcc.stride;
            const bpe = colAcc.compType === 5126 ? 4 : colAcc.compType === 5123 ? 2 : 1;
            const maxDiv = colAcc.compType === 5121 ? 255 : colAcc.compType === 5123 ? 65535 : 1;
            const r = colAcc.readVal(co) / maxDiv;
            const g = colAcc.readVal(co + bpe) / maxDiv;
            const b = colAcc.readVal(co + bpe * 2) / maxDiv;
            vCols[i] = [linToSrgbByte(r), linToSrgbByte(g), linToSrgbByte(b)];
          }
        }

        const triCount = idxAcc ? Math.floor(idxAcc.count / 3) : Math.floor(posAcc.count / 3);
        for (let t = 0; t < triCount; t++) {
          let i0, i1, i2;
          if (idxAcc) {
            i0 = idxAcc.readVal(idxAcc.byteOffset + (t * 3) * idxAcc.stride);
            i1 = idxAcc.readVal(idxAcc.byteOffset + (t * 3 + 1) * idxAcc.stride);
            i2 = idxAcc.readVal(idxAcc.byteOffset + (t * 3 + 2) * idxAcc.stride);
          } else {
            i0 = t * 3; i1 = t * 3 + 1; i2 = t * 3 + 2;
          }
          const c = (vCols && vCols[i0]) || fallbackCol;
          faces.push({ i: [baseVert + i0, baseVert + i1, baseVert + i2], color: c });
        }
      }
    }

    if (!verts.length || !faces.length) {
      throw new Error("GLB parsed with zero triangles.");
    }
    const maxFaces = 4800;
    const step = faces.length > maxFaces ? Math.ceil(faces.length / maxFaces) : 1;
    return {
      verts,
      faces: step === 1 ? faces : faces.filter((_, idx) => idx % step === 0),
      originalTriCount: faces.length
    };
  }

  // ---------- GRADIO SPACE CLIENT FOR FREE 3D AI ----------
  function find3dRefInPayload(obj) {
    if (!obj) return null;
    if (typeof obj === "string") {
      if (/\.(glb|gltf|obj|stl)(\?|$)/i.test(obj)) return obj;
      return null;
    }
    if (Array.isArray(obj)) {
      // Prefer .glb over .obj/.stl if multiple outputs exist
      let fallback = null;
      for (const item of obj) {
        const hit = find3dRefInPayload(item);
        if (hit && /\.glb(\?|$)/i.test(hit)) return hit;
        if (hit && !fallback) fallback = hit;
      }
      return fallback;
    }
    if (typeof obj === "object") {
      if (obj.url && /\.(glb|gltf|obj|stl)(\?|$)/i.test(obj.url)) return obj.url;
      if (obj.path && /\.(glb|gltf|obj|stl)(\?|$)/i.test(obj.path)) return obj.path;
      for (const v of Object.values(obj)) {
        const hit = find3dRefInPayload(v);
        if (hit) return hit;
      }
    }
    return null;
  }

  async function dataUrlToBlob(dataUrl) {
    const res = await fetch(dataUrl);
    return res.blob();
  }

  async function uploadImageToGradio(spaceUrl, blob, headers) {
    const fd = new FormData();
    fd.append("files", blob, "input.png");
    for (const ep of ["/gradio_api/upload", "/upload"]) {
      try {
        const r = await fetch(`${spaceUrl}${ep}`, { method: "POST", headers, body: fd });
        if (!r.ok) continue;
        const arr = await r.json();
        const path = Array.isArray(arr) ? arr[0] : arr?.files?.[0];
        if (path) {
          return {
            path,
            url: `${spaceUrl}/gradio_api/file=${path}`,
            orig_name: "input.png",
            meta: { _type: "gradio.FileData" }
          };
        }
      } catch {}
    }
    throw new Error("Could not upload photo to Space (CORS or Space sleeping). Try Local Python Server.");
  }

  function pick3dEndpoint(infoJson, uploadedFileRef) {
    const named = infoJson?.named_endpoints || {};
    const entries = Object.entries(named);
    if (!entries.length) throw new Error("Space exposed no public Gradio API endpoints.");
    const ranked = entries.sort(([ka, va], [kb, vb]) => {
      const score = (k, v) => {
        const kl = k.toLowerCase();
        let s = 0;
        if (/generate|extract|image_to_3d|shape|mesh|glb|predict|run|infer/.test(kl)) s += 6;
        if (/glb|export|mesh/.test(kl)) s += 2;
        if (/clear|reset|example|gallery|tab|stop|cancel|preprocess|preview|session/.test(kl)) s -= 10;
        const ps = Array.isArray(v?.parameters) ? v.parameters : [];
        if (ps.some((p) => /image|img|input/i.test(`${p.parameter_name} ${p.label} ${p.component}`))) s += 4;
        return s;
      };
      return score(kb, vb) - score(ka, va);
    })[0];

    const [apiName, spec] = ranked;
    const params = Array.isArray(spec?.parameters) ? spec.parameters : [];
    const data = params.map((p) => {
      const hint = `${p.parameter_name || ""} ${p.label || ""} ${p.component || ""}`.toLowerCase();
      const def = p.parameter_default;
      if (hint.includes("image") && (hint.includes("component") || hint.includes("input") || p.component === "Image" || !hint.includes("caption"))) {
        return uploadedFileRef;
      }
      if (hint.includes("remove") && hint.includes("background")) return true;
      if (def !== undefined) return def;
      const t = String(p.python_type?.type || p.type?.type || "").toLowerCase();
      if (t.includes("bool")) return false;
      if (t.includes("int") || t.includes("float") || t.includes("number")) return 0;
      if (t.includes("str")) return "";
      return null;
    });
    return { apiName, data };
  }

  function parseSseFinalPayload(text) {
    const blocks = String(text || "").split(/\r?\n\r?\n/);
    for (let i = blocks.length - 1; i >= 0; i--) {
      const lines = blocks[i].split(/\r?\n/);
      let ev = "", dataLine = "";
      for (const ln of lines) {
        if (ln.startsWith("event:")) ev = ln.slice(6).trim();
        else if (ln.startsWith("data:")) dataLine += ln.slice(5).trim();
      }
      if (ev === "error") throw new Error(dataLine || "Free 3D AI Space returned an error.");
      if (ev === "complete" && dataLine) return JSON.parse(dataLine);
    }
    return null;
  }

  async function generate3dWithFreeAi() {
    const cfg = getSelectedConfig();
    if (!cfg.spaceUrl) {
      toast("Enter a valid Hugging Face Space URL or Local Server URL.");
      return;
    }
    const photoUrl = window.Aether3D?.getActivePhotoDataUrl?.();
    if (!photoUrl) {
      toast("Upload a 2D photo first!");
      return;
    }

    const token = getHfToken();
    const headers = token ? { Authorization: `Bearer ${token}` } : {};
    setStatus(`Connecting to ${cfg.label}…`, true);

    try {
      const imgBlob = await dataUrlToBlob(photoUrl);

      // Direct local PC / Colab Flask launcher path
      if (cfg.key === "local") {
        const fd = new FormData();
        fd.append("image", imgBlob, "photo.png");
        fd.append("token", token);
        const resp = await fetch(`${cfg.spaceUrl}/generate3d`, { method: "POST", body: fd });
        if (!resp.ok) {
          const errJson = await resp.json().catch(() => ({}));
          throw new Error(errJson.error || `Local 3D server error (${resp.status})`);
        }
        const modelBlob = await resp.blob();
        const isObj = (resp.headers.get("content-type") || "").includes("text") || (resp.headers.get("content-disposition") || "").includes(".obj");
        await loadModelBlobIntoStudio(modelBlob, isObj ? "obj" : "glb", "Local AI 360° Model");
        return;
      }

      // Public Hugging Face Space Gradio API
      let infoJson = null;
      for (const ep of ["/gradio_api/info", "/info"]) {
        try {
          const r = await fetch(`${cfg.spaceUrl}${ep}`, { headers });
          if (r.ok) { infoJson = await r.json(); break; }
        } catch {}
      }
      if (!infoJson) {
        throw new Error("Browser blocked direct Space connection (CORS / GPU sleeping). Click 'Download run_free_3d_ai.py' to run free with zero limits!");
      }

      setStatus("Uploading your exact 2D photo to free 3D AI GPU…", true);
      const uploadedRef = await uploadImageToGradio(cfg.spaceUrl, imgBlob, headers);
      const { apiName, data } = pick3dEndpoint(infoJson, uploadedRef);

      setStatus(`Running 360° reconstruction on ${cfg.label} (${apiName})… Please wait 20–90s.`, true);
      const apiPrefix = infoJson?.named_endpoints ? "/gradio_api/call" : "/call";
      const submitRes = await fetch(`${cfg.spaceUrl}${apiPrefix}${apiName}`, {
        method: "POST",
        headers: { ...headers, "Content-Type": "application/json" },
        body: JSON.stringify({ data })
      });
      if (!submitRes.ok) throw new Error(`Space queue rejected (${submitRes.status}). Space may be busy or need free HF token.`);
      const { event_id: eventId } = await submitRes.json();
      if (!eventId) throw new Error("Missing event_id from Gradio queue.");

      const sseRes = await fetch(`${cfg.spaceUrl}${apiPrefix}${apiName}/${eventId}`, { headers });
      const sseText = await sseRes.text();
      const payload = parseSseFinalPayload(sseText);
      const ref = find3dRefInPayload(payload);
      if (!ref) throw new Error("Space finished but returned no .GLB/.OBJ 3D mesh file.");

      const fileUrl = ref.startsWith("http")
        ? ref
        : `${cfg.spaceUrl}/gradio_api/file=${ref.replace(/^\/+/, "")}`;

      setStatus("Downloading real 360° textured 3D mesh…", true);
      const fileRes = await fetch(fileUrl, { headers });
      if (!fileRes.ok) throw new Error(`Failed downloading 3D output (${fileRes.status}).`);
      const modelBlob = await fileRes.blob();
      const ext = /\.obj(\?|$)/i.test(fileUrl) ? "obj" : "glb";
      await loadModelBlobIntoStudio(modelBlob, ext, cfg.key.toUpperCase() + " 360°");
    } catch (err) {
      setStatus(`⚠ ${err.message} — Tip: Offline Exact Solid works immediately at 100%, or click "Download run_free_3d_ai.py" for free zero-CORS GPU 360° models.`, false);
      toast("Free 3D AI Space busy or blocked — see note below.");
    }
  }

  async function loadModelBlobIntoStudio(blob, ext, label) {
    latestAiGlbBlob = blob;
    latestAiFilename = `Aether_${label.replace(/[^a-z0-9]+/gi, "_")}.${ext}`;
    $("s3d-ai-dl-btn")?.classList.remove("hidden");

    if (ext === "obj") {
      const text = await blob.text();
      const parsed = window.Aether3D?.parseObjText?.(text);
      if (parsed) {
        window.Aether3D.loadExternalMesh(label, parsed, "#e2e8f0");
        setStatus(`✅ Real 360° .OBJ loaded! (${parsed.faces.length.toLocaleString()} tris). Drag to spin or export .GLB/.OBJ.`, false);
      }
    } else {
      const buf = await blob.arrayBuffer();
      const parsed = parseGlbArrayBuffer(buf);
      window.Aether3D?.loadExternalMesh?.(label, parsed, "#e2e8f0");
      setStatus(`✅ Real 360° textured .GLB loaded! (${parsed.originalTriCount.toLocaleString()} original tris). Download full-res .GLB below!`, false);
    }
  }

  function downloadLocal3dPythonServer() {
    const py = `"""
Aether Studio — Free Open-Source 2D→3D AI Server (Zero Paid APIs, Zero CORS)
Supports: Microsoft TRELLIS, Tencent Hunyuan3D-2, InstantMesh, TripoSR
Created for Aether Studio (Creator: Likhith MP, 25/12/2026)

INSTALL (one time, free):
    pip install flask flask-cors gradio_client

RUN (on PC or free Google Colab GPU):
    python run_free_3d_ai.py

Then inside Aether Studio → 3D Studio → Free AI 360° Model:
    Select "Local PC / Free Colab Python Server (http://localhost:8766)" and click Generate!
"""
import os
import tempfile
import mimetypes
from flask import Flask, request, send_file, jsonify
from flask_cors import CORS
from gradio_client import Client, handle_file

app = Flask(__name__)
CORS(app)

SPACES = [
    ("trellis-community/TRELLIS", "glb"),
    ("tencent/Hunyuan3D-2", "glb"),
    ("TencentARC/InstantMesh", "obj"),
    ("stabilityai/TripoSR", "obj"),
]

def find_3d_file(obj):
    if isinstance(obj, str) and os.path.exists(obj) and any(obj.lower().endswith(e) for e in [".glb", ".obj", ".gltf", ".stl"]):
        return obj
    if isinstance(obj, dict):
        for v in obj.values():
            hit = find_3d_file(v)
            if hit: return hit
    if isinstance(obj, (list, tuple)):
        for v in obj:
            hit = find_3d_file(v)
            if hit: return hit
    return None

@app.route("/generate3d", methods=["POST"])
def generate_3d():
    if "image" not in request.files:
        return jsonify({"error": "No image uploaded."}), 400
    token = (request.form.get("token") or os.environ.get("HF_TOKEN") or "").strip() or None
    fd, tmp_path = tempfile.mkstemp(suffix=".png")
    os.close(fd)
    request.files["image"].save(tmp_path)

    last_err = None
    try:
        for space_id, ext in SPACES:
            try:
                print(f"[Aether 3D AI] Trying free Space: {space_id} ...")
                client = Client(space_id, hf_token=token) if token else Client(space_id)
                info = client.view_api(return_format="dict")
                named = (info or {}).get("named_endpoints", {})
                target = next(
                    (k for k in named if any(w in k.lower() for w in ["generate", "image_to_3d", "shape", "mesh", "extract", "run"])),
                    next(iter(named.keys()), None)
                )
                if not target:
                    continue
                params = named[target].get("parameters", [])
                kwargs = {}
                for p in params:
                    pname = p.get("parameter_name", "")
                    label = f"{pname} {p.get('label', '')} {p.get('component', '')}".lower()
                    if "image" in label:
                        kwargs[pname] = handle_file(tmp_path)
                        break
                print(f"[Aether 3D AI] Calling {space_id} -> {target} ...")
                res = client.predict(**kwargs, api_name=target) if kwargs else client.predict(handle_file(tmp_path), api_name=target)
                out_file = find_3d_file(res)
                if out_file and os.path.exists(out_file):
                    mime = mimetypes.guess_type(out_file)[0] or ("model/gltf-binary" if out_file.endswith(".glb") else "text/plain")
                    return send_file(out_file, mimetype=mime, as_attachment=True, download_name=os.path.basename(out_file))
            except Exception as e:
                last_err = str(e)
                print(f"[Aether 3D AI] {space_id} failed: {last_err}")
        return jsonify({"error": last_err or "All free 3D AI Spaces are busy. Try again shortly."}), 502
    finally:
        if os.path.exists(tmp_path):
            os.remove(tmp_path)

if __name__ == "__main__":
    print("Aether Free Open-Source 2D→3D Server running on http://localhost:8766")
    app.run(host="0.0.0.0", port=8766, debug=False)
`;
    bridge().download?.(py, "run_free_3d_ai.py", "text/x-python;charset=utf-8");
    toast("Downloaded run_free_3d_ai.py! Run with Python on PC or free Google Colab GPU.");
  }

  function initStudio3dAi() {
    const tok = getHfToken();
    if ($("s3d-hf-token")) $("s3d-hf-token").value = tok;
    try {
      const sl = localStorage.getItem(LOCAL_3D_URL_KEY);
      if (sl && $("s3d-ai-local-url")) $("s3d-ai-local-url").value = sl;
      const sc = localStorage.getItem(CUSTOM_3D_SPACE_KEY);
      if (sc && $("s3d-ai-custom-url")) $("s3d-ai-custom-url").value = sc;
    } catch {}

    $("s3d-hf-token")?.addEventListener("input", (e) => setHfToken(e.target.value));
    $("hf-token-input")?.addEventListener("input", (e) => setHfToken(e.target.value));
    $("s3d-ai-local-url")?.addEventListener("input", (e) => {
      try { localStorage.setItem(LOCAL_3D_URL_KEY, e.target.value.trim()); } catch {}
    });
    $("s3d-ai-custom-url")?.addEventListener("input", (e) => {
      try { localStorage.setItem(CUSTOM_3D_SPACE_KEY, e.target.value.trim()); } catch {}
    });

    const syncUi = () => {
      const val = $("s3d-ai-engine")?.value || "trellis";
      $("s3d-ai-local-wrap")?.classList.toggle("hidden", val !== "local");
      $("s3d-ai-custom-wrap")?.classList.toggle("hidden", val !== "custom");
      const lnk = $("s3d-ai-open-space-btn");
      if (lnk) lnk.href = getSelectedConfig().pageUrl;
    };
    $("s3d-ai-engine")?.addEventListener("change", syncUi);
    syncUi();

    $("s3d-ai-generate-btn")?.addEventListener("click", generate3dWithFreeAi);
    $("s3d-ai-dl-server-btn")?.addEventListener("click", downloadLocal3dPythonServer);
    $("s3d-ai-dl-btn")?.addEventListener("click", () => {
      if (!latestAiGlbBlob) { toast("Generate a free 3D AI model first."); return; }
      const url = URL.createObjectURL(latestAiGlbBlob);
      const a = document.createElement("a");
      a.href = url;
      a.download = latestAiFilename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 4000);
      toast(`Downloaded full-res ${latestAiFilename}!`);
    });
  }

  // Expose GLB parser for Node sanity tests or external file imports
  window.Aether3DAI = { parseGlbArrayBuffer, generate3dWithFreeAi, downloadLocal3dPythonServer };

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initStudio3dAi);
  } else {
    initStudio3dAi();
  }
})();
