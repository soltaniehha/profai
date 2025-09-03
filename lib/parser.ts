export function parseSSELines(buffer: string): string[] {
  // Split on newlines, filter out comments/empty lines, return data payloads
  return buffer
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.startsWith("data:"))
    .map((line) => line.slice(5).trim());
}

export function concatenateTextFromChunks(chunks: Array<{ content?: string }>): string {
  return chunks.map((c) => c.content ?? "").join("");
}


