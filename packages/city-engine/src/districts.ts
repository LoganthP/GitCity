import type { DistrictId, RepositoryRecord } from '@gitcity/shared-types';

export interface DistrictDefinition {
  id: DistrictId;
  name: string;
  description: string;
  accentColor: string;
  sectorOrder: number;
}

export const DISTRICT_CATALOG: Record<DistrictId, DistrictDefinition> = {
  typescript: {
    id: 'typescript',
    name: 'TypeScript Quarter',
    description: 'Strongly typed web systems, SDKs, and full-stack applications.',
    accentColor: '#3178C6',
    sectorOrder: 0,
  },
  javascript: {
    id: 'javascript',
    name: 'JavaScript Commons',
    description: 'Interactive frontend experiences, Node.js tools, and packages.',
    accentColor: '#EAB308',
    sectorOrder: 1,
  },
  python: {
    id: 'python',
    name: 'Python Research Campus',
    description: 'Data science, machine learning, automation, and backend services.',
    accentColor: '#3776AB',
    sectorOrder: 2,
  },
  rust: {
    id: 'rust',
    name: 'Rust Engineering District',
    description: 'Memory-safe systems software, compilers, and high-throughput engines.',
    accentColor: '#DE5833',
    sectorOrder: 3,
  },
  go: {
    id: 'go',
    name: 'Go Infrastructure Hub',
    description: 'Cloud-native services, CLIs, and concurrent network tooling.',
    accentColor: '#00ADD8',
    sectorOrder: 4,
  },
  java: {
    id: 'java',
    name: 'JVM Industrial District',
    description: 'Enterprise services and cross-platform Java, Kotlin, and Scala systems.',
    accentColor: '#E06D3B',
    sectorOrder: 5,
  },
  cpp: {
    id: 'cpp',
    name: 'C & C++ Foundry',
    description: 'Low-level performance kernels, embedded systems, and graphics engines.',
    accentColor: '#6285D8',
    sectorOrder: 6,
  },
  web: {
    id: 'web',
    name: 'Web & Design Boulevard',
    description: 'Markup, stylesheets, component libraries, and web frameworks.',
    accentColor: '#E86A92',
    sectorOrder: 7,
  },
  devops: {
    id: 'devops',
    name: 'Cloud & DevOps Yard',
    description: 'Infrastructure-as-code, containers, shell tooling, and CI/CD pipelines.',
    accentColor: '#168F80',
    sectorOrder: 8,
  },
  docs: {
    id: 'docs',
    name: 'Documentation & Archive',
    description: 'Specifications, guides, knowledge bases, and written references.',
    accentColor: '#8B7EC8',
    sectorOrder: 9,
  },
  uncategorized: {
    id: 'uncategorized',
    name: 'Civic Commons',
    description: 'Multi-language or unlabelled public repositories.',
    accentColor: '#7A8F8B',
    sectorOrder: 10,
  },
};

const DEVOPS_TOPICS = new Set([
  'docker',
  'kubernetes',
  'terraform',
  'devops',
  'ci-cd',
  'github-actions',
  'cloud',
  'helm',
  'infrastructure',
]);

const DOCS_TOPICS = new Set(['documentation', 'docs', 'awesome-list', 'tutorial', 'book']);

/**
 * Assigns a repository to a district using ONLY explicit primaryLanguage and topics metadata.
 * Never infers technologies from repository names alone.
 */
export function assignDistrict(repo: RepositoryRecord): DistrictId {
  const lang = repo.primaryLanguage?.trim().toLowerCase() ?? '';
  const topics = repo.topics.map((t) => t.trim().toLowerCase());

  if (lang === 'typescript') return 'typescript';
  if (lang === 'javascript') return 'javascript';
  if (lang === 'python' || lang === 'jupyter notebook') return 'python';
  if (lang === 'rust') return 'rust';
  if (lang === 'go') return 'go';
  if (lang === 'java' || lang === 'kotlin' || lang === 'scala') return 'java';
  if (lang === 'c' || lang === 'c++' || lang === 'cuda') return 'cpp';
  if (
    lang === 'html' ||
    lang === 'css' ||
    lang === 'scss' ||
    lang === 'vue' ||
    lang === 'svelte' ||
    lang === 'astro' ||
    lang === 'php' ||
    lang === 'ruby'
  ) {
    return 'web';
  }
  if (
    lang === 'shell' ||
    lang === 'dockerfile' ||
    lang === 'hcl' ||
    lang === 'nix' ||
    lang === 'powershell' ||
    lang === 'bicep' ||
    lang === 'makefile' ||
    topics.some((t) => DEVOPS_TOPICS.has(t))
  ) {
    return 'devops';
  }
  if (
    lang === 'markdown' ||
    lang === 'tex' ||
    lang === 'mdx' ||
    topics.some((t) => DOCS_TOPICS.has(t))
  ) {
    return 'docs';
  }

  return 'uncategorized';
}
