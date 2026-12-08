import { basename } from 'node:path'

export const config = {
  apiBaseUrl: (process.env.CLICKLOCAL_API_URL ?? 'http://localhost:8880/api').replace(/\/+$/, ''),
  /**
   * Who the changes are attributed to in ClickLocal's activity log and comments (X-ClickLocal-Actor header).
   * Default: "agent/<folder the MCP server was started in>", usually the project the agent is working on.
   */
  actor: (process.env.CLICKLOCAL_ACTOR?.trim() || `agent/${basename(process.cwd())}`).slice(0, 80)
}
