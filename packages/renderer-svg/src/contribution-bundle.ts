export function contributionSvgVariants(outputPath: string) {
  const base = outputPath.replace(/\.svg$/i, '');
  return [
    { background: 'system', path: outputPath },
    { background: 'light', path: `${base}-light.svg` },
    { background: 'dark', path: `${base}-dark.svg` },
  ] as const;
}
