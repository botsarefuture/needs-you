import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register } from 'claude-code'

import type { Waiting } from '../types'

// needs-you: which of your Claude Code sessions are waiting on you.
//
// The Claude desktop app keeps one JSON file per Code session under
// ~/Library/Application Support/Claude/claude-code-sessions/<account>/<org>/.
// When a turn ends with a question for the person, the file's
// `turnWrapUp.needsUser` holds that question. A session is waiting while that
// question is set, the session is not archived, and no message from the person
// has arrived since the turn ended (latestUserFrameAt < lastTurnEdgeAt).
//
// Every minute the mod re-reads the files that changed, then shows the waiting
// sessions in a row above the prompt and as a status line, in every session.
// `/needs-you` lists them all.

const waiting = atom({ plugin: 'needs-you', key: 'waiting' } as const, [] as Waiting[], { shape: 'waiting-1' })

const ROWS = 3

type Seen = { mtimeMs: number; entry: Waiting | null }
const cache = new Map<string, Seen>()

/** The waiting entry a session file describes, or null when it is not waiting. */
export function parseSession(text: string): Waiting | null {
  let d: any
  try {
    d = JSON.parse(text)
  } catch {
    return null
  }
  if (!d || typeof d !== 'object' || d.isArchived) return null
  const ask = d.turnWrapUp?.needsUser
  if (typeof ask !== 'string' || ask.trim() === '') return null
  const turnEnd = Number(d.lastTurnEdgeAt ?? 0)
  const userAfter = Number(d.latestUserFrameAt ?? 0)
  if (userAfter > turnEnd) return null
  return {
    id: String(d.sessionId ?? ''),
    title: String(d.title ?? 'Untitled session'),
    ask: ask.trim(),
    at: turnEnd || Number(d.lastActivityAt ?? 0),
    scheduled: Boolean(d.scheduledTaskId),
  }
}

/** "5m", "3h", "2d" since `at`. */
export function age(at: number, now = Date.now()): string {
  const m = Math.max(0, Math.round((now - at) / 60000))
  if (m < 60) return `${m}m`
  const h = Math.round(m / 60)
  return h < 48 ? `${h}h` : `${Math.round(h / 24)}d`
}

/** A link that opens the session; the desktop app takes claude.ai links itself. */
export function sessionLink(id: string): string {
  return `https://claude.ai/code/${encodeURIComponent(id)}`
}

export function summaryLine(list: Waiting[]): string | undefined {
  if (list.length === 0) return undefined
  return list.length === 1 ? '1 session needs you' : `${list.length} sessions need you`
}

async function sessionDirs($: EngineInterface): Promise<string[]> {
  const home = (await $.env.get('HOME')) ?? ''
  const root = `${home}/Library/Application Support/Claude/claude-code-sessions`
  const dirs: string[] = []
  try {
    for (const a of await $.fs.list(root)) {
      if (a.kind !== 'dir') continue
      for (const b of await $.fs.list(`${root}/${a.name}`)) {
        if (b.kind === 'dir') dirs.push(`${root}/${a.name}/${b.name}`)
      }
    }
  } catch {
    // Not the desktop app's machine (cloud, Linux): nothing to show.
  }
  return dirs
}

async function scan($: EngineInterface) {
  const found: Waiting[] = []
  const live = new Set<string>()
  for (const dir of await sessionDirs($)) {
    let entries: Awaited<ReturnType<typeof $.fs.list>> = []
    try {
      entries = await $.fs.list(dir)
    } catch {
      continue
    }
    for (const f of entries) {
      if (f.kind !== 'file' || !f.name.endsWith('.json')) continue
      const path = `${dir}/${f.name}`
      live.add(path)
      const seen = cache.get(path)
      let entry = seen && seen.mtimeMs === f.mtimeMs ? seen.entry : null
      if (!seen || seen.mtimeMs !== f.mtimeMs) {
        try {
          entry = parseSession(await $.fs.read(path))
        } catch {
          entry = null
        }
        cache.set(path, { mtimeMs: f.mtimeMs, entry })
      }
      if (entry) found.push(entry)
    }
  }
  for (const k of [...cache.keys()]) if (!live.has(k)) cache.delete(k)
  found.sort((a, b) => b.at - a.at)
  await update($, waiting, () => found)
  $.ui.status(summaryLine(found))
}

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    const started = await next(e)
    await $.command.register({ name: 'needs-you', description: 'List the sessions waiting on you and what each asked' })
    void scan($).catch(() => {})
    $.clock.every(60_000, () => scan($).catch(() => {}))
    return started
  })

  on('command.run', { command: 'needs-you' }, async $ => {
    await scan($).catch(() => {})
    const list = await read($, waiting)
    if (list.length === 0) return { text: 'No session is waiting on you.' }
    const now = Date.now()
    return {
      text: list.map(w => `• ${w.title} (${age(w.at, now)} ago): ${w.ask}\n  ${sessionLink(w.id)}`).join('\n'),
    }
  })

  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    const list = await read($, waiting)
    if (list.length === 0 || e.props.hasSurvey) return next(e)
    const { Box, Link, Text } = $.ui.resolve(e)
    const now = Date.now()
    const more = list.length - ROWS
    return (
      <Box flexDirection="column">
        <Text bold>{summaryLine(list)}</Text>
        {list.slice(0, ROWS).map(w => (
          <Box>
            <Text dimColor>· </Text>
            <Link href={sessionLink(w.id)} label={w.title} />
            <Text dimColor>
              {`${w.scheduled ? ' [scheduled]' : ''} (${age(w.at, now)}): ${w.ask.length > 100 ? `${w.ask.slice(0, 97)}…` : w.ask}`}
            </Text>
          </Box>
        ))}
        {more > 0 && <Text dimColor>{`  +${more} more: /needs-you`}</Text>}
      </Box>
    )
  }).catch(($, e, next) => next(e))
}
