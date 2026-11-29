# Security Policy

## Reporting a Vulnerability

Please **do not** open a public GitHub issue for security vulnerabilities. Report vulnerabilities privately to the repository maintainers via GitHub Security Advisories on the repository.

## Security Design Principles in GitCity

- `GITHUB_TOKEN` and `DATABASE_URL` must remain server-side only (never `VITE_*`).
- SVG generation escapes all user-controlled strings and forbids `<script>` and external asset URLs.
- Community themes are declarative JSON validated by Zod without JavaScript execution.
- GitHub requests are restricted to official GitHub API endpoints to prevent SSRF.
