import { emptyTrash } from '../../services/trash'

/** Empties the trash for good. Only the web UI calls this; the MCP server has no tool for it on purpose. */
export default defineEventHandler(() => emptyTrash())
