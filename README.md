# needs-you

A Claude Code mod that shows which of your Claude Code sessions are waiting on you, and what each one asked.

- A row above the prompt in every session: `2 sessions need you`, then each session's title, how long it has waited, and its question.
- A status line with the count.
- `/needs-you` lists every waiting session.

It reads the Claude desktop app's own session records on your Mac (`~/Library/Application Support/Claude/claude-code-sessions/`). A session is waiting when its last turn ended with a question for you and you have not written to it since. It reads only; it changes nothing. Where those records do not exist (cloud sessions, Linux), it shows nothing.

## Install

```bash
claude plugin marketplace add botsarefuture/needs-you
claude plugin install needs-you@needs-you
```

On claude.ai: Plugins → Add → Add marketplace → `botsarefuture/needs-you`, then add **needs-you**.
