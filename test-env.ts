import { execSync } from 'node:child_process';

/**
 * Where the integration and e2e tests run: the local stack from
 * `npx supabase start`. They create and delete users, so a hosted project is
 * refused.
 */
export function localSupabase() {
  let out: string;
  try {
    out = execSync('npx supabase status -o env', { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
  } catch {
    throw new Error('Local Supabase isn’t running. Start it with `npx supabase start` (needs Docker).');
  }
  const vars = Object.fromEntries([...out.matchAll(/^(\w+)="(.*)"$/gm)].map(m => [m[1], m[2]]));
  const { API_URL: url, ANON_KEY: anonKey, SERVICE_ROLE_KEY: serviceKey } = vars;
  if (!url || !anonKey || !serviceKey || !/^http:\/\/(127\.0\.0\.1|localhost)[:/]/.test(url)) {
    throw new Error('`supabase status` didn’t describe a local stack.');
  }
  return { url, anonKey, serviceKey };
}
