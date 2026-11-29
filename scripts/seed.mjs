import 'dotenv/config';

const API_URL = (process.env.FLAGSMITH_API_URL || 'http://localhost:8000/api/v1').replace(/\/$/, '');
const API_KEY = process.env.FLAGSMITH_API_KEY;

if (!API_KEY) {
  console.error('Error: Set FLAGSMITH_API_KEY in .env first.');
  process.exit(1);
}

const headers = {
  Authorization: `Api-Key ${API_KEY}`,
  'Content-Type': 'application/json',
};

const unwrap = (d) => (Array.isArray(d) ? d : d.results || []);

async function req(path, opts = {}) {
  const res = await fetch(`${API_URL}${path}`, { ...opts, headers });
  if (!res.ok) throw new Error(`${res.status} on ${path}: ${await res.text()}`);
  return res.json();
}

const SAMPLE_FLAGS = [
  { name: 'new_checkout_flow', dev: true, staging: true, prod: false, val: 'v2' },
  { name: 'ai_search_ranking', dev: true, staging: false, prod: false, val: null },
  { name: 'strict_rate_limiter', dev: false, staging: true, prod: true, val: '100rpm' },
  { name: 'dark_mode_ui', dev: true, staging: true, prod: true, val: null },
  { name: 'maintenance_banner', dev: false, staging: false, prod: false, val: null },
  { name: 'canary_payment_gateway', dev: true, staging: true, prod: false, val: 'stripe' },
];

async function main() {
  const projects = unwrap(await req('/projects/'));
  const project = projects[0];
  console.log(`Seeding project: ${project.name} (ID ${project.id})`);

  let envs = unwrap(await req(`/environments/?project=${project.id}`));
  if (!envs.some((e) => e.name.toLowerCase() === 'staging')) {
    console.log('Creating Staging environment...');
    await req('/environments/', {
      method: 'POST',
      body: JSON.stringify({ name: 'Staging', project: project.id }),
    });
    envs = unwrap(await req(`/environments/?project=${project.id}`));
  }

  const existingFeatures = unwrap(await req(`/projects/${project.id}/features/?page_size=100`));
  const existingNames = new Set(existingFeatures.map((f) => f.name));

  for (const flag of SAMPLE_FLAGS) {
    if (!existingNames.has(flag.name)) {
      console.log(`Creating flag: ${flag.name}`);
      await req(`/projects/${project.id}/features/`, {
        method: 'POST',
        body: JSON.stringify({
          name: flag.name,
          initial_value: flag.val,
          default_enabled: false,
        }),
      });
    }
  }

  const allFeatures = unwrap(await req(`/projects/${project.id}/features/?page_size=100`));

  for (const env of envs) {
    const key = env.name.toLowerCase().includes('dev')
      ? 'dev'
      : env.name.toLowerCase().includes('stag')
      ? 'staging'
      : 'prod';

    const states = unwrap(await req(`/environments/${env.api_key}/featurestates/?page_size=200`))
      .filter((s) => s.feature_segment === null && s.identity === null);

    for (const flag of SAMPLE_FLAGS) {
      const feat = allFeatures.find((f) => f.name === flag.name);
      const state = states.find((s) => s.feature === feat?.id);
      if (!state) continue;

      await req(`/environments/${env.api_key}/featurestates/${state.id}/`, {
        method: 'PATCH',
        body: JSON.stringify({
          enabled: flag[key],
          feature_state_value: flag.val,
        }),
      });
    }
  }

  console.log('✓ Seed complete! Run `npm start` to launch FlagDiff.');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});