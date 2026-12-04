// The text of a prompt as it reaches one session, with its variables filled in.
import { currentBranch } from '@core/git/GitService';
import { expandPrompt, promptVariables } from '@core/prompts/expand';
import type { SessionManager } from '@core/sessions/SessionManager';
import { UserError } from '@shared/i18n';
import { SEND_TEXT_LIMIT, type PromptValues } from '@shared/prompts';

/**
 * A prompt as it reaches one session: its name, folder and branch, and what the user gave. Filled
 * in at the moment it goes, so a prompt that waited in a queue names the branch of then.
 */
export async function expandForSession(
  manager: SessionManager,
  sessionId: string,
  text: string,
  values: PromptValues,
): Promise<string> {
  const s = manager.get(sessionId);
  if (!s) throw new UserError('error.session.notFound');
  const branch = promptVariables(text).includes('branch')
    ? ((await currentBranch(s.cwd).catch(() => null)) ?? '')
    : '';
  const expanded = expandPrompt(
    text,
    {
      session: s.name,
      folder: s.cwd,
      branch,
      file: values.file,
      selection: values.selection,
      problems: values.problems,
      pr: values.pr,
      pipeline: values.pipeline,
      review: values.review,
    },
    values.answers,
  );
  if (expanded.length > SEND_TEXT_LIMIT) {
    throw new UserError('error.prompt.tooLarge', { limit: SEND_TEXT_LIMIT });
  }
  return expanded;
}
