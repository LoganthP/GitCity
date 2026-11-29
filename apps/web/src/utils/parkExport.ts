export async function drawSvgFrame(
  context: CanvasRenderingContext2D,
  svg: string,
): Promise<void> {
  const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml;charset=utf-8' }));
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    const { width, height } = context.canvas;
    context.clearRect(0, 0, width, height);
    context.drawImage(image, 0, 0, width, height);
  } finally {
    URL.revokeObjectURL(url);
  }
}

function freezeSvgFrame(svg: string, seconds: number): string {
  const delays = svg.replace(/animation-delay:([-\d.]+)s/g, (_, delay: string) =>
    `animation-delay:${(Number(delay) - seconds).toFixed(3)}s`,
  );
  return delays.replace('</svg>',
    '<style>.bar,.gc-tile,.gc-peak{animation-play-state:paused!important}</style></svg>',
  );
}

export async function encodeSvgGif(
  svg: string,
  width: number,
  height: number,
  duration: number,
  loop: boolean,
  onProgress: (percent: number) => void,
): Promise<Blob> {
  const { GIFEncoder, applyPalette, quantize } = await import('gifenc');
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d', { willReadFrequently: true });
  if (!context) throw new Error('2D canvas context unavailable.');

  const gif = GIFEncoder();
  const frameCount = Math.ceil(duration * 10);
  const format = 'rgba4444';
  const animatedSvg = svg.replace(/@media \(prefers-reduced-motion: reduce\)\s*\{[^{}]*\{[^{}]*\}\s*\}/g, '');
  // Loop from a settled animation cycle so the first frame includes all staggered bars.
  const startTime = loop ? duration : 0;
  for (let frame = 0; frame < frameCount; frame += 1) {
    await drawSvgFrame(context, freezeSvgFrame(animatedSvg, startTime + frame / 10));
    const { data } = context.getImageData(0, 0, width, height);
    const palette = quantize(data, 256, { format, oneBitAlpha: true });
    const transparentIndex = palette.findIndex((color) => color[3] === 0);
    gif.writeFrame(applyPalette(data, palette, format), width, height, {
      palette,
      delay: 100,
      repeat: loop ? 0 : -1,
      transparent: transparentIndex >= 0,
      transparentIndex: Math.max(0, transparentIndex),
      dispose: 2,
    });
    onProgress(Math.round(5 + (90 * (frame + 1)) / frameCount));
  }
  gif.finish();
  return new Blob([new Uint8Array(gif.bytesView())], { type: 'image/gif' });
}
