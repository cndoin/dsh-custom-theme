/**
 * GPU shader wallpapers.
 *
 * The CSS scenes in `backdrop.js` are free and never fail, but they are limited
 * to what gradient layers can express. This module adds real fragment-shader
 * scenes for the effects CSS cannot do: domain-warped fluid, volumetric haze,
 * plasma.
 *
 * ## Why this is hand-written instead of a dependency
 *
 * The obvious candidates were considered and rejected for this plugin's shape:
 *
 *   - **`vanta.js`** (MIT, ~6.6k★) pulls in three.js for effects that are one
 *     fragment shader each, and drives its own rAF loop with no pause hook.
 *   - **`@paper-design/shaders`** (Apache-2.0 / MIT dual, ~3.9k★) is the best of
 *     the bunch, but its own README says breaking changes ship on `0.0.x` patch
 *     versions and asks you to pin — a bad fit for a plugin installed by
 *     `git pull` into a profile.
 *   - **`shader-web-background`** (MIT-ish, ~230★) is architecturally the closest
 *     match — canvas background + shader + fallback class — but it is a
 *     Closure-compiled distribution with no npm package and no ES module.
 *
 * More importantly, all three drive their own animation loop. This plugin has to
 * stop rendering when the window is hidden, when the OS asks for reduced motion,
 * and when the user turns the wallpaper off, and it has to release the GL
 * context on teardown. Owning ~150 lines of harness is smaller than adapting
 * someone else's lifecycle, and it keeps the "no build step, no dependencies"
 * property that makes this plugin installable by copying a folder.
 *
 * ## Chromium's context budget
 *
 * Chromium caps a renderer at ~16 live WebGL contexts and silently evicts the
 * oldest. Checked against the shipped `app.asar`: the only two bundles that call
 * `getContext('webgl')` are inside `dsh-experimental-inspector` (the DevTools
 * layer viewer and a Console Insights GPU probe), neither of which is on the
 * normal UI path, and `@xterm/addon-webgl` is not shipped at all. One context
 * for the wallpaper therefore has the whole budget to itself — but it is still
 * released eagerly, because "the app now draws a terminal blank" is not a bug
 * worth risking.
 *
 * @module dsh-custom-theme/shader
 */

/**
 * Shared vertex shader: one oversized triangle covering the viewport.
 *
 * A single triangle rather than a quad: no diagonal seam, one fewer vertex, and
 * the interpolation is identical across the whole surface.
 */
const VERTEX_SOURCE = `
attribute vec2 aPos;
void main() {
  gl_Position = vec4(aPos, 0.0, 1.0);
}
`.trim();

/** Header shared by every fragment shader: precision, uniforms, cheap noise. */
const FRAGMENT_HEADER = `
precision mediump float;

uniform vec2 uResolution;
uniform float uTime;
uniform float uSpeed;
uniform float uIntensity;
uniform vec3 uTint;
uniform float uTintMix;

// Ashima / Stefan Gustavson 2-D simplex noise (MIT).
vec3 permute(vec3 x) { return mod(((x * 34.0) + 1.0) * x, 289.0); }
float snoise(vec2 v) {
  const vec4 C = vec4(0.211324865405187, 0.366025403784439,
                     -0.577350269189626, 0.024390243902439);
  vec2 i  = floor(v + dot(v, C.yy));
  vec2 x0 = v - i + dot(i, C.xx);
  vec2 i1 = (x0.x > x0.y) ? vec2(1.0, 0.0) : vec2(0.0, 1.0);
  vec4 x12 = x0.xyxy + C.xxzz;
  x12.xy -= i1;
  i = mod(i, 289.0);
  vec3 p = permute(permute(i.y + vec3(0.0, i1.y, 1.0))
                 + i.x + vec3(0.0, i1.x, 1.0));
  vec3 m = max(0.5 - vec3(dot(x0, x0), dot(x12.xy, x12.xy), dot(x12.zw, x12.zw)), 0.0);
  m = m * m; m = m * m;
  vec3 x = 2.0 * fract(p * C.www) - 1.0;
  vec3 h = abs(x) - 0.5;
  vec3 ox = floor(x + 0.5);
  vec3 a0 = x - ox;
  m *= 1.79284291400159 - 0.85373472095314 * (a0 * a0 + h * h);
  vec3 g;
  g.x = a0.x * x0.x + h.x * x0.y;
  g.yz = a0.yz * x12.xz + h.yz * x12.yw;
  return 130.0 * dot(m, g);
}

// Fractal Brownian motion: four octaves is the point where the eye stops
// seeing added detail on a blurred, scrim-covered background.
float fbm(vec2 p) {
  float value = 0.0;
  float amplitude = 0.5;
  for (int i = 0; i < 4; i++) {
    value += amplitude * snoise(p);
    p *= 2.02;
    amplitude *= 0.5;
  }
  return value;
}

// Aspect-correct so circles stay circular in a wide window.
vec2 uvCentered() {
  vec2 uv = gl_FragCoord.xy / uResolution.xy;
  uv.x *= uResolution.x / uResolution.y;
  return uv;
}

// 0..1 progress, slowed or sped up by the speed slider.
float phase() { return uTime * uSpeed; }

float saturate(float v) { return clamp(v, 0.0, 1.0); }

// Optional theme-synced color grading: preserves luminance structure while
// steering the scene's chroma toward the active theme's primary hue.
vec3 applyThemeTint(vec3 col) {
  float lum = dot(col, vec3(0.2126, 0.7152, 0.0722));
  vec3 tinted = mix(col * 0.45, uTint * (0.35 + lum * 1.15), 0.78);
  return mix(col, clamp(tinted, 0.0, 1.0), saturate(uTintMix));
}
`.trim();

/** One fragment shader per scene, each ending in `gl_FragColor`. */
const FRAGMENT_BODIES = {
  /**
   * Aurora — a vertical curtain sheared by two layers of domain warping.
   *
   * The trick is that the noise field is sampled at a position that is itself
   * displaced by another noise field; that second-order warp is what turns
   * smooth blobs into the streaked, folded look of real aurora.
   */
  aurora: `
void main() {
  vec2 uv = uvCentered();
  float t = phase() * 0.12;

  // First warp.
  vec2 q = vec2(fbm(uv * 1.5 + vec2(0.0, t)),
                fbm(uv * 1.5 + vec2(5.2, 1.3) - vec2(t, 0.0)));
  // Second warp, driven by the first.
  vec2 r = vec2(fbm(uv * 1.9 + 3.5 * q + vec2(1.7, 9.2) + 0.15 * t),
                fbm(uv * 1.9 + 3.5 * q + vec2(8.3, 2.8) - 0.12 * t));
  float f = fbm(uv * 1.4 + 2.6 * r);

  // Curtain: the field is flattened vertically so it reads as hanging light.
  float curtain = saturate(f * 0.5 + 0.5);
  curtain *= saturate(1.0 - abs(uv.y - 0.55) * 1.35);

  vec3 deep   = vec3(0.03, 0.05, 0.11);
  vec3 teal   = vec3(0.13, 0.62, 0.55);
  vec3 violet = vec3(0.42, 0.28, 0.78);
  vec3 glow   = vec3(0.62, 0.90, 0.78);

  vec3 col = mix(deep, teal, saturate(curtain * 1.6));
  col = mix(col, violet, saturate(length(r) * 0.55));
  col = mix(col, glow, saturate(pow(curtain, 3.0) * 1.1));
  col *= mix(0.55, 1.0, uIntensity);

  gl_FragColor = vec4(applyThemeTint(col), 1.0);
}
`.trim(),

  /**
   * Nebula — fbm cloud with a colour ramp and a sparse star field.
   *
   * Stars come from a hash on the cell index rather than a texture: no asset, and
   * they stay sharp at any resolution.
   */
  nebula: `
float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

void main() {
  vec2 uv = uvCentered();
  float t = phase() * 0.05;

  vec2 warp = vec2(fbm(uv * 0.9 + t), fbm(uv * 0.9 - t + 4.1));
  float cloud = fbm(uv * 1.2 + 2.0 * warp);
  cloud = saturate(cloud * 0.7 + 0.5);

  vec3 col = vec3(0.02, 0.02, 0.06);
  col = mix(col, vec3(0.16, 0.10, 0.36), saturate(cloud * 1.5));
  col = mix(col, vec3(0.42, 0.20, 0.55), saturate(pow(cloud, 2.4)));
  col = mix(col, vec3(0.85, 0.55, 0.75), saturate(pow(cloud, 6.0) * 0.8));

  // Stars: one candidate per 40px cell, kept when the hash clears a threshold.
  vec2 cell = floor(gl_FragCoord.xy / 40.0);
  float star = step(0.995, hash21(cell));
  float twinkle = 0.6 + 0.4 * sin(uTime * 1.5 + hash21(cell + 7.0) * 6.2831);
  col += star * twinkle * vec3(0.9, 0.95, 1.0) * 0.9;

  col *= mix(0.6, 1.0, uIntensity);
  gl_FragColor = vec4(applyThemeTint(col), 1.0);
}
`.trim(),

  /**
   * Plasma — the classic layered-sine field, phase-shifted by a slow radial term.
   *
   * Kept because it is cheap, unmistakably "wallpaper", and reads well behind a
   * scrim at any size.
   */
  plasma: `
void main() {
  vec2 uv = uvCentered() * 3.0;
  float t = phase() * 0.3;

  float v = sin(uv.x + t);
  v += sin((uv.y + t) * 0.5);
  v += sin((uv.x + uv.y + t) * 0.5);
  float cx = uv.x + 0.5 * sin(t * 0.33);
  float cy = uv.y + 0.5 * cos(t * 0.41);
  v += sin(sqrt(cx * cx + cy * cy + 1.0) + t);
  v *= 0.25;

  float f = saturate(v * 0.5 + 0.5);
  vec3 col = mix(vec3(0.05, 0.06, 0.14), vec3(0.55, 0.22, 0.62), f);
  col = mix(col, vec3(0.20, 0.62, 0.72), saturate(pow(f, 2.0)));
  col *= mix(0.55, 1.0, uIntensity);

  gl_FragColor = vec4(applyThemeTint(col), 1.0);
}
`.trim(),

  /**
   * Waves — layered sine bands with per-band phase drift, giving slow horizontal
   * swells. The calmest of the four, closest to a still wallpaper.
   */
  waves: `
void main() {
  vec2 uv = uvCentered();
  float t = phase() * 0.18;

  float sum = 0.0;
  float amp = 0.5;
  float freq = 2.0;
  for (int i = 0; i < 5; i++) {
    sum += amp * sin(uv.x * freq + t * (1.0 + float(i) * 0.35) + uv.y * 1.2);
    amp *= 0.55;
    freq *= 1.9;
  }
  float band = saturate(sum * 0.5 + 0.5);
  band *= saturate(1.0 - uv.y * 0.85);

  vec3 low  = vec3(0.04, 0.10, 0.18);
  vec3 mid  = vec3(0.10, 0.42, 0.62);
  vec3 high = vec3(0.55, 0.85, 0.92);

  vec3 col = mix(low, mid, band);
  col = mix(col, high, saturate(pow(band, 4.0)));
  col *= mix(0.6, 1.0, uIntensity);

  gl_FragColor = vec4(applyThemeTint(col), 1.0);
}
`.trim(),
};

/** Scene ids backed by a shader, in display order. */
export const SHADER_SCENE_IDS = Object.freeze(Object.keys(FRAGMENT_BODIES));

/**
 * The complete GLSL pair for one shader scene.
 *
 * @param id - a {@link SHADER_SCENE_IDS} entry.
 * @returns `{ vertex, fragment }`; unknown ids fall back to `aurora`.
 */
export function shaderSourceFor(id) {
  const body = FRAGMENT_BODIES[id] ?? FRAGMENT_BODIES.aurora;
  return {
    vertex: VERTEX_SOURCE,
    fragment: `${FRAGMENT_HEADER}\n\n${body}`,
  };
}

/**
 * Absolute ceiling for one wallpaper canvas, independent of display size/DPR.
 *
 * A DPR cap alone still grows the fragment count with the window: a 4K window
 * at the 1.5 ceiling asked for 18.7M pixels, and the heaviest scenes evaluate
 * 12 noise fields per pixel. Four million pixels is above 1080p @1.5
 * (4.67M is reduced only slightly), keeps 1440p and 4K in the same bounded
 * fill-rate class, and still looks smooth behind the scrim and blur.
 */
export const MAX_SHADER_PIXELS = 4_000_000;

/**
 * Render size for the canvas, capped by DPR and then by total pixel area.
 *
 * The wallpaper sits behind a scrim and is usually blurred, so it does not need
 * full devicePixelRatio. 1.5 is the point where a soft gradient stops showing
 * resampling artefacts; 2.0 doubles the fragment count for no visible gain.
 * The second, absolute cap stops large/retina windows from multiplying that
 * allowance into tens of millions of shaded pixels per frame.
 *
 * @param cssWidth - layout width in CSS pixels.
 * @param cssHeight - layout height in CSS pixels.
 * @param dpr - `window.devicePixelRatio`.
 * @param maxDpr - ceiling, defaults to 1.5.
 * @returns `{ width, height }` in device pixels, at least 1×1.
 */
export function renderSizeFor(cssWidth, cssHeight, dpr, maxDpr = 1.5) {
  const ratio = Math.min(
    Number.isFinite(dpr) && dpr > 0 ? dpr : 1,
    Number.isFinite(maxDpr) && maxDpr > 0 ? maxDpr : 1.5,
  );
  const px = (value) => Math.max(1, Math.round((Number.isFinite(value) ? value : 1) * ratio));
  const width = px(cssWidth);
  const height = px(cssHeight);
  const pixels = width * height;
  if (!Number.isFinite(pixels) || pixels <= MAX_SHADER_PIXELS) return { width, height };
  // Preserve the aspect ratio and round down, so the product can never exceed
  // the budget by a rounding pixel.
  const scale = Math.sqrt(MAX_SHADER_PIXELS / pixels);
  return {
    width: Math.max(1, Math.floor(width * scale)),
    height: Math.max(1, Math.floor(height * scale)),
  };
}

/**
 * Whether the next frame should be drawn.
 *
 * Three independent reasons to skip: the user disabled the wallpaper, the page
 * is hidden (Chromium throttles rAF but a hidden Electron window can still get
 * frames), or the OS asked for reduced motion. Returns a reason so callers can
 * tell "paused" from "off" in diagnostics.
 *
 * @param state - `{ enabled, hidden, reducedMotion, contextLost }`.
 * @returns `{ render: boolean, reason: string }`.
 */
export function frameDecision(state) {
  if (state?.enabled !== true) return { render: false, reason: 'disabled' };
  if (state?.contextLost === true) return { render: false, reason: 'context-lost' };
  if (state?.hidden === true) return { render: false, reason: 'hidden' };
  if (state?.reducedMotion === true) return { render: false, reason: 'reduced-motion' };
  return { render: true, reason: 'ok' };
}

/**
 * Frame budget: aim at a target refresh rate rather than display refresh.
 *
 * A wallpaper does not need 120 fps, and shading a full window at 120 fps would
 * compete with the compositor for the GPU while a reply streams. 30 fps is
 * indistinguishable for gradients this slow.
 *
 * @param lastTimestamp - previous frame time in ms.
 * @param now - current frame time in ms.
 * @param targetFps - cap, defaults to 30.
 * @returns true when this frame should be drawn.
 */
export function shouldDrawFrame(lastTimestamp, now, targetFps = 30) {
  const budget = 1000 / (Number.isFinite(targetFps) && targetFps > 0 ? targetFps : 30);
  if (!Number.isFinite(lastTimestamp)) return true;
  if (!Number.isFinite(now)) return false;
  return now - lastTimestamp >= budget - 1.5;
}

/**
 * Compile one shader, reporting the GLSL log on failure.
 *
 * @returns the compiled shader, or null (already deleted).
 */
function compile(gl, type, source) {
  const shader = gl.createShader(type);
  if (shader === null) return null;
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (gl.getShaderParameter(shader, gl.COMPILE_STATUS) === true) return shader;
  // Deliberately not thrown: a driver without mediump float support must fall
  // back to the CSS scenes, not break the settings page.
  gl.deleteShader(shader);
  return null;
}

/**
 * Build a renderer over an existing canvas.
 *
 * Never throws. A failure returns `ok: false` with a reason, so the caller can
 * silently fall back to the CSS scene of the same name.
 *
 * @param canvas - the `<canvas>` element to draw into.
 * @param sceneId - shader scene id.
 * @returns `{ ok, reason?, frame?, resize?, dispose?, isLost? }`.
 */
export function createShaderRenderer(canvas, sceneId) {
  if (canvas === null || canvas === undefined || typeof canvas.getContext !== 'function') {
    return { ok: false, reason: 'no-canvas' };
  }
  // `preserveDrawingBuffer: false` + `alpha: false`: the wallpaper is opaque and
  // is never read back, so both save a full-buffer copy per frame.
  const attributes = {
    alpha: false,
    antialias: false,
    depth: false,
    stencil: false,
    premultipliedAlpha: false,
    preserveDrawingBuffer: false,
    powerPreference: 'low-power',
    failIfMajorPerformanceCaveat: false,
  };
  let gl = null;
  try {
    gl = canvas.getContext('webgl', attributes)
      ?? canvas.getContext('experimental-webgl', attributes);
  } catch {
    gl = null;
  }
  if (gl === null || gl === undefined) return { ok: false, reason: 'no-webgl' };

  const { vertex, fragment } = shaderSourceFor(sceneId);
  const vs = compile(gl, gl.VERTEX_SHADER, vertex);
  const fs = compile(gl, gl.FRAGMENT_SHADER, fragment);
  if (vs === null || fs === null) {
    if (vs !== null) gl.deleteShader(vs);
    if (fs !== null) gl.deleteShader(fs);
    return { ok: false, reason: 'shader-compile' };
  }

  const program = gl.createProgram();
  if (program === null) {
    gl.deleteShader(vs);
    gl.deleteShader(fs);
    return { ok: false, reason: 'no-program' };
  }
  gl.attachShader(program, vs);
  gl.attachShader(program, fs);
  gl.linkProgram(program);
  if (gl.getProgramParameter(program, gl.LINK_STATUS) !== true) {
    gl.deleteProgram(program);
    gl.deleteShader(vs);
    gl.deleteShader(fs);
    return { ok: false, reason: 'link-failed' };
  }
  gl.useProgram(program);

  // One triangle: (-1,-1) (3,-1) (-1,3) covers the clip space with room to spare.
  const buffer = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const aPos = gl.getAttribLocation(program, 'aPos');
  gl.enableVertexAttribArray(aPos);
  gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0);

  const uResolution = gl.getUniformLocation(program, 'uResolution');
  const uTime = gl.getUniformLocation(program, 'uTime');
  const uSpeed = gl.getUniformLocation(program, 'uSpeed');
  const uIntensity = gl.getUniformLocation(program, 'uIntensity');
  const uTint = gl.getUniformLocation(program, 'uTint');
  const uTintMix = gl.getUniformLocation(program, 'uTintMix');

  let lost = gl.isContextLost() === true;
  let released = false;

  return {
    ok: true,
    get isLost() { return lost; },
    /** Sync the drawing buffer to layout size. */
    resize(width, height) {
      if (lost || canvas.width === width && canvas.height === height) return;
      canvas.width = width;
      canvas.height = height;
      gl.viewport(0, 0, width, height);
    },
    /** Draw one frame. `time` is seconds; `speed`/`intensity` are 0..1-ish; optional `tint` is `[r,g,b]` in 0..1. */
    frame(time, speed = 1, intensity = 1, tint = null) {
      if (lost) return;
      gl.useProgram(program);
      if (uResolution !== null) gl.uniform2f(uResolution, canvas.width, canvas.height);
      if (uTime !== null) gl.uniform1f(uTime, time);
      if (uSpeed !== null) gl.uniform1f(uSpeed, speed);
      if (uIntensity !== null) gl.uniform1f(uIntensity, intensity);
      if (uTint !== null && uTintMix !== null && typeof gl.uniform3f === 'function') {
        if (Array.isArray(tint) && tint.length >= 3) {
          gl.uniform3f(uTint, tint[0], tint[1], tint[2]);
          gl.uniform1f(uTintMix, 0.68);
        } else {
          gl.uniform3f(uTint, 0.0, 0.0, 0.0);
          gl.uniform1f(uTintMix, 0.0);
        }
      }
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    },
    /**
     * Mark the context lost (called from `webglcontextlost`).
     *
     * Once lost, drawing is a no-op until the browser restores it — which it may
     * never do, hence the caller's CSS fallback.
     */
    markLost() { lost = true; },
    markRestored() { lost = gl.isContextLost() === true; },
    /**
     * Release everything.
     *
     * The explicit `loseContext` extension call is what actually returns the
     * context to Chromium's budget; dropping the canvas alone can leave it alive
     * until GC, and there are only ~16 to go round.
     *
     * Cleanup runs even after `markLost()`: a context can be reported lost while
     * the objects we created are still ours to delete, and skipping them would
     * leak the program and shaders. The one thing that must not happen twice is
     * `loseContext`, hence `released`.
     */
    dispose() {
      if (released) return;
      released = true;
      try {
        gl.deleteBuffer(buffer);
        gl.deleteProgram(program);
        gl.deleteShader(vs);
        gl.deleteShader(fs);
        // `WEBGL_lose_context` throws or returns null on an already-lost context
        // in some drivers, which is why it is last and guarded.
        const ext = gl.getExtension('WEBGL_lose_context');
        if (ext !== null && ext !== undefined) ext.loseContext();
      } catch { /* the context may already be gone */ }
      lost = true;
    },
  };
}
