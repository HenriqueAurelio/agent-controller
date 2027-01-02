import type { GitOverview } from '@shared/git';
import { rich, useT } from '../lib/i18n';
import { ToolSetup } from './ToolSetup';

/** Why there are no changes to show, and what to do about it. */
export function ChangesUnavailable({
  overview,
}: {
  overview: Extract<GitOverview, { ok: false }>;
}) {
  const t = useT();
  if (overview.reason === 'git-missing') {
    return (
      <div className="panel-message">
        <h3>{t('git.missing.title')}</h3>
        <ToolSetup tool="git" />
      </div>
    );
  }
  if (overview.reason === 'git-too-old') {
    return (
      <div className="panel-message">
        <h3>{t('git.tooOld.title')}</h3>
        <p>
          {t('git.tooOld.body', { found: overview.gitVersion ?? '', min: overview.minVersion })}
        </p>
      </div>
    );
  }
  return (
    <div className="panel-message">
      <h3>{t('git.notRepo.title')}</h3>
      <p>{rich(t('git.notRepo.body'), { command: <code>git init</code> })}</p>
    </div>
  );
}
