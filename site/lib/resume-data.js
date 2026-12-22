// Structured résumé data for Magesh XP (the on-screen CV and the About Me window).
// Sourced strictly from Mageshwaran T's verified local archive (Dec 2026 Kalvium resumes + GitHub metadata).
// Email, GitHub, and LinkedIn are read from ctx.site settings so /admin stays the single source of truth.

export const resume = {
  name: 'Mageshwaran T',
  nickname: 'Magesh',
  tagline: 'Software Engineer | Full-Stack | AI & GenAI | Forward Deployed',
  location: 'SRM University AP · Ranipet, Tamil Nadu',

  summary:
    'B.Tech Computer Science and Engineering undergraduate specializing in AI & Future Technologies at SRM University AP ' +
    '(2024–2028, CGPA 9.55/10). Builds full-stack web platforms, retrieval-augmented AI tutors, incident-response services, ' +
    'and optimization engines with Python, FastAPI, TypeScript, React, Next.js, and PostgreSQL.',

  // Headline verified numbers displayed under the profile summary.
  stats: [
    { n: '9.55', l: 'CGPA out of 10 (SRM AP)' },
    { n: '190+', l: 'LeetCode problems solved' },
    { n: '41', l: 'public GitHub repositories' },
    { n: '2028', l: 'B.Tech CSE graduation year' },
  ],

  experience: [
    {
      title: 'GenAI Powered Data Analytics Virtual Job Simulation',
      org: 'Tata via Forage',
      location: 'Remote',
      dates: 'May 2026',
      bullets: [
        'Analyzed customer risk profiles and explored how AI models could assist missed-payment prediction.',
        'Drafted a simulated business report translating risk segmentation into collections decision guidance.',
      ],
    },
  ],

  // No fabricated ventures — kept empty so buildPages omits the section cleanly.
  ventures: [],

  projects: [
    {
      title: 'RouteIQ — Asynchronous Fleet Routing Workspace',
      org: 'Next.js 15, React 19, FastAPI, Google OR-Tools, PostGIS, Celery, Redis',
      dates: '2026',
      bullets: [
        'Offloaded OR-Tools CVRPTW solves to Celery/Redis workers with PostGIS persistence and Haversine fallback when OSRM is unreachable.',
        'Built 3 zoom-aware stop marker levels, timeline scrubbing, and constraint warnings for 10–200 stop scenarios.',
      ],
    },
    {
      title: 'DSA AI Coach — Guided Coding & RAG Tutor',
      org: 'React, TypeScript, Monaco Editor, FastAPI, PostgreSQL, Redis, NVIDIA NIM',
      dates: '2026',
      bullets: [
        'Created a workspace with 25 seeded problems, isolated AST-validated Python test execution, and career-track roadmaps.',
        'Combined BM25 + semantic hint retrieval and ran a 14-case mock evaluation suite (all 14 passed).',
      ],
    },
    {
      title: 'Antarctic Iceberg Forecasting and Navigation (SIH 2026)',
      org: 'PyTorch, GRU, Python',
      dates: '2026',
      bullets: [
        'Trained a PyTorch GRU on 243,433 observations from 75 iceberg tracks for 24- and 48-hour drift forecasts.',
        'Reduced 24-hour MAE by 21% vs constant-velocity baseline (2.86 km -> 2.25 km) and connected forecasts to a collision-risk grid.',
      ],
    },
    {
      title: 'Healthcare-RAG (Lyra) · ContextMatch · FunnelScope · PolicyPilot',
      org: 'Next.js, FastAPI, FAISS, Qdrant, LightGBM, pandas, SciPy, Streamlit',
      dates: '2026',
      bullets: [
        'Healthcare-RAG: Clinical Q&A using NVIDIA NIM (Llama 3 8B), LlamaGuard 3 8B safety gates, all-MiniLM-L6-v2, and FAISS.',
        'ContextMatch: Hybrid recommendations pairing 384-d semantic vectors with Qdrant and LightGBM reranking.',
        'FunnelScope: Analyzed 3,000 simulated ecommerce journeys with SciPy chi-square testing (p < 0.05).',
        'PolicyPilot: Source-grounded policy Q&A prototype with verbatim citations and explicit out-of-scope fallbacks.',
      ],
    },
  ],

  earlier: [],

  education: [
    {
      title: 'B.Tech — Computer Science and Engineering (AI & Future Technologies)',
      org: 'SRM University AP',
      location: 'Andhra Pradesh, India',
      dates: '2024 – 2028',
      note: 'CGPA: 9.55 / 10',
    },
    {
      title: 'Higher Secondary (Class XII) & Secondary (Class X)',
      org: 'Schooling',
      dates: '2022 – 2024',
      note: 'Class XII: 74.20% (2024) · Class X: 91.20% (2022)',
    },
  ],

  skills: [
    { label: 'Languages', items: ['Python', 'TypeScript', 'JavaScript', 'Java', 'SQL'] },
    { label: 'Frontend', items: ['React', 'Next.js', 'HTML5', 'CSS3', 'Tailwind CSS', 'Framer Motion', 'React-Leaflet', 'Zustand'] },
    { label: 'Backend & APIs', items: ['FastAPI', 'REST APIs', 'Celery', 'SQLAlchemy', 'WebSockets', 'JWT', 'bounded tool calling'] },
    { label: 'Databases & Search', items: ['PostgreSQL', 'PostGIS', 'Redis', 'MongoDB', 'SQLite', 'ChromaDB', 'FAISS', 'Qdrant'] },
    { label: 'AI / ML & Tools', items: ['PyTorch', 'GRU', 'scikit-learn', 'RAG', 'BM25', 'embeddings', 'OR-Tools', 'Docker', 'Git', 'GitHub Actions', 'pytest', 'Playwright', 'pandas', 'NumPy', 'SciPy'] },
  ],

  certifications: [
    'NVIDIA — Building LLM Applications with Prompt Engineering (2025)',
    'Google AI Essentials — Coursera (2026)',
    'freeCodeCamp — Python Developer Certification (2026)',
    'AWS — Cloud Practitioner Essentials (course completion, 2026)',
    'Cisco Networking Academy — Introduction to Cybersecurity (2026)',
  ],

  achievements: [
    'Elected General Secretary — Kalvium × SRM-AP Student Council (2026)',
    'Winner — IEEE 36-Hour Hackathon',
    'Competitive Programming — 190+ LeetCode problems solved',
    'Open Source & Engineering — 41 public GitHub repositories',
  ],

  // Legacy fields retained for compatibility with any caller
  tools: ['FastAPI', 'Next.js', 'React', 'PostgreSQL', 'PostGIS', 'Redis', 'Docker', 'PyTorch', 'Google OR-Tools'],
  languages: ['English', 'Tamil'],
  interests: [],

  highlights: [
    { key: 'council', title: 'General Secretary, Student Council', text: 'Elected General Secretary for the Kalvium × SRM-AP Student Council (2026).' },
    { key: 'hackathon', title: 'IEEE 36-Hour Hackathon Winner', text: 'Won first place in the IEEE 36-Hour Hackathon building end-to-end engineering solutions.' },
    { key: 'leetcode', title: '190+ LeetCode & 9.55 CGPA', text: 'Consistent algorithmic problem solving alongside a 9.55 / 10 CGPA in B.Tech CSE (AI & Future Tech).' },
    { key: 'repos', title: '41 Public GitHub Repositories', text: 'Full-stack apps, RAG pipelines, routing engines, and ML prototypes documented openly.' },
  ],

  chips: ['Python', 'TypeScript', 'React', 'Next.js', 'FastAPI', 'PostgreSQL', 'PostGIS', 'Redis', 'Celery', 'PyTorch', 'RAG', 'FAISS', 'Qdrant', 'LightGBM', 'OR-Tools', 'Docker'],
};

export default resume;
