import { homedir } from 'node:os'
import { join, resolve } from 'node:path'
import { realpath } from 'node:fs/promises'
import { dayFromInstant, plainDay } from '../src/lib/dates'
import type { SourceItem } from '../src/lib/types'
import { replaceSource } from './db'

export function vandelayItems(snapshot: unknown): SourceItem[] {
  if (!Array.isArray(snapshot) || !snapshot.length)
    throw new Error('Expected a nonempty Vandelay production snapshot')
  const seen = new Set<string>()
  return snapshot.map((row, index) => {
    const { id, day, source, occurredAt, excerpt, messageCount, href } = row ?? {}
    const thread =
      typeof href === 'string' &&
      /^\/conversation\/([a-f0-9]{16})\/[1-9]\d*\/#m-[a-f0-9]{16}$/.exec(href)?.[1]
    if (
      !thread ||
      typeof day !== 'string' ||
      plainDay(day) !== day ||
      id !== `vandelay:${day}:${thread}` ||
      seen.has(id) ||
      (source !== 'codex' && source !== 'opencode') ||
      typeof occurredAt !== 'string' ||
      dayFromInstant(occurredAt) !== day ||
      typeof excerpt !== 'string' ||
      excerpt.length > 180 ||
      !Number.isSafeInteger(messageCount) ||
      messageCount < 1
    )
      throw new Error(`Invalid or duplicate Vandelay summary at row ${index + 1}`)
    seen.add(id)
    return {
      id,
      day,
      occurredAt,
      source: 'vandelay',
      group: source === 'codex' ? 'Codex' : 'OpenCode',
      title: excerpt.trim() || 'View message',
      url: new URL(href, 'https://vandelay.ohn.sh').href,
      messageCount,
      description: '',
      tags: [],
    }
  })
}

if (import.meta.main) {
  const args = process.argv.slice(2)
  if (args.length > 1 || args[0]?.startsWith('-'))
    throw new Error('Usage: bun run sync:vandelay [path/to/.data-production/days.json]')
  const path = await realpath(
    resolve(args[0] ?? join(homedir(), '.dev/vandelay/.data-production/days.json'))
  )
  // The development edition has the same JSON shape and can include private sources.
  if (!path.endsWith('/.data-production/days.json'))
    throw new Error('Expected a Vandelay .data-production/days.json export')
  await replaceSource('vandelay', vandelayItems(await Bun.file(path).json()))
}
