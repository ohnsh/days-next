import { plainDay, today } from '../src/lib/dates'
import { socialOrigin } from '../src/lib/social'

export async function purgeDay(day: string) {
  const jwt = process.env.DAYS_ACCESS_JWT
  if (!jwt)
    throw new Error(
      'Set DAYS_ACCESS_JWT to a Cloudflare Access user JWT to purge cached pages'
    )
  await purgeDays([day], jwt)
}

export async function purgeDays(days: string[], jwt: string) {
  const url = new URL('/api/admin/cache', socialOrigin)
  url.searchParams.set(days.length === 1 ? 'day' : 'days', days.map(plainDay).join(','))
  const response = await fetch(url, {
    method: 'POST',
    redirect: 'error',
    headers: {
      'Content-Type': 'application/json',
      Origin: socialOrigin,
      Cookie: `CF_Authorization=${jwt}`,
      'Cf-Access-Jwt-Assertion': jwt,
    },
    body: '{}',
    signal: AbortSignal.timeout(15_000),
  })
  if (!response.ok)
    throw new Error(`Cache purge failed for ${days.join(', ')} (${response.status})`)
  const result = (await response.json()) as { purged?: boolean }
  if (result.purged !== true) throw new Error('Server cache invalidation is disabled')
  console.error(`Purged ${days.join(', ')}`)
}

if (import.meta.main) {
  const targets = process.argv.slice(2)
  if (targets.includes('--help')) {
    console.log(
      'bun run cache:purge [today | YYYY-MM-DD | day:YYYY-MM-DD] ...\nDefaults to today in America/Chicago. Requires DAYS_ACCESS_JWT.'
    )
  } else {
    try {
      if (!targets.length) targets.push('today')
      const currentDay = today()
      const days = targets.map((target) =>
        target === 'today' ? currentDay : plainDay(target.replace(/^day:/, ''))
      )
      for (const day of new Set(days)) await purgeDay(day)
    } catch (error) {
      console.error(error instanceof Error ? error.message : error)
      process.exitCode = 1
    }
  }
}
