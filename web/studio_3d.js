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
    const lx = 0.42, ly = 0.68, lz = 0.60;
    const dot = Math.max(0, n[0] * lx + n[1] * ly + n[2] * lz);
    const fillLight = Math.max(0, -n[0] * 0.35 + n[1] * 0.15 - n[2] * 0.45) * 0.22;
    const lit = Math.min(1.08, 0.34 + dot * 0.62 + fillLight);
    const r = Math.min(255, Math.round(base[0] * lit));
    const g = Math.min(255, Math.round(base[1] * lit));
    const b = Math.min(255, Math.round(base[2] * lit));
    return `rgb(${r},${g},${b})`;
  }

  function faceNormal(a, b, c) {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
    const vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    const nx = uy * vz - uz * vy;
    const ny = uz * vx - ux * vz;
    const nz = ux * vy - uy * vx;
    const len = Math.hypot(nx, ny, nz) || 1;
    return [nx / len, ny / len, nz / len];
  }

  function normalizeMesh(verts, faces, targetSpan = 2.15) {
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity, minZ = Infinity, maxZ = -Infinity;
    for (let k = 0; k < verts.length; k++) {
      const v = verts[k];
      if (v[0] < minX) minX = v[0]; if (v[0] > maxX) maxX = v[0];
      if (v[1] < minY) minY = v[1]; if (v[1] > maxY) maxY = v[1];
      if (v[2] < minZ) minZ = v[2]; if (v[2] > maxZ) maxZ = v[2];
    }
    const cx = (minX + maxX) / 2, cy = (minY + maxY) / 2, cz = (minZ + maxZ) / 2;
    const span = Math.max(maxX - minX, maxY - minY, maxZ - minZ, 0.001);
    const scale = targetSpan / span;
    const normVerts = verts.map(([x, y, z]) => [(x - cx) * scale, (y - cy) * scale, (z - cz) * scale]);
    return { verts: normVerts, faces };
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
          makeCylinder(0, 0.15, 0, 0.1, 0.95, 0.95, 10, [34, 197, 94]),
          makeCylinder(0, 0.72, 0, 0.08, 0.74, 0.85, 10, [22, 163, 74]),
          makeCylinder(0, 1.24, 0, 0.02, 0.5, 0.74, 10, [74, 222, 128])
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

  // ---------- OBJ / STL / BINARY glTF 2.0 (.GLB) EXPORTERS ----------
  function meshToObj(mesh, name = "AetherModel") {
    const lines = [`# Exported by Aether Studio 3D (Creator: Likhith MP, 25/12/2026)`, `o ${name}`];
    // Estimate average vertex color from incident faces
    const vSum = mesh.verts.map(() => [0, 0, 0, 0]);
    mesh.faces.forEach((f) => {
      if (!f.color) return;
      f.i.forEach((idx) => {
        if (!vSum[idx]) return;
        vSum[idx][0] += f.color[0];
        vSum[idx][1] += f.color[1];
        vSum[idx][2] += f.color[2];
        vSum[idx][3] += 1;
      });
    });
    mesh.verts.forEach((v, idx) => {
      const s = vSum[idx];
      if (s && s[3] > 0) {
        lines.push(`v ${v[0].toFixed(4)} ${v[1].toFixed(4)} ${v[2].toFixed(4)} ${(s[0] / s[3] / 255).toFixed(4)} ${(s[1] / s[3] / 255).toFixed(4)} ${(s[2] / s[3] / 255).toFixed(4)}`);
      } else {
        lines.push(`v ${v[0].toFixed(4)} ${v[1].toFixed(4)} ${v[2].toFixed(4)}`);
      }
    });
    mesh.faces.forEach((f) => lines.push(`f ${f.i[0] + 1} ${f.i[1] + 1} ${f.i[2] + 1}`));
    return lines.join("\n");
  }

  function meshToStl(mesh, name = "AetherModel") {
    const lines = [`solid ${name}`];
    mesh.faces.forEach((f) => {
      const a = mesh.verts[f.i[0]], b = mesh.verts[f.i[1]], c = mesh.verts[f.i[2]];
      if (!a || !b || !c) return;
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

  // Real binary glTF 2.0 (.GLB) exporter with per-triangle flat normals & sRGB->linear vertex colors
  function srgbToLin(c) {
    const s = Math.max(0, Math.min(1, c / 255));
    return s <= 0.04045 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  }

  function meshToGlbArrayBuffer(mesh, name = "AetherModel", fallbackHex = "#22d3ee") {
    const fCount = mesh.faces.length;
    const vCount = fCount * 3;
    const defaultRgb = hexToRgb(fallbackHex);
    const positions = new Float32Array(vCount * 3);
    const normals = new Float32Array(vCount * 3);
    const colors = new Float32Array(vCount * 3);
    const indices = new Uint32Array(vCount);

    let minX = Infinity, minY = Infinity, minZ = Infinity;
    let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;

    for (let k = 0; k < fCount; k++) {
      const f = mesh.faces[k];
      const a = mesh.verts[f.i[0]], b = mesh.verts[f.i[1]], c = mesh.verts[f.i[2]];
      if (!a || !b || !c) continue;
      const n = faceNormal(a, b, c);
      const rgb = f.color || defaultRgb;
      const lr = srgbToLin(rgb[0]), lg = srgbToLin(rgb[1]), lb = srgbToLin(rgb[2]);
      const tri = [a, b, c];
      for (let m = 0; m < 3; m++) {
        const vi = k * 3 + m;
        const p = tri[m];
        positions[vi * 3] = p[0];
        positions[vi * 3 + 1] = p[1];
        positions[vi * 3 + 2] = p[2];
        normals[vi * 3] = n[0];
        normals[vi * 3 + 1] = n[1];
        normals[vi * 3 + 2] = n[2];
        colors[vi * 3] = lr;
        colors[vi * 3 + 1] = lg;
        colors[vi * 3 + 2] = lb;
        indices[vi] = vi;
        if (p[0] < minX) minX = p[0]; if (p[0] > maxX) maxX = p[0];
        if (p[1] < minY) minY = p[1]; if (p[1] > maxY) maxY = p[1];
        if (p[2] < minZ) minZ = p[2]; if (p[2] > maxZ) maxZ = p[2];
      }
    }
    if (!Number.isFinite(minX)) { minX = minY = minZ = 0; maxX = maxY = maxZ = 0; }

    const binByteLength = positions.byteLength + normals.byteLength + colors.byteLength + indices.byteLength;
    const binPadded = (binByteLength + 3) & ~3;
    const binBuf = new Uint8Array(binPadded);
    let offset = 0;
    const posOff = offset; binBuf.set(new Uint8Array(positions.buffer), offset); offset += positions.byteLength;
    const normOff = offset; binBuf.set(new Uint8Array(normals.buffer), offset); offset += normals.byteLength;
    const colOff = offset; binBuf.set(new Uint8Array(colors.buffer), offset); offset += colors.byteLength;
    const idxOff = offset; binBuf.set(new Uint8Array(indices.buffer), offset);

    const gltf = {
      asset: { version: "2.0", generator: "Aether Studio 3D (Creator: Likhith MP)" },
      scene: 0,
      scenes: [{ nodes: [0] }],
      nodes: [{ mesh: 0, name }],
      materials: [{
        name: "AetherVertexColorMat",
        pbrMetallicRoughness: { metallicFactor: 0.05, roughnessFactor: 0.72 },
        doubleSided: true
      }],
      meshes: [{
        name,
        primitives: [{
          attributes: { POSITION: 0, NORMAL: 1, COLOR_0: 2 },
          indices: 3,
          material: 0
        }]
      }],
      buffers: [{ byteLength: binPadded }],
      bufferViews: [
        { buffer: 0, byteOffset: posOff, byteLength: positions.byteLength, target: 34962 },
        { buffer: 0, byteOffset: normOff, byteLength: normals.byteLength, target: 34962 },
        { buffer: 0, byteOffset: colOff, byteLength: colors.byteLength, target: 34962 },
        { buffer: 0, byteOffset: idxOff, byteLength: indices.byteLength, target: 34963 }
      ],
      accessors: [
        { bufferView: 0, componentType: 5126, count: vCount, type: "VEC3", min: [minX, minY, minZ], max: [maxX, maxY, maxZ] },
        { bufferView: 1, componentType: 5126, count: vCount, type: "VEC3" },
        { bufferView: 2, componentType: 5126, count: vCount, type: "VEC3" },
        { bufferView: 3, componentType: 5125, count: vCount, type: "SCALAR" }
      ]
    };

    const enc = new TextEncoder();
    const jsonBytes = enc.encode(JSON.stringify(gltf));
    const jsonPad = (4 - (jsonBytes.byteLength % 4)) % 4;
    const jsonChunkLen = jsonBytes.byteLength + jsonPad;
    const totalLen = 12 + 8 + jsonChunkLen + 8 + binPadded;

    const out = new ArrayBuffer(totalLen);
    const dv = new DataView(out);
    const u8 = new Uint8Array(out);
    // GLB header
    dv.setUint32(0, 0x46546c67, true); // 'glTF'
    dv.setUint32(4, 2, true);
    dv.setUint32(8, totalLen, true);
    // JSON chunk
    dv.setUint32(12, jsonChunkLen, true);
    dv.setUint32(16, 0x4e4f534a, true); // 'JSON'
    u8.set(jsonBytes, 20);
    for (let p = 0; p < jsonPad; p++) u8[20 + jsonBytes.byteLength + p] = 0x20;
    // BIN chunk
    const binHeaderOff = 20 + jsonChunkLen;
    dv.setUint32(binHeaderOff, binPadded, true);
    dv.setUint32(binHeaderOff + 4, 0x004e4942, true); // 'BIN\0'
    u8.set(binBuf, binHeaderOff + 8);
    return out;
  }

  function downloadBlob(blob, filename) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  }

  function parseObjText(text) {
    const verts = [];
    const vertCols = [];
    const faces = [];
    String(text || "").split(/\r?\n/).forEach((raw) => {
      const line = raw.trim();
      if (line.startsWith("v ")) {
        const p = line.split(/\s+/).slice(1).map(Number);
        if (p.length >= 3 && p.slice(0, 3).every(Number.isFinite)) {
          verts.push([p[0], p[1], p[2]]);
          if (p.length >= 6 && p.slice(3, 6).every(Number.isFinite)) {
            const mult = p[3] <= 1 && p[4] <= 1 && p[5] <= 1 ? 255 : 1;
            vertCols.push([Math.round(p[3] * mult), Math.round(p[4] * mult), Math.round(p[5] * mult)]);
          } else {
            vertCols.push(null);
          }
        }
      } else if (line.startsWith("f ")) {
        const idx = line.split(/\s+/).slice(1).map((tok) => {
          const rawIdx = parseInt(tok.split("/")[0], 10);
          return rawIdx < 0 ? verts.length + rawIdx : rawIdx - 1;
        }).filter((n) => Number.isFinite(n) && n >= 0 && n < verts.length);
        for (let k = 1; k < idx.length - 1; k++) {
          const col = vertCols[idx[0]] || vertCols[idx[k]] || vertCols[idx[k + 1]] || null;
          faces.push({ i: [idx[0], idx[k], idx[k + 1]], color: col });
        }
      }
    });
    if (!verts.length || !faces.length) throw new Error("OBJ file contains no valid vertices/faces.");
    // Downsample evenly if huge so Canvas 2D stays smooth
    const maxFaces = 4800;
    const step = faces.length > maxFaces ? Math.ceil(faces.length / maxFaces) : 1;
    const kept = step === 1 ? faces : faces.filter((_, idx) => idx % step === 0);
    return normalizeMesh(verts, kept, 2.05);
  }

  // ---------- 2D RENDERER ----------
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

    // Subtle floor glow disc
    ctx.save();
    ctx.fillStyle = "rgba(34,211,238,0.08)";
    ctx.beginPath();
    ctx.ellipse(W / 2, H * 0.80, Math.min(W, H) * 0.34, Math.min(W, H) * 0.065, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    const yaw = opts.yaw || 0;
    const pitch = opts.pitch || 0.22;
    const camZ = opts.camZ || 4.4;
    const focal = Math.min(W, H) * 0.94;
    const baseRgb = hexToRgb(opts.color || "#22d3ee");

    const tVerts = mesh.verts.map((v) => rotXY(v, yaw, pitch));
    const drawList = [];
    for (let k = 0; k < mesh.faces.length; k++) {
      const f = mesh.faces[k];
      const a = tVerts[f.i[0]], b = tVerts[f.i[1]], c = tVerts[f.i[2]];
      if (!a || !b || !c) continue;
      const zAvg = (a[2] + b[2] + c[2]) / 3;
      if (camZ - zAvg < 0.35) continue;
      const n = faceNormal(a, b, c);
      drawList.push({ a, b, c, n, zAvg, col: f.color });
    }
    drawList.sort((p, q) => p.zAvg - q.zAvg);

    const proj = (v) => {
      const s = focal / (camZ - v[2]);
      return [W / 2 + v[0] * s, H / 2 - v[1] * s];
    };

    ctx.lineWidth = opts.wireframe ? 0.9 : 0.6;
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
        // Match fill color on thin seam stroke so triangles never show micro-cracks
        ctx.strokeStyle = fill;
        ctx.stroke();
      }
    }
  }

  // ---------- 1. EXACT FOREGROUND-ISOLATED WATERTIGHT 2D → 3D SOLID CONVERTER ----------
  let convImg = null;
  let convMesh = null;
  let convSourceName = "Demo Tree (Upload Photo!)";
  let convSourceType = "offline_solid"; // 'offline_solid' | 'low_poly' | 'ai_3d'
  let convYaw = 0.42;
  let convPitch = 0.14;
  let convCamZ = 4.35;
  let convMode = "balanced"; // 'lowpoly' | 'balanced' | 'high'
  let lastMaskData = null;

  function medianOf(arr) {
    if (!arr.length) return 0;
    const s = [...arr].sort((a, b) => a - b);
    return s[Math.floor(s.length / 2)];
  }

  function colorDist(r1, g1, b1, r2, g2, b2) {
    const dr = r1 - r2, dg = g1 - g2, db = b1 - b2;
    return Math.sqrt(dr * dr * 0.30 + dg * dg * 0.59 + db * db * 0.11);
  }

  // Pure math algorithm (also safe to test in Node with raw RGBA pixels!)
  function buildSolidCutoutMesh(rgba, res, opts = {}) {
    const bgThreshold = Number.isFinite(opts.bgThreshold) ? opts.bgThreshold : 34;
    const depth = Number.isFinite(opts.depth) ? opts.depth : 1.5;
    const smoothness = Number.isFinite(opts.smoothness) ? opts.smoothness : 0.65;
    const fillHoles = opts.fillHoles !== false;
    const n = res * res;

    // 1. Check whether photo has real alpha transparency
    let transparentCount = 0;
    for (let i = 0; i < n; i++) {
      if (rgba[i * 4 + 3] < 200) transparentCount++;
    }
    const useAlphaMask = transparentCount > n * 0.04;

    const mask = new Uint8Array(n); // 1 = object foreground, 0 = background
    if (useAlphaMask) {
      for (let i = 0; i < n; i++) mask[i] = rgba[i * 4 + 3] >= 120 ? 1 : 0;
    } else {
      // Sample border pixels to find dominant background RGB color
      const br = [], bg = [], bb = [];
      for (let x = 0; x < res; x++) {
        for (const y of [0, res - 1]) {
          const o = (y * res + x) * 4;
          br.push(rgba[o]); bg.push(rgba[o + 1]); bb.push(rgba[o + 2]);
        }
      }
      for (let y = 1; y < res - 1; y++) {
        for (const x of [0, res - 1]) {
          const o = (y * res + x) * 4;
          br.push(rgba[o]); bg.push(rgba[o + 1]); bb.push(rgba[o + 2]);
        }
      }
      const bgR = medianOf(br), bgG = medianOf(bg), bgB = medianOf(bb);

      // Border-connected flood fill removes outer background cleanly while protecting matching colors inside object!
      mask.fill(1);
      const visited = new Uint8Array(n);
      const queue = new Int32Array(n);
      let head = 0, tail = 0;
      const pushIfBg = (x, y) => {
        const i = y * res + x;
        if (visited[i]) return;
        const o = i * 4;
        const dBorder = colorDist(rgba[o], rgba[o + 1], rgba[o + 2], bgR, bgG, bgB);
        if (dBorder <= bgThreshold) {
          visited[i] = 1;
          mask[i] = 0;
          queue[tail++] = i;
        }
      };

      for (let x = 0; x < res; x++) { pushIfBg(x, 0); pushIfBg(x, res - 1); }
      for (let y = 1; y < res - 1; y++) { pushIfBg(0, y); pushIfBg(res - 1, y); }

      const dirs = [-1, 1, -res, res];
      while (head < tail) {
        const cur = queue[head++];
        const cx = cur % res, cy = (cur - cx) / res;
        const co = cur * 4;
        const cR = rgba[co], cG = rgba[co + 1], cB = rgba[co + 2];
        for (let d = 0; d < 4; d++) {
          const ni = cur + dirs[d];
          if (d === 0 && cx === 0) continue;
          if (d === 1 && cx === res - 1) continue;
          if (d === 2 && cy === 0) continue;
          if (d === 3 && cy === res - 1) continue;
          if (visited[ni]) continue;
          const no = ni * 4;
          const dGlobal = colorDist(rgba[no], rgba[no + 1], rgba[no + 2], bgR, bgG, bgB);
          const dStep = colorDist(rgba[no], rgba[no + 1], rgba[no + 2], cR, cG, cB);
          // Connect to border bg if close to global background OR gentle sky/studio gradient
          if (dGlobal <= bgThreshold || (dGlobal <= bgThreshold * 1.45 && dStep <= bgThreshold * 0.42)) {
            visited[ni] = 1;
            mask[ni] = 0;
            queue[tail++] = ni;
          }
        }
      }
    }

    // 2. Morphological center-hole filling (zero missing middle pieces!)
    if (fillHoles) {
      const outside = new Uint8Array(n);
      const q = new Int32Array(n);
      let h = 0, t = 0;
      const seed = (x, y) => {
        const i = y * res + x;
        if (!outside[i] && mask[i] === 0) { outside[i] = 1; q[t++] = i; }
      };
      for (let x = 0; x < res; x++) { seed(x, 0); seed(x, res - 1); }
      for (let y = 1; y < res - 1; y++) { seed(0, y); seed(res - 1, y); }
      while (h < t) {
        const cur = q[h++];
        const cx = cur % res, cy = (cur - cx) / res;
        if (cx > 0 && !outside[cur - 1] && mask[cur - 1] === 0) { outside[cur - 1] = 1; q[t++] = cur - 1; }
        if (cx < res - 1 && !outside[cur + 1] && mask[cur + 1] === 0) { outside[cur + 1] = 1; q[t++] = cur + 1; }
        if (cy > 0 && !outside[cur - res] && mask[cur - res] === 0) { outside[cur - res] = 1; q[t++] = cur - res; }
        if (cy < res - 1 && !outside[cur + res] && mask[cur + res] === 0) { outside[cur + res] = 1; q[t++] = cur + res; }
      }
      for (let i = 0; i < n; i++) {
        if (mask[i] === 0 && !outside[i]) mask[i] = 1;
      }
    }

    // Safety guard: if threshold was so high it erased almost the whole object, keep the full center intact
    let fgCount = 0;
    for (let i = 0; i < n; i++) fgCount += mask[i];
    if (fgCount < Math.max(8, n * 0.03)) {
      mask.fill(1);
      fgCount = n;
    }

    // 3. Remove tiny isolated 1-pixel noise specks in background (keeps object silhouette crisp)
    const cleaned = new Uint8Array(mask);
    for (let y = 1; y < res - 1; y++) {
      for (let x = 1; x < res - 1; x++) {
        const i = y * res + x;
        const sum = mask[i - 1] + mask[i + 1] + mask[i - res] + mask[i + res];
        if (mask[i] === 1 && sum === 0) cleaned[i] = 0;
        if (mask[i] === 0 && sum >= 3 && fillHoles) cleaned[i] = 1;
      }
    }
    mask.set(cleaned);

    // 4. Two-pass Chamfer Distance Transform from boundary -> smooth pillowed 3D volume
    const dist = new Float32Array(n);
    const INF = 1e6;
    for (let y = 0; y < res; y++) {
      for (let x = 0; x < res; x++) {
        const i = y * res + x;
        if (mask[i] === 0) { dist[i] = 0; continue; }
        const onEdge = x === 0 || y === 0 || x === res - 1 || y === res - 1
          || mask[i - 1] === 0 || mask[i + 1] === 0 || mask[i - res] === 0 || mask[i + res] === 0;
        dist[i] = onEdge ? 0.65 : INF;
      }
    }
    for (let y = 0; y < res; y++) {
      for (let x = 0; x < res; x++) {
        const i = y * res + x;
        if (dist[i] === 0) continue;
        let d = dist[i];
        if (x > 0) d = Math.min(d, dist[i - 1] + 1);
        if (y > 0) d = Math.min(d, dist[i - res] + 1);
        if (x > 0 && y > 0) d = Math.min(d, dist[i - res - 1] + 1.414);
        if (x < res - 1 && y > 0) d = Math.min(d, dist[i - res + 1] + 1.414);
        dist[i] = d;
      }
    }
    for (let y = res - 1; y >= 0; y--) {
      for (let x = res - 1; x >= 0; x--) {
        const i = y * res + x;
        if (dist[i] === 0) continue;
        let d = dist[i];
        if (x < res - 1) d = Math.min(d, dist[i + 1] + 1);
        if (y < res - 1) d = Math.min(d, dist[i + res] + 1);
        if (x < res - 1 && y < res - 1) d = Math.min(d, dist[i + res + 1] + 1.414);
        if (x > 0 && y < res - 1) d = Math.min(d, dist[i + res - 1] + 1.414);
        dist[i] = d;
      }
    }
    let maxDist = 1;
    for (let i = 0; i < n; i++) if (dist[i] > maxDist) maxDist = dist[i];

    // Normalize distance into rounded dome profile (sqrt creates natural organic volume for faces, trees, cars!)
    let zField = new Float32Array(n);
    const detailWeight = Math.max(0.05, 0.35 * (1 - smoothness * 0.7));
    for (let i = 0; i < n; i++) {
      if (mask[i] === 0) continue;
      const dNorm = Math.min(1, dist[i] / maxDist);
      const dome = Math.sqrt(dNorm);
      const o = i * 4;
      const lum = (0.299 * rgba[o] + 0.587 * rgba[o + 1] + 0.114 * rgba[o + 2]) / 255;
      // Gently blend luminance relief on top of dome — NEVER dips to zero or creates holes!
      zField[i] = Math.max(0.10, dome * (1 - detailWeight) + (0.35 + lum * 0.65) * dome * detailWeight);
    }

    // Smooth pass to prevent staircase rings on 3D object
    const smoothPasses = Math.max(1, Math.round(1 + smoothness * 3));
    for (let pass = 0; pass < smoothPasses; pass++) {
      const next = new Float32Array(zField);
      for (let y = 1; y < res - 1; y++) {
        for (let x = 1; x < res - 1; x++) {
          const i = y * res + x;
          if (mask[i] === 0) continue;
          let sum = zField[i] * 2, w = 2;
          const nbrs = [i - 1, i + 1, i - res, i + res];
          for (let k = 0; k < 4; k++) {
            const ni = nbrs[k];
            if (mask[ni] === 1) { sum += zField[ni]; w += 1; }
          }
          next[i] = sum / w;
        }
      }
      zField = next;
    }

    // 5. Build double-sided vertices: front (+Z) + smooth mirrored back (-Z)
    const span = 2.15;
    const halfThick = Math.max(0.20, depth * 0.44);
    const fIdx = new Int32Array(n).fill(-1);
    const bIdx = new Int32Array(n).fill(-1);
    const cellColor = new Array(n);
    const verts = [];

    // Sample corner heights safely across foreground cells
    const getCellVertZ = (vx, vy) => {
      let sum = 0, cnt = 0;
      for (let dy = -1; dy <= 0; dy++) {
        for (let dx = -1; dx <= 0; dx++) {
          const cx = vx + dx, cy = vy + dy;
          if (cx >= 0 && cy >= 0 && cx < res && cy < res) {
            const ci = cy * res + cx;
            if (mask[ci] === 1) { sum += zField[ci]; cnt++; }
          }
        }
      }
      return cnt ? sum / cnt : 0.08;
    };

    // Grid vertex lattice is (res+1) x (res+1) so EVERY cell has a crisp solid quad with zero gaps!
    const gW = res + 1;
    const gF = new Int32Array(gW * gW).fill(-1);
    const gB = new Int32Array(gW * gW).fill(-1);
    const ensureCorner = (vx, vy) => {
      const gi = vy * gW + vx;
      if (gF[gi] !== -1) return gi;
      const wx = (vx / res - 0.5) * span;
      const wy = (0.5 - vy / res) * span;
      const hz = Math.max(0.06, getCellVertZ(vx, vy) * halfThick);
      gF[gi] = verts.length;
      verts.push([wx, wy, hz]);
      gB[gi] = verts.length;
      verts.push([wx, wy, -hz]);
      return gi;
    };

    const faces = [];
    for (let y = 0; y < res; y++) {
      for (let x = 0; x < res; x++) {
        const ci = y * res + x;
        if (mask[ci] === 0) continue;
        const o = ci * 4;
        const col = [rgba[o], rgba[o + 1], rgba[o + 2]];
        // Subtle shade on rear face keeps true object hue recognizable from 360°
        const backCol = [Math.round(col[0] * 0.90), Math.round(col[1] * 0.90), Math.round(col[2] * 0.90)];
        const rimCol = [Math.round(col[0] * 0.84), Math.round(col[1] * 0.84), Math.round(col[2] * 0.84)];
        cellColor[ci] = col;
        fIdx[ci] = 1; bIdx[ci] = 1;

        const g00 = ensureCorner(x, y);
        const g10 = ensureCorner(x + 1, y);
        const g11 = ensureCorner(x + 1, y + 1);
        const g01 = ensureCorner(x, y + 1);

        // Front cap (+Z)
        faces.push({ i: [gF[g00], gF[g01], gF[g11]], color: col });
        faces.push({ i: [gF[g00], gF[g11], gF[g10]], color: col });

        // Back cap (-Z, reversed winding so normals point outward!)
        faces.push({ i: [gB[g00], gB[g11], gB[g01]], color: backCol });
        faces.push({ i: [gB[g00], gB[g10], gB[g11]], color: backCol });

        // Stitched watertight rim walls wherever cell touches background or image edge
        if (y === 0 || mask[ci - res] === 0) {
          faces.push({ i: [gF[g00], gF[g10], gB[g10]], color: rimCol });
          faces.push({ i: [gF[g00], gB[g10], gB[g00]], color: rimCol });
        }
        if (y === res - 1 || mask[ci + res] === 0) {
          faces.push({ i: [gF[g11], gF[g01], gB[g01]], color: rimCol });
          faces.push({ i: [gF[g11], gB[g01], gB[g11]], color: rimCol });
        }
        if (x === 0 || mask[ci - 1] === 0) {
          faces.push({ i: [gF[g01], gF[g00], gB[g00]], color: rimCol });
          faces.push({ i: [gF[g01], gB[g00], gB[g01]], color: rimCol });
        }
        if (x === res - 1 || mask[ci + 1] === 0) {
          faces.push({ i: [gF[g10], gF[g11], gB[g11]], color: rimCol });
          faces.push({ i: [gF[g10], gB[g11], gB[g10]], color: rimCol });
        }
      }
    }

    const norm = normalizeMesh(verts, faces, 2.25);
    return {
      mesh: norm,
      mask,
      res,
      fgPixels: fgCount,
      totalPixels: n,
      watertight: true
    };
  }

  function drawDemoTreeCanvas(size) {
    const off = document.createElement("canvas");
    off.width = size;
    off.height = size;
    const ctx = off.getContext("2d");
    // Clean light studio background so flood-fill isolates the tree cleanly
    ctx.fillStyle = "#f1f5f9";
    ctx.fillRect(0, 0, size, size);
    // Trunk
    ctx.fillStyle = "#78350f";
    ctx.fillRect(size * 0.43, size * 0.56, size * 0.14, size * 0.34);
    ctx.fillStyle = "#92400e";
    ctx.fillRect(size * 0.46, size * 0.56, size * 0.05, size * 0.34);
    // Branch accents
    ctx.strokeStyle = "#78350f";
    ctx.lineWidth = Math.max(2, size * 0.045);
    ctx.beginPath();
    ctx.moveTo(size * 0.50, size * 0.65);
    ctx.lineTo(size * 0.34, size * 0.52);
    ctx.moveTo(size * 0.50, size * 0.62);
    ctx.lineTo(size * 0.66, size * 0.50);
    ctx.stroke();
    // Foliage crown clusters (true green tree silhouette)
    const blobs = [
      [0.50, 0.28, 0.21, "#16a34a"],
      [0.34, 0.40, 0.17, "#15803d"],
      [0.66, 0.40, 0.17, "#16a34a"],
      [0.42, 0.30, 0.15, "#22c55e"],
      [0.58, 0.32, 0.14, "#4ade80"],
      [0.50, 0.45, 0.18, "#15803d"]
    ];
    blobs.forEach(([x, y, r, col]) => {
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.arc(size * x, size * y, size * r, 0, Math.PI * 2);
      ctx.fill();
    });
    return off;
  }

  function renderMaskPreview(srcCanvas, mask, res) {
    const mc = $("s3d-mask-canvas");
    if (!mc || !srcCanvas || !mask) return;
    const ctx = mc.getContext("2d");
    const W = mc.width, H = mc.height;
    ctx.clearRect(0, 0, W, H);
    ctx.fillStyle = "#060c18";
    ctx.fillRect(0, 0, W, H);

    const half = Math.floor(W / 2) - 4;
    const sz = Math.min(half, H - 22);
    const ox = Math.floor((half - sz) / 2) + 2;
    const oy = 18;

    // Left: original photo
    ctx.drawImage(srcCanvas, ox, oy, sz, sz);
    ctx.fillStyle = "#cbd5e1";
    ctx.font = "bold 10px system-ui";
    ctx.fillText("ORIGINAL 2D", ox, 12);

    // Right: isolated foreground cutout over dark checkerboard
    const rx = Math.floor(W / 2) + Math.floor((half - sz) / 2);
    ctx.fillStyle = "#0f172a";
    ctx.fillRect(rx, oy, sz, sz);
    const tile = 6;
    ctx.fillStyle = "#1e293b";
    for (let y = 0; y < sz; y += tile) {
      for (let x = 0; x < sz; x += tile) {
        if (((x / tile + y / tile) | 0) % 2 === 0) ctx.fillRect(rx + x, oy + y, tile, tile);
      }
    }
    const cut = document.createElement("canvas");
    cut.width = res; cut.height = res;
    const cctx = cut.getContext("2d");
    cctx.drawImage(srcCanvas, 0, 0, res, res);
    const imgData = cctx.getImageData(0, 0, res, res);
    for (let i = 0; i < res * res; i++) {
      if (mask[i] === 0) imgData.data[i * 4 + 3] = 0;
    }
    cctx.putImageData(imgData, 0, 0);
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(cut, rx, oy, sz, sz);
    ctx.imageSmoothingEnabled = true;

    ctx.fillStyle = "#22d3ee";
    ctx.fillText("ISOLATED CUTOUT", rx, 12);
  }

  function updateMeshStatsPill(extraLabel = "") {
    const pill = $("s3d-mesh-stats");
    if (!pill || !convMesh) return;
    const tag = convSourceType === "ai_3d"
      ? "AI 360° MESH"
      : convSourceType === "low_poly"
        ? "LOW-POLY SOLID"
        : "SOLID · NO GAPS";
    const verts = convMesh.verts.length.toLocaleString();
    const tris = convMesh.faces.length.toLocaleString();
    pill.textContent = `${tag} · ${tris} tris · ${verts} verts${extraLabel ? " · " + extraLabel : ""}`;
  }

  function getActiveResolution() {
    if (convMode === "lowpoly") return 18;
    if (convMode === "high") return Math.max(40, parseInt($("s3d-res-slider")?.value || "44", 10));
    return parseInt($("s3d-res-slider")?.value || "32", 10);
  }

  function rebuildConvertMesh() {
    if (convSourceType === "ai_3d" && convMesh) {
      updateMeshStatsPill(convSourceName);
      return;
    }
    const res = Math.max(14, Math.min(48, getActiveResolution()));
    const depth = parseFloat($("s3d-depth-slider")?.value || "1.6");
    const bgThreshold = parseInt($("s3d-bg-slider")?.value || "36", 10);
    const smoothness = parseInt($("s3d-smooth-slider")?.value || "68", 10) / 100;
    const fillHoles = $("s3d-fill-holes-check") ? Boolean($("s3d-fill-holes-check").checked) : true;

    if ($("s3d-res-val")) $("s3d-res-val").textContent = String(res);
    if ($("s3d-depth-val")) $("s3d-depth-val").textContent = depth.toFixed(1);
    if ($("s3d-bg-val")) $("s3d-bg-val").textContent = String(bgThreshold);
    if ($("s3d-smooth-val")) $("s3d-smooth-val").textContent = `${Math.round(smoothness * 100)}%`;

    const off = document.createElement("canvas");
    off.width = res;
    off.height = res;
    const octx = off.getContext("2d");

    if (convImg) {
      // Preserve aspect ratio by fitting photo centered inside square canvas (no squashing faces/trees!)
      const iw = convImg.naturalWidth || convImg.width || res;
      const ih = convImg.naturalHeight || convImg.height || res;
      // Use edge color to pad letterbox so flood-fill treats padding seamlessly as background
      const tmp = document.createElement("canvas");
      tmp.width = 4; tmp.height = 4;
      tmp.getContext("2d").drawImage(convImg, 0, 0, 4, 4);
      const px0 = tmp.getContext("2d").getImageData(0, 0, 1, 1).data;
      octx.fillStyle = `rgba(${px0[0]},${px0[1]},${px0[2]},${px0[3] < 200 ? 0 : 1})`;
      if (px0[3] >= 200) octx.fillRect(0, 0, res, res);
      else octx.clearRect(0, 0, res, res);

      const scale = Math.min((res * 0.92) / iw, (res * 0.92) / ih);
      const dw = iw * scale, dh = ih * scale;
      octx.drawImage(convImg, (res - dw) / 2, (res - dh) / 2, dw, dh);
    } else {
      const demo = drawDemoTreeCanvas(res);
      octx.drawImage(demo, 0, 0);
    }

    const imgData = octx.getImageData(0, 0, res, res);
    const result = buildSolidCutoutMesh(imgData.data, res, { bgThreshold, depth, smoothness, fillHoles });
    convMesh = result.mesh;
    convSourceType = convMode === "lowpoly" ? "low_poly" : "offline_solid";
    lastMaskData = { mask: result.mask, res };
    renderMaskPreview(off, result.mask, res);
    updateMeshStatsPill(convImg ? "Exact Cutout" : "Demo Tree");
  }

  function loadImageIntoConverter(src, label = "Uploaded Photo") {
    const im = new Image();
    im.crossOrigin = "anonymous";
    im.onload = () => {
      convImg = im;
      convSourceName = label;
      convSourceType = convMode === "lowpoly" ? "low_poly" : "offline_solid";
      convYaw = 0.42;
      convPitch = 0.14;
      rebuildConvertMesh();
      toast("Exact foreground 3D solid built — zero missing center gaps!");
    };
    im.onerror = () => toast("Could not read that image into 3D converter.");
    im.src = src;
  }

  function getActivePhotoDataUrl() {
    if (convImg) {
      try {
        const c = document.createElement("canvas");
        const maxSide = 768;
        const iw = convImg.naturalWidth || convImg.width;
        const ih = convImg.naturalHeight || convImg.height;
        const s = Math.min(1, maxSide / Math.max(iw, ih, 1));
        c.width = Math.max(1, Math.round(iw * s));
        c.height = Math.max(1, Math.round(ih * s));
        c.getContext("2d").drawImage(convImg, 0, 0, c.width, c.height);
        return c.toDataURL("image/png");
      } catch {
        return convImg.src || "";
      }
    }
    return drawDemoTreeCanvas(512).toDataURL("image/png");
  }

  function loadExternalAiMesh(name, mesh, color = "#e2e8f0") {
    const norm = normalizeMesh(mesh.verts, mesh.faces.slice(0, 5000), 2.2);
    convMesh = norm;
    convSourceName = name || "AI 360° Model";
    convSourceType = "ai_3d";
    convYaw = 0.45;
    convPitch = 0.18;
    updateMeshStatsPill(convSourceName);
    toast(`Loaded real 360° AI mesh "${convSourceName}"!`);
    // Also offer quick glance
    document.querySelector('[data-s3d-sub="convert"]')?.click();
    return norm;
  }

  // ---------- 2. 3D MODEL LIBRARY ----------
  let modYaw = 0.5;
  let modPitch = 0.28;
  let activeModelType = "robot";
  let activeModelMesh = buildPresetMesh(activeModelType);

  // ---------- 3. UNITY-STYLE PLAYABLE 3D SCENE WORKBENCH ----------
  let sceneObjs = [
    { id: "o_player", name: "Player Robot", mesh: buildPresetMesh("robot"), x: 0, y: 0.7, z: 0, scale: 0.72, color: "#22d3ee", spin: false, isPlayer: true },
    { id: "o_tree", name: "Exact Tree", mesh: buildPresetMesh("tree"), x: -3.2, y: 0.9, z: -2.4, scale: 0.9, color: "#22c55e", spin: false, isPlayer: false },
    { id: "o_planet", name: "Orbital Planet", mesh: buildPresetMesh("planet"), x: 3.1, y: 1.5, z: -2.8, scale: 0.7, color: "#fbbf24", spin: true, isPlayer: false }
  ];
  let selectedId = "o_player";
  let sceneYaw = 0.25;
  let scenePitch = 0.34;
  let sceneCamZ = 9.0;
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
      y: 0.7,
      z: Number((Math.random() * 3 - 2).toFixed(1)),
      scale: 0.82,
      color,
      spin: false,
      isPlayer: false
    });
    selectedId = id;
    renderHierarchy();
    syncInspector();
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

    const player = sceneObjs.find((o) => o.isPlayer);
    if (player) {
      const spd = 0.08;
      if (heldKeys.has("a") || heldKeys.has("arrowleft")) player.x -= spd;
      if (heldKeys.has("d") || heldKeys.has("arrowright")) player.x += spd;
      if (heldKeys.has("w") || heldKeys.has("arrowup")) player.z -= spd;
      if (heldKeys.has("s") || heldKeys.has("arrowdown")) player.z += spd;
    }

    const camZ = sceneCamZ;
    const focal = Math.min(W, H) * 1.1;
    const proj = (v) => {
      const r = rotXY(v, sceneYaw, scenePitch);
      const den = camZ - r[2];
      if (den <= 0.3) return null;
      const s = focal / den;
      return { x: W / 2 + r[0] * s, y: H / 2 - r[1] * s, z: r[2] };
    };

    ctx.strokeStyle = sky === "sunset" ? "rgba(255,235,205,0.22)" : "rgba(34,211,238,0.24)";
    ctx.lineWidth = 1;
    for (let k = -6; k <= 6; k++) {
      const a = proj([k, 0, -6]), b = proj([k, 0, 6]);
      if (a && b) { ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke(); }
      const c = proj([-6, 0, k]), d = proj([6, 0, k]);
      if (c && d) { ctx.beginPath(); ctx.moveTo(c.x, c.y); ctx.lineTo(d.x, d.y); ctx.stroke(); }
    }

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
      const fill = shadeColor(d.rgb, d.n, d.col);
      ctx.fillStyle = fill;
      ctx.fill();
      ctx.strokeStyle = d.sel ? "rgba(255,255,255,0.12)" : fill;
      ctx.lineWidth = 0.5;
      ctx.stroke();
    }

    ctx.fillStyle = "rgba(255,255,255,0.75)";
    ctx.font = "11px system-ui";
    ctx.fillText("Drag to orbit · Scroll to zoom · WASD / Arrows to move player", 12, 18);
  }

  function exportPlayableHtmlGame() {
    const serialized = JSON.stringify(sceneObjs.map((o) => ({
      name: o.name, x: o.x, y: o.y, z: o.z, scale: o.scale, color: o.color, spin: o.spin, isPlayer: o.isPlayer,
      verts: o.mesh.verts.slice(0, 1200), faces: o.mesh.faces.slice(0, 2200)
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
const tris=[];objs.forEach(o=>{const base=rgb(o.color);const wv=o.verts.map(v=>{const rv=o.spin?rot(v,t,0):v;return rot([rv[0]*o.scale+o.x,rv[1]*o.scale+o.y,rv[2]*o.scale+o.z],yaw,pitch)});o.faces.forEach(fc=>{const a=wv[fc.i[0]],b=wv[fc.i[1]],cc=wv[fc.i[2]];if(!a||!b||!cc)return;const z=(a[2]+b[2]+cc[2])/3;if(cz-z<0.5)return;const ux=b[0]-a[0],uy=b[1]-a[1],uz=b[2]-a[2],vx=cc[0]-a[0],vy=cc[1]-a[1],vz=cc[2]-a[2];let nx=uy*vz-uz*vy,ny=uz*vx-ux*vz,nz=ux*vy-uy*vx;const ln=Math.hypot(nx,ny,nz)||1;const lit=0.34+Math.max(0,(nx*0.42+ny*0.68+nz*0.60)/ln)*0.66;const cl=fc.color||base;tris.push({a,b,cc,z,f:'rgb('+Math.min(255,Math.round(cl[0]*lit))+','+Math.min(255,Math.round(cl[1]*lit))+','+Math.min(255,Math.round(cl[2]*lit))+')'})})});
tris.sort((a,b)=>a.z-b.z);tris.forEach(d=>{const s1=f/(cz-d.a[2]),s2=f/(cz-d.b[2]),s3=f/(cz-d.cc[2]);x.fillStyle=d.f;x.strokeStyle=d.f;x.beginPath();x.moveTo(W/2+d.a[0]*s1,H/2-d.a[1]*s1);x.lineTo(W/2+d.b[0]*s2,H/2-d.b[1]*s2);x.lineTo(W/2+d.cc[0]*s3,H/2-d.cc[1]*s3);x.closePath();x.fill();x.stroke()})}
requestAnimationFrame(loop);</script></body></html>`;
    bridge().download?.(html, "Aether_3D_Game.html", "text/html;charset=utf-8");
    toast("Exported playable 3D HTML5 game!");
  }

  function exportUnityCSharpScript() {
    const code = `// Unity C# PlayerController exported from Aether Studio (Creator: Likhith MP, 25/12/2026)
// Attach this script to your imported .GLB or .OBJ 3D model inside Unity Editor!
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

  function attachOrbitDrag(canvas, onDelta, onZoom) {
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
    if (onZoom) {
      canvas.addEventListener("wheel", (e) => {
        e.preventDefault();
        onZoom(e.deltaY > 0 ? 0.35 : -0.35);
      }, { passive: false });
    }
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
          yaw: convYaw, pitch: convPitch, camZ: convCamZ,
          wireframe: Boolean($("s3d-wireframe-check")?.checked), color: "#22d3ee"
        });
      }
      if (!$("s3d-sub-models")?.classList.contains("hidden")) {
        modYaw += 0.011;
        renderMeshToCanvas($("s3d-model-canvas"), activeModelMesh, {
          yaw: modYaw, pitch: modPitch, camZ: 4.5,
          wireframe: false, color: $("s3d-model-color")?.value || "#22d3ee"
        });
      }
      if (!$("s3d-sub-unity")?.classList.contains("hidden")) {
        renderUnityScene(t);
      }
    };
    requestAnimationFrame(tick);
  }

  function setConvMode(mode) {
    convMode = mode;
    document.querySelectorAll("[data-s3d-mode]").forEach((b) => b.classList.toggle("active", b.dataset.s3dMode === mode));
    const aiPanel = $("s3d-ai-panel");
    if (aiPanel) aiPanel.classList.toggle("hidden", mode !== "ai");
    if (mode !== "ai") {
      if (convSourceType === "ai_3d") convSourceType = "offline_solid";
      rebuildConvertMesh();
    }
  }

  function initStudio3D() {
    rebuildConvertMesh();
    renderHierarchy();
    syncInspector();

    // Sub-tabs (now supports 4 tabs including promptgame!)
    document.querySelectorAll("[data-s3d-sub]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const sub = btn.dataset.s3dSub;
        document.querySelectorAll("[data-s3d-sub]").forEach((b) => b.classList.toggle("active", b === btn));
        $("s3d-sub-convert")?.classList.toggle("hidden", sub !== "convert");
        $("s3d-sub-models")?.classList.toggle("hidden", sub !== "models");
        $("s3d-sub-unity")?.classList.toggle("hidden", sub !== "unity");
        $("s3d-sub-promptgame")?.classList.toggle("hidden", sub !== "promptgame");
      });
    });

    // Engine mode chips inside 2D -> 3D converter
    document.querySelectorAll("[data-s3d-mode]").forEach((btn) => {
      btn.addEventListener("click", () => setConvMode(btn.dataset.s3dMode));
    });

    // Drag-to-orbit + scroll zoom on all 3 canvases
    attachOrbitDrag(
      $("s3d-convert-canvas"),
      (dx, dy) => { convYaw += dx; convPitch = Math.max(-1.2, Math.min(1.4, convPitch + dy)); },
      (dz) => { convCamZ = Math.max(2.4, Math.min(8.5, convCamZ + dz)); }
    );
    attachOrbitDrag($("s3d-model-canvas"), (dx, dy) => { modYaw += dx; modPitch = Math.max(-1.2, Math.min(1.4, modPitch + dy)); });
    attachOrbitDrag(
      $("s3d-scene-canvas"),
      (dx, dy) => { sceneYaw += dx; scenePitch = Math.max(0.08, Math.min(1.3, scenePitch + dy)); },
      (dz) => { sceneCamZ = Math.max(4.5, Math.min(16, sceneCamZ + dz)); }
    );

    // 2D → 3D controls
    $("s3d-img-input")?.addEventListener("change", (e) => {
      const f = e.target.files?.[0];
      if (!f) return;
      const fr = new FileReader();
      fr.onload = () => loadImageIntoConverter(fr.result, f.name.replace(/\.[^.]+$/, ""));
      fr.readAsDataURL(f);
      e.target.value = "";
    });
    $("s3d-use-latest-img-btn")?.addEventListener("click", () => {
      const src = bridge().getLatestImageData?.();
      if (!src) { toast("Generate or import an image in Imagine tab first!"); return; }
      loadImageIntoConverter(src, "Latest AI Image");
    });

    const rebuildIfOffline = () => {
      if (convSourceType === "ai_3d") convSourceType = "offline_solid";
      rebuildConvertMesh();
    };
    $("s3d-depth-slider")?.addEventListener("input", rebuildIfOffline);
    $("s3d-res-slider")?.addEventListener("input", rebuildIfOffline);
    $("s3d-bg-slider")?.addEventListener("input", rebuildIfOffline);
    $("s3d-smooth-slider")?.addEventListener("input", rebuildIfOffline);
    $("s3d-fill-holes-check")?.addEventListener("change", rebuildIfOffline);

    $("s3d-export-glb-btn")?.addEventListener("click", () => {
      if (!convMesh) return;
      const buf = meshToGlbArrayBuffer(convMesh, convSourceName || "Aether_2D_to_3D");
      downloadBlob(new Blob([buf], { type: "model/gltf-binary" }), "Aether_2D_to_3D.glb");
      toast("Downloaded full-color binary .GLB (glTF 2.0) — opens in Blender, Unity, Unreal!");
    });
    $("s3d-export-obj-btn")?.addEventListener("click", () => {
      if (!convMesh) return;
      bridge().download?.(meshToObj(convMesh, "Aether_2D_to_3D"), "Aether_2D_to_3D.obj", "text/plain;charset=utf-8");
      toast("Downloaded colorized .OBJ — ready for Unity, Unreal Engine & Blender!");
    });
    $("s3d-export-stl-btn")?.addEventListener("click", () => {
      if (!convMesh) return;
      bridge().download?.(meshToStl(convMesh, "Aether_2D_to_3D"), "Aether_2D_to_3D.stl", "text/plain;charset=utf-8");
      toast("Downloaded watertight .STL 3D printable model!");
    });
    $("s3d-send-to-scene-btn")?.addEventListener("click", () => {
      if (!convMesh) return;
      addObjectToScene(convSourceName || "Converted 3D", convMesh, "#e2e8f0");
    });

    // 3D Model Generator controls
    $("s3d-preset-select")?.addEventListener("change", (e) => {
      activeModelType = e.target.value;
      activeModelMesh = buildPresetMesh(activeModelType);
    });
    $("s3d-model-export-glb-btn")?.addEventListener("click", () => {
      const buf = meshToGlbArrayBuffer(activeModelMesh, activeModelType, $("s3d-model-color")?.value || "#22d3ee");
      downloadBlob(new Blob([buf], { type: "model/gltf-binary" }), `Aether_${activeModelType}.glb`);
      toast(`Downloaded Aether_${activeModelType}.glb!`);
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

  // Public bridge for studio_3d_ai.js & game_gen.js
  window.Aether3D = {
    getActiveMesh: () => convMesh,
    getActiveModelInfo: () => ({ name: convSourceName, sourceType: convSourceType, hasUserPhoto: Boolean(convImg), stats: lastMaskData }),
    getActivePhotoDataUrl,
    loadExternalMesh: loadExternalAiMesh,
    addMeshToScene: addObjectToScene,
    parseObjText,
    meshToObj,
    meshToGlbArrayBuffer,
    meshToGlbBlob: (mesh, name, color) => new Blob([meshToGlbArrayBuffer(mesh || convMesh, name || convSourceName, color)], { type: "model/gltf-binary" }),
    exportGlb: (mesh, filename, color) => {
      const m = mesh || convMesh;
      if (!m) return;
      downloadBlob(new Blob([meshToGlbArrayBuffer(m, filename || "AetherModel", color)], { type: "model/gltf-binary" }), filename || "AetherModel.glb");
    },
    buildSolidCutoutMesh,
    buildPresetMesh,
    exportUnityCSharpScript
  };

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initStudio3D);
  } else {
    initStudio3D();
  }
})();
