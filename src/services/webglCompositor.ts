import {
  AiVideoSegmentClip,
  ColorGradeConfig,
  LayerBlendMode,
  LayerTransform,
  MonitorViewMode,
  OpticalTrackPoint,
  TimelineVfxClip,
} from '../types/editor';
import { DEFAULT_LAYER_TRANSFORM, DEFAULT_PRO_PARAMS } from '../data/artcraftLibrary';

export interface EvaluatedLayerState extends LayerTransform {
  vx: number;
  vy: number;
  trackConfidence?: number;
}

const imageCache = new Map<string, HTMLImageElement>();

// Offscreen WebGL2 runner for AI-generated custom 60fps GLSL shaders (`webgl_custom_glsl`)
let customGlCanvas: HTMLCanvasElement | null = null;
let customGl: WebGL2RenderingContext | null = null;
let customGlVao: WebGLVertexArrayObject | null = null;
const customProgramCache = new Map<string, WebGLProgram | null>();

function renderCustomGlslShaderToCanvas(
  targetCtx: CanvasRenderingContext2D,
  w: number,
  h: number,
  bodyGlsl: string,
  t: number,
  anchorX: number,
  anchorY: number,
  targetX: number,
  targetY: number,
  rgb: [number, number, number],
  power: number,
  scale: number,
  turbulence: number
): boolean {
  if (!customGlCanvas) {
    customGlCanvas = document.createElement('canvas');
    customGl = customGlCanvas.getContext('webgl2', { alpha: true, premultipliedAlpha: false });
    if (customGl) {
      customGlVao = customGl.createVertexArray();
      customGl.bindVertexArray(customGlVao);
      const vbo = customGl.createBuffer();
      customGl.bindBuffer(customGl.ARRAY_BUFFER, vbo);
      customGl.bufferData(
        customGl.ARRAY_BUFFER,
        new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]),
        customGl.STATIC_DRAW
      );
      customGl.enableVertexAttribArray(0);
      customGl.vertexAttribPointer(0, 2, customGl.FLOAT, false, 0, 0);
    }
  }
  const gl = customGl;
  if (!gl || !customGlCanvas || !customGlVao) return false;

  const rw = Math.min(w, 960);
  const rh = Math.min(h, 960);
  if (customGlCanvas.width !== rw || customGlCanvas.height !== rh) {
    customGlCanvas.width = rw;
    customGlCanvas.height = rh;
  }

  let prog = customProgramCache.get(bodyGlsl);
  if (prog === undefined) {
    const vsSrc = `#version 300 es
layout(location=0) in vec2 a_pos;
out vec2 v_uv;
void main() {
  v_uv = vec2(a_pos.x * 0.5 + 0.5, 0.5 - a_pos.y * 0.5);
  gl_Position = vec4(a_pos, 0.0, 1.0);
}`;
    const fsSrc = `#version 300 es
precision highp float;
in vec2 v_uv;
out vec4 outColor;
uniform float u_time;
uniform vec2 u_resolution;
uniform vec2 u_anchor;
uniform vec2 u_target;
uniform vec3 u_color;
uniform float u_intensity;
uniform float u_scale;
uniform float u_turbulence;

float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}
float noise2d(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(hash21(i), hash21(i + vec2(1.0, 0.0)), f.x),
    mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), f.x),
    f.y
  );
}
float fbm(vec2 p) {
  float v = 0.0;
  float a = 0.5;
  for (int i = 0; i < 4; i++) {
    v += a * noise2d(p);
    p *= 2.05;
    a *= 0.5;
  }
  return v;
}

${bodyGlsl}
`;
    const compile = (type: number, src: string) => {
      const s = gl.createShader(type)!;
      gl.shaderSource(s, src);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
        console.warn('[CraftOS Custom GLSL] Compile error:', gl.getShaderInfoLog(s));
        gl.deleteShader(s);
        return null;
      }
      return s;
    };
    const vs = compile(gl.VERTEX_SHADER, vsSrc);
    const fs = compile(gl.FRAGMENT_SHADER, fsSrc);
    if (vs && fs) {
      const p = gl.createProgram()!;
      gl.attachShader(p, vs);
      gl.attachShader(p, fs);
      gl.linkProgram(p);
      prog = gl.getProgramParameter(p, gl.LINK_STATUS) ? p : null;
    } else {
      prog = null;
    }
    customProgramCache.set(bodyGlsl, prog);
  }

  if (!prog) return false;

  gl.viewport(0, 0, rw, rh);
  gl.clearColor(0, 0, 0, 0);
  gl.clear(gl.COLOR_BUFFER_BIT);
  gl.useProgram(prog);
  gl.bindVertexArray(customGlVao);
  gl.uniform1f(gl.getUniformLocation(prog, 'u_time'), t);
  gl.uniform2f(gl.getUniformLocation(prog, 'u_resolution'), rw, rh);
  gl.uniform2f(gl.getUniformLocation(prog, 'u_anchor'), anchorX, anchorY);
  gl.uniform2f(gl.getUniformLocation(prog, 'u_target'), targetX, targetY);
  gl.uniform3f(gl.getUniformLocation(prog, 'u_color'), rgb[0] / 255, rgb[1] / 255, rgb[2] / 255);
  gl.uniform1f(gl.getUniformLocation(prog, 'u_intensity'), power);
  gl.uniform1f(gl.getUniformLocation(prog, 'u_scale'), scale);
  gl.uniform1f(gl.getUniformLocation(prog, 'u_turbulence'), turbulence);
  gl.drawArrays(gl.TRIANGLES, 0, 6);

  targetCtx.drawImage(customGlCanvas, 0, 0, w, h);
  return true;
}

export function getCachedLayerImage(url: string): HTMLImageElement | null {
  let img = imageCache.get(url);
  if (!img) {
    img = new Image();
    img.crossOrigin = 'anonymous';
    img.src = url;
    imageCache.set(url, img);
  }
  return img.complete && img.naturalWidth > 0 ? img : null;
}

export function preloadLayerImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const existing = imageCache.get(url);
    if (existing && existing.complete && existing.naturalWidth > 0) {
      resolve(existing);
      return;
    }
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      imageCache.set(url, img);
      resolve(img);
    };
    img.onerror = reject;
    img.src = url;
  });
}

function sampleTrackPoints(points: OpticalTrackPoint[], t: number): OpticalTrackPoint | null {
  if (!points || points.length === 0) return null;
  if (t <= points[0].time) return points[0];
  if (t >= points[points.length - 1].time) return points[points.length - 1];

  let lo = 0;
  let hi = points.length - 1;
  while (lo + 1 < hi) {
    const mid = (lo + hi) >> 1;
    if (points[mid].time <= t) lo = mid;
    else hi = mid;
  }

  const a = points[lo];
  const b = points[hi];
  const span = Math.max(1e-5, b.time - a.time);
  const alpha = Math.max(0, Math.min(1, (t - a.time) / span));

  return {
    time: t,
    x: a.x + (b.x - a.x) * alpha,
    y: a.y + (b.y - a.y) * alpha,
    scale: a.scale + (b.scale - a.scale) * alpha,
    rotation: a.rotation + (b.rotation - a.rotation) * alpha,
    confidence: a.confidence + (b.confidence - a.confidence) * alpha,
  };
}

function smoothstep01(u: number): number {
  const c = Math.max(0, Math.min(1, u));
  return c * c * (3 - 2 * c);
}

/**
 * Évalue la transformation spatiale exacte d'un calque à l'instant `t`,
 * en combinant Keyframes d'animation + Suivi Optique 60fps + Vélocité pour le Motion Blur.
 */
export function evaluateLayerTransformAtTime(clip: TimelineVfxClip, t: number): EvaluatedLayerState {
  const evalRaw = (timeSample: number): LayerTransform & { conf?: number } => {
    const base: LayerTransform = {
      ...DEFAULT_LAYER_TRANSFORM,
      ...(clip.transform || {}),
    };

    // 1. Keyframe interpolation if present
    if (clip.keyframes && clip.keyframes.length > 0) {
      const sorted = [...clip.keyframes].sort((a, b) => a.time - b.time);
      if (timeSample <= sorted[0].time) {
        Object.assign(base, sorted[0]);
      } else if (timeSample >= sorted[sorted.length - 1].time) {
        Object.assign(base, sorted[sorted.length - 1]);
      } else {
        for (let i = 0; i < sorted.length - 1; i++) {
          const k0 = sorted[i];
          const k1 = sorted[i + 1];
          if (timeSample >= k0.time && timeSample <= k1.time) {
            const u = smoothstep01((timeSample - k0.time) / Math.max(1e-4, k1.time - k0.time));
            base.x = k0.x + (k1.x - k0.x) * u;
            base.y = k0.y + (k1.y - k0.y) * u;
            base.scale = k0.scale + (k1.scale - k0.scale) * u;
            base.rotation = k0.rotation + (k1.rotation - k0.rotation) * u;
            base.opacity = k0.opacity + (k1.opacity - k0.opacity) * u;
            break;
          }
        }
      }
    }

    // 2. Optical tracking override + user offset
    if (clip.tracking && clip.tracking.points.length > 0) {
      const tp = sampleTrackPoints(clip.tracking.points, timeSample);
      if (tp) {
        base.x = tp.x + (clip.tracking.offsetX || 0);
        base.y = tp.y + (clip.tracking.offsetY || 0);
        if (clip.tracking.followScale) {
          base.scale *= tp.scale;
        }
        if (clip.tracking.followRotation) {
          base.rotation += tp.rotation;
        }
        return { ...base, conf: tp.confidence };
      }
    }

    return base;
  };

  const curr = evalRaw(t);
  const prev = evalRaw(Math.max(0, t - 1 / 60));

  return {
    x: curr.x,
    y: curr.y,
    scale: curr.scale,
    rotation: curr.rotation,
    opacity: curr.opacity,
    vx: (curr.x - prev.x) * 60,
    vy: (curr.y - prev.y) * 60,
    trackConfidence: curr.conf,
  };
}

function mapBlendToCanvasComposite(blend?: LayerBlendMode): GlobalCompositeOperation {
  switch (blend) {
    case 'screen':
      return 'screen';
    case 'add':
      return 'lighter';
    case 'overlay':
      return 'overlay';
    case 'multiply':
      return 'multiply';
    default:
      return 'source-over';
  }
}

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  if (clean.length === 6) {
    return [
      parseInt(clean.slice(0, 2), 16) || 94,
      parseInt(clean.slice(2, 4), 16) || 124,
      parseInt(clean.slice(4, 6), 16) || 226,
    ];
  }
  return [94, 124, 226];
}

function drawFractalLightningBolt(
  ctx: CanvasRenderingContext2D,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  seed: number,
  jitter: number,
  depth: number
) {
  if (depth <= 0) {
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();
    return;
  }
  const mx = (x1 + x2) * 0.5;
  const my = (y1 + y2) * 0.5;
  const dx = x2 - x1;
  const dy = y2 - y1;
  const len = Math.hypot(dx, dy) || 1;
  const nx = -dy / len;
  const ny = dx / len;
  const hash = Math.sin(seed * 127.1 + depth * 311.7) * 43758.5453;
  const rand = (hash - Math.floor(hash)) * 2 - 1;
  const offset = rand * jitter * len * 0.22;
  const cx = mx + nx * offset;
  const cy = my + ny * offset;

  drawFractalLightningBolt(ctx, x1, y1, cx, cy, seed * 1.31 + 1.7, jitter, depth - 1);
  drawFractalLightningBolt(ctx, cx, cy, x2, y2, seed * 1.73 + 3.1, jitter, depth - 1);
}

/**
 * Rend une liste de calques VFX (avant-plan ou arrière-plan) sur un buffer RGBA haute précision
 * qui sera ensuite injecté comme texture GPU dans le shader WebGL2 principal.
 */
function renderLayerGroupToCanvas(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  clips: TimelineVfxClip[],
  t: number
) {
  ctx.clearRect(0, 0, w, h);

  for (const clip of clips) {
    if (clip.visible === false) continue;

    const progress = Math.max(0, Math.min(1, (t - clip.startTime) / Math.max(0.05, clip.duration)));
    const fadeIn = Math.min(1, (t - clip.startTime) / 0.16);
    const fadeOut = Math.min(1, (clip.startTime + clip.duration - t) / 0.2);
    const softEnvelope = Math.max(0, Math.min(1, Math.min(fadeIn, fadeOut)));
    const pulseEnvelope = Math.sin(progress * Math.PI);

    const state = evaluateLayerTransformAtTime(clip, t);
    const pro = { ...DEFAULT_PRO_PARAMS, ...(clip.proParams || {}) };
    const power = clip.intensity * state.opacity * softEnvelope;
    if (power <= 0.005) continue;

    const cx = state.x * w;
    const cy = state.y * h;
    const [cr, cg, cb] = hexToRgb(clip.color || '#5EEAD4');

    ctx.save();
    ctx.globalCompositeOperation = mapBlendToCanvasComposite(clip.blendMode);

    // Filter adjustments (color match, hue shift, saturation, motion blur)
    const filters: string[] = [];
    if (Math.abs(pro.hueShift) > 0.5) filters.push(`hue-rotate(${pro.hueShift}deg)`);
    if (Math.abs(pro.saturation - 1) > 0.02) filters.push(`saturate(${Math.round(pro.saturation * 100)}%)`);
    const speed = Math.hypot(state.vx, state.vy);
    if (pro.motionBlur > 0.05 && speed > 0.15) {
      const blurPx = Math.min(12, speed * pro.motionBlur * 4.5);
      if (blurPx > 0.6) filters.push(`blur(${blurPx.toFixed(1)}px)`);
    }
    if (filters.length > 0) {
      ctx.filter = filters.join(' ');
    }

    switch (clip.engine) {
      case 'nano_bana_vfx': {
        const dirX = (clip.secondaryAnchor?.x ?? state.x) - state.x;
        const dirY = (clip.secondaryAnchor?.y ?? Math.max(0.08, state.y - 0.25)) - state.y;
        const dirLen = Math.hypot(dirX, dirY) || 1;
        const ndx = dirX / dirLen;
        const ndy = dirY / dirLen;
        const perpX = -ndy;
        const perpY = ndx;

        if (clip.overlayImageUrl) {
          const img = getCachedLayerImage(clip.overlayImageUrl);
          if (img) {
            const imgAspect = img.naturalWidth / Math.max(1, img.naturalHeight);
            const canvasAspect = w / Math.max(1, h);
            let drawW = w;
            let drawH = h;
            if (imgAspect > canvasAspect) {
              drawH = w / imgAspect;
            } else {
              drawW = h * imgAspect;
            }

            // Dual-phase animated flow-advection layers so the RGBA asset visibly flows & pulses at 60fps!
            const speed = 0.45 + pro.turbulence * 0.9;
            const driftDist = Math.min(w, h) * (0.045 + pro.turbulence * 0.08) * state.scale;

            for (let phaseIdx = 0; phaseIdx < 2; phaseIdx++) {
              const phase = (t * speed + phaseIdx * 0.5) % 1;
              const weight = Math.sin(phase * Math.PI);
              const shift = (phase - 0.35) * driftDist;
              const dynScale = state.scale * (0.94 + phase * 0.16 * (0.5 + pro.turbulence));
              const dynRot =
                state.rotation +
                Math.sin(t * 2.2 + phaseIdx * 3.14) * (2.5 + pro.turbulence * 6.5);

              ctx.save();
              ctx.translate(cx + ndx * shift, cy + ndy * shift);
              ctx.rotate((dynRot * Math.PI) / 180);
              ctx.scale(dynScale, dynScale);
              ctx.globalAlpha = Math.min(1, power * weight * 0.92);
              ctx.drawImage(img, -drawW * 0.5, -drawH * 0.5, drawW, drawH);
              ctx.restore();
            }

            // Emit live 60fps directional micro-particles & mist streaks from the tracked anchor!
            if (pro.turbulence > 0.08) {
              const streamSpan = Math.min(w, h) * 0.46 * state.scale;
              for (let i = 0; i < 34; i++) {
                const life = (t * (0.65 + (i % 6) * 0.15) + i * 0.13) % 1;
                const spread = (Math.sin(i * 17.3 + t * 3.2) * 0.55) * (0.18 + life * 0.85) * streamSpan * 0.48;
                const px = cx + ndx * (life * streamSpan) + perpX * spread;
                const py = cy + ndy * (life * streamSpan) + perpY * spread;
                const alpha = Math.sin(life * Math.PI) * power * (0.45 + pro.turbulence * 0.55);
                const len = (8 + (i % 5) * 4) * state.scale;

                ctx.strokeStyle =
                  i % 3 === 0
                    ? `rgba(240, 250, 255, ${alpha})`
                    : `rgba(${cr}, ${cg}, ${cb}, ${alpha * 0.85})`;
                ctx.lineWidth = 1.1 + (i % 3) * 0.7;
                ctx.lineCap = 'round';
                ctx.beginPath();
                ctx.moveTo(px, py);
                ctx.lineTo(px - ndx * len, py - ndy * len);
                ctx.stroke();
              }
            }
            break;
          }
        }

        // High-detail procedural fallback while loading or offline
        ctx.translate(cx, cy);
        ctx.rotate((state.rotation * Math.PI) / 180);
        ctx.scale(state.scale, state.scale);
        const radius = Math.min(w, h) * 0.28;
        const grad = ctx.createRadialGradient(0, 0, radius * 0.05, 0, 0, radius);
        grad.addColorStop(0, `rgba(${cr}, ${cg}, ${cb}, ${0.75 * power})`);
        grad.addColorStop(0.5, `rgba(${cr}, ${cg}, ${cb}, ${0.28 * power})`);
        grad.addColorStop(1, `rgba(${cr}, ${cg}, ${cb}, 0)`);
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(0, 0, radius, 0, Math.PI * 2);
        ctx.fill();
        break;
      }

      case 'webgl_wind_vortex': {
        const endX = (clip.secondaryAnchor?.x ?? state.x) * w;
        const endY = (clip.secondaryAnchor?.y ?? Math.max(0.08, state.y - 0.34)) * h;
        const dx = endX - cx;
        const dy = endY - cy;
        const span = Math.max(Math.min(w, h) * 0.32, Math.hypot(dx, dy)) * state.scale;
        const ndx = dx / (Math.hypot(dx, dy) || 1);
        const ndy = dy / (Math.hypot(dx, dy) || 1);
        const perpX = -ndy;
        const perpY = ndx;

        // 1. Volumetric flowing mist plumes advecting along stream
        for (let p = 0; p < 7; p++) {
          const life = (t * (0.55 + (p % 3) * 0.12) + p / 7) % 1;
          const sway = Math.sin(life * 7.5 - t * 4.2 + p * 1.9) * span * 0.14 * (0.3 + life);
          const mx = cx + ndx * (life * span) + perpX * sway;
          const my = cy + ndy * (life * span) + perpY * sway;
          const mr = span * (0.12 + life * 0.28);
          const alpha = Math.sin(life * Math.PI) * 0.26 * power;
          const mg = ctx.createRadialGradient(mx, my, 2, mx, my, mr);
          mg.addColorStop(0, `rgba(235, 250, 255, ${alpha})`);
          mg.addColorStop(0.45, `rgba(${cr}, ${cg}, ${cb}, ${alpha * 0.85})`);
          mg.addColorStop(1, `rgba(${cr}, ${cg}, ${cb}, 0)`);
          ctx.fillStyle = mg;
          ctx.beginPath();
          ctx.arc(mx, my, mr, 0, Math.PI * 2);
          ctx.fill();
        }

        // 2. Aerodynamic 60fps swirling wind ribbons shooting out of the tracked nozzle
        ctx.lineCap = 'round';
        for (let r = 0; r < 10; r++) {
          const phase = (t * (0.95 + (r % 4) * 0.18) + r * 0.21) % 1;
          const segStart = Math.max(0, phase - 0.38);
          const segEnd = Math.min(1, phase);
          const ribbonAlpha = Math.sin(phase * Math.PI) * power * 0.85;
          if (ribbonAlpha <= 0.02) continue;

          ctx.beginPath();
          const steps = 18;
          for (let s = 0; s <= steps; s++) {
            const u = segStart + (segEnd - segStart) * (s / steps);
            const cone = 0.06 + u * (0.28 + pro.turbulence * 0.22);
            const helix = Math.sin(u * 11.0 - t * 9.5 + r * 1.35) * span * cone;
            const px = cx + ndx * (u * span) + perpX * helix;
            const py = cy + ndy * (u * span) + perpY * helix;
            if (s === 0) ctx.moveTo(px, py);
            else ctx.lineTo(px, py);
          }

          ctx.strokeStyle =
            r % 3 === 0
              ? `rgba(245, 252, 255, ${ribbonAlpha})`
              : `rgba(${cr}, ${cg}, ${cb}, ${ribbonAlpha * 0.85})`;
          ctx.shadowColor = `rgb(${cr}, ${cg}, ${cb})`;
          ctx.shadowBlur = 12 * state.scale;
          ctx.lineWidth = (1.6 + (r % 3) * 1.1) * state.scale;
          ctx.stroke();
        }

        // 3. Fast sparkling frost/air micro-particles
        for (let i = 0; i < 42; i++) {
          const life = (t * (0.8 + (i % 7) * 0.16) + i * 0.09) % 1;
          const spread = Math.sin(i * 23.1 + t * 4.0) * span * (0.08 + life * 0.36);
          const px = cx + ndx * (life * span * 1.15) + perpX * spread;
          const py = cy + ndy * (life * span * 1.15) + perpY * spread;
          const a = Math.sin(life * Math.PI) * power;
          ctx.fillStyle = i % 2 === 0 ? `rgba(255,255,255,${a})` : `rgba(${cr},${cg},${cb},${a})`;
          ctx.beginPath();
          ctx.arc(px, py, (1.1 + (i % 3) * 0.8) * state.scale, 0, Math.PI * 2);
          ctx.fill();
        }
        break;
      }

      case 'webgl_custom_glsl': {
        const endX = clip.secondaryAnchor?.x ?? state.x;
        const endY = clip.secondaryAnchor?.y ?? Math.max(0.1, state.y - 0.28);
        if (pro.customGlsl) {
          renderCustomGlslShaderToCanvas(
            ctx,
            w,
            h,
            pro.customGlsl,
            t - clip.startTime,
            state.x,
            state.y,
            endX,
            endY,
            [cr, cg, cb],
            power,
            state.scale,
            pro.turbulence
          );
        }
        break;
      }

      case 'webgl_lightning': {
        const endX = (clip.secondaryAnchor?.x ?? Math.min(0.92, state.x + 0.24)) * w;
        const endY = (clip.secondaryAnchor?.y ?? Math.max(0.12, state.y - 0.22)) * h;
        const timeStep = Math.floor(t * 24);
        const turb = 0.6 + pro.turbulence * 1.1;

        // Wide atmospheric plasma glow
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        for (let strand = 0; strand < 3; strand++) {
          const seed = timeStep * 7.13 + strand * 19.7;
          ctx.strokeStyle = `rgba(${cr}, ${cg}, ${cb}, ${(0.28 - strand * 0.06) * power})`;
          ctx.shadowColor = `rgb(${cr}, ${cg}, ${cb})`;
          ctx.shadowBlur = 28 * state.scale;
          ctx.lineWidth = (9 - strand * 2.5) * state.scale;
          drawFractalLightningBolt(ctx, cx, cy, endX, endY, seed, turb, 5);

          // Hot white-hot core
          ctx.strokeStyle = `rgba(245, 252, 255, ${(0.92 - strand * 0.25) * power})`;
          ctx.shadowBlur = 10;
          ctx.lineWidth = (2.4 - strand * 0.6) * state.scale;
          drawFractalLightningBolt(ctx, cx, cy, endX, endY, seed, turb, 5);
        }

        // Contact flare at origin anchor
        const contactR = Math.min(w, h) * 0.11 * state.scale;
        const flare = ctx.createRadialGradient(cx, cy, 2, cx, cy, contactR);
        flare.addColorStop(0, `rgba(255, 255, 255, ${0.9 * power})`);
        flare.addColorStop(0.35, `rgba(${cr}, ${cg}, ${cb}, ${0.55 * power})`);
        flare.addColorStop(1, `rgba(${cr}, ${cg}, ${cb}, 0)`);
        ctx.fillStyle = flare;
        ctx.beginPath();
        ctx.arc(cx, cy, contactR, 0, Math.PI * 2);
        ctx.fill();
        break;
      }

      case 'webgl_fire_embers': {
        ctx.translate(cx, cy);
        ctx.rotate((state.rotation * Math.PI) / 180);
        ctx.scale(state.scale, state.scale);

        const baseR = Math.min(w, h) * 0.34;
        for (let lobe = 0; lobe < 5; lobe++) {
          const phase = t * (2.4 + lobe * 0.35) + lobe * 1.7;
          const lx = Math.sin(phase) * baseR * 0.28;
          const ly = - ((t * 95 + lobe * 45) % (baseR * 0.95));
          const r = baseR * (0.55 - (Math.abs(ly) / baseR) * 0.32);
          const g = ctx.createRadialGradient(lx, ly, r * 0.08, lx, ly, Math.max(12, r));
          g.addColorStop(0, `rgba(255, 238, 175, ${0.55 * power})`);
          g.addColorStop(0.42, `rgba(${cr}, ${Math.min(255, cg + 25)}, 20, ${0.38 * power})`);
          g.addColorStop(1, 'rgba(180, 30, 0, 0)');
          ctx.fillStyle = g;
          ctx.beginPath();
          ctx.arc(lx, ly, Math.max(12, r), 0, Math.PI * 2);
          ctx.fill();
        }

        // Crisp glowing embers with motion trails
        for (let i = 0; i < 38; i++) {
          const life = ((t * (0.55 + (i % 5) * 0.14) + i * 0.17) % 1);
          const ex = Math.sin(i * 19.3 + t * 2.4 * (0.5 + pro.turbulence)) * baseR * (0.75 - life * 0.25);
          const ey = baseR * 0.35 - life * baseR * 1.85;
          const alpha = Math.sin(life * Math.PI) * power;
          const sz = (1.4 + (i % 3) * 1.1) * (1 - life * 0.5);

          ctx.strokeStyle = `rgba(255, ${140 + (i % 90)}, 40, ${alpha * 0.95})`;
          ctx.lineWidth = sz;
          ctx.beginPath();
          ctx.moveTo(ex, ey);
          ctx.lineTo(ex - Math.cos(i + t) * 4, ey + 9 + (i % 7));
          ctx.stroke();
        }
        break;
      }

      case 'webgl_energy_aura': {
        ctx.translate(cx, cy);
        ctx.rotate((state.rotation * Math.PI) / 180);
        ctx.scale(state.scale, state.scale);

        const baseRadius = Math.min(w, h) * 0.22;
        for (let ring = 0; ring < 3; ring++) {
          ctx.beginPath();
          const steps = 64;
          for (let s = 0; s <= steps; s++) {
            const ang = (s / steps) * Math.PI * 2;
            const wave =
              Math.sin(ang * 5 + t * 6.5 + ring * 2.1) * 9 * pro.turbulence +
              Math.cos(ang * 9 - t * 9.2) * 5 * pro.turbulence;
            const rr = baseRadius * (0.82 + ring * 0.16) + wave;
            const px = Math.cos(ang) * rr * 0.85;
            const py = Math.sin(ang) * rr * 1.18;
            if (s === 0) ctx.moveTo(px, py);
            else ctx.lineTo(px, py);
          }
          ctx.closePath();
          ctx.strokeStyle =
            ring === 0
              ? `rgba(240, 250, 255, ${0.85 * power})`
              : `rgba(${cr}, ${cg}, ${cb}, ${(0.55 - ring * 0.14) * power})`;
          ctx.shadowColor = `rgb(${cr}, ${cg}, ${cb})`;
          ctx.shadowBlur = 24;
          ctx.lineWidth = 3.2 - ring * 0.8;
          ctx.stroke();
        }
        break;
      }

      case 'webgl_godrays': {
        ctx.translate(cx, cy);
        ctx.rotate((state.rotation * Math.PI) / 180);
        const maxR = Math.hypot(w, h) * 0.9 * state.scale;

        for (let ray = 0; ray < 9; ray++) {
          const a0 = (ray / 9) * Math.PI * 1.1 - Math.PI * 0.25 + Math.sin(t * 0.7 + ray) * 0.04;
          const spread = 0.055 + (ray % 3) * 0.025;
          const g = ctx.createRadialGradient(0, 0, 4, 0, 0, maxR);
          g.addColorStop(0, `rgba(255, 250, 235, ${0.32 * power})`);
          g.addColorStop(0.35, `rgba(${cr}, ${cg}, ${cb}, ${0.16 * power})`);
          g.addColorStop(1, `rgba(${cr}, ${cg}, ${cb}, 0)`);

          ctx.fillStyle = g;
          ctx.beginPath();
          ctx.moveTo(0, 0);
          ctx.arc(0, 0, maxR, a0 - spread, a0 + spread);
          ctx.closePath();
          ctx.fill();
        }

        // Anamorphic horizontal streak
        const streakW = w * 0.65 * state.scale;
        const sg = ctx.createLinearGradient(-streakW, 0, streakW, 0);
        sg.addColorStop(0, `rgba(${cr}, ${cg}, ${cb}, 0)`);
        sg.addColorStop(0.5, `rgba(255, 255, 255, ${0.65 * power})`);
        sg.addColorStop(1, `rgba(${cr}, ${cg}, ${cb}, 0)`);
        ctx.fillStyle = sg;
        ctx.fillRect(-streakW, -2.5, streakW * 2, 5);
        break;
      }

      case 'webgl_neon_hud': {
        const labelX = (clip.secondaryAnchor?.x ?? Math.min(0.88, state.x + 0.16)) * w;
        const labelY = (clip.secondaryAnchor?.y ?? Math.max(0.14, state.y - 0.14)) * h;
        const title = pro.titleText || clip.name.replace(/^NB3\s*•\s*/i, '');
        const sub =
          pro.subtitleText ||
          `X ${(state.x * 100).toFixed(1)}  Y ${(state.y * 100).toFixed(1)}  ${clip.tracking ? 'LOCKED' : 'ACTIVE'}`;

        // Smooth progressive entrance animation (0 -> 0.55s)
        const intro = smoothstep01((t - clip.startTime) / 0.55);
        const lineT = smoothstep01((intro - 0.12) / 0.55);
        const cardT = smoothstep01((intro - 0.42) / 0.58);

        ctx.globalAlpha = power;
        const accent = `rgb(${cr}, ${cg}, ${cb})`;

        // Animated lock-in reticle at (cx, cy)
        const r = (18 + (1 - intro) * 22) * state.scale;
        ctx.strokeStyle = accent;
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.arc(cx, cy, r, t * 2.2, t * 2.2 + Math.PI * 1.45 * intro);
        ctx.stroke();

        ctx.beginPath();
        ctx.arc(cx, cy, 3.2 * intro, 0, Math.PI * 2);
        ctx.fillStyle = '#FFFFFF';
        ctx.fill();

        // Progressive leader elbow line draw-on
        const startLx = cx + (labelX >= cx ? r * 0.7 : -r * 0.7);
        const startLy = cy - r * 0.7;
        const elbowX = cx + (labelX - cx) * 0.42;
        if (lineT > 0.01) {
          ctx.strokeStyle = `rgba(${cr}, ${cg}, ${cb}, 0.85)`;
          ctx.lineWidth = 1.4;
          ctx.beginPath();
          ctx.moveTo(startLx, startLy);
          const seg1 = Math.min(1, lineT * 2);
          ctx.lineTo(startLx + (elbowX - startLx) * seg1, startLy + (labelY - startLy) * seg1);
          if (lineT > 0.5) {
            const seg2 = (lineT - 0.5) * 2;
            ctx.lineTo(elbowX + (labelX - elbowX) * seg2, labelY);
          }
          ctx.stroke();
        }

        if (cardT <= 0.02) break;

        // Clean studio callout card with smooth slide-reveal
        const fontSize = Math.round(Math.max(13, w * 0.015) * state.scale);
        ctx.font = `600 ${fontSize}px Inter, -apple-system, sans-serif`;
        const subFontSize = Math.round(fontSize * 0.74);
        const tw1 = ctx.measureText(title).width;
        ctx.font = `500 ${subFontSize}px "JetBrains Mono", ui-monospace, monospace`;
        const tw2 = ctx.measureText(sub).width;
        const boxW = Math.max(tw1, tw2) + 24;
        const boxH = fontSize + subFontSize + 20;
        const bx = (labelX >= cx ? labelX : labelX - boxW) + (1 - cardT) * (labelX >= cx ? 12 : -12);
        const by = labelY - boxH * 0.5;

        ctx.globalAlpha = power * cardT;
        ctx.fillStyle = 'rgba(13, 15, 19, 0.84)';
        ctx.fillRect(bx, by, boxW * cardT, boxH);
        ctx.fillStyle = accent;
        ctx.fillRect(bx, by, 3, boxH);
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.16)';
        ctx.lineWidth = 1;
        ctx.strokeRect(bx, by, boxW * cardT, boxH);

        ctx.fillStyle = '#F8FAFC';
        ctx.font = `600 ${fontSize}px Inter, -apple-system, sans-serif`;
        ctx.fillText(title, bx + 12, by + fontSize + 4);

        ctx.fillStyle = `rgba(${cr}, ${cg}, ${cb}, 0.95)`;
        ctx.font = `500 ${subFontSize}px "JetBrains Mono", ui-monospace, monospace`;
        ctx.fillText(sub, bx + 12, by + fontSize + subFontSize + 11);
        break;
      }

      case 'webgl_cinematic_title': {
        const headline = pro.titleText || clip.prompt || clip.name;
        const subtitle = pro.subtitleText || '';
        const intro = smoothstep01((t - clip.startTime) / 0.55);

        ctx.translate(cx, cy + (1 - intro) * 28);
        ctx.rotate((state.rotation * Math.PI) / 180);
        const kineticScale = state.scale * (0.94 + intro * 0.06);
        ctx.scale(kineticScale, kineticScale);
        ctx.globalAlpha = power * intro;

        const mainSize = Math.round(Math.max(36, w * 0.078));
        ctx.font = `700 ${mainSize}px Inter, -apple-system, BlinkMacSystemFont, sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';

        ctx.shadowColor = 'rgba(0, 0, 0, 0.55)';
        ctx.shadowBlur = 28;
        ctx.shadowOffsetY = 8;
        ctx.fillStyle = clip.color || '#F8FAFC';
        ctx.fillText(headline, 0, 0);

        if (subtitle) {
          const subSize = Math.round(mainSize * 0.24);
          ctx.shadowBlur = 12;
          ctx.font = `500 ${subSize}px Inter, -apple-system, sans-serif`;
          ctx.fillStyle = 'rgba(226, 232, 240, 0.88)';
          ctx.fillText(subtitle, 0, mainSize * 0.68);
        }
        break;
      }

      case 'strobe_flash': {
        const flashAlpha = Math.pow(1 - progress, 1.8) * 0.85 * power;
        ctx.fillStyle = `rgba(255, 255, 255, ${flashAlpha})`;
        ctx.fillRect(0, 0, w, h);
        break;
      }

      case 'film_burn': {
        const bx = w * (0.15 + progress * 0.7);
        const by = h * (0.3 + Math.sin(progress * Math.PI) * 0.3);
        const burnGrad = ctx.createRadialGradient(bx, by, 10, bx, by, Math.max(w, h) * 0.65);
        burnGrad.addColorStop(0, `rgba(255, 224, 140, ${0.85 * pulseEnvelope * power})`);
        burnGrad.addColorStop(0.45, `rgba(255, 92, 10, ${0.62 * pulseEnvelope * power})`);
        burnGrad.addColorStop(1, 'rgba(255, 30, 0, 0)');
        ctx.fillStyle = burnGrad;
        ctx.fillRect(0, 0, w, h);
        break;
      }

      case 'vhs_tape': {
        ctx.fillStyle = `rgba(0, 0, 0, ${0.2 * power})`;
        for (let y = 0; y < h; y += 4) {
          ctx.fillRect(0, y, w, 1.4);
        }
        const trackY = (t * 150) % h;
        ctx.fillStyle = `rgba(255, 255, 255, ${0.14 * power})`;
        ctx.fillRect(0, trackY, w, 8);
        break;
      }

      case 'neon_halide': {
        const halo = ctx.createRadialGradient(cx, cy, Math.min(w, h) * 0.08, cx, cy, Math.max(w, h) * 0.55 * state.scale);
        halo.addColorStop(0, `rgba(${cr}, ${cg}, ${cb}, 0)`);
        halo.addColorStop(0.7, `rgba(${cr}, ${cg}, ${cb}, ${0.26 * power})`);
        halo.addColorStop(1, `rgba(${cr}, ${cg}, ${cb}, ${0.42 * power})`);
        ctx.fillStyle = halo;
        ctx.fillRect(0, 0, w, h);
        break;
      }

      default:
        break;
    }

    ctx.restore();
  }
}

const VERTEX_SHADER_SRC = `#version 300 es
in vec2 a_pos;
out vec2 v_uv;
void main() {
  v_uv = vec2(a_pos.x * 0.5 + 0.5, 0.5 - a_pos.y * 0.5);
  gl_Position = vec4(a_pos, 0.0, 1.0);
}
`;

const FRAGMENT_SHADER_SRC = `#version 300 es
precision highp float;

in vec2 v_uv;
out vec4 outColor;

uniform sampler2D u_videoTex;
uniform sampler2D u_matteTex;
uniform sampler2D u_behindTex;
uniform sampler2D u_frontTex;
uniform sampler2D u_aiVideoTex;

uniform vec2 u_resolution;
uniform vec2 u_videoScale;
uniform vec2 u_videoOffset;
uniform vec2 u_aiVideoScale;
uniform vec2 u_aiVideoOffset;
uniform float u_hasAiVideo;
uniform float u_aiMixAlpha;
uniform int u_aiBlendStyle; // 0=cut, 1=dissolve, 2=wave_wipe, 3=roto_subject, 4=roto_background
uniform float u_aiWaveRadius;
uniform float u_time;

// Grade & Camera Kinetics
uniform float u_contrast;
uniform float u_saturation;
uniform float u_brightness;
uniform float u_hueRad;
uniform float u_vignette;
uniform float u_grain;
uniform float u_rgbSplit;
uniform float u_thermal;
uniform float u_zoom;
uniform vec2 u_panOffset;

// Optical Shockwave Refraction
uniform float u_shockStrength;
uniform vec2 u_shockCenter;
uniform float u_shockRadius;

// Roto & Lighting Integration
uniform float u_hasMatte;
uniform float u_matteFeather;
uniform float u_lightWrap;
uniform float u_globalBloom;

// View Modes: 0 = composite, 1 = split_ab, 2 = matte_xray
uniform int u_viewMode;
uniform float u_splitX;
uniform int u_exportAlphaOnly;

vec3 applyHueSatContrast(vec3 col, float contrast, float sat, float bright, float hueRad) {
  col *= bright;
  col = (col - 0.5) * contrast + 0.5;
  float luma = dot(col, vec3(0.2126, 0.7152, 0.0722));
  col = mix(vec3(luma), col, sat);

  // Rodrigues hue rotation around (1,1,1)/sqrt(3)
  vec3 k = vec3(0.577350269);
  float cosA = cos(hueRad);
  col = col * cosA + cross(k, col) * sin(hueRad) + k * dot(k, col) * (1.0 - cosA);
  return clamp(col, 0.0, 1.0);
}

vec3 sampleVideoFitted(vec2 uv) {
  vec2 mapped = (uv - 0.5) / u_zoom + 0.5 + u_panOffset;
  vec2 vUv = mapped * u_videoScale + u_videoOffset;
  vUv = clamp(vUv, vec2(0.001), vec2(0.999));
  return texture(u_videoTex, vUv).rgb;
}

vec3 sampleAiVideoFitted(vec2 uv) {
  vec2 mapped = (uv - 0.5) / u_zoom + 0.5 + u_panOffset;
  vec2 vUv = mapped * u_aiVideoScale + u_aiVideoOffset;
  vUv = clamp(vUv, vec2(0.001), vec2(0.999));
  return texture(u_aiVideoTex, vUv).rgb;
}

float sampleMatteFitted(vec2 uv, float feather) {
  if (u_hasMatte < 0.5) return 0.0;
  vec2 mapped = (uv - 0.5) / u_zoom + 0.5 + u_panOffset;
  vec2 vUv = clamp(mapped * u_videoScale + u_videoOffset, vec2(0.001), vec2(0.999));
  if (feather < 0.02) {
    return texture(u_matteTex, vUv).r;
  }
  vec2 px = (1.5 + feather * 6.0) / u_resolution;
  float acc = texture(u_matteTex, vUv).r * 0.36;
  acc += texture(u_matteTex, vUv + vec2(px.x, 0.0)).r * 0.16;
  acc += texture(u_matteTex, vUv - vec2(px.x, 0.0)).r * 0.16;
  acc += texture(u_matteTex, vUv + vec2(0.0, px.y)).r * 0.16;
  acc += texture(u_matteTex, vUv - vec2(0.0, px.y)).r * 0.16;
  return clamp(acc, 0.0, 1.0);
}

vec4 sampleBlurHalo(sampler2D tex, vec2 uv, float radiusPx) {
  vec2 texel = radiusPx / u_resolution;
  vec4 sum = texture(tex, uv) * 0.24;
  sum += texture(tex, uv + vec2(texel.x, 0.0)) * 0.12;
  sum += texture(tex, uv - vec2(texel.x, 0.0)) * 0.12;
  sum += texture(tex, uv + vec2(0.0, texel.y)) * 0.12;
  sum += texture(tex, uv - vec2(0.0, texel.y)) * 0.12;
  sum += texture(tex, uv + vec2(texel.x, texel.y) * 0.707) * 0.07;
  sum += texture(tex, uv + vec2(-texel.x, texel.y) * 0.707) * 0.07;
  sum += texture(tex, uv + vec2(texel.x, -texel.y) * 0.707) * 0.07;
  sum += texture(tex, uv + vec2(-texel.x, -texel.y) * 0.707) * 0.07;
  return sum;
}

float filmNoise(vec2 p, float t) {
  return fract(sin(dot(p + fract(t * 13.7), vec2(12.9898, 78.233))) * 43758.5453);
}

void main() {
  vec2 uv = v_uv;

  if (u_exportAlphaOnly == 1) {
    vec4 b = texture(u_behindTex, uv);
    vec4 f = texture(u_frontTex, uv);
    float outA = f.a + b.a * (1.0 - f.a);
    vec3 outRgb = outA > 0.0001 ? (f.rgb * f.a + b.rgb * b.a * (1.0 - f.a)) / outA : vec3(0.0);
    outColor = vec4(clamp(outRgb, 0.0, 1.0), clamp(outA, 0.0, 1.0));
    return;
  }

  vec3 rawVideo = sampleVideoFitted(uv);

  // Split A/B left side shows untouched original plate
  if (u_viewMode == 1 && uv.x < u_splitX) {
    outColor = vec4(rawVideo, 1.0);
    return;
  }

  // 1. Optical Shockwave UV Refraction + Chromatic Aberration
  vec2 refractedUv = uv;
  float chromaBoost = u_rgbSplit;
  if (u_shockStrength > 0.001) {
    vec2 aspectVec = vec2(u_resolution.x / max(1.0, u_resolution.y), 1.0);
    vec2 delta = (uv - u_shockCenter) * aspectVec;
    float dist = length(delta);
    float ring = exp(-pow((dist - u_shockRadius) / 0.055, 2.0));
    vec2 dir = dist > 0.0001 ? normalize(delta) : vec2(0.0);
    refractedUv -= (dir / aspectVec) * ring * 0.048 * u_shockStrength;
    chromaBoost += ring * 0.012 * u_shockStrength;
  }

  vec3 basePlate;
  if (chromaBoost > 0.0005) {
    float r = sampleVideoFitted(refractedUv + vec2(chromaBoost, 0.0)).r;
    float g = sampleVideoFitted(refractedUv).g;
    float b = sampleVideoFitted(refractedUv - vec2(chromaBoost, 0.0)).b;
    basePlate = vec3(r, g, b);
  } else {
    basePlate = sampleVideoFitted(refractedUv);
  }

  // Dual-Video AI Blending (V2V / Keyframe Morph / B-Roll Insert)
  if (u_hasAiVideo > 0.5 && u_aiMixAlpha > 0.001) {
    vec3 aiPlate = sampleAiVideoFitted(refractedUv);
    float blendMask = u_aiMixAlpha;
    vec3 waveShimmer = vec3(0.0);

    if (u_aiBlendStyle == 2) {
      // Organic radial propagation wave (in/out) with subtle optical golden/white rim
      vec2 aspectVec = vec2(u_resolution.x / max(1.0, u_resolution.y), 1.0);
      float dist = length((uv - vec2(0.5)) * aspectVec);
      float edgeSoft = 0.085;
      float inside = 1.0 - smoothstep(u_aiWaveRadius - edgeSoft, u_aiWaveRadius + edgeSoft, dist);
      float rim = exp(-pow((dist - u_aiWaveRadius) / 0.032, 2.0)) * smoothstep(0.02, 0.15, u_aiWaveRadius) * (1.0 - smoothstep(0.82, 0.98, u_aiWaveRadius));
      blendMask = inside * u_aiMixAlpha;
      waveShimmer = vec3(1.0, 0.88, 0.62) * rim * 0.45;
    } else if (u_aiBlendStyle == 3 && u_hasMatte > 0.5) {
      float m = sampleMatteFitted(uv, u_matteFeather);
      blendMask = m * u_aiMixAlpha;
    } else if (u_aiBlendStyle == 4 && u_hasMatte > 0.5) {
      float m = sampleMatteFitted(uv, u_matteFeather);
      blendMask = (1.0 - m) * u_aiMixAlpha;
    }

    basePlate = mix(basePlate, aiPlate, clamp(blendMask, 0.0, 1.0)) + waveShimmer;
  }

  if (u_thermal > 0.01) {
    float lum = dot(basePlate, vec3(0.299, 0.587, 0.114));
    vec3 therm = mix(vec3(0.08, 0.02, 0.35), vec3(1.0, 0.32, 0.05), smoothstep(0.15, 0.72, lum));
    therm = mix(therm, vec3(1.0, 0.96, 0.75), smoothstep(0.72, 1.0, lum));
    basePlate = mix(basePlate, therm, u_thermal);
  }

  vec3 gradedPlate = applyHueSatContrast(basePlate, u_contrast, u_saturation, u_brightness, u_hueRad);

  // 2. Behind-Subject Layers + Optical Bloom
  vec4 behindSample = texture(u_behindTex, uv);
  vec4 behindHalo = sampleBlurHalo(u_behindTex, uv, 14.0);
  vec3 comp = mix(gradedPlate, behindSample.rgb, behindSample.a);
  comp += behindHalo.rgb * behindHalo.a * 0.42 * u_globalBloom;

  // 3. Foreground Subject Roto Cutout + Studio Light Wrap
  float matteAlpha = sampleMatteFitted(uv, u_matteFeather);
  if (u_viewMode == 2) {
    // Matte X-Ray inspection view (emerald foreground, darkened background, crisp contour)
    float edge = matteAlpha * (1.0 - matteAlpha) * 4.0;
    vec3 xray = mix(rawVideo * 0.28, mix(rawVideo, vec3(0.24, 0.79, 0.56), 0.38), matteAlpha);
    xray += vec3(0.45, 1.0, 0.78) * edge * 0.85;
    outColor = vec4(clamp(xray, 0.0, 1.0), 1.0);
    return;
  }

  if (u_hasMatte > 0.5 && matteAlpha > 0.004) {
    vec3 fgSubject = gradedPlate;
    // Light Wrap: background VFX light spills onto the outer contour of the foreground subject!
    vec4 wrapGlow = sampleBlurHalo(u_behindTex, uv, 24.0);
    vec4 frontSpill = sampleBlurHalo(u_frontTex, uv, 20.0);
    float edgeFactor = pow(1.0 - matteAlpha * 0.72, 1.6);
    vec3 lightSpill = (wrapGlow.rgb * wrapGlow.a + frontSpill.rgb * frontSpill.a * 0.5) * edgeFactor * u_lightWrap;
    fgSubject = clamp(fgSubject + lightSpill, 0.0, 1.2);
    comp = mix(comp, fgSubject, matteAlpha);
  }

  // 4. Front VFX Layers + Optical HDR Bloom
  vec4 frontSample = texture(u_frontTex, uv);
  vec4 frontHalo = sampleBlurHalo(u_frontTex, uv, 16.0);
  comp = mix(comp, frontSample.rgb, frontSample.a);
  comp += frontHalo.rgb * frontHalo.a * 0.48 * u_globalBloom;

  // 5. Unified 35mm Sensor Grain & Optical Vignette (glues VFX and video plate together)
  if (u_grain > 0.005) {
    float n = (filmNoise(uv * u_resolution * 0.5, u_time) - 0.5) * 0.14 * u_grain;
    comp += vec3(n);
  }

  if (u_vignette > 0.01) {
    float d = distance(uv, vec2(0.5));
    float vig = smoothstep(0.82, 0.28, d);
    comp *= mix(1.0, vig, u_vignette * 0.85);
  }

  outColor = vec4(clamp(comp, 0.0, 1.0), 1.0);
}
`;

export interface CompositorRenderParams {
  videoEl: HTMLVideoElement;
  matteVideoEl?: HTMLVideoElement | null;
  aiVideoEl?: HTMLVideoElement | null;
  activeAiVideoClip?: AiVideoSegmentClip | null;
  hasMatte: boolean;
  matteFeather: number;
  lightWrapStrength: number;
  activeClips: TimelineVfxClip[];
  currentTime: number;
  colorGrade: ColorGradeConfig;
  speedRampEnabled: boolean;
  viewMode: MonitorViewMode;
  splitAbPosition: number;
  exportAlphaOnly?: boolean;
}

export class WebGL2StudioCompositor {
  private canvas: HTMLCanvasElement;
  private gl: WebGL2RenderingContext | null = null;
  private program: WebGLProgram | null = null;
  private vao: WebGLVertexArrayObject | null = null;

  private videoTex: WebGLTexture | null = null;
  private matteTex: WebGLTexture | null = null;
  private behindTex: WebGLTexture | null = null;
  private frontTex: WebGLTexture | null = null;
  private aiVideoTex: WebGLTexture | null = null;

  private behindCanvas: HTMLCanvasElement;
  private behindCtx: CanvasRenderingContext2D;
  private frontCanvas: HTMLCanvasElement;
  private frontCtx: CanvasRenderingContext2D;
  private dummyBlack: Uint8Array = new Uint8Array([0, 0, 0, 255]);

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.behindCanvas = document.createElement('canvas');
    this.behindCtx = this.behindCanvas.getContext('2d')!;
    this.frontCanvas = document.createElement('canvas');
    this.frontCtx = this.frontCanvas.getContext('2d')!;
    this.initGL();
  }

  private createShader(gl: WebGL2RenderingContext, type: number, src: string): WebGLShader {
    const shader = gl.createShader(type)!;
    gl.shaderSource(shader, src);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
      const log = gl.getShaderInfoLog(shader);
      gl.deleteShader(shader);
      throw new Error(`GLSL compile error: ${log}`);
    }
    return shader;
  }

  private createTexture(gl: WebGL2RenderingContext): WebGLTexture {
    const tex = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, this.dummyBlack);
    return tex;
  }

  private initGL() {
    const gl = this.canvas.getContext('webgl2', {
      alpha: true,
      premultipliedAlpha: false,
      preserveDrawingBuffer: true,
      antialias: true,
    });
    if (!gl) {
      console.warn('[CraftOS] WebGL2 non disponible, fallback 2D');
      return;
    }

    const vs = this.createShader(gl, gl.VERTEX_SHADER, VERTEX_SHADER_SRC);
    const fs = this.createShader(gl, gl.FRAGMENT_SHADER, FRAGMENT_SHADER_SRC);
    const prog = gl.createProgram()!;
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);

    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      console.error('[CraftOS] WebGL2 link error:', gl.getProgramInfoLog(prog));
      return;
    }

    const vao = gl.createVertexArray()!;
    gl.bindVertexArray(vao);
    const vbo = gl.createBuffer()!;
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
    gl.bufferData(
      gl.ARRAY_BUFFER,
      new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]),
      gl.STATIC_DRAW
    );
    const posLoc = gl.getAttribLocation(prog, 'a_pos');
    gl.enableVertexAttribArray(posLoc);
    gl.vertexAttribPointer(posLoc, 2, gl.FLOAT, false, 0, 0);

    this.videoTex = this.createTexture(gl);
    this.matteTex = this.createTexture(gl);
    this.behindTex = this.createTexture(gl);
    this.frontTex = this.createTexture(gl);
    this.aiVideoTex = this.createTexture(gl);

    this.gl = gl;
    this.program = prog;
    this.vao = vao;
  }

  public renderFrame(params: CompositorRenderParams) {
    const w = this.canvas.width;
    const h = this.canvas.height;
    if (w <= 0 || h <= 0) return;

    if (this.behindCanvas.width !== w || this.behindCanvas.height !== h) {
      this.behindCanvas.width = w;
      this.behindCanvas.height = h;
      this.frontCanvas.width = w;
      this.frontCanvas.height = h;
    }

    const { videoEl, matteVideoEl, activeClips, currentTime: t, colorGrade } = params;

    // Separate behind-subject vs in-front layers
    const behindClips = activeClips.filter((c) => c.depthOrder === 'behind_subject');
    const frontClips = activeClips.filter((c) => c.depthOrder !== 'behind_subject');

    renderLayerGroupToCanvas(this.behindCtx, w, h, behindClips, t);
    renderLayerGroupToCanvas(this.frontCtx, w, h, frontClips, t);

    const gl = this.gl;
    const prog = this.program;
    if (!gl || !prog || videoEl.readyState < 2) return;

    // Compute camera kinetics & plate shader uniforms from active clips
    let zoom = 1.0;
    let panX = 0.0;
    let panY = 0.0;
    let rgbSplit = 0.0;
    let grain = 0.08; // subtle baseline sensor cohesion
    let thermal = 0.0;
    let shockStrength = 0.0;
    let shockCenter: [number, number] = [0.5, 0.5];
    let shockRadius = 0.1;
    let bloomMax = 0.35;
    let layerLightWrapMax = params.lightWrapStrength;

    for (const clip of activeClips) {
      if (clip.visible === false) continue;
      const progress = Math.max(0, Math.min(1, (t - clip.startTime) / Math.max(0.05, clip.duration)));
      const env = Math.sin(progress * Math.PI);
      const p = clip.intensity;
      const pro = clip.proParams;
      if (pro) {
        bloomMax = Math.max(bloomMax, pro.bloom);
        if (clip.depthOrder === 'behind_subject') {
          layerLightWrapMax = Math.max(layerLightWrapMax, pro.lightWrap);
        }
      }

      if (clip.engine === 'punch_zoom') {
        zoom += env * 0.18 * p;
      } else if (clip.engine === 'shake_impact') {
        panX += (Math.sin(t * 72) * 0.014 * p * (1 - progress * 0.5));
        panY += (Math.cos(t * 63) * 0.012 * p * (1 - progress * 0.5));
      } else if (clip.engine === 'whip_pan') {
        panX += Math.sin(progress * Math.PI) * 0.18 * p;
        rgbSplit = Math.max(rgbSplit, env * 0.012 * p);
      } else if (clip.engine === 'rgb_glitch') {
        rgbSplit = Math.max(rgbSplit, (0.006 + Math.abs(Math.sin(t * 38)) * 0.012) * p);
      } else if (clip.engine === 'film_grain') {
        grain = Math.max(grain, p);
      } else if (clip.engine === 'thermal_infra') {
        thermal = Math.max(thermal, p * env);
      } else if (clip.engine === 'webgl_shockwave') {
        const st = evaluateLayerTransformAtTime(clip, t);
        shockStrength = Math.max(shockStrength, (1 - progress * 0.75) * p);
        shockCenter = [st.x, st.y];
        shockRadius = 0.03 + progress * 0.58 * st.scale;
      }
    }

    // Center-crop aspect-ratio mapping (`cover` fit)
    const vw = Math.max(1, videoEl.videoWidth);
    const vh = Math.max(1, videoEl.videoHeight);
    const canvasAspect = w / h;
    const videoAspect = vw / vh;
    let scaleX = 1.0;
    let scaleY = 1.0;
    let offsetX = 0.0;
    let offsetY = 0.0;
    if (videoAspect > canvasAspect) {
      scaleX = canvasAspect / videoAspect;
      offsetX = (1.0 - scaleX) * 0.5;
    } else {
      scaleY = videoAspect / canvasAspect;
      offsetY = (1.0 - scaleY) * 0.5;
    }

    gl.viewport(0, 0, w, h);
    gl.useProgram(prog);
    gl.bindVertexArray(this.vao);

    // Upload textures
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.videoTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, videoEl);
    gl.uniform1i(gl.getUniformLocation(prog, 'u_videoTex'), 0);

    const matteReady = Boolean(params.hasMatte && matteVideoEl && matteVideoEl.readyState >= 2);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.matteTex);
    if (matteReady && matteVideoEl) {
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, matteVideoEl);
    } else {
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, this.dummyBlack);
    }
    gl.uniform1i(gl.getUniformLocation(prog, 'u_matteTex'), 1);

    gl.activeTexture(gl.TEXTURE2);
    gl.bindTexture(gl.TEXTURE_2D, this.behindTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, this.behindCanvas);
    gl.uniform1i(gl.getUniformLocation(prog, 'u_behindTex'), 2);

    gl.activeTexture(gl.TEXTURE3);
    gl.bindTexture(gl.TEXTURE_2D, this.frontTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, this.frontCanvas);
    gl.uniform1i(gl.getUniformLocation(prog, 'u_frontTex'), 3);

    // Dual-Video AI Texture (TEXTURE4)
    const aiClip = params.activeAiVideoClip;
    const aiVid = params.aiVideoEl;
    const aiReady = Boolean(aiClip && aiClip.visible && aiVid && aiVid.readyState >= 2);
    gl.activeTexture(gl.TEXTURE4);
    gl.bindTexture(gl.TEXTURE_2D, this.aiVideoTex);
    if (aiReady && aiVid) {
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, aiVid);
    } else {
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, this.dummyBlack);
    }
    gl.uniform1i(gl.getUniformLocation(prog, 'u_aiVideoTex'), 4);

    let aiScaleX = 1.0;
    let aiScaleY = 1.0;
    let aiOffsetX = 0.0;
    let aiOffsetY = 0.0;
    let aiMixAlpha = 0.0;
    let aiWaveRadius = 1.2;
    let aiStyleInt = 1;

    if (aiReady && aiClip && aiVid) {
      const avw = Math.max(1, aiVid.videoWidth);
      const avh = Math.max(1, aiVid.videoHeight);
      const aiAspect = avw / avh;
      if (aiAspect > canvasAspect) {
        aiScaleX = canvasAspect / aiAspect;
        aiOffsetX = (1.0 - aiScaleX) * 0.5;
      } else {
        aiScaleY = aiAspect / canvasAspect;
        aiOffsetY = (1.0 - aiScaleY) * 0.5;
      }

      const localT = t - aiClip.startTime;
      const remainT = aiClip.startTime + aiClip.duration - t;
      const inFrac = aiClip.transitionIn > 0.02 ? smoothstep01(localT / aiClip.transitionIn) : 1.0;
      const outFrac = aiClip.transitionOut > 0.02 ? smoothstep01(remainT / aiClip.transitionOut) : 1.0;
      const env = Math.min(inFrac, outFrac);

      aiStyleInt =
        aiClip.blendStyle === 'cut'
          ? 0
          : aiClip.blendStyle === 'wave_wipe'
            ? 2
            : aiClip.blendStyle === 'roto_subject'
              ? 3
              : aiClip.blendStyle === 'roto_background'
                ? 4
                : 1;

      if (aiStyleInt === 2) {
        aiWaveRadius = env * 1.15;
        aiMixAlpha = aiClip.opacity;
      } else if (aiStyleInt === 0) {
        aiMixAlpha = aiClip.opacity;
      } else {
        aiMixAlpha = env * aiClip.opacity;
      }
    }

    // Uniforms
    gl.uniform2f(gl.getUniformLocation(prog, 'u_resolution'), w, h);
    gl.uniform2f(gl.getUniformLocation(prog, 'u_videoScale'), scaleX, scaleY);
    gl.uniform2f(gl.getUniformLocation(prog, 'u_videoOffset'), offsetX, offsetY);
    gl.uniform2f(gl.getUniformLocation(prog, 'u_aiVideoScale'), aiScaleX, aiScaleY);
    gl.uniform2f(gl.getUniformLocation(prog, 'u_aiVideoOffset'), aiOffsetX, aiOffsetY);
    gl.uniform1f(gl.getUniformLocation(prog, 'u_hasAiVideo'), aiReady ? 1.0 : 0.0);
    gl.uniform1f(gl.getUniformLocation(prog, 'u_aiMixAlpha'), aiMixAlpha);
    gl.uniform1i(gl.getUniformLocation(prog, 'u_aiBlendStyle'), aiStyleInt);
    gl.uniform1f(gl.getUniformLocation(prog, 'u_aiWaveRadius'), aiWaveRadius);
    gl.uniform1f(gl.getUniformLocation(prog, 'u_time'), t);

    gl.uniform1f(gl.getUniformLocation(prog, 'u_contrast'), colorGrade.contrast);
    gl.uniform1f(gl.getUniformLocation(prog, 'u_saturation'), colorGrade.saturation);
    gl.uniform1f(gl.getUniformLocation(prog, 'u_brightness'), colorGrade.brightness);
    gl.uniform1f(gl.getUniformLocation(prog, 'u_hueRad'), (colorGrade.hueRotate * Math.PI) / 180);
    gl.uniform1f(gl.getUniformLocation(prog, 'u_vignette'), colorGrade.vignette);
    gl.uniform1f(gl.getUniformLocation(prog, 'u_grain'), grain);
    gl.uniform1f(gl.getUniformLocation(prog, 'u_rgbSplit'), rgbSplit);
    gl.uniform1f(gl.getUniformLocation(prog, 'u_thermal'), thermal);
    gl.uniform1f(gl.getUniformLocation(prog, 'u_zoom'), zoom);
    gl.uniform2f(gl.getUniformLocation(prog, 'u_panOffset'), panX, panY);

    gl.uniform1f(gl.getUniformLocation(prog, 'u_shockStrength'), shockStrength);
    gl.uniform2f(gl.getUniformLocation(prog, 'u_shockCenter'), shockCenter[0], shockCenter[1]);
    gl.uniform1f(gl.getUniformLocation(prog, 'u_shockRadius'), shockRadius);

    gl.uniform1f(gl.getUniformLocation(prog, 'u_hasMatte'), matteReady ? 1.0 : 0.0);
    gl.uniform1f(gl.getUniformLocation(prog, 'u_matteFeather'), params.matteFeather);
    gl.uniform1f(gl.getUniformLocation(prog, 'u_lightWrap'), layerLightWrapMax);
    gl.uniform1f(gl.getUniformLocation(prog, 'u_globalBloom'), bloomMax);

    const viewInt = params.viewMode === 'split_ab' ? 1 : params.viewMode === 'matte_xray' ? 2 : 0;
    gl.uniform1i(gl.getUniformLocation(prog, 'u_viewMode'), viewInt);
    gl.uniform1f(gl.getUniformLocation(prog, 'u_splitX'), params.splitAbPosition);
    gl.uniform1i(gl.getUniformLocation(prog, 'u_exportAlphaOnly'), params.exportAlphaOnly ? 1 : 0);

    gl.drawArrays(gl.TRIANGLES, 0, 6);
  }

  public dispose() {
    const gl = this.gl;
    if (!gl) return;
    if (this.videoTex) gl.deleteTexture(this.videoTex);
    if (this.matteTex) gl.deleteTexture(this.matteTex);
    if (this.behindTex) gl.deleteTexture(this.behindTex);
    if (this.frontTex) gl.deleteTexture(this.frontTex);
    if (this.aiVideoTex) gl.deleteTexture(this.aiVideoTex);
    if (this.program) gl.deleteProgram(this.program);
  }
}
