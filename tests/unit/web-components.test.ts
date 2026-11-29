import { describe, expect, it } from 'vitest';
import { parseGitHubUsernameInput } from '../../apps/web/src/utils/githubInput.js';

describe('Frontend GitHub Username & URL Input Parser', () => {
  it('parses usernames, @handles, and GitHub URLs accurately', () => {
    expect(parseGitHubUsernameInput('octocat')).toEqual({
      valid: true,
      username: 'octocat',
      error: null,
    });
    expect(parseGitHubUsernameInput('@gaearon')).toEqual({
      valid: true,
      username: 'gaearon',
      error: null,
    });
    expect(parseGitHubUsernameInput('https://github.com/sindresorhus/got')).toEqual({
      valid: true,
      username: 'sindresorhus',
      error: null,
    });
    expect(parseGitHubUsernameInput('https://github.com/').valid).toBe(false);
    expect(parseGitHubUsernameInput('-bad--name').valid).toBe(false);
  });
});
