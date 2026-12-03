// GET /api/status – meldet, ob der Fernseher-Modus (Upstash Redis) eingerichtet ist.
function configured(): boolean {
  const url = process.env.UPSTASH_REDIS_REST_URL ?? process.env.KV_REST_API_URL
  const token = process.env.UPSTASH_REDIS_REST_TOKEN ?? process.env.KV_REST_API_TOKEN
  return !!url && !!token
}

export function GET(): Response {
  return Response.json({ tv: configured() }, { headers: { 'cache-control': 'no-store' } })
}
