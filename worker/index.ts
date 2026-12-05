import type { EdgeEnv } from './cf-types';
import { handleEdgeRequest } from './app';

async function serveModelWithGzipFallback(request: Request, env: EdgeEnv): Promise<Response> {
  if (!env.ASSETS) {
    return new Response('Static assets binding missing.', { status: 404 });
  }

  const directRes = await env.ASSETS.fetch(request);
  if (directRes.status !== 404) {
    return directRes;
  }

  const url = new URL(request.url);
  if (
    !url.pathname.startsWith('/models/') ||
    !url.pathname.endsWith('.bin') ||
    url.pathname.includes('..')
  ) {
    return directRes;
  }

  const gzUrl = new URL(url.toString());
  gzUrl.pathname = `${url.pathname}.gz`;
  const gzRes = await env.ASSETS.fetch(new Request(gzUrl.toString(), { method: request.method }));
  if (!gzRes.ok || !gzRes.body) {
    return directRes;
  }

  const decompressedStream = gzRes.body.pipeThrough(new DecompressionStream('gzip'));
  return new Response(decompressedStream, {
    status: 200,
    headers: {
      'Content-Type': 'application/octet-stream',
      'Cache-Control': 'public, max-age=31536000, immutable',
    },
  });
}

function withBaselineSecurityHeaders(res: Response): Response {
  const headers = new Headers(res.headers);
  if (!headers.has('X-Content-Type-Options')) {
    headers.set('X-Content-Type-Options', 'nosniff');
  }
  if (!headers.has('Referrer-Policy')) {
    headers.set('Referrer-Policy', 'strict-origin-when-cross-origin');
  }
  return new Response(res.body, {
    status: res.status,
    statusText: res.statusText,
    headers,
  });
}

export default {
  async fetch(request: Request, env: EdgeEnv): Promise<Response> {
    const url = new URL(request.url);

    if (url.pathname.startsWith('/api/')) {
      return withBaselineSecurityHeaders(await handleEdgeRequest(request, env));
    }

    if (url.pathname.startsWith('/models/') && url.pathname.endsWith('.bin')) {
      return withBaselineSecurityHeaders(await serveModelWithGzipFallback(request, env));
    }

    if (env.ASSETS) {
      return withBaselineSecurityHeaders(await env.ASSETS.fetch(request));
    }

    return withBaselineSecurityHeaders(new Response('ASSETS binding is required.', { status: 500 }));
  },
};
