export type Waiting = { id: string; title: string; ask: string; at: number }

declare module 'claude-code' {
  interface PluginState {
    'needs-you': { waiting: Shaped<Waiting[]> }
  }
}
