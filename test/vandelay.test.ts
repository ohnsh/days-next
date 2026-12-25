import { rejects } from 'node:assert/strict'
import { expect, test } from 'bun:test'
import { createClient } from '@libsql/client'
import { replaceSource } from '../scripts/db'
import { vandelayItems } from '../scripts/sync-vandelay'
import { flushPurges, queuePurges } from '../scripts/sync-cache'
import { POST } from '../src/pages/api/admin/cache'

const row = {
  id: 'vandelay:2026-12-20:0123456789abcdef',
  day: '2026-12-20',
  source: 'codex',
  occurredAt: '2026-12-21T05:59:59.000Z',
  excerpt: '<code>hello</code>',
  href: '/conversation/0123456789abcdef/2/#m-fedcba9876543210',
  messageCount: 3,
}

test('Vandelay validates the entire snapshot before reconciliation', () => {
  expect(vandelayItems([row])[0]).toMatchObject({
    id: row.id,
    day: row.day,
    group: 'Codex',
    title: row.excerpt,
    messageCount: 3,
    url: 'https://vandelay.ohn.sh' + row.href,
  })
  for (const input of [
    [],
    {},
    [row, row],
    ...[
      { href: '//example.com' },
      { source: 'private' },
      { id: 'github:one' },
      { occurredAt: '2026-12-21T06:00:00Z' },
      { messageCount: 0 },
      { excerpt: null },
    ].map((changes) => [{ ...row, ...changes }]),
  ]) {
    expect(() => vandelayItems(input)).toThrow()
  }
})

test('migration preserves prior rows and Vandelay reconciles edits and withdrawals', async () => {
  const db = createClient({ url: ':memory:' })
  try {
    for (const name of ['001_days', '002_git_source', '003_git_refs'])
      await db.executeMultiple(await Bun.file('migrations/' + name + '.sql').text())
    await db.execute(
      "INSERT INTO source_items VALUES ('git:old','git','2026-12-20','{}',0,'original')"
    )
    await db.executeMultiple(await Bun.file('migrations/005_vandelay.sql').text())
    const another = {
      ...row,
      source: 'opencode',
      id: row.id.replace('20:', '19:'),
      day: '2026-12-19',
      occurredAt: '2026-12-20T04:30:00Z',
    }
    const items = vandelayItems([row, another])
    expect((await replaceSource('vandelay', items, db)).upserted).toBe(2)
    expect((await replaceSource('vandelay', items, db)).upserted).toBe(0)
    const edited = vandelayItems([
      { ...row, excerpt: 'Edited', href: row.href.replace('/2/', '/1/') },
    ])
    expect(await replaceSource('vandelay', edited, db)).toEqual({
      upserted: 1,
      deleted: 1,
      total: 1,
    })
    const { rows } = await db.execute("SELECT * FROM source_items WHERE id='git:old'")
    expect(rows[0]).toMatchObject({ is_public: 0, updated_at: 'original' })
  } finally {
    db.close()
  }
})

test('purges include old, new and removed dates and retry safely across concurrent edits', async () => {
  const db = createClient({ url: ':memory:' })
  try {
    await db.executeMultiple(await Bun.file('migrations/001_days.sql').text())
    await db.executeMultiple(await Bun.file('migrations/005_vandelay.sql').text())
    const [item] = vandelayItems([row])
    const old = new Map([
      [item.id, JSON.stringify({ day: '2026-12-19' })],
      ['removed', JSON.stringify({ day: '2026-12-18' })],
    ])
    await queuePurges(db, old, [item], ['removed'])
    await rejects(
      flushPurges(db, async () => {
        throw new Error('offline')
      }),
      /offline/
    )
    await flushPurges(db, async (days) => {
      expect(days).toEqual(['2026-12-18', '2026-12-19', '2026-12-20'])
      await queuePurges(db, new Map(), [item], [])
    })
    const retried: string[] = []
    await flushPurges(db, async (days) => {
      retried.push(...days)
    })
    await flushPurges(db, async () => {
      throw new Error('already purged')
    })
    expect(retried).toEqual([row.day])
  } finally {
    db.close()
  }
})

test('admin cache route validates batches before invalidating any day tags', async () => {
  const calls: string[][] = []
  const post = (query: string) =>
    POST({
      url: new URL('https://days.ohn.sh/api/admin/cache?' + query),
      locals: { admin: { id: 'test' } },
      cache: {
        enabled: true,
        invalidate: async ({ tags }: { tags: string[] }) => {
          calls.push(tags)
        },
      },
    } as unknown as Parameters<typeof POST>[0])
  expect((await post('days=2026-12-19,bad')).status).toBe(400)
  expect((await post('days=2026-12-19,2026-12-20')).status).toBe(200)
  expect((await post('day=2026-12-20')).status).toBe(200)
  expect(calls).toEqual([['day:2026-12-19', 'day:2026-12-20'], ['day:2026-12-20']])
})
