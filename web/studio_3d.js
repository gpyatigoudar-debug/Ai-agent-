(() => {
  "use strict";

  const $ = (id) => document.getElementById(id);
  const bridge = () => window.AetherBridge || {};
  const toast = (msg) => bridge().toast?.(msg);

  // ---------- PURE OFFLINE 3D MATH & SOFTWARE RENDERER ----------
  function rotXY(p, yaw, pitch) {
    const cy = Math.cos(yaw), sy = Math.sin(yaw);
    const cp = Math.cos(pitch), sp = Math.sin(pitch);
    const x1 = p[0] * cy - p[2] * sy;
    const z1 = p[0] * sy + p[2] * cy;
    const y2 = p[1] * cp - z1 * sp;
    const z2 = p[1] * sp + z1 * cp;
    return [x1, y2, z2];
  }

  function hexToRgb(hex) {
    const clean = String(hex || "#22d3ee").replace("#", "");
    const n = parseInt(clean.length === 3 ? clean.split("").map((c) => c + c).join("") : clean, 16) || 0x22d3ee;
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }

  function shadeColor(rgb, n, colOverride = null) {
    const base = colOverride || rgb;
    // Key light from top-front-right
    const lx = 0.45, ly = 0.72, lz = 0.53;
    const dot = Math.max(0, n[0] * lx + n[1] * ly + n[2] * lz);
    const rim = Math.max(0, -n[2]) * 0.16;
    const lit = 0.24 + dot * 0.72 + rim;
    const r = Math.min(255, Math.round(base[0] * lit));
    const g = Math.min(255, Math.round(base[1] * lit));
    const b = Math.min(255, Math.round(base[2] * lit));
    return `rgb(${r},${g},${b})`;
  }

  function faceNormal(a, b, c) {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
    const vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    let nx = uy * vz - uz * vy;
    let ny = uz * vx - ux * vz;
    let nz = ux * vy - uy * vx;
    const len = Math.hypot(nx, ny, nz) || 1;
    return [nx / len, ny / len, nz / len];
  }

  function makeBox(cx, cy, cz, sx, sy, sz, color = null) {
    const hx = sx / 2, hy = sy / 2, hz = sz / 2;
    const verts = [
      [cx - hx, cy - hy, cz - hz], [cx + hx, cy - hy, cz - hz],
      [cx + hx, cy + hy, cz - hz], [cx - hx, cy + hy, cz - hz],
      [cx - hx, cy - hy, cz + hz], [cx + hx, cy - hy, cz + hz],
      [cx + hx, cy + hy, cz + hz], [cx - hx, cy + hy, cz + hz]
    ];
    const quads = [
      [0, 3, 2, 1], [4, 5, 6, 7],
      [0, 1, 5, 4], [2, 3, 7, 6],
      [0, 4, 7, 3], [1, 2, 6, 5]
    ];
    const faces = [];
    quads.forEach(([a, b, c, d]) => {
      faces.push({ i: [a, b, c], color });
      faces.push({ i: [a, c, d], color });
    });
    return { verts, faces };
  }

  function mergeMeshes(parts) {
    const verts = [];
    const faces = [];
    parts.forEach((p) => {
      const off = verts.length;
      p.verts.forEach((v) => verts.push(v));
      p.faces.forEach((f) => faces.push({ i: f.i.map((idx) => idx + off), color: f.color || null }));
    });
    return { verts, faces };
  }

  function makeCylinder(cx, cy, cz, rTop, rBot, h, segs = 12, color = null) {
    const verts = [];
    const faces = [];
    const hy = h / 2;
    for (let s = 0; s < segs; s++) {
      const a = (s / segs) * Math.PI * 2;
      verts.push([cx + Math.cos(a) * rBot, cy - hy, cz + Math.sin(a) * rBot]);
      verts.push([cx + Math.cos(a) * rTop, cy + hy, cz + Math.sin(a) * rTop]);
    }
    const botCenter = verts.length; verts.push([cx, cy - hy, cz]);
    const topCenter = verts.length; verts.push([cx, cy + hy, cz]);
    for (let s = 0; s < segs; s++) {
      const n = (s + 1) % segs;
      const b0 = s * 2, t0 = s * 2 + 1, b1 = n * 2, t1 = n * 2 + 1;
      faces.push({ i: [b0, b1, t1], color });
      faces.push({ i: [b0, t1, t0], color });
      faces.push({ i: [botCenter, b1, b0], color });
      faces.push({ i: [topCenter, t0, t1], color });
    }
    return { verts, faces };
  }

  function makeSphere(cx, cy, cz, r, lat = 10, lon = 14, color = null, squashY = 1) {
    const verts = [];
    const faces = [];
    for (let i = 0; i <= lat; i++) {
      const phi = (i / lat) * Math.PI;
      for (let j = 0; j < lon; j++) {
        const theta = (j / lon) * Math.PI * 2;
        verts.push([
          cx + Math.sin(phi) * Math.cos(theta) * r,
          cy + Math.cos(phi) * r * squashY,
          cz + Math.sin(phi) * Math.sin(theta) * r
        ]);
      }
    }
    for (let i = 0; i < lat; i++) {
      for (let j = 0; j < lon; j++) {
        const jn = (j + 1) % lon;
        const a = i * lon + j;
        const b = i * lon + jn;
        const c = (i + 1) * lon + jn;
        const d = (i + 1) * lon + j;
        faces.push({ i: [a, b, c], color });
        faces.push({ i: [a, c, d], color });
      }
    }
    return { verts, faces };
  }

  function makeRing(cx, cy, cz, rIn, rOut, segs = 24, color = null) {
    const verts = [];
    const faces = [];
    for (let s = 0; s < segs; s++) {
      const a = (s / segs) * Math.PI * 2;
      verts.push([cx + Math.cos(a) * rIn, cy, cz + Math.sin(a) * rIn]);
      verts.push([cx + Math.cos(a) * rOut, cy, cz + Math.sin(a) * rOut]);
    }
    for (let s = 0; s < segs; s++) {
      const n = (s + 1) % segs;
      const i0 = s * 2, o0 = s * 2 + 1, i1 = n * 2, o1 = n * 2 + 1;
      faces.push({ i: [i0, o0, o1], color });
      faces.push({ i: [i0, o1, i1], color });
      faces.push({ i: [o1, o0, i0], color });
      faces.push({ i: [i1, o1, o0], color });
    }
    return { verts, faces };
  }

  // ---------- 10 PROCEDURAL 3D MODEL PRESETS ----------
  function buildPresetMesh(type) {
    switch (type) {
      case "robot":
        return mergeMeshes([
          makeBox(0, 0.25, 0, 1.0, 1.1, 0.65),
          makeBox(0, 1.2, 0, 0.72, 0.66, 0.62, [200, 235, 255]),
          makeBox(-0.18, 1.26, 0.32, 0.14, 0.1, 0.06, [34, 211, 238]),
          makeBox(0.18, 1.26, 0.32, 0.14, 0.1, 0.06, [34, 211, 238]),
          makeBox(-0.74, 0.3, 0, 0.3, 0.95, 0.3),
          makeBox(0.74, 0.3, 0, 0.3, 0.95, 0.3),
          makeBox(-0.28, -0.78, 0, 0.32, 0.95, 0.38),
          makeBox(0.28, -0.78, 0, 0.32, 0.95, 0.38),
          makeCylinder(0, 1.72, 0, 0.03, 0.05, 0.42, 8, [251, 191, 36])
        ]);
      case "car":
        return mergeMeshes([
          makeBox(0, -0.1, 0, 1.35, 0.46, 2.5),
          makeBox(0, 0.34, -0.12, 1.12, 0.44, 1.22, [215, 240, 255]),
          makeBox(0, 0.06, 1.26, 1.2, 0.18, 0.1, [254, 240, 138]),
          makeBox(0, 0.06, -1.26, 1.2, 0.18, 0.1, [244, 63, 94]),
          makeBox(-0.74, -0.32, 0.78, 0.24, 0.5, 0.5, [30, 41, 59]),
          makeBox(0.74, -0.32, 0.78, 0.24, 0.5, 0.5, [30, 41, 59]),
          makeBox(-0.74, -0.32, -0.78, 0.24, 0.5, 0.5, [30, 41, 59]),
          makeBox(0.74, -0.32, -0.78, 0.24, 0.5, 0.5, [30, 41, 59])
        ]);
      case "spaceship":
        return mergeMeshes([
          makeCylinder(0, 0, 0.15, 0.05, 0.42, 2.4, 10),
          makeBox(0, 0, -0.25, 2.35, 0.1, 0.72),
          makeBox(0, 0.26, -0.82, 0.12, 0.6, 0.55, [244, 63, 94]),
          makeSphere(0, 0.22, 0.22, 0.26, 8, 10, [186, 230, 253], 0.8),
          makeCylinder(-0.62, -0.05, -0.75, 0.15, 0.18, 0.7, 8, [51, 65, 85]),
          makeCylinder(0.62, -0.05, -0.75, 0.15, 0.18, 0.7, 8, [51, 65, 85])
        ]);
      case "castle":
        return mergeMeshes([
          makeBox(0, -0.3, 0, 1.8, 1.2, 1.8),
          makeCylinder(-0.92, 0.1, -0.92, 0.34, 0.38, 1.9, 10),
          makeCylinder(0.92, 0.1, -0.92, 0.34, 0.38, 1.9, 10),
          makeCylinder(-0.92, 0.1, 0.92, 0.34, 0.38, 1.9, 10),
          makeCylinder(0.92, 0.1, 0.92, 0.34, 0.38, 1.9, 10),
          makeCylinder(-0.92, 1.32, -0.92, 0.02, 0.46, 0.68, 10, [244, 63, 94]),
          makeCylinder(0.92, 1.32, -0.92, 0.02, 0.46, 0.68, 10, [244, 63, 94]),
          makeCylinder(-0.92, 1.32, 0.92, 0.02, 0.46, 0.68, 10, [244, 63, 94]),
          makeCylinder(0.92, 1.32, 0.92, 0.02, 0.46, 0.68, 10, [244, 63, 94]),
          makeBox(0, -0.58, 0.94, 0.52, 0.62, 0.12, [71, 85, 105])
        ]);
      case "tree":
        return mergeMeshes([
          makeCylinder(0, -0.65, 0, 0.18, 0.28, 1.2, 9, [146, 64, 14]),
          makeCylinder(0, 0.15, 0, 0.1, 0.95, 0.95, 10),
          makeCylinder(0, 0.72, 0, 0.08, 0.74, 0.85, 10),
          makeCylinder(0, 1.24, 0, 0.02, 0.5, 0.74, 10)
        ]);
      case "planet":
        return mergeMeshes([
          makeSphere(0, 0, 0, 0.82, 12, 16),
          makeRing(0, 0, 0, 1.1, 1.72, 28, [251, 191, 36])
        ]);
      case "sword":
        return mergeMeshes([
          makeBox(0, 0.55, 0, 0.22, 1.9, 0.07),
          makeBox(0, 1.62, 0, 0.12, 0.28, 0.06, [224, 242, 254]),
          makeBox(0, -0.45, 0, 0.92, 0.14, 0.2, [251, 191, 36]),
          makeCylinder(0, -0.82, 0, 0.09, 0.09, 0.64, 8, [51, 65, 85]),
          makeSphere(0, -1.2, 0, 0.14, 6, 8, [251, 191, 36])
        ]);
      case "city":
        return mergeMeshes([
          makeBox(0, -0.85, 0, 2.4, 0.14, 2.4, [30, 41, 59]),
          makeBox(-0.65, -0.1, -0.55, 0.56, 1.4, 0.56),
          makeBox(0.15, 0.25, -0.45, 0.62, 2.1, 0.62),
          makeBox(0.76, -0.25, 0.25, 0.52, 1.1, 0.52, [167, 139, 250]),
          makeBox(-0.55, -0.35, 0.55, 0.6, 0.9, 0.54, [52, 211, 153]),
          makeBox(0.15, -0.48, 0.65, 0.48, 0.64, 0.48, [251, 191, 36])
        ]);
      case "egg":
        return mergeMeshes([
          makeSphere(0, 0.1, 0, 0.78, 12, 14, null, 1.32),
          makeRing(0, -0.82, 0, 0.48, 0.88, 18, [148, 163, 184])
        ]);
      default:
        return mergeMeshes([
          makeBox(0, 0, 0, 1.35, 1.35, 1.35),
          makeBox(0, 0, 0, 1.48, 0.4, 0.4, [248, 250, 252]),
          makeBox(0, 0, 0, 0.4, 1.48, 0.4, [248, 250, 252])
        ]);
    }
  }

  // ---------- OBJ / STL EXPORT & OBJ IMPORTER ----------
  function meshToObj(mesh, name = "AetherModel") {
    const lines = [`# Exported by Aether Studio 3D (Creator: Likhith MP)`, `o ${name}`];
    mesh.verts.forEach((v) => lines.push(`v ${v[0].toFixed(4)} ${v[1].toFixed(4)} ${v[2].toFixed(4)}`));
    mesh.faces.forEach((f) => lines.push(`f ${f.i[0] + 1} ${f.i[1] + 1} ${f.i[2] + 1}`));
    return lines.join("\n");
  }

  function meshToStl(mesh, name = "AetherModel") {
    const lines = [`solid ${name}`];
    mesh.faces.forEach((f) => {
      const a = mesh.verts[f.i[0]], b = mesh.verts[f.i[1]], c = mesh.verts[f.i[2]];
      const n = faceNormal(a, b, c);
      lines.push(`  facet normal ${n[0].toFixed(4)} ${n[1].toFixed(4)} ${n[2].toFixed(4)}`);
      lines.push("    outer loop");
      [a, b, c].forEach((v) => lines.push(`      vertex ${v[0].toFixed(4)} ${v[1].toFixed(4)} ${v[2].toFixed(4)}`));
      lines.push("    endloop");
      lines.push("  endfacet");
    });
    lines.push(`endsolid ${name}`);
    return lines.join("\n");
  }

  function parseObjText(text) {
    const verts = [];
    const faces = [];
    String(text || "").split(/\r?\n/).forEach((raw) => {
      const line = raw.trim();
      if (line.startsWith("v ")) {
        const p = line.split(/\s+/).slice(1).map(Number);
        if (p.length >= 3 && p.every(Number.isFinite)) verts.push([p[0], p[1], p[2]]);
      } else if (line.startsWith("f ")) {
        const idx = line.split(/\s+/).slice(1).map((tok) => parseInt(tok.split("/")[0], 10) - 1).filter((n) => Number.isFinite(n) && n >= 0);
        for (let k = 1; k < idx.length - 1; k++) {
          if (idx[0] < verts.length && idx[k] < verts.length && idx[k + 1] < verts.length) {
            faces.push({ i: [idx[0], idx[k], idx[k + 1]], color: null });
          }
        }
      }
    });
    if (!verts.length || !faces.length) throw new Error("OBJ file contains no valid vertices/faces.");
    // Normalize scale & center
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity, minZ = Infinity, maxZ = -Infinity;
    verts.forEach(([x, y, z]) => {
      if (x < minX) minX = x; if (x > maxX) maxX = x;
      if (y < minY) minY = y; if (y > maxY) maxY = y;
      if (z < minZ) minZ = z; if (z > maxZ) maxZ = z;
    });
    const cx = (minX + maxX) / 2, cy = (minY + maxY) / 2, cz = (minZ + maxZ) / 2;
    const span = Math.max(maxX - minX, maxY - minY, maxZ - minZ, 0.001);
    const scale = 2.0 / span;
    const normVerts = verts.map(([x, y, z]) => [(x - cx) * scale, (y - cy) * scale, (z - cz) * scale]);
    return { verts: normVerts, faces: faces.slice(0, 4500) };
  }

  function renderMeshToCanvas(canvas, mesh, opts) {
    if (!canvas || !mesh) return;
    const ctx = canvas.getContext("2d");
    const W = canvas.width, H = canvas.height;
    ctx.clearRect(0, 0, W, H);
    const bg = ctx.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, "#050b16");
    bg.addColorStop(1, "#0f1c33");
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);

    const yaw = opts.yaw || 0;
    const pitch = opts.pitch || 0.35;
    const camZ = opts.camZ || 4.8;
    const focal = Math.min(W, H) * 0.92;
    const baseRgb = hexToRgb(opts.color || "#22d3ee");

    const tVerts = mesh.verts.map((v) => rotXY(v, yaw, pitch));
    const drawList = [];
    for (let k = 0; k < mesh.faces.length; k++) {
      const f = mesh.faces[k];
      const a = tVerts[f.i[0]], b = tVerts[f.i[1]], c = tVerts[f.i[2]];
      if (!a || !b || !c) continue;
      const zAvg = (a[2] + b[2] + c[2]) / 3;
      if (zAvg + camZ < 0.3) continue;
      const n = faceNormal(a, b, c);
      drawList.push({ a, b, c, n, zAvg, col: f.color });
    }
    drawList.sort((p, q) => p.zAvg - q.zAvg);

    const proj = (v) => {
      const s = focal / (camZ - v[2]);
      return [W / 2 + v[0] * s, H / 2 - v[1] * s];
    };

    ctx.lineWidth = opts.wireframe ? 0.9 : 0.45;
    for (let k = 0; k < drawList.length; k++) {
      const d = drawList[k];
      const pa = proj(d.a), pb = proj(d.b), pc = proj(d.c);
      ctx.beginPath();
      ctx.moveTo(pa[0], pa[1]);
      ctx.lineTo(pb[0], pb[1]);
      ctx.lineTo(pc[0], pc[1]);
      ctx.closePath();
      if (opts.wireframe) {
        ctx.strokeStyle = shadeColor(baseRgb, d.n, d.col);
        ctx.stroke();
      } else {
        const fill = shadeColor(baseRgb, d.n, d.col);
        ctx.fillStyle = fill;
        ctx.fill();
        ctx.strokeStyle = "rgba(255,255,255,0.06)";
        ctx.stroke();
      }
    }
  }

  // ---------- 1. 2D → 3D DEPTH RELIEF CONVERTER ----------
  let convImg = null;
  let convMesh = null;
  let convYaw = 0.55;
  let convPitch = 0.58;

  function buildHeightmapMesh(img, res, depth) {
    const off = document.createElement("canvas");
    off.width = res;
    off.height = res;
    const octx = off.getContext("2d");
    if (img) {
      octx.drawImage(img, 0, 0, res, res);
    } else {
      // Built-in scenic mountain/wave demo image so user sees live 3D relief immediately
      const g = octx.createLinearGradient(0, 0, res, res);
      g.addColorStop(0, "#0b1933");
      g.addColorStop(0.5, "#38bdf8");
      g.addColorStop(1, "#0f172a");
      octx.fillStyle = g;
      octx.fillRect(0, 0, res, res);
      for (let i = 0; i < res; i++) {
        for (let j = 0; j < res; j++) {
          const dx = (i / res - 0.5) * 2.4;
          const dy = (j / res - 0.5) * 2.4;
          const h = Math.max(0, Math.exp(-(dx * dx + dy * dy) * 1.4) + 0.35 * Math.sin(dx * 4) * Math.cos(dy * 4));
          const v = Math.min(255, Math.round(h * 195));
          octx.fillStyle = `rgb(${Math.round(v * 0.35)},${Math.min(255, v + 35)},${Math.min(255, v + 75)})`;
          octx.fillRect(i, j, 1, 1);
        }
      }
    }
    const px = octx.getImageData(0, 0, res, res).data;
    const verts = [];
    const colors = [];
    const span = 2.6;
    for (let y = 0; y < res; y++) {
      for (let x = 0; x < res; x++) {
        const idx = (y * res + x) * 4;
        const r = px[idx], g = px[idx + 1], b = px[idx + 2];
        const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
        verts.push([
          (x / (res - 1) - 0.5) * span,
          (lum - 0.35) * depth * 0.72,
          (y / (res - 1) - 0.5) * span
        ]);
        colors.push([r, g, b]);
      }
    }
    const faces = [];
    for (let y = 0; y < res - 1; y++) {
      for (let x = 0; x < res - 1; x++) {
        const a = y * res + x;
        const b = a + 1;
        const c = a + res + 1;
        const d = a + res;
        faces.push({ i: [a, c, b], color: colors[a] });
        faces.push({ i: [a, d, c], color: colors[a] });
      }
    }
    return { verts, faces };
  }

  function rebuildConvertMesh() {
    const res = parseInt($("s3d-res-slider")?.value || "36", 10);
    const depth = parseFloat($("s3d-depth-slider")?.value || "1.6");
    if ($("s3d-res-val")) $("s3d-res-val").textContent = String(res);
    if ($("s3d-depth-val")) $("s3d-depth-val").textContent = depth.toFixed(1);
    convMesh = buildHeightmapMesh(convImg, res, depth);
  }

  function loadImageIntoConverter(src) {
    const im = new Image();
    im.crossOrigin = "anonymous";
    im.onload = () => {
      convImg = im;
      rebuildConvertMesh();
      toast("2D image converted into real 3D depth mesh!");
    };
    im.onerror = () => toast("Could not read that image into 3D converter.");
    im.src = src;
  }

  // ---------- 2. 3D MODEL LIBRARY ----------
  let modYaw = 0.5;
  let modPitch = 0.32;
  let activeModelType = "robot";
  let activeModelMesh = buildPresetMesh(activeModelType);

  // ---------- 3. UNITY-STYLE PLAYABLE 3D SCENE WORKBENCH ----------
  let sceneObjs = [
    { id: "o_player", name: "Player Robot", mesh: buildPresetMesh("robot"), x: 0, y: 0.7, z: 0, scale: 0.72, color: "#22d3ee", spin: false, isPlayer: true },
    { id: "o_tower", name: "Crystal Tower", mesh: buildPresetMesh("castle"), x: -3.2, y: 0.8, z: -2.4, scale: 0.85, color: "#a78bfa", spin: false, isPlayer: false },
    { id: "o_planet", name: "Orbital Planet", mesh: buildPresetMesh("planet"), x: 3.1, y: 1.5, z: -2.8, scale: 0.7, color: "#fbbf24", spin: true, isPlayer: false }
  ];
  let selectedId = "o_player";
  let sceneYaw = 0.25;
  let scenePitch = 0.34;
  const heldKeys = new Set();

  function getSelectedObj() {
    return sceneObjs.find((o) => o.id === selectedId) || sceneObjs[0] || null;
  }

  function renderHierarchy() {
    const box = $("s3d-hierarchy");
    if (!box) return;
    box.textContent = "";
    sceneObjs.forEach((o) => {
      const row = document.createElement("div");
      row.className = `tree-row${o.id === selectedId ? " active" : ""}`;
      const label = document.createElement("span");
      label.textContent = `${o.isPlayer ? "🎮 " : "🧊 "}${o.name}`;
      row.appendChild(label);
      row.onclick = () => {
        selectedId = o.id;
        renderHierarchy();
        syncInspector();
      };
      box.appendChild(row);
    });
  }

  function syncInspector() {
    const o = getSelectedObj();
    if (!o) return;
    if ($("s3d-ins-x")) $("s3d-ins-x").value = o.x.toFixed(1);
    if ($("s3d-ins-y")) $("s3d-ins-y").value = o.y.toFixed(1);
    if ($("s3d-ins-z")) $("s3d-ins-z").value = o.z.toFixed(1);
    if ($("s3d-ins-scale")) $("s3d-ins-scale").value = o.scale.toFixed(1);
    if ($("s3d-ins-color")) $("s3d-ins-color").value = o.color;
    if ($("s3d-ins-spin")) $("s3d-ins-spin").checked = o.spin;
    if ($("s3d-ins-player")) $("s3d-ins-player").checked = o.isPlayer;
  }

  function addObjectToScene(name, mesh, color = "#22d3ee") {
    const id = `o_${Date.now()}`;
    sceneObjs.push({
      id,
      name,
      mesh,
      x: Number((Math.random() * 4 - 2).toFixed(1)),
      y: 0.6,
      z: Number((Math.random() * 3 - 2).toFixed(1)),
      scale: 0.78,
      color,
      spin: false,
      isPlayer: false
    });
    selectedId = id;
    renderHierarchy();
    syncInspector();
    // Switch to Unity scene sub-tab
    document.querySelector('[data-s3d-sub="unity"]')?.click();
    toast(`Added "${name}" to 3D Game Scene!`);
  }

  function renderUnityScene(tSec) {
    const canvas = $("s3d-scene-canvas");
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    const W = canvas.width, H = canvas.height;
    const sky = $("s3d-sky-select")?.value || "cyber";
    const g = ctx.createLinearGradient(0, 0, 0, H);
    if (sky === "sunset") {
      g.addColorStop(0, "#1e1b4b"); g.addColorStop(0.55, "#be123c"); g.addColorStop(1, "#f59e0b");
    } else if (sky === "space") {
      g.addColorStop(0, "#01030a"); g.addColorStop(1, "#090f24");
    } else {
      g.addColorStop(0, "#040814"); g.addColorStop(0.6, "#0c1d3d"); g.addColorStop(1, "#05101f");
    }
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);

    // Move player-controlled object
    const player = sceneObjs.find((o) => o.isPlayer);
    if (player) {
      const spd = 0.08;
      if (heldKeys.has("a") || heldKeys.has("arrowleft")) player.x -= spd;
      if (heldKeys.has("d") || heldKeys.has("arrowright")) player.x += spd;
      if (heldKeys.has("w") || heldKeys.has("arrowup")) player.z -= spd;
      if (heldKeys.has("s") || heldKeys.has("arrowdown")) player.z += spd;
    }

    const camZ = 9.0;
    const focal = Math.min(W, H) * 1.1;
    const proj = (v) => {
      const r = rotXY(v, sceneYaw, scenePitch);
      const den = camZ - r[2];
      if (den <= 0.3) return null;
      const s = focal / den;
      return { x: W / 2 + r[0] * s, y: H / 2 - r[1] * s, z: r[2] };
    };

    // Ground grid
    ctx.strokeStyle = sky === "sunset" ? "rgba(255,235,205,0.22)" : "rgba(34,211,238,0.24)";
    ctx.lineWidth = 1;
    for (let k = -6; k <= 6; k++) {
      const a = proj([k, 0, -6]), b = proj([k, 0, 6]);
      if (a && b) { ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke(); }
      const c = proj([-6, 0, k]), d = proj([6, 0, k]);
      if (c && d) { ctx.beginPath(); ctx.moveTo(c.x, c.y); ctx.lineTo(d.x, d.y); ctx.stroke(); }
    }

    // Collect world-space triangles
    const tris = [];
    sceneObjs.forEach((o) => {
      const objYaw = o.spin ? tSec * 1.1 : 0;
      const rgb = hexToRgb(o.color);
      const worldVerts = o.mesh.verts.map((v) => {
        const rv = objYaw ? rotXY(v, objYaw, 0) : v;
        return [rv[0] * o.scale + o.x, rv[1] * o.scale + o.y, rv[2] * o.scale + o.z];
      });
      const viewVerts = worldVerts.map((v) => rotXY(v, sceneYaw, scenePitch));
      o.mesh.faces.forEach((f) => {
        const a = viewVerts[f.i[0]], b = viewVerts[f.i[1]], c = viewVerts[f.i[2]];
        if (!a || !b || !c) return;
        const zAvg = (a[2] + b[2] + c[2]) / 3;
        if (camZ - zAvg < 0.4) return;
        tris.push({ a, b, c, zAvg, n: faceNormal(a, b, c), rgb, col: f.color, sel: o.id === selectedId });
      });
    });
    tris.sort((p, q) => p.zAvg - q.zAvg);

    const pView = (v) => {
      const s = focal / (camZ - v[2]);
      return [W / 2 + v[0] * s, H / 2 - v[1] * s];
    };
    for (let k = 0; k < tris.length; k++) {
      const d = tris[k];
      const pa = pView(d.a), pb = pView(d.b), pc = pView(d.c);
      ctx.beginPath();
      ctx.moveTo(pa[0], pa[1]); ctx.lineTo(pb[0], pb[1]); ctx.lineTo(pc[0], pc[1]);
      ctx.closePath();
      ctx.fillStyle = shadeColor(d.rgb, d.n, d.col);
      ctx.fill();
      if (d.sel) {
        ctx.strokeStyle = "rgba(255,255,255,0.16)";
        ctx.lineWidth = 0.5;
        ctx.stroke();
      }
    }

    ctx.fillStyle = "rgba(255,255,255,0.72)";
    ctx.font = "11px system-ui";
    ctx.fillText("Drag to orbit · WASD / Arrows or buttons to move player", 12, 18);
  }

  function exportPlayableHtmlGame() {
    const serialized = JSON.stringify(sceneObjs.map((o) => ({
      name: o.name, x: o.x, y: o.y, z: o.z, scale: o.scale, color: o.color, spin: o.spin, isPlayer: o.isPlayer,
      verts: o.mesh.verts.slice(0, 600), faces: o.mesh.faces.slice(0, 900)
    })));
    const html = `<!DOCTYPE html><html lang="en"><head><meta charset="UTF-8"/><meta name="viewport" content="width=device-width,initial-scale=1"/><title>Aether 3D Game</title><style>*{margin:0;padding:0;box-sizing:border-box}body{background:#040814;color:#fff;font-family:system-ui;overflow:hidden}canvas{width:100vw;height:100vh;display:block}.hud{position:fixed;top:12px;left:14px;background:rgba(4,10,24,.7);padding:7px 14px;border-radius:999px;font-size:12px;border:1px solid #22d3ee}</style></head><body><div class="hud">Aether 3D Game (by Likhith MP) · WASD / Arrows to move · Drag to orbit</div><canvas id="c"></canvas><script>
const objs=${serialized};const c=document.getElementById('c'),x=c.getContext('2d');let W,H,yaw=0.25,pitch=0.32,drag=false,lx=0,ly=0;const keys=new Set();
function rs(){W=c.width=innerWidth;H=c.height=innerHeight}addEventListener('resize',rs);rs();
addEventListener('keydown',e=>keys.add(e.key.toLowerCase()));addEventListener('keyup',e=>keys.delete(e.key.toLowerCase()));
c.onpointerdown=e=>{drag=true;lx=e.clientX;ly=e.clientY};addEventListener('pointerup',()=>drag=false);
addEventListener('pointermove',e=>{if(!drag)return;yaw+=(e.clientX-lx)*0.008;pitch=Math.max(-1.1,Math.min(1.2,pitch+(e.clientY-ly)*0.008));lx=e.clientX;ly=e.clientY});
function rot(p,yw,pt){const cy=Math.cos(yw),sy=Math.sin(yw),cp=Math.cos(pt),sp=Math.sin(pt);const x1=p[0]*cy-p[2]*sy,z1=p[0]*sy+p[2]*cy;return[x1,p[1]*cp-z1*sp,p[1]*sp+z1*cp]}
function rgb(h){const n=parseInt(h.replace('#',''),16)||0x22d3ee;return[(n>>16)&255,(n>>8)&255,n&255]}
function loop(ms){requestAnimationFrame(loop);const t=ms/1000;const pl=objs.find(o=>o.isPlayer);if(pl){if(keys.has('a')||keys.has('arrowleft'))pl.x-=0.08;if(keys.has('d')||keys.has('arrowright'))pl.x+=0.08;if(keys.has('w')||keys.has('arrowup'))pl.z-=0.08;if(keys.has('s')||keys.has('arrowdown'))pl.z+=0.08}
x.fillStyle='#050b16';x.fillRect(0,0,W,H);const f=Math.min(W,H)*0.95,cz=9.2;const p=v=>{const r=rot(v,yaw,pitch);const s=f/(cz-r[2]);return[W/2+r[0]*s,H/2-r[1]*s,r[2]]};
x.strokeStyle='rgba(34,211,238,.25)';for(let k=-6;k<=6;k++){let a=p([k,0,-6]),b=p([k,0,6]);x.beginPath();x.moveTo(a[0],a[1]);x.lineTo(b[0],b[1]);x.stroke();a=p([-6,0,k]);b=p([6,0,k]);x.beginPath();x.moveTo(a[0],a[1]);x.lineTo(b[0],b[1]);x.stroke()}
const tris=[];objs.forEach(o=>{const base=rgb(o.color);const wv=o.verts.map(v=>{const rv=o.spin?rot(v,t,0):v;return rot([rv[0]*o.scale+o.x,rv[1]*o.scale+o.y,rv[2]*o.scale+o.z],yaw,pitch)});o.faces.forEach(fc=>{const a=wv[fc.i[0]],b=wv[fc.i[1]],cc=wv[fc.i[2]];if(!a||!b||!cc)return;const z=(a[2]+b[2]+cc[2])/3;if(cz-z<0.5)return;const ux=b[0]-a[0],uy=b[1]-a[1],uz=b[2]-a[2],vx=cc[0]-a[0],vy=cc[1]-a[1],vz=cc[2]-a[2];let nx=uy*vz-uz*vy,ny=uz*vx-ux*vz,nz=ux*vy-uy*vx;const ln=Math.hypot(nx,ny,nz)||1;const lit=0.25+Math.max(0,(nx*0.45+ny*0.72+nz*0.53)/ln)*0.75;const cl=fc.color||base;tris.push({a,b,cc,z,f:'rgb('+Math.round(cl[0]*lit)+','+Math.round(cl[1]*lit)+','+Math.round(cl[2]*lit)+')'})})});
tris.sort((a,b)=>a.z-b.z);tris.forEach(d=>{const s1=f/(cz-d.a[2]),s2=f/(cz-d.b[2]),s3=f/(cz-d.cc[2]);x.fillStyle=d.f;x.beginPath();x.moveTo(W/2+d.a[0]*s1,H/2-d.a[1]*s1);x.lineTo(W/2+d.b[0]*s2,H/2-d.b[1]*s2);x.lineTo(W/2+d.cc[0]*s3,H/2-d.cc[1]*s3);x.closePath();x.fill()})}
requestAnimationFrame(loop);</script></body></html>`;
    bridge().download?.(html, "Aether_3D_Game.html", "text/html;charset=utf-8");
    toast("Exported playable 3D HTML5 game!");
  }

  function exportUnityCSharpScript() {
    const code = `// Unity C# PlayerController exported from Aether Studio (Creator: Likhith MP, 25/12/2026)
// Attach this script to your imported .OBJ 3D model inside Unity Editor!
using UnityEngine;

public class PlayerController : MonoBehaviour
{
    public float moveSpeed = 6f;
    public float rotateSpeed = 120f;
    public float jumpForce = 7f;
    private Rigidbody rb;

    void Start()
    {
        rb = GetComponent<Rigidbody>();
        if (rb == null) rb = gameObject.AddComponent<Rigidbody>();
    }

    void Update()
    {
        float h = Input.GetAxis("Horizontal");
        float v = Input.GetAxis("Vertical");
        Vector3 move = new Vector3(h, 0f, v) * moveSpeed * Time.deltaTime;
        transform.Translate(move, Space.World);
        if (move.sqrMagnitude > 0.0001f)
        {
            Quaternion target = Quaternion.LookRotation(move.normalized);
            transform.rotation = Quaternion.RotateTowards(transform.rotation, target, rotateSpeed * Time.deltaTime);
        }
        if (Input.GetKeyDown(KeyCode.Space) && Mathf.Abs(rb.linearVelocity.y) < 0.05f)
        {
            rb.AddForce(Vector3.up * jumpForce, ForceMode.Impulse);
        }
    }
}
`;
    bridge().download?.(code, "PlayerController.cs", "text/plain;charset=utf-8");
    toast("Downloaded Unity C# script (PlayerController.cs)!");
  }

  function attachOrbitDrag(canvas, onDelta) {
    if (!canvas) return;
    let dragging = false, lx = 0, ly = 0;
    canvas.addEventListener("pointerdown", (e) => {
      dragging = true; lx = e.clientX; ly = e.clientY;
      canvas.setPointerCapture?.(e.pointerId);
    });
    canvas.addEventListener("pointerup", () => { dragging = false; });
    canvas.addEventListener("pointercancel", () => { dragging = false; });
    canvas.addEventListener("pointermove", (e) => {
      if (!dragging) return;
      onDelta((e.clientX - lx) * 0.01, (e.clientY - ly) * 0.01);
      lx = e.clientX; ly = e.clientY;
    });
  }

  function bindHoldButton(id, key) {
    const btn = $(id);
    if (!btn) return;
    const down = (e) => { e.preventDefault(); heldKeys.add(key); };
    const up = () => heldKeys.delete(key);
    btn.addEventListener("pointerdown", down);
    btn.addEventListener("pointerup", up);
    btn.addEventListener("pointerleave", up);
    btn.addEventListener("pointercancel", up);
  }

  function startLoop() {
    const tick = (ms) => {
      requestAnimationFrame(tick);
      if (!$("tab-studio3d")?.classList.contains("active")) return;
      const t = ms / 1000;
      const autoSpin = Boolean($("s3d-autospin-check")?.checked);
      if (!$("s3d-sub-convert")?.classList.contains("hidden")) {
        if (autoSpin) convYaw += 0.008;
        renderMeshToCanvas($("s3d-convert-canvas"), convMesh, {
          yaw: convYaw, pitch: convPitch, camZ: 4.5,
          wireframe: Boolean($("s3d-wireframe-check")?.checked), color: "#22d3ee"
        });
      }
      if (!$("s3d-sub-models")?.classList.contains("hidden")) {
        modYaw += 0.011;
        renderMeshToCanvas($("s3d-model-canvas"), activeModelMesh, {
          yaw: modYaw, pitch: modPitch, camZ: 4.6,
          wireframe: false, color: $("s3d-model-color")?.value || "#22d3ee"
        });
      }
      if (!$("s3d-sub-unity")?.classList.contains("hidden")) {
        renderUnityScene(t);
      }
    };
    requestAnimationFrame(tick);
  }

  function initStudio3D() {
    rebuildConvertMesh();
    renderHierarchy();
    syncInspector();

    // Sub-tabs
    document.querySelectorAll("[data-s3d-sub]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const sub = btn.dataset.s3dSub;
        document.querySelectorAll("[data-s3d-sub]").forEach((b) => b.classList.toggle("active", b === btn));
        $("s3d-sub-convert")?.classList.toggle("hidden", sub !== "convert");
        $("s3d-sub-models")?.classList.toggle("hidden", sub !== "models");
        $("s3d-sub-unity")?.classList.toggle("hidden", sub !== "unity");
      });
    });

    // Drag-to-orbit on all 3 canvases
    attachOrbitDrag($("s3d-convert-canvas"), (dx, dy) => { convYaw += dx; convPitch = Math.max(-1.2, Math.min(1.4, convPitch + dy)); });
    attachOrbitDrag($("s3d-model-canvas"), (dx, dy) => { modYaw += dx; modPitch = Math.max(-1.2, Math.min(1.4, modPitch + dy)); });
    attachOrbitDrag($("s3d-scene-canvas"), (dx, dy) => { sceneYaw += dx; scenePitch = Math.max(0.08, Math.min(1.3, scenePitch + dy)); });

    // 2D → 3D controls
    $("s3d-img-input")?.addEventListener("change", (e) => {
      const f = e.target.files?.[0];
      if (!f) return;
      const fr = new FileReader();
      fr.onload = () => loadImageIntoConverter(fr.result);
      fr.readAsDataURL(f);
      e.target.value = "";
    });
    $("s3d-use-latest-img-btn")?.addEventListener("click", () => {
      const src = bridge().getLatestImageData?.();
      if (!src) { toast("Generate or import an image in Imagine tab first!"); return; }
      loadImageIntoConverter(src);
    });
    $("s3d-depth-slider")?.addEventListener("input", rebuildConvertMesh);
    $("s3d-res-slider")?.addEventListener("input", rebuildConvertMesh);
    $("s3d-export-obj-btn")?.addEventListener("click", () => {
      if (!convMesh) return;
      bridge().download?.(meshToObj(convMesh, "Aether_2D_to_3D"), "Aether_2D_to_3D.obj", "text/plain;charset=utf-8");
      toast("Downloaded .OBJ — ready for Unity, Unreal Engine & Blender!");
    });
    $("s3d-export-stl-btn")?.addEventListener("click", () => {
      if (!convMesh) return;
      bridge().download?.(meshToStl(convMesh, "Aether_2D_to_3D"), "Aether_2D_to_3D.stl", "text/plain;charset=utf-8");
      toast("Downloaded .STL 3D printable model!");
    });
    $("s3d-send-to-scene-btn")?.addEventListener("click", () => {
      if (!convMesh) return;
      addObjectToScene("2D→3D Relief", convMesh, "#38bdf8");
    });

    // 3D Model Generator controls
    $("s3d-preset-select")?.addEventListener("change", (e) => {
      activeModelType = e.target.value;
      activeModelMesh = buildPresetMesh(activeModelType);
    });
    $("s3d-model-export-obj-btn")?.addEventListener("click", () => {
      bridge().download?.(meshToObj(activeModelMesh, activeModelType), `Aether_${activeModelType}.obj`, "text/plain;charset=utf-8");
      toast(`Downloaded Aether_${activeModelType}.obj!`);
    });
    $("s3d-model-add-scene-btn")?.addEventListener("click", () => {
      const label = $("s3d-preset-select")?.selectedOptions?.[0]?.textContent || activeModelType;
      addObjectToScene(label, buildPresetMesh(activeModelType), $("s3d-model-color")?.value || "#22d3ee");
    });

    // Unity-style Scene controls
    $("s3d-add-cube-btn")?.addEventListener("click", () => addObjectToScene("Tech Cube", buildPresetMesh("cube"), "#34d399"));
    $("s3d-import-obj-input")?.addEventListener("change", (e) => {
      const f = e.target.files?.[0];
      if (!f) return;
      const fr = new FileReader();
      fr.onload = () => {
        try {
          const parsed = parseObjText(fr.result);
          addObjectToScene(f.name.replace(/\.obj$/i, ""), parsed, "#e2e8f0");
        } catch (err) {
          toast(`OBJ import error: ${err.message}`);
        }
      };
      fr.readAsText(f);
      e.target.value = "";
    });
    $("s3d-export-game-btn")?.addEventListener("click", exportPlayableHtmlGame);
    $("s3d-export-unity-cs-btn")?.addEventListener("click", exportUnityCSharpScript);

    const bindIns = (id, fn) => $(id)?.addEventListener("input", () => { const o = getSelectedObj(); if (o) fn(o); });
    bindIns("s3d-ins-x", (o) => { o.x = parseFloat($("s3d-ins-x").value) || 0; });
    bindIns("s3d-ins-y", (o) => { o.y = parseFloat($("s3d-ins-y").value) || 0; });
    bindIns("s3d-ins-z", (o) => { o.z = parseFloat($("s3d-ins-z").value) || 0; });
    bindIns("s3d-ins-scale", (o) => { o.scale = Math.max(0.2, Math.min(5, parseFloat($("s3d-ins-scale").value) || 1)); });
    bindIns("s3d-ins-color", (o) => { o.color = $("s3d-ins-color").value; });
    $("s3d-ins-spin")?.addEventListener("change", () => { const o = getSelectedObj(); if (o) o.spin = $("s3d-ins-spin").checked; });
    $("s3d-ins-player")?.addEventListener("change", () => {
      const o = getSelectedObj();
      if (!o) return;
      if ($("s3d-ins-player").checked) sceneObjs.forEach((other) => { other.isPlayer = false; });
      o.isPlayer = $("s3d-ins-player").checked;
      renderHierarchy();
    });
    $("s3d-ins-delete-btn")?.addEventListener("click", () => {
      if (sceneObjs.length <= 1) { toast("Keep at least 1 object in the scene."); return; }
      sceneObjs = sceneObjs.filter((o) => o.id !== selectedId);
      selectedId = sceneObjs[0]?.id || "";
      renderHierarchy();
      syncInspector();
    });

    // Keyboard & touch player controls
    window.addEventListener("keydown", (e) => {
      if (!$("tab-studio3d")?.classList.contains("active") || $("s3d-sub-unity")?.classList.contains("hidden")) return;
      const tag = (e.target?.tagName || "").toLowerCase();
      if (tag === "input" || tag === "textarea") return;
      heldKeys.add(e.key.toLowerCase());
    });
    window.addEventListener("keyup", (e) => heldKeys.delete(e.key.toLowerCase()));
    bindHoldButton("s3d-ctrl-left", "a");
    bindHoldButton("s3d-ctrl-right", "d");
    bindHoldButton("s3d-ctrl-fwd", "w");
    bindHoldButton("s3d-ctrl-back", "s");

    startLoop();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initStudio3D);
  } else {
    initStudio3D();
  }
})();
