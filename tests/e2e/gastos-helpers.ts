// Conversation files of Claude Code as the spend screen reads them, for the tests of that screen.
import fs from 'node:fs';
import path from 'node:path';

export interface Answer {
  model: string;
  /** Tools the answer called: `Bash`, `Edit`, `Read`… None is an answer in text. */
  tools?: string[];
  input?: number;
  cacheRead?: number;
  output?: number;
  daysAgo?: number;
}

/** Writes one answer per line, as Claude Code does (one line per block, same id and usage). */
export function writeTranscript(dir: string, name: string, answers: Answer[]): string {
  const file = path.join(dir, `${name}.jsonl`);
  const lines = answers.flatMap((a, i) => {
    const at = new Date(Date.now() - (a.daysAgo ?? 0) * 86_400_000);
    at.setHours(12, 0, 0, 0);
    const usage = {
      input_tokens: a.input ?? 0,
      cache_creation_input_tokens: 0,
      cache_read_input_tokens: a.cacheRead ?? 0,
      output_tokens: a.output ?? 0,
    };
    const blocks = a.tools?.length
      ? a.tools.map((tool) => ({ type: 'tool_use', id: `t${i}${tool}`, name: tool, input: {} }))
      : [{ type: 'text', text: 'ok' }];
    return blocks.map((block) =>
      JSON.stringify({
        type: 'assistant',
        isSidechain: false,
        timestamp: at.toISOString(),
        message: { id: `${name}_${i}`, model: a.model, role: 'assistant', content: [block], usage },
      }),
    );
  });
  fs.writeFileSync(file, lines.join('\n') + '\n');
  return file;
}
