export interface Project {
  id: number;
  name: string;
}

export interface Environment {
  id: number;
  name: string;
  api_key: string;
  project: number;
}

export interface Feature {
  id: number;
  name: string;
  description: string | null;
  type: string;
}

export interface FeatureState {
  id: number;
  feature: number;
  enabled: boolean;
  feature_state_value: string | number | boolean | null;
  feature_segment: number | null;
  identity: number | null;
}

export interface FlagRow {
  feature: Feature;
  states: Record<string, FeatureState | undefined>; // keyed by env.api_key
  hasDrift: boolean;
}

export interface DashboardData {
  project: Project;
  environments: Environment[];
  rows: FlagRow[];
}

const API_URL = (process.env.FLAGSMITH_API_URL || 'http://localhost:8000/api/v1').replace(/\/$/, '');
const API_KEY = process.env.FLAGSMITH_API_KEY || '';

function unwrapList<T>(data: T[] | { results?: T[] }): T[] {
  return Array.isArray(data) ? data : data.results || [];
}

async function apiFetch<T>(path: string, init: RequestInit = {}): Promise<T> {
  if (!API_KEY) {
    throw new Error('Missing FLAGSMITH_API_KEY in .env');
  }

  const url = path.startsWith('http') ? path : `${API_URL}${path}`;
  const res = await fetch(url, {
    ...init,
    headers: {
      Authorization: `Api-Key ${API_KEY}`,
      'Content-Type': 'application/json',
      ...(init.headers || {}),
    },
  });

  if (!res.ok) {
    const text = await res.text();
    throw new Error(`Flagsmith API ${res.status} on ${path}: ${text.slice(0, 140)}`);
  }

  return res.json() as Promise<T>;
}

export async function fetchDashboardData(): Promise<DashboardData> {
  const projects = unwrapList<Project>(await apiFetch('/projects/'));
  if (projects.length === 0) {
    throw new Error('No Flagsmith projects found. Create one at http://localhost:8000 first.');
  }

  const envProjectId = process.env.FLAGSMITH_PROJECT_ID
    ? Number(process.env.FLAGSMITH_PROJECT_ID)
    : null;
  const project = projects.find((p) => p.id === envProjectId) || projects[0];

  const [envRaw, featuresRaw] = await Promise.all([
    apiFetch<Environment[] | { results: Environment[] }>(`/environments/?project=${project.id}`),
    apiFetch<Feature[] | { results: Feature[] }>(`/projects/${project.id}/features/?page_size=100`),
  ]);

  // Sort environments logically: Development -> Staging -> Production -> others
  const order = ['development', 'dev', 'staging', 'stage', 'qa', 'production', 'prod'];
  const environments = unwrapList(envRaw).sort((a, b) => {
    const ai = order.indexOf(a.name.toLowerCase());
    const bi = order.indexOf(b.name.toLowerCase());
    if (ai === -1 && bi === -1) return a.name.localeCompare(b.name);
    if (ai === -1) return 1;
    if (bi === -1) return -1;
    return ai - bi;
  });

  const features = unwrapList(featuresRaw).sort((a, b) => a.name.localeCompare(b.name));

  // Fetch default feature states for every environment in parallel
  const envStatePairs = await Promise.all(
    environments.map(async (env) => {
      const raw = await apiFetch<FeatureState[] | { results: FeatureState[] }>(
        `/environments/${env.api_key}/featurestates/?page_size=200`
      );
      const defaultsOnly = unwrapList(raw).filter(
        (fs) => fs.feature_segment === null && fs.identity === null
      );
      return [env.api_key, defaultsOnly] as const;
    })
  );

  const statesByEnv = Object.fromEntries(envStatePairs);

  const rows: FlagRow[] = features.map((feature) => {
    const states: Record<string, FeatureState | undefined> = {};
    const signatures = new Set<string>();

    for (const env of environments) {
      const match = statesByEnv[env.api_key]?.find((s) => s.feature === feature.id);
      states[env.api_key] = match;
      const enabled = match ? match.enabled : false;
      const val = match?.feature_state_value ?? '';
      signatures.add(`${enabled}::${String(val)}`);
    }

    return {
      feature,
      states,
      hasDrift: environments.length > 1 && signatures.size > 1,
    };
  });

  return { project, environments, rows };
}

export async function updateFeatureState(
  envApiKey: string,
  state: FeatureState,
  enabled: boolean,
  featureStateValue: string | number | boolean | null = state.feature_state_value
): Promise<void> {
  try {
    await apiFetch(`/environments/${envApiKey}/featurestates/${state.id}/`, {
      method: 'PATCH',
      body: JSON.stringify({
        enabled,
        feature_state_value: featureStateValue,
      }),
    });
  } catch {
    // Fallback for Flagsmith environments using Feature Versioning v2
    const baseOrigin = API_URL.replace(/\/api\/v1$/, '');
    await apiFetch(`${baseOrigin}/api/__future__/environments/${envApiKey}/features/${state.feature}/`, {
      method: 'PATCH',
      body: JSON.stringify({
        environment_default: {
          enabled,
          ...(featureStateValue !== null
            ? { value: { type: 'string', value: String(featureStateValue) } }
            : {}),
        },
      }),
    });
  }
}