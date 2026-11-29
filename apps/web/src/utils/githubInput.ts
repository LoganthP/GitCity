import { GitHubUsernameSchema } from '@gitcity/shared-types';

/**
 * Extracts and validates a GitHub username from raw username input,
 * @handle, or full GitHub profile/repository URL.
 */
export function parseGitHubUsernameInput(raw: string): {
  valid: boolean;
  username: string | null;
  error: string | null;
} {
  const trimmed = raw.trim();
  if (!trimmed) {
    return { valid: false, username: null, error: 'Enter a GitHub username or profile URL.' };
  }

  let candidate = trimmed;

  // Handle full URLs or github.com/username strings
  if (/^(https?:\/\/)?(www\.)?github\.com\//i.test(candidate)) {
    const normalized = candidate.startsWith('http') ? candidate : `https://${candidate}`;
    try {
      const url = new URL(normalized);
      const segments = url.pathname.split('/').filter(Boolean);
      if (segments.length === 0) {
        return {
          valid: false,
          username: null,
          error: 'GitHub URL must include a username (e.g. https://github.com/octocat).',
        };
      }
      candidate = segments[0]!;
    } catch {
      return { valid: false, username: null, error: 'Invalid GitHub URL.' };
    }
  } else if (candidate.startsWith('@')) {
    candidate = candidate.slice(1);
  }

  const parsed = GitHubUsernameSchema.safeParse(candidate);
  if (!parsed.success) {
    return {
      valid: false,
      username: null,
      error: parsed.error.issues[0]?.message ?? 'Invalid GitHub username format.',
    };
  }

  return { valid: true, username: parsed.data, error: null };
}
