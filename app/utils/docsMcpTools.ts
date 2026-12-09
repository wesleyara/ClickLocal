import generated from './mcpTools.generated.json'

export interface McpTool {
  name: string
  params: string
  description: string
}

export interface McpToolGroup {
  title: string
  tools: McpTool[]
}

/** Generated from the schemas in `mcp-server/src/tools` (`npm run docs` there). Params ending in `?` are optional. */
export const mcpToolGroups: McpToolGroup[] = generated

export const mcpToolCount = generated.reduce((total, group) => total + group.tools.length, 0)
