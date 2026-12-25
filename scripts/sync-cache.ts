import type { Client } from '@libsql/client'
import type { SourceItem } from '../src/lib/types'
import { purgeDays } from './purge-cache'
import { socialOrigin } from '../src/lib/social'

export async function queuePurges(
  tx: Pick<Client, 'batch'>,
  existing: Map<string, string>,
  changed: SourceItem[],
  removed: string[]
) {
  const days = new Set(changed.map((item) => item.day))
  for (const id of [...removed, ...changed.map((item) => item.id)]) {
    const previous = existing.get(id)
    if (previous) days.add((JSON.parse(previous) as SourceItem).day)
  }
  const revision = crypto.randomUUID()
  const statements = [...days].map((day) => ({
    sql: 'INSERT OR REPLACE INTO pending_day_purges(day,revision) VALUES (?,?)',
    args: [day, revision],
  }))
  for (let i = 0; i < statements.length; i += 100)
    await tx.batch(statements.slice(i, i + 100))
}

async function accessToken() {
  if (process.env.DAYS_ACCESS_JWT) return process.env.DAYS_ACCESS_JWT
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
    'Set DAYS_ACCESS_JWT or run cloudflared access login --quiet ' +
      socialOrigin +
      '/admin/'
  )
}

export async function flushPurges(db: Client, purge?: (days: string[]) => Promise<void>) {
  const { rows } = await db.execute(
    'SELECT day, revision FROM pending_day_purges ORDER BY day'
  )
  if (!rows.length) return
  if (!purge) {
    const jwt = await accessToken()
    purge = (days) => purgeDays(days, jwt)
  }
  for (let i = 0; i < rows.length; i += 25) {
    const batch = rows.slice(i, i + 25)
    await purge(batch.map((row) => String(row.day)))
    await db.batch(
      batch.map(({ day, revision }) => ({
        sql: 'DELETE FROM pending_day_purges WHERE day=? AND revision=?',
        args: [day, revision],
      })),
      'write'
    )
  }
}
