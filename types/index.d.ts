export type Waiting = { id: string; title: string; ask: string; at: number; scheduled?: boolean }

declare module 'claude-code' {
  interface PluginState {
    'needs-you': { waiting: Shaped<Waiting[]> }
  }
}
