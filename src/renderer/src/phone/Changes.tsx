import { useCallback, useEffect, useState } from 'react';
import type { PhoneChanges } from '@shared/remote';
import { get } from './api';
import { usePhone } from './context';

/** What the session changed, file by file. */
export function Changes({ id }: { id: string }) {
  const { t } = usePhone();
  const [changes, setChanges] = useState<PhoneChanges | null>(null);
  const [problem, setProblem] = useState(false);
  const load = useCallback(() => {
    get<PhoneChanges>(`sessions/${id}/changes`).then(
      (next) => {
        setChanges(next);
        setProblem(false);
      },
      () => setProblem(true),
    );
  }, [id]);
  useEffect(load, [load]);

  if (problem) return <p className="muted center">{t('phoneApp.failed')}</p>;
  if (!changes) return <p className="muted center">{t('phoneApp.loading')}</p>;
  if (changes.unavailable) return <p className="muted center">{t('phoneApp.noRepository')}</p>;
  return (
    <div className="changes">
      <div className="row">
        <span className="muted">{t('phoneApp.files', { count: changes.files.length })}</span>
        <button onClick={load}>{t('phoneApp.refresh')}</button>
      </div>
      {changes.files.map((file) => {
        const count = (kind: string) =>
          file.hunks.reduce((n, h) => n + h.lines.filter((l) => l.kind === kind).length, 0);
        return (
          <details key={file.path} open={changes.files.length === 1}>
            <summary>
              <span className="path">{file.path}</span>
              <span className="add">+{count('add')}</span>{' '}
              <span className="del">−{count('del')}</span>
            </summary>
            {file.hunks.map((hunk) => (
              <pre key={hunk.id}>
                {hunk.lines.map((line, i) => (
                  <span key={i} className={line.kind}>
                    {line.kind === 'add' ? '+' : line.kind === 'del' ? '-' : ' '}
                    {line.text}
                    {'\n'}
                  </span>
                ))}
              </pre>
            ))}
            {file.skipped && <p className="muted">{t('phoneApp.skipped')}</p>}
          </details>
        );
      })}
      {changes.truncated && <p className="muted center">{t('phoneApp.cut')}</p>}
    </div>
  );
}
