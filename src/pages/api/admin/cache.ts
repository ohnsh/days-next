import type { APIRoute } from 'astro'
import { plainDay } from '../../../lib/dates'

// The existing admin middleware requires authentication and same-origin JSON.
export const POST: APIRoute = async ({ url, locals, cache }) => {
  if (!locals.admin && !locals.cacheOnly)
    return new Response('Forbidden', { status: 403 })
  let days: string[]
  try {
    const list = url.searchParams.get('days')
    days =
      list === null
        ? [plainDay(url.searchParams.get('day') ?? '')]
        : list.split(',').map(plainDay)
    if (days.length > 25) throw new Error('Too many days')
  } catch {
    return Response.json(
      { error: 'Expected day=YYYY-MM-DD or up to 25 comma-separated days' },
      { status: 400 }
    )
  }
  if (cache.enabled) await cache.invalidate({ tags: days.map((day) => `day:${day}`) })
  return Response.json({
    day: days.length === 1 ? days[0] : undefined,
    days,
    purged: cache.enabled,
  })
}
