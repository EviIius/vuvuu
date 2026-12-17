import {
  handleCreateEvent,
  handleDeleteEvent,
  handleGetArchive,
  handleGetEvent,
  handlePatchEvent,
} from './events.js';
import { handleGetMedia } from './media.js';
import {
  handleCompleteMemory,
  handleDeleteMemory,
  handleInitMemory,
  handleListMemories,
  handlePatchMemory,
  handleUploadDerivative,
} from './memories.js';
import { applySecurityHeaders, buildCorsHeaders } from './security.js';
import { HttpError, type ApiDependencies, type Env } from './types.js';

function jsonResponse(
  body: unknown,
  status: number,
  corsHeaders: Headers
): Response {
  const headers = new Headers(corsHeaders);
  applySecurityHeaders(headers);
  headers.set('Content-Type', 'application/json; charset=utf-8');
  headers.set('Cache-Control', 'no-store');
  return new Response(JSON.stringify(body), { status, headers });
}

export function createWorkerApp(deps: ApiDependencies = {}) {
  return {
    async fetch(request: Request, env: Env): Promise<Response> {
      const corsHeaders = buildCorsHeaders(request, env);
      const url = new URL(request.url);
      const method = request.method.toUpperCase();
      const pathname = url.pathname.replace(/\/+$/, '') || '/';

      if (method === 'OPTIONS') {
        const headers = new Headers(corsHeaders);
        applySecurityHeaders(headers);
        return new Response(null, { status: 204, headers });
      }

      try {
        if (method === 'GET' && pathname === '/v1/health') {
          return jsonResponse({ ok: true, service: 'keepsake-api' }, 200, corsHeaders);
        }

        // POST /v1/events
        if (method === 'POST' && pathname === '/v1/events') {
          const result = await handleCreateEvent(request, env, deps);
          return jsonResponse(result, 201, corsHeaders);
        }

        // GET /v1/archive/:familyPublicId
        const archiveMatch = /^\/v1\/archive\/([^/]+)$/.exec(pathname);
        if (archiveMatch && method === 'GET') {
          const familyPublicId = decodeURIComponent(archiveMatch[1]!);
          const result = await handleGetArchive(request, env, familyPublicId);
          return jsonResponse(result, 200, corsHeaders);
        }

        // GET /v1/media/:memoryId/:variant
        const mediaMatch = /^\/v1\/media\/([^/]+)\/([^/]+)$/.exec(pathname);
        if (mediaMatch && method === 'GET') {
          const memoryId = decodeURIComponent(mediaMatch[1]!);
          const variant = decodeURIComponent(mediaMatch[2]!);
          return await handleGetMedia(request, env, memoryId, variant, corsHeaders);
        }

        // /v1/events/:publicId
        const eventMatch = /^\/v1\/events\/([^/]+)$/.exec(pathname);
        if (eventMatch) {
          const publicId = decodeURIComponent(eventMatch[1]!);
          if (method === 'GET') {
            return jsonResponse(
              await handleGetEvent(request, env, publicId),
              200,
              corsHeaders
            );
          }
          if (method === 'PATCH') {
            return jsonResponse(
              await handlePatchEvent(request, env, publicId, deps),
              200,
              corsHeaders
            );
          }
          if (method === 'DELETE') {
            return jsonResponse(
              await handleDeleteEvent(request, env, publicId, deps),
              200,
              corsHeaders
            );
          }
        }

        // /v1/events/:publicId/memories
        const memoriesListMatch = /^\/v1\/events\/([^/]+)\/memories$/.exec(pathname);
        if (memoriesListMatch && method === 'GET') {
          const publicId = decodeURIComponent(memoriesListMatch[1]!);
          return jsonResponse(
            await handleListMemories(request, env, publicId),
            200,
            corsHeaders
          );
        }

        // /v1/events/:publicId/memories/init
        const memoriesInitMatch = /^\/v1\/events\/([^/]+)\/memories\/init$/.exec(
          pathname
        );
        if (memoriesInitMatch && method === 'POST') {
          const publicId = decodeURIComponent(memoriesInitMatch[1]!);
          return jsonResponse(
            await handleInitMemory(request, env, publicId, deps),
            201,
            corsHeaders
          );
        }

        // /v1/events/:publicId/memories/:memoryId/(display|thumb|complete)
        const memoryActionMatch =
          /^\/v1\/events\/([^/]+)\/memories\/([^/]+)\/(display|thumb|complete)$/.exec(
            pathname
          );
        if (memoryActionMatch) {
          const publicId = decodeURIComponent(memoryActionMatch[1]!);
          const memoryId = decodeURIComponent(memoryActionMatch[2]!);
          const action = memoryActionMatch[3]!;

          if (method === 'PUT' && (action === 'display' || action === 'thumb')) {
            return jsonResponse(
              await handleUploadDerivative(
                request,
                env,
                publicId,
                memoryId,
                action,
                deps
              ),
              200,
              corsHeaders
            );
          }

          if (method === 'POST' && action === 'complete') {
            return jsonResponse(
              await handleCompleteMemory(request, env, publicId, memoryId, deps),
              200,
              corsHeaders
            );
          }
        }

        // /v1/events/:publicId/memories/:memoryId
        const memorySingleMatch = /^\/v1\/events\/([^/]+)\/memories\/([^/]+)$/.exec(
          pathname
        );
        if (memorySingleMatch) {
          const publicId = decodeURIComponent(memorySingleMatch[1]!);
          const memoryId = decodeURIComponent(memorySingleMatch[2]!);

          if (method === 'PATCH') {
            return jsonResponse(
              await handlePatchMemory(request, env, publicId, memoryId, deps),
              200,
              corsHeaders
            );
          }

          if (method === 'DELETE') {
            return jsonResponse(
              await handleDeleteMemory(request, env, publicId, memoryId, deps),
              200,
              corsHeaders
            );
          }
        }

        throw new HttpError(404, 'NOT_FOUND', 'Route not found.');
      } catch (err) {
        if (err instanceof HttpError) {
          return jsonResponse(
            {
              error: {
                code: err.code,
                message: err.message,
                ...(err.details ? { details: err.details } : {}),
              },
            },
            err.status,
            corsHeaders
          );
        }

        // Never log Authorization headers or capability tokens on unexpected errors.
        return jsonResponse(
          {
            error: {
              code: 'INTERNAL_ERROR',
              message: 'Something went wrong while processing your request.',
            },
          },
          500,
          corsHeaders
        );
      }
    },
  };
}

const defaultApp = createWorkerApp();

export default {
  fetch(request: Request, env: Env): Promise<Response> {
    return defaultApp.fetch(request, env);
  },
};
