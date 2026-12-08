/** Compact JSON: agents parse it fine and it costs far fewer tokens than the indented form. */
export function toJson(data: unknown) {
  return JSON.stringify(data)
}

export function textResult(text: string) {
  return { content: [{ type: 'text' as const, text }] }
}

export function jsonResult(data: unknown) {
  return textResult(toJson(data))
}
