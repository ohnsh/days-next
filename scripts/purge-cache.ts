import { plainDay, today } from '../src/lib/dates'
import { socialOrigin } from '../src/lib/social'

export async function purgeHeaders(
  env: Record<string, string | undefined> = process.env
): Promise<Record<string, string>> {
  const id = env.DAYS_PURGE_CLIENT_ID
  const secret = env.DAYS_PURGE_CLIENT_SECRET
  if (id || secret) {
    if (!id || !secret)
      throw new Error('Set both DAYS_PURGE_CLIENT_ID and DAYS_PURGE_CLIENT_SECRET')
    return { 'CF-Access-Client-Id': id, 'CF-Access-Client-Secret': secret }
  }
  const jwt = env.DAYS_ACCESS_JWT || (await accessToken())
  return { Cookie: `CF_Authorization=${jwt}`, 'Cf-Access-Jwt-Assertion': jwt }
}

async function accessToken() {
  const command = Bun.which('cloudflared')
  if (command) {
    const proc = Bun.spawn(
      [command, 'access', 'token', '--app=' + socialOrigin + '/admin/'],
      { stdout: 'pipe', stderr: 'ignore' }
    )
    const token = (await new Response(proc.stdout).text()).trim()
    if ((await proc.exited) === 0 && token) return token
  }
  throw new Error(
    'Configure a Days purge service token, set DAYS_ACCESS_JWT or run cloudflared access login --quiet ' +
      socialOrigin +
      '/admin/'
  )
}

export async function purgeDay(day: string) {
  await purgeDays([day], await purgeHeaders())
}

export async function purgeDays(days: string[], headers: Record<string, string>) {
  const url = new URL('/api/admin/cache', socialOrigin)
  url.searchParams.set(days.length === 1 ? 'day' : 'days', days.map(plainDay).join(','))
  const response = await fetch(url, {
    method: 'POST',
    redirect: 'error',
    headers: { 'Content-Type': 'application/json', Origin: socialOrigin, ...headers },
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
      'bun run cache:purge [today | YYYY-MM-DD | day:YYYY-MM-DD] ...\nDefaults to today in America/Chicago. Uses a Days purge service token, DAYS_ACCESS_JWT or cloudflared.'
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
