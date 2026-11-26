import { expect, test } from 'claude-code/testing'

import { age, parseSession, pinPlan, summaryLine } from './register'

const base = {
  sessionId: 'local_1',
  title: 'Job search',
  isArchived: false,
  lastTurnEdgeAt: 2000,
  latestUserFrameAt: 1000,
  turnWrapUp: { description: 'x', needsUser: 'Turn Tailscale on?' },
}

test('a session with an open question is waiting', async () => {
  const w = parseSession(JSON.stringify(base))
  expect(w?.title).toBe('Job search')
  expect(w?.ask).toBe('Turn Tailscale on?')
})

test('answered, archived, question-less or broken files are not waiting', async () => {
  expect(parseSession(JSON.stringify({ ...base, latestUserFrameAt: 3000 }))).toBe(null)
  expect(parseSession(JSON.stringify({ ...base, isArchived: true }))).toBe(null)
  expect(parseSession(JSON.stringify({ ...base, turnWrapUp: { description: 'done' } }))).toBe(null)
  expect(parseSession('not json')).toBe(null)
  expect(parseSession('[]')).toBe(null)
})

test('age and summary read plainly', async () => {
  expect(age(0, 5 * 60000)).toBe('5m')
  expect(age(0, 3 * 3600000)).toBe('3h')
  expect(age(0, 72 * 3600000)).toBe('3d')
  expect(summaryLine([])).toBe(undefined)
  expect(summaryLine([{ id: 'a', title: 't', ask: 'q', at: 0 }])).toBe('1 session needs you')
})

test('the row above the prompt lists what each session asked', async ($, on) => {
  const dir = '/h/Library/Application Support/Claude/claude-code-sessions'
  on('env.get', () => ({ value: '/h' }))
  on('fs.list', (_: any, e: any) => {
    const p = String(e.path ?? e)
    if (p === dir) return { value: [{ name: 'acct', kind: 'dir', size: 0, mtimeMs: 0, isLink: false }] }
    if (p === `${dir}/acct`) return { value: [{ name: 'org', kind: 'dir', size: 0, mtimeMs: 0, isLink: false }] }
    return { value: [{ name: 'local_1.json', kind: 'file', size: 10, mtimeMs: 5, isLink: false }] }
  })
  on('fs.read', () => ({ value: JSON.stringify(base) }))
  on('command.register', () => ({ value: { command: 'needs-you' } }))
  on('clock.every', () => ({ value: undefined }))
  on('ui.status', () => ({ value: undefined }))
  on('session.start', (_: any, e: any) => ({ cwd: e.cwd }))
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true } as any)
  const r: any = await $.command.run({ command: 'needs-you', args: '' } as any)
  expect(r.text).toMatch(/Job search .*Turn Tailscale on\?/)
  for (const surface of ['terminal', 'desktop'] as const) {
    const ui = await $.ui.mount({ plugin: 'needs-you', component: 'AbovePrompt', surface, props: {} } as any)
    expect((await ui.find({ type: 'Text', text: /needs you/ }))?.text).toBe('1 session needs you')
    expect((await ui.find({ type: 'Text', text: /Tailscale/ }))?.text).toMatch(/Job search/)
    await ui.unmount()
  }
})

test('pins only new waiting sessions, unpins only its own answered ones', async () => {
  expect(pinPlan(['a', 'b'], [])).toEqual({ pin: ['a', 'b'], unpin: [] })
  expect(pinPlan(['a'], ['a', 'b'])).toEqual({ pin: [], unpin: ['b'] })
  expect(pinPlan([], [])).toEqual({ pin: [], unpin: [] })
})
