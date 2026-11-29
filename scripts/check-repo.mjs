import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';

const root = process.cwd();
const errors = [];

function walk(dir) {
  const entries = readdirSync(dir);
  const files = [];
  for (const entry of entries) {
    if (entry === 'node_modules' || entry === 'dist' || entry === '.git') continue;
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) {
      files.push(...walk(full));
    } else {
      files.push(full);
    }
  }
  return files;
}

// Ensure frontend never calls browser localStorage APIs or references VITE_GITHUB_TOKEN
const webSrc = resolve(root, 'apps/web/src');
for (const file of walk(webSrc)) {
  const text = readFileSync(file, 'utf-8');
  if (/\blocalStorage\s*\./.test(text) || /\bwindow\.localStorage\b/.test(text)) {
    errors.push(`Forbidden localStorage API usage in ${file}`);
  }
  if (text.includes('VITE_GITHUB_TOKEN')) {
    errors.push(`Forbidden VITE_GITHUB_TOKEN reference in ${file}`);
  }
}

if (errors.length > 0) {
  console.error(errors.join('\n'));
  process.exit(1);
}

console.warn('Repository checks passed: no localStorage or client credential exposures.');
