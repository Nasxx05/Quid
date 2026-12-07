import type { AnalysisProgressEvent } from '@/providers/pipeline';

function parseSseFrame(frame: string): AnalysisProgressEvent | null {
  const lines = frame
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.startsWith('data:'));
  if (lines.length === 0) return null;

  const jsonText = lines
    .map((line) => line.slice(5).trim())
    .join('\n')
    .trim();
  if (!jsonText) return null;

  try {
    return JSON.parse(jsonText) as AnalysisProgressEvent;
  } catch {
    return null;
  }
}

/**
 * Read a Server-Sent Events (SSE) byte stream from /api/analyze and invoke onEvent for each valid frame.
 */
export async function readAnalysisEventStream(
  body: ReadableStream<Uint8Array>,
  onEvent: (event: AnalysisProgressEvent) => void
): Promise<void> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';

  while (true) {
    const { value, done } = await reader.read();
    if (done) {
      buffer += decoder.decode();
      if (buffer.trim()) {
        for (const frame of buffer.split(/\r?\n\r?\n/)) {
          const event = parseSseFrame(frame);
          if (event) onEvent(event);
        }
      }
      break;
    }

    buffer += decoder.decode(value, { stream: true });
    const frames = buffer.split(/\r?\n\r?\n/);
    buffer = frames.pop() ?? '';

    for (const frame of frames) {
      const event = parseSseFrame(frame);
      if (event) onEvent(event);
    }
  }
}
