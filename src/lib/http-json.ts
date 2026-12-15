/** JSON response helpers shared by the server-side API handlers. */

export function jsonResponse(
  body: unknown,
  status = 200,
  cacheControl = 'no-store'
): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': cacheControl,
    },
  });
}

/** Passes an upstream 4xx/5xx status through; anything else becomes 400. */
export function upstreamStatus(status: number): number {
  return status >= 400 && status < 600 ? status : 400;
}
