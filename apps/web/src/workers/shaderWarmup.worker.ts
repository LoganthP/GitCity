/// <reference lib="webworker" />
/**
 * Compiles the city's shader programs on a throwaway WebGL context, away from the page.
 *
 * Browsers cache compiled programs per GPU, shared by every context of the site. three.js links each
 * program the first time it is drawn and waits for it, so on a cold cache the real scene would freeze
 * the page for the whole compile. Here the driver compiles them in parallel and nothing waits.
 * If a source here ever differs from what the scene asks for, that program is simply a cache miss.
 */
export interface WarmupRequest {
  url: string;
}
export type WarmupMessage =
  | { type: 'progress'; done: number; total: number }
  | { type: 'done'; total: number }
  | { type: 'skipped'; reason: string };

interface ShaderManifest {
  /** Every distinct source line. */
  lines: string[];
  /** Every distinct shader, as indices into `lines`. */
  shaders: number[][];
  /** [vertex shader, fragment shader, attribute bindings]. */
  programs: Array<[number, number, Array<[number, string]>]>;
}

const post = (message: WarmupMessage) => self.postMessage(message);

// The compiled result depends on which extensions are on, so this is the renderer's own list.
const RENDERER_EXTENSIONS = [
  'EXT_color_buffer_float',
  'WEBGL_clip_cull_distance',
  'OES_texture_float_linear',
  'EXT_color_buffer_half_float',
  'WEBGL_multisampled_render_to_texture',
  'WEBGL_render_shared_exponent',
  'EXT_texture_filter_anisotropic',
  'KHR_parallel_shader_compile',
];

async function warm(url: string) {
  const gl = new OffscreenCanvas(1, 1).getContext('webgl2', {
    alpha: true,
    antialias: false,
    powerPreference: 'high-performance',
  });
  if (!gl) return post({ type: 'skipped', reason: 'no-webgl' });

  const info = gl.getExtension('WEBGL_debug_renderer_info');
  const renderer = String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
  if (/swiftshader|llvmpipe|softpipe|basic render|software/i.test(renderer)) {
    return post({ type: 'skipped', reason: 'software-renderer' });
  }
  for (const name of RENDERER_EXTENSIONS) gl.getExtension(name);
  const parallel = gl.getExtension('KHR_parallel_shader_compile') as { COMPLETION_STATUS_KHR: number } | null;
  if (!parallel) return post({ type: 'skipped', reason: 'no-parallel-compile' });

  const response = await fetch(url);
  if (!response.ok) return post({ type: 'skipped', reason: 'no-manifest' });
  const manifest = (await response.json()) as ShaderManifest;
  const sources = manifest.shaders.map((shader) => shader.map((i) => manifest.lines[i]).join('\n'));

  const total = manifest.programs.length;
  let pending = manifest.programs.map(([vertex, fragment, bindings]) => {
    const program = gl.createProgram();
    for (const [type, source] of [
      [gl.VERTEX_SHADER, sources[vertex]!],
      [gl.FRAGMENT_SHADER, sources[fragment]!],
    ] as const) {
      const shader = gl.createShader(type)!;
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      gl.attachShader(program, shader);
    }
    for (const [index, name] of bindings) gl.bindAttribLocation(program, index, name);
    gl.linkProgram(program);
    return program;
  });

  post({ type: 'progress', done: 0, total });
  while (pending.length > 0 && !gl.isContextLost()) {
    await new Promise((resolve) => setTimeout(resolve, 30));
    const before = pending.length;
    pending = pending.filter((program) => {
      if (!gl.getProgramParameter(program, parallel.COMPLETION_STATUS_KHR)) return true;
      // Reading the result is what stores the finished program in the browser's cache.
      gl.getProgramInfoLog(program);
      gl.getProgramParameter(program, gl.LINK_STATUS);
      return false;
    });
    if (pending.length !== before) post({ type: 'progress', done: total - pending.length, total });
  }
  gl.getExtension('WEBGL_lose_context')?.loseContext();
  post({ type: 'done', total });
}

self.onmessage = (event: MessageEvent<WarmupRequest>) => {
  warm(event.data.url).catch((error: unknown) => post({ type: 'skipped', reason: String(error) }));
};
