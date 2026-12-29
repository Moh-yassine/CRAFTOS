// Moteur de rendu WebGL2 : compose les clips puis applique les effets.
import { HEAD, FX, CLIP_VS, CLIP_FS, ADJ } from './fx.js';
const QUAD = `#version 300 es
in vec2 v; out vec2 uv; void main(){uv=v*.5+.5;gl_Position=vec4(v,0,1);}`;
const NOADJ = new Float32Array(12), MID = { x:.3, y:.62, x2:.72, y2:.3, col:[.45,.8,1] };
const GLSL = `#version 300 es
precision highp float; in vec2 v_uv; out vec4 outColor; uniform float u_time,u_intensity,u_scale,u_turbulence; uniform vec2 u_resolution,u_anchor,u_target; uniform vec3 u_color;
float hash21(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float noise2d(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hash21(i),hash21(i+vec2(1,0)),f.x),mix(hash21(i+vec2(0,1)),hash21(i+vec2(1,1)),f.x),f.y);}
float fbm(vec2 p){float v=0.,a=.5;for(int i=0;i<4;i++){v+=a*noise2d(p);p*=2.05;a*=.5;}return v;}
`;
export class Engine {
  constructor(cv) {
    this.cv = cv; const g = this.g = cv.getContext('webgl2', { preserveDrawingBuffer: true, alpha: false, antialias: false });
    if (!g) throw new Error('WebGL2 indisponible');
    g.bindBuffer(g.ARRAY_BUFFER, g.createBuffer()); g.bufferData(g.ARRAY_BUFFER, new Float32Array([-1,-1,1,-1,-1,1,1,1]), g.STATIC_DRAW);
    g.enableVertexAttribArray(0); g.vertexAttribPointer(0, 2, g.FLOAT, false, 0, 0);
    this.progs = {}; this.clip = this.prog(CLIP_VS, CLIP_FS); this.copy = this.prog(QUAD, HEAD + 'o=vec4(texture(T,uv).rgb,1.);}');
    this.white = this.tex(); g.texImage2D(g.TEXTURE_2D, 0, g.RGBA, 1, 1, 0, g.RGBA, g.UNSIGNED_BYTE, new Uint8Array([255,255,255,255]));
    this.size(cv.width, cv.height);
  }
  prog(vs, fs) {
    const g = this.g, p = g.createProgram();
    for (const [k, s] of [[g.VERTEX_SHADER, vs], [g.FRAGMENT_SHADER, fs]]) { const h = g.createShader(k); g.shaderSource(h, s); g.compileShader(h); if (!g.getShaderParameter(h, g.COMPILE_STATUS)) throw new Error(g.getShaderInfoLog(h)); g.attachShader(p, h); }
    g.bindAttribLocation(p, 0, 'v'); g.linkProgram(p); const u = {}; const n = g.getProgramParameter(p, g.ACTIVE_UNIFORMS);
    for (let i = 0; i < n; i++) { const a = g.getActiveUniform(p, i).name; u[a.replace('[0]', '')] = g.getUniformLocation(p, a); }
    return { p, u };
  }
  tex() { const g = this.g, t = g.createTexture(); g.bindTexture(g.TEXTURE_2D, t); for (const k of [g.TEXTURE_WRAP_S, g.TEXTURE_WRAP_T]) g.texParameteri(g.TEXTURE_2D, k, g.CLAMP_TO_EDGE); for (const k of [g.TEXTURE_MIN_FILTER, g.TEXTURE_MAG_FILTER]) g.texParameteri(g.TEXTURE_2D, k, g.LINEAR); return t; }
  upload(t, src, pre) { const g = this.g; g.bindTexture(g.TEXTURE_2D, t); g.pixelStorei(g.UNPACK_PREMULTIPLY_ALPHA_WEBGL, !!pre); g.texImage2D(g.TEXTURE_2D, 0, g.RGBA, g.RGBA, g.UNSIGNED_BYTE, src); g.pixelStorei(g.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); }
  uploadMask(t, data, w, h) { const g = this.g; g.bindTexture(g.TEXTURE_2D, t); g.pixelStorei(g.UNPACK_ALIGNMENT, 1); g.texImage2D(g.TEXTURE_2D, 0, g.R8, w, h, 0, g.RED, g.UNSIGNED_BYTE, data); }
  fbo(w, h) { const g = this.g, t = this.tex(); g.texImage2D(g.TEXTURE_2D, 0, g.RGBA, w, h, 0, g.RGBA, g.UNSIGNED_BYTE, null); const f = g.createFramebuffer(); g.bindFramebuffer(g.FRAMEBUFFER, f); g.framebufferTexture2D(g.FRAMEBUFFER, g.COLOR_ATTACHMENT0, g.TEXTURE_2D, t, 0); g.clearColor(0,0,0,1); g.clear(g.COLOR_BUFFER_BIT); return { t, f }; }
  size(w, h) {
    const g = this.g; this.cv.width = w; this.cv.height = h; this.w = w; this.h = h;
    for (const b of this.bufs || []) { g.deleteTexture(b.t); g.deleteFramebuffer(b.f); }
    this.bufs = [this.fbo(w, h), this.fbo(w, h), this.fbo(w, h)]; [this.a, this.b, this.prev] = this.bufs;
  }
  begin(bg) { const g = this.g; g.viewport(0, 0, this.w, this.h); g.bindFramebuffer(g.FRAMEBUFFER, this.a.f); g.clearColor(...bg, 1); g.clear(g.COLOR_BUFFER_BIT); }
  // d : {tex, cx, cy, hw, hh, rot, uv, op, blend, adj, key, mask, maskMode, pre, px}  (coordonnées projet, origine au centre)
  draw(d, W, H) {
    const g = this.g, { p, u } = this.clip; g.useProgram(p); g.bindFramebuffer(g.FRAMEBUFFER, this.a.f); g.enable(g.BLEND);
    g.blendFunc(g.ONE, d.blend === 'add' ? g.ONE : d.blend === 'screen' ? g.ONE_MINUS_SRC_COLOR : g.ONE_MINUS_SRC_ALPHA);
    if (d.blend === 'multiply') g.blendFunc(g.DST_COLOR, g.ONE_MINUS_SRC_ALPHA);
    g.activeTexture(g.TEXTURE1); g.bindTexture(g.TEXTURE_2D, d.mask || this.white); g.uniform1i(u.M, 1);
    g.activeTexture(g.TEXTURE0); g.bindTexture(g.TEXTURE_2D, d.tex); g.uniform1i(u.T, 0);
    g.uniform2f(u.C, d.cx, d.cy); g.uniform2f(u.H, d.hw, d.hh); g.uniform2f(u.S, W, H); g.uniform1f(u.r, d.rot || 0); g.uniform4fv(u.U, d.uv || [0,0,1,1]);
    g.uniform1f(u.op, d.op ?? 1); g.uniform1f(u.mk, d.mask ? d.maskMode || 0 : 0); g.uniform1f(u.seed, d.seed || 0); g.uniform1f(u.pm, d.pre ? 1 : 0);
    g.uniform2fv(u.px, d.px || [.001,.001]); g.uniform4fv(u.K, d.key || [0,0,0,0]); g.uniform1f(u.tint0, d.tint ? .75 : 0); g.uniform3fv(u.tintc, d.tint || [1,1,1]);
    let A = NOADJ; if (d.adj) { A = new Float32Array(12); ADJ.forEach(([k], i) => A[i] = d.adj[k] || 0); } g.uniform1fv(u.A, A);
    g.drawArrays(g.TRIANGLE_STRIP, 0, 4); g.disable(g.BLEND);
  }
  pass(prog, src, dst, p, t, a, o) {
    const g = this.g, u = prog.u; g.useProgram(prog.p); g.bindFramebuffer(g.FRAMEBUFFER, dst);
    g.activeTexture(g.TEXTURE1); g.bindTexture(g.TEXTURE_2D, this.prev.t); g.uniform1i(u.P, 1); g.activeTexture(g.TEXTURE0); g.bindTexture(g.TEXTURE_2D, src); g.uniform1i(u.T, 0);
    g.uniform2f(u.R, this.w, this.h); g.uniform1f(u.p, p); g.uniform1f(u.t, t); g.uniform1f(u.a, a); if (o) { g.uniform2f(u.C, o.x, 1 - o.y); g.uniform2f(u.D, o.x2, 1 - o.y2); g.uniform3fv(u.K, o.col); } g.drawArrays(g.TRIANGLE_STRIP, 0, 4);
  }
  fxProg(id) { return this.progs[id] ||= this.prog(QUAD, HEAD + FX.find(f => f.id === id).f + 'o=vec4(clamp(c.rgb,0.,1.),1.);}'); }
  // Effet écrit par le réalisateur IA : un shader qui se pose par-dessus l'image.
  glsl(code, t, o, a) {
    const g = this.g; let q = this.progs[code]; if (q === undefined) { try { q = this.prog(`#version 300 es
in vec2 v; out vec2 v_uv; void main(){v_uv=vec2(v.x*.5+.5,.5-v.y*.5);gl_Position=vec4(v,0,1);}`, GLSL + code); } catch (e) { console.info('Shader refusé', e.message); q = null; } this.progs[code] = q; } if (!q) return false;
    const u = q.u; g.useProgram(q.p); g.bindFramebuffer(g.FRAMEBUFFER, this.a.f); g.enable(g.BLEND); g.blendFuncSeparate(g.SRC_ALPHA, g.ONE_MINUS_SRC_ALPHA, g.ZERO, g.ONE); g.uniform1f(u.u_time, t); g.uniform2f(u.u_resolution, this.w, this.h); g.uniform2f(u.u_anchor, o.x, o.y); g.uniform2f(u.u_target, o.x2, o.y2); g.uniform3fv(u.u_color, o.col); g.uniform1f(u.u_intensity, a); g.uniform1f(u.u_scale, 1); g.uniform1f(u.u_turbulence, .5); g.drawArrays(g.TRIANGLE_STRIP, 0, 4); g.disable(g.BLEND); return true;
  }
  effect(id, p, t, a, o = MID) { this.pass(this.fxProg(id), this.a.t, this.b.f, p, t, a, o); [this.a, this.b] = [this.b, this.a]; }
  end() { this.pass(this.copy, this.a.t, this.prev.f, 0, 0, 0); this.pass(this.copy, this.a.t, null, 0, 0, 0); }
}
