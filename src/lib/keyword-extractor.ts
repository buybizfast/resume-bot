// --------------------------------------------------------------------------
// keyword-extractor.ts
// Extracts required, preferred, and general skills from a job description
// using a curated skill dictionary, variant normalisation, section-aware
// classification, and frequency analysis.
// --------------------------------------------------------------------------

export interface ExtractedKeywords {
  required: string[];
  preferred: string[];
  allSkills: string[];
}

// ── Skill dictionary (canonical lowercase forms) ──────────────────────────

const SKILL_DICTIONARY: Record<string, string[]> = {
  // Programming languages
  'programming languages': [
    'javascript', 'typescript', 'python', 'java', 'c++', 'c#', 'c',
    'ruby', 'go', 'golang', 'rust', 'php', 'swift', 'kotlin', 'scala',
    'r', 'matlab', 'perl', 'sql', 'html', 'css', 'sass', 'less',
    'objective-c', 'dart', 'elixir', 'haskell', 'clojure', 'lua',
    'shell', 'bash', 'powershell', 'groovy', 'coffeescript', 'f#',
    'visual basic', 'assembly', 'cobol', 'fortran', 'lisp', 'prolog',
    'solidity', 'zig', 'nim', 'julia',
  ],

  // Frameworks & libraries
  'frameworks': [
    'react', 'angular', 'vue', 'next.js', 'nuxt', 'svelte', 'sveltekit',
    'django', 'flask', 'spring', 'spring boot', 'express', 'node.js',
    '.net', 'asp.net', 'rails', 'ruby on rails', 'laravel', 'fastapi',
    'nestjs', 'remix', 'gatsby', 'ember', 'backbone', 'jquery',
    'bootstrap', 'tailwind', 'tailwind css', 'material ui', 'chakra ui',
    'ant design', 'redux', 'mobx', 'zustand', 'rxjs', 'three.js',
    'd3.js', 'socket.io', 'graphql', 'apollo', 'prisma', 'sequelize',
    'hibernate', 'entity framework', 'flask', 'gin', 'fiber', 'actix',
    'rocket', 'phoenix', 'storybook', 'cypress', 'playwright', 'jest',
    'mocha', 'pytest', 'junit', 'selenium', 'puppeteer', 'webpack',
    'vite', 'rollup', 'esbuild', 'turbopack', 'parcel',
  ],

  // Cloud & DevOps
  'cloud and devops': [
    'aws', 'amazon web services', 'azure', 'microsoft azure', 'gcp',
    'google cloud', 'google cloud platform', 'docker', 'kubernetes',
    'terraform', 'ci/cd', 'jenkins', 'github actions', 'circleci',
    'ansible', 'puppet', 'chef', 'vagrant', 'packer', 'cloudformation',
    'pulumi', 'helm', 'istio', 'prometheus', 'grafana', 'datadog',
    'new relic', 'splunk', 'elk stack', 'logstash', 'kibana',
    'nginx', 'apache', 'caddy', 'traefik', 'load balancing',
    'auto scaling', 'serverless', 'lambda', 'cloud functions',
    'fargate', 'ecs', 'eks', 'aks', 'gke', 'openshift', 'rancher',
    'argocd', 'spinnaker', 'gitlab ci', 'teamcity', 'bamboo',
    'travis ci', 'bitbucket pipelines', 'vercel', 'netlify', 'heroku',
    'digitalocean', 'linode', 'cloudflare',
  ],

  // Databases & data
  'data': [
    'sql', 'nosql', 'mongodb', 'postgresql', 'postgres', 'mysql',
    'redis', 'elasticsearch', 'dynamodb', 'cassandra', 'couchdb',
    'firebase', 'firestore', 'supabase', 'sqlite', 'oracle',
    'sql server', 'mariadb', 'neo4j', 'influxdb', 'timescaledb',
    'cockroachdb', 'planetscale', 'tableau', 'power bi', 'looker',
    'metabase', 'spark', 'apache spark', 'hadoop', 'snowflake',
    'bigquery', 'redshift', 'databricks', 'airflow', 'apache airflow',
    'kafka', 'apache kafka', 'rabbitmq', 'celery', 'etl', 'data pipeline',
    'data warehouse', 'data lake', 'data modeling', 'dbt',
    'pandas', 'numpy', 'scipy', 'matplotlib', 'seaborn',
  ],

  // Methodologies
  'methodologies': [
    'agile', 'scrum', 'kanban', 'waterfall', 'six sigma', 'lean',
    'devops', 'devsecops', 'tdd', 'test-driven development',
    'bdd', 'behavior-driven development', 'ci/cd',
    'continuous integration', 'continuous delivery',
    'continuous deployment', 'pair programming', 'code review',
    'design patterns', 'solid principles', 'clean code',
    'domain-driven design', 'ddd', 'event-driven architecture',
    'microservices', 'monorepo', 'trunk-based development',
    'gitflow', 'feature flags', 'a/b testing', 'sprint planning',
    'retrospective', 'daily standup', 'story points',
    'okr', 'kpi', 'sla', 'sli', 'slo',
  ],

  // Marketing & business
  'marketing': [
    'seo', 'sem', 'google analytics', 'ga4', 'google ads',
    'google tag manager', 'gtm', 'hubspot', 'mailchimp',
    'salesforce', 'crm', 'content marketing', 'social media',
    'social media marketing', 'ppc', 'pay-per-click',
    'email marketing', 'marketing automation', 'conversion rate optimization',
    'cro', 'copywriting', 'content strategy', 'brand strategy',
    'digital marketing', 'growth hacking', 'product marketing',
    'market research', 'competitive analysis', 'customer acquisition',
    'retention', 'funnel optimization', 'lead generation',
    'demand generation', 'account-based marketing', 'abm',
    'influencer marketing', 'affiliate marketing', 'facebook ads',
    'instagram ads', 'linkedin ads', 'tiktok ads', 'programmatic advertising',
    'google search console', 'ahrefs', 'semrush', 'moz',
    'hootsuite', 'buffer', 'sprout social', 'marketo', 'pardot',
    'klaviyo', 'segment', 'mixpanel', 'amplitude', 'heap',
    'hotjar', 'fullstory', 'optimizely',
  ],

  // Design
  'design': [
    'figma', 'sketch', 'adobe creative suite', 'photoshop',
    'illustrator', 'xd', 'adobe xd', 'invision', 'ui/ux',
    'ui design', 'ux design', 'ux research', 'wireframing',
    'prototyping', 'user testing', 'usability testing',
    'responsive design', 'mobile-first design', 'design systems',
    'interaction design', 'visual design', 'graphic design',
    'motion design', 'animation', 'after effects',
    'premiere pro', 'final cut pro', 'blender', 'cinema 4d',
    'zeplin', 'abstract', 'principle', 'framer', 'canva',
    'indesign', 'lightroom', 'procreate',
    'information architecture', 'user personas', 'user journeys',
    'design thinking', 'accessibility', 'wcag', 'color theory',
    'typography',
  ],

  // Certifications
  'certifications': [
    'pmp', 'aws certified', 'aws solutions architect',
    'aws developer', 'aws sysops', 'cpa', 'cissp', 'cism',
    'comptia', 'comptia a+', 'comptia network+', 'comptia security+',
    'google certified', 'google cloud certified',
    'meta certified', 'hubspot certified', 'azure certified',
    'az-900', 'az-104', 'az-204', 'az-305',
    'certified scrum master', 'csm', 'safe', 'itil',
    'ccna', 'ccnp', 'ceh', 'oscp',
    'cka', 'ckad', 'cks',
    'hashicorp certified', 'terraform associate',
    'professional scrum master', 'psm',
    'six sigma green belt', 'six sigma black belt',
    'prince2', 'togaf', 'cobit',
  ],

  // Work outside tech and marketing
  'healthcare': [
    'patient care', 'medication administration', 'vital signs', 'triage', 'phlebotomy', 'wound care',
    'epic', 'cerner', 'ehr', 'emr', 'hipaa', 'bls', 'acls', 'pals', 'cpr', 'first aid', 'rn license',
    'lpn', 'cna', 'iv therapy', 'infection control', 'care plans', 'case management', 'medical billing',
    'medical coding', 'icd-10', 'charting', 'telemetry',
  ],
  'finance and office': [
    'quickbooks', 'excel', 'microsoft excel', 'microsoft office', 'google sheets', 'powerpoint', 'outlook',
    'accounts payable', 'accounts receivable', 'bookkeeping', 'payroll', 'general ledger', 'gaap',
    'financial reporting', 'financial analysis', 'financial modeling', 'budgeting', 'forecasting',
    'bank reconciliation', 'reconciliation', 'invoicing', 'auditing', 'tax preparation', 'month-end close',
    'data entry', 'calendar management', 'travel arrangements', 'expense reports', 'event planning',
    'scheduling', 'filing', 'sap', 'netsuite', 'workday',
  ],
  'sales and service': [
    'customer service', 'cash handling', 'point of sale', 'pos systems', 'merchandising',
    'inventory management', 'loss prevention', 'upselling', 'cold calling', 'account management',
    'prospecting', 'negotiation', 'contract negotiation', 'b2b sales', 'territory management', 'zendesk',
    'conflict resolution', 'food safety', 'servsafe', 'food preparation', 'reservations',
  ],
  'trades and logistics': [
    'forklift', 'forklift certified', 'warehouse operations', 'shipping and receiving', 'order picking',
    'supply chain', 'logistics', 'procurement', 'osha', 'osha 10', 'osha 30', 'cdl', 'blueprint reading',
    'welding', 'hvac', 'plumbing', 'electrical wiring', 'preventive maintenance', 'cnc', 'autocad',
    'solidworks', 'quality control', 'quality assurance', 'route planning', 'dot regulations',
  ],
  'education and people': [
    'lesson planning', 'classroom management', 'curriculum development', 'iep', 'special education',
    'tutoring', 'student assessment', 'recruiting', 'talent acquisition', 'onboarding',
    'employee relations', 'benefits administration', 'performance management', 'training and development',
    'grant writing', 'fundraising', 'volunteer management', 'public speaking', 'bilingual',
  ],

  // General tech / emerging
  'general tech': [
    'machine learning', 'artificial intelligence', 'deep learning',
    'nlp', 'natural language processing', 'computer vision',
    'blockchain', 'web3', 'smart contracts', 'defi',
    'api', 'rest', 'rest api', 'restful', 'graphql', 'grpc',
    'microservices', 'monolith', 'soa', 'event sourcing', 'cqrs',
    'message queue', 'pub/sub', 'websocket', 'oauth', 'jwt',
    'saml', 'sso', 'single sign-on', 'rbac',
    'neural networks', 'pytorch', 'tensorflow', 'keras',
    'scikit-learn', 'hugging face', 'transformers', 'llm',
    'large language models', 'gpt', 'bert', 'diffusion models',
    'reinforcement learning', 'generative ai', 'prompt engineering',
    'rag', 'retrieval augmented generation', 'vector database',
    'pinecone', 'weaviate', 'chromadb', 'langchain',
    'data science', 'data engineering', 'data analysis',
    'business intelligence', 'statistical analysis',
    'cybersecurity', 'penetration testing', 'vulnerability assessment',
    'encryption', 'firewalls', 'ids/ips', 'siem',
    'iot', 'internet of things', 'edge computing',
    'ar', 'vr', 'augmented reality', 'virtual reality',
    'quantum computing', 'distributed systems',
    'system design', 'high availability', 'scalability',
    'performance optimization', 'caching', 'cdn',
    'mobile development', 'ios', 'android', 'react native',
    'flutter', 'xamarin', 'ionic', 'pwa',
    'progressive web app', 'web performance',
    'technical writing', 'documentation',
    'project management', 'product management',
    'stakeholder management', 'cross-functional',
    'leadership', 'mentoring', 'team management',
  ],
};

// Build a flat set of all canonical skills for fast lookup
const ALL_SKILLS_SET: Set<string> = new Set();
for (const category of Object.values(SKILL_DICTIONARY)) {
  for (const skill of category) {
    ALL_SKILLS_SET.add(skill.toLowerCase());
  }
}

// ── Variant / abbreviation mappings ───────────────────────────────────────

const VARIANT_MAP: Record<string, string> = {
  'js': 'javascript',
  'ts': 'typescript',
  'py': 'python',
  'k8s': 'kubernetes',
  'react.js': 'react',
  'reactjs': 'react',
  'nodejs': 'node.js',
  'vue.js': 'vue',
  'vuejs': 'vue',
  'angular.js': 'angular',
  'angularjs': 'angular',
  'ai': 'artificial intelligence',
  'nlp': 'natural language processing',
  'postgres': 'postgresql',
  'mongo': 'mongodb',
  'gh actions': 'github actions',
  'gha': 'github actions',
  'ec2': 'aws',
  's3': 'aws',
  'rds': 'aws',
  'tailwindcss': 'tailwind css',
  'tailwind': 'tailwind css',
  'nextjs': 'next.js',
  'nuxtjs': 'nuxt',
  'nuxt.js': 'nuxt',
  'dotnet': '.net',
  'dot net': '.net',
  'asp.net core': 'asp.net',
  'ror': 'ruby on rails',
  'ui': 'ui design',
  'ux': 'ux design',
  'ui/ux design': 'ui/ux',
  'ux/ui': 'ui/ux',
  'gql': 'graphql',
  'aws cloud': 'aws',
  'amazon aws': 'aws',
  'google cloud': 'gcp',
  'microsoft azure': 'azure',
  'ms azure': 'azure',
  'amazon web services': 'aws',
  'google cloud platform': 'gcp',
  'golang': 'go',
  'rest': 'rest api',
  'restful': 'rest api',
  'rest apis': 'rest api',
  'restful apis': 'rest api',
  'apache kafka': 'kafka',
  'apache spark': 'spark',
  'apache airflow': 'airflow',
  'microsoft excel': 'excel',
  'continuous integration': 'ci/cd',
  'continuous delivery': 'ci/cd',
  'continuous deployment': 'ci/cd',
  'test-driven development': 'tdd',
  'forklift certified': 'forklift',
  'forklift operation': 'forklift',
  'large language models': 'llm',
  'llms': 'llm',
  'apis': 'api',
  'kpis': 'kpi',
  'okrs': 'okr',
  'pay-per-click': 'ppc',
  'account-based marketing': 'abm',
  'pos system': 'point of sale',
  'pos systems': 'point of sale',
};

// Names that are also everyday words ("go", "safe", "next", "chef"). In a job post they
// only count when capitalized mid-sentence and the post already names other tech skills.
const AMBIGUOUS = new Set([
  'go', 'c', 'r', 'rust', 'swift', 'dart', 'less', 'shell', 'assembly', 'julia', 'ruby', 'zig', 'nim', 'groovy',
  'express', 'spring', 'gin', 'fiber', 'rocket', 'phoenix', 'ember', 'backbone', 'apollo', 'remix', 'flask',
  'rollup', 'parcel', 'jest', 'mocha', 'puppet', 'chef', 'packer', 'helm', 'caddy', 'rancher', 'spinnaker',
  'bamboo', 'oracle', 'spark', 'celery', 'lean', 'waterfall', 'buffer', 'segment', 'amplitude', 'heap', 'moz',
  'sketch', 'abstract', 'principle', 'framer', 'blender', 'illustrator', 'safe', 'rest', 'transformers', 'bert',
  'rag', 'ar', 'vr', 'ionic', 'flutter', 'gatsby', 'looker', 'epic', 'outlook', 'filing', 'retention', 'api',
  'animation', 'caching', 'meta certified', 'perl', 'lambda', 'prolog', 'lisp', 'scala', 'vagrant', 'monolith',
]);
// Ambiguous in spelling but fine to match in any case.
for (const term of ['ruby', 'illustrator', 'oracle', 'api', 'caching', 'retention', 'animation', 'filing', 'looker']) {
  AMBIGUOUS.delete(term);
}

// ── Section markers ───────────────────────────────────────────────────────

const REQUIRED_MARKERS = [
  'required',
  'requirements',
  'required skills',
  'required qualifications',
  'must have',
  'must-have',
  'minimum qualifications',
  'basic qualifications',
  'qualifications',
  'what you need',
  'what we require',
  'key requirements',
  'essential',
  'essential skills',
  'mandatory',
];

const PREFERRED_MARKERS = [
  'preferred',
  'preferred qualifications',
  'preferred skills',
  'nice to have',
  'nice-to-have',
  'bonus',
  'bonus points',
  'desired',
  'desired qualifications',
  'desired skills',
  'additional qualifications',
  'a plus',
  'would be a plus',
  'advantageous',
  'good to have',
  'extras',
  'ideal candidate',
  'not required but',
];

// ── Matching ─────────────────────────────────────────────────────────

function normalise(text: string): string {
  return text.toLowerCase().replace(/\s+/g, ' ').trim();
}

function canonical(term: string): string {
  const lower = term.toLowerCase().trim();
  return VARIANT_MAP[lower] ?? lower;
}

const escapeRegex = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Whole-term match that allows "Python." and "(SQL)" but not "java" in "javascript" or "c" in "c++". */
function termRegex(term: string, flags: string): RegExp {
  return new RegExp(`(?<![\\w+#.])${escapeRegex(term)}(?![\\w+#]|\\.\\w)`, flags);
}

/** "Go" or "GO", but not "go". */
function capitalizedForms(term: string): string[] {
  return [...new Set([term.charAt(0).toUpperCase() + term.slice(1), term.toUpperCase()])];
}

const PLAIN_TERMS = [...new Set([...ALL_SKILLS_SET, ...Object.keys(VARIANT_MAP)])]
  .filter((t) => !AMBIGUOUS.has(t))
  .sort((a, b) => b.length - a.length)
  .map((term) => ({ term, regex: termRegex(term, 'gi') }));

/** Skills named in a text. Longer names win, so "SQL Server" is not also counted as "SQL". */
export function findSkills(text: string): string[] {
  const found = new Set<string>();
  let rest = text.replace(/[ \t]+/g, ' ');

  for (const { term, regex } of PLAIN_TERMS) {
    regex.lastIndex = 0;
    if (!regex.test(rest)) continue;
    found.add(canonical(term));
    rest = rest.replace(regex, (m) => ' '.repeat(m.length - 1) + '\u0001');
  }

  if (found.size >= 2) {
    for (const term of AMBIGUOUS) {
      for (const form of capitalizedForms(term)) {
        // Preceded by a comma, slash, "or" and so on, never the first word of a sentence.
        const inList = new RegExp(
          `(?:[,/(|:;]\\s*|\\u0001\\s*|\\b(?:and|or|in|with|using|of|like)\\s+)${escapeRegex(form)}(?![\\w+#]|\\.\\w|\\s+[A-Z])`
        );
        if (inList.test(rest)) found.add(canonical(term));
      }
    }
  }
  return [...found].sort();
}

const ALIASES = new Map<string, string[]>();
for (const term of [...ALL_SKILLS_SET, ...Object.keys(VARIANT_MAP)]) {
  const key = canonical(term);
  ALIASES.set(key, [...new Set([...(ALIASES.get(key) ?? [key]), term])]);
}

/** Does this text mention the skill under any of its names ("Postgres" for "postgresql")? */
export function mentionsSkill(text: string, skill: string): boolean {
  return (ALIASES.get(canonical(skill)) ?? [skill]).some((name) =>
    AMBIGUOUS.has(name)
      ? capitalizedForms(name).some((form) => termRegex(form, '').test(text))
      : termRegex(name, 'i').test(text)
  );
}

// ── Required or nice to have ─────────────────────────────────────────

const OPTIONAL_LINE = /\b(?:is|are|would be|as) an? (?:strong |big |huge )?(?:plus|bonus)\b|\ba plus\b|\bnice[- ]to[- ]have\b|\bpreferred\b|\bbonus points?\b|\bhelpful but not required\b|\bnot required\b/i;

/** Short lines that name a section. A sentence ending in "a plus" is not a heading. */
function headingKind(line: string): 'required' | 'preferred' | 'other' | null {
  const heading = normalise(line).replace(/^[#*\s]+|[:*\s-]+$/g, '');
  if (!heading || heading.split(' ').length > 5 || /[.!?,;]$/.test(line.trim())) return null;
  if (PREFERRED_MARKERS.some((m) => heading === m || heading.startsWith(m))) return 'preferred';
  if (REQUIRED_MARKERS.some((m) => heading === m || heading.endsWith(m))) return 'required';
  return /:\s*$/.test(line) ? 'other' : null;
}

// ── Main export ───────────────────────────────────────────────────────────

/**
 * Skills in a job description. A skill is "preferred" only when every mention of it is
 * under a preferred heading or on a line that says it is optional. Everything else is
 * treated as required.
 */
export function extractKeywords(jobDescription: string): ExtractedKeywords {
  if (!jobDescription?.trim()) return { required: [], preferred: [], allSkills: [] };
  const lines = jobDescription.replace(/<[^>]*>/g, ' ').split('\n');

  let optionalSection = false;
  let required = '';
  let preferred = '';
  for (const line of lines) {
    const kind = headingKind(line);
    if (kind) optionalSection = kind === 'preferred';
    // Judge each sentence, so one "is a plus" does not cover its whole paragraph.
    for (const sentence of line.split(/(?<=[.!?;])\s+/)) {
      if (optionalSection || OPTIONAL_LINE.test(sentence)) preferred += `${sentence}\n`;
      else required += `${sentence}\n`;
    }
  }

  // Look at the whole post so the "other tech skills" rule sees everything.
  const allSkills = findSkills(lines.join('\n'));
  const requiredSkills = allSkills.filter((s) => mentionsSkill(required, s) || !mentionsSkill(preferred, s));
  return {
    required: requiredSkills,
    preferred: allSkills.filter((s) => !requiredSkills.includes(s)),
    allSkills,
  };
}
