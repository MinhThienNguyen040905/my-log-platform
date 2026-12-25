import 'server-only';
import { authBackend, sameOrigin } from './backend';
import { accessToken, clearTokens, refreshSession } from './session';

const uuid = '[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}';
const date = '\\d{4}-\\d{2}-\\d{2}';

type AllowedRoute = { methods: readonly string[]; pattern: RegExp; public?: boolean; file?: boolean };
const routes: AllowedRoute[] = [
  { methods: ['GET'], pattern: new RegExp(`^journal-entries/${uuid}/analysis$`) },
  { methods: ['POST'], pattern: new RegExp(`^journal-entries/${uuid}/analysis:retry$`) },
  { methods: ['GET'], pattern: /^(dashboard|insights|reports)$/ },
  { methods: ['GET'], pattern: /^insights\/mascot$/ },
  { methods: ['POST'], pattern: /^insights:refresh$/ },
  { methods: ['PATCH'], pattern: new RegExp(`^insights/${uuid}$`) },
  { methods: ['GET'], pattern: /^patterns$/ },
  { methods: ['POST'], pattern: /^patterns:refresh$/ },
  { methods: ['PATCH'], pattern: new RegExp(`^patterns/${uuid}$`) },
  { methods: ['POST'], pattern: new RegExp(`^patterns/${uuid}:start-plan$`) },
  { methods: ['GET'], pattern: /^check-ins$/ },
  { methods: ['GET', 'PUT'], pattern: new RegExp(`^check-ins/${date}$`) },
  { methods: ['GET'], pattern: new RegExp(`^reports/${uuid}$`) },
  { methods: ['POST'], pattern: /^reports$/ },
  { methods: ['GET'], pattern: /^reports\/(availability|regeneration)$/ },
  { methods: ['POST'], pattern: new RegExp(`^reports/${uuid}:regenerate$`) },
  { methods: ['GET', 'POST'], pattern: /^self-care\/goals$/ },
  { methods: ['PATCH', 'DELETE'], pattern: new RegExp(`^self-care/goals/${uuid}$`) },
  { methods: ['POST'], pattern: new RegExp(`^self-care/goals/${uuid}/habits$`) },
  { methods: ['PATCH', 'DELETE'], pattern: new RegExp(`^self-care/habits/${uuid}$`) },
  { methods: ['PUT', 'DELETE'], pattern: new RegExp(`^self-care/habits/${uuid}/completions/${date}$`) },
  { methods: ['GET', 'POST'], pattern: /^keepsakes\/letters$/ },
  { methods: ['PATCH', 'DELETE'], pattern: new RegExp(`^keepsakes/letters/${uuid}$`) },
  { methods: ['POST'], pattern: new RegExp(`^keepsakes/letters/${uuid}:(open|dismiss-card)$`) },
  { methods: ['GET', 'POST'], pattern: /^keepsakes\/wins$/ },
  { methods: ['PATCH', 'DELETE'], pattern: new RegExp(`^keepsakes/wins/${uuid}$`) },
  { methods: ['GET'], pattern: /^keepsakes\/achievements$/ },
  { methods: ['POST'], pattern: /^keepsakes\/achievements:refresh$/ },
  { methods: ['GET', 'PUT'], pattern: /^keepsakes\/(motivation|preferences)$/ },
  { methods: ['POST'], pattern: /^recommendations\/questions$/ },
  { methods: ['GET'], pattern: /^recommendations$/ },
  { methods: ['POST'], pattern: /^journal-writing-suggestions$/ },
  { methods: ['GET'], pattern: /^companion\/title-suggestions$/ },
  { methods: ['POST'], pattern: /^exports$/ },
  { methods: ['GET'], pattern: new RegExp(`^exports/${uuid}$`) },
  { methods: ['POST'], pattern: new RegExp(`^exports/${uuid}:authorize-download$`) },
  { methods: ['GET'], pattern: new RegExp(`^exports/${uuid}/file$`), file: true },
  { methods: ['GET', 'POST'], pattern: /^feedback$/ },
  { methods: ['GET'], pattern: new RegExp(`^feedback/${uuid}$`) },
  { methods: ['POST'], pattern: /^me\/admin-mfa(:verify|\/setup(:confirm)?|\/recovery-codes:regenerate)$/ },
  { methods: ['GET'], pattern: /^admin\/feedback$/ },
  { methods: ['GET'], pattern: /^admin\/dashboard$/ },
  { methods: ['GET'], pattern: /^admin\/users$/ },
  { methods: ['GET'], pattern: new RegExp(`^admin/users/${uuid}/metadata$`) },
  { methods: ['POST'], pattern: new RegExp(`^admin/users/${uuid}:(suspend|restore)$`) },
  { methods: ['PUT'], pattern: new RegExp(`^admin/users/${uuid}/plan$`) },
  { methods: ['GET'], pattern: new RegExp(`^admin/users/${uuid}/(usage|actions)$`) },
  { methods: ['POST'], pattern: /^admin\/users:lookup$/ },
  { methods: ['GET'], pattern: /^admin\/system-jobs(\/summary)?$/ },
  { methods: ['GET'], pattern: /^admin\/(usage|system-status)$/ },
  { methods: ['GET'], pattern: /^admin\/ai-jobs$/ },
  { methods: ['POST'], pattern: new RegExp(`^admin/ai-jobs/${uuid}:retry$`) },
  { methods: ['GET', 'PATCH'], pattern: new RegExp(`^admin/feedback/${uuid}$`) },
  { methods: ['GET', 'POST'], pattern: /^admin\/knowledge-items$/ },
  { methods: ['GET', 'POST'], pattern: new RegExp(`^admin/knowledge-items/${uuid}/versions$`) },
  { methods: ['GET', 'PATCH'], pattern: new RegExp(`^admin/knowledge-items/${uuid}/versions/\\d+$`) },
  { methods: ['POST'], pattern: new RegExp(`^admin/knowledge-items/${uuid}/versions/\\d+:(submit|approve|reject|archive)$`) },
  { methods: ['GET'], pattern: /^admin\/safety\/status$/ },
  { methods: ['POST'], pattern: /^admin\/safety\/classifier:check$/ },
  { methods: ['GET', 'POST'], pattern: /^admin\/safety\/policies$/ },
  { methods: ['POST'], pattern: new RegExp(`^admin/safety/policies/${uuid}:(approve|retire)$`) },
  { methods: ['GET', 'POST'], pattern: /^admin\/safety\/resources$/ },
  { methods: ['PATCH'], pattern: new RegExp(`^admin/safety/resources/${uuid}$`) },
  { methods: ['POST'], pattern: new RegExp(`^admin/safety/resources/${uuid}:(approve|verify|retire)$`) },
];

export async function securedProxy(request: Request, segments: string[]) {
  const path = segments.join('/');
  const route = routes.find((candidate) => candidate.pattern.test(path) && candidate.methods.includes(request.method));
  if (!route) return new Response(null, { status: 404 });
  if (request.method !== 'GET' && !sameOrigin(request)) return new Response(null, { status: 403 });

  try {
    let token = route.public ? null : await accessToken() ?? await refreshSession();
    if (!route.public && !token) return new Response(null, { status: 401 });
    const body = request.method === 'GET' || request.method === 'DELETE' ? undefined : await request.text();
    const backendPath = `/${path}${new URL(request.url).search}`;
    const send = (bearer: string | null) => authBackend(backendPath, {
      method: request.method,
      headers: {
        ...(bearer ? { Authorization: `Bearer ${bearer}` } : {}),
        ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
        ...(request.headers.has('if-match') ? { 'If-Match': request.headers.get('if-match')! } : {}),
      },
      ...(body !== undefined ? { body } : {}),
    });

    let response = await send(token);
    if (response.status === 401 && !route.public) {
      token = await refreshSession();
      if (!token) return new Response(null, { status: 401 });
      response = await send(token);
    }
    if (response.status === 401 && !route.public) await clearTokens();

    const headers = new Headers({ 'Cache-Control': 'no-store' });
    for (const name of ['content-type', 'etag']) {
      const value = response.headers.get(name);
      if (value) headers.set(name, value);
    }
    if (route.file && response.ok) {
      for (const name of ['content-disposition', 'x-content-type-options']) {
        const value = response.headers.get(name);
        if (value) headers.set(name, value);
      }
    }
    return new Response(response.status === 204 ? null : response.body, { status: response.status, headers });
  } catch (error) {
    console.error('Backend proxy request failed', {
      method: request.method,
      path,
      failureType: error instanceof Error ? error.name : 'UnknownError',
    });
    return new Response(null, { status: 503, headers: { 'Cache-Control': 'no-store' } });
  }
}
