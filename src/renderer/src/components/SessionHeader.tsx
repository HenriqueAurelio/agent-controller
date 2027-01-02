// The header of the session in sight: its name, account, branch, state and folder, the changes, and
// what the session has going on (queue, review, checks, ports). The rest is in the "more" menu.
import type { CheckpointList } from '@shared/checkpoints';
import type { Preferences } from '@shared/prefs';
import { statusLabel, type SessionView } from '@shared/session';
import { baseName, hint } from '../lib/format';
import { useT } from '../lib/i18n';
import { AccountSwitch, ExhaustedBanner } from './AccountSwitch';
import type { PanelMode } from './ChangesPanel';
import { ChecksBadge } from './ChecksDialog';
import { Menu, type MenuItem } from './Menu';

/** The dialogs the header opens. */
export type HeaderOverlay = 'timeline' | 'reviewer' | 'queue' | 'checks' | 'branch';

interface Props {
  session: SessionView;
  /** What the session runs in place of the agent, when it is not the agent itself. */
  agentCommand: string | undefined;
  /** The detail of the state, already in words. */
  detail: string | null;
  changesOpen: boolean;
  panelMode: PanelMode;
  /** The files changed, for the count on "see changes"; null while unknown. */
  changeCount: number | null;
  timeline: CheckpointList | null;
  shortcuts: Preferences['shortcuts'];
  /** The ports the session listens on. */
  ports: number[];
  onChangeFolder(): void;
  onTogglePanel(mode: PanelMode): void;
  onToggleAux(): void;
  onOpen(overlay: HeaderOverlay): void;
  onOpenPort(port: number): void;
}

export function SessionHeader({
  session,
  agentCommand,
  detail,
  changesOpen,
  panelMode,
  changeCount,
  timeline,
  shortcuts,
  ports,
  onChangeFolder,
  onTogglePanel,
  onToggleAux,
  onOpen,
  onOpenPort,
}: Props) {
  const t = useT();
  // What is not in use by the session stays here, by name: the header shows only what matters now.
  const more: MenuItem[] = [
    {
      id: 'files',
      icon: '▤',
      label: t('common.files'),
      title: t('app.allFilesHint'),
      shortcut: shortcuts.toggleFiles[0],
      active: changesOpen && panelMode === 'files',
      onSelect: () => onTogglePanel('files'),
    },
    {
      id: 'aux',
      icon: '>_',
      label: t('app.aux'),
      title: t('app.auxHint'),
      shortcut: shortcuts.toggleAux[0],
      active: session.auxOpen === true,
      onSelect: onToggleAux,
    },
  ];
  if (timeline?.available) {
    more.push({
      id: 'timeline',
      icon: '↺',
      label: t('app.timeline'),
      title: t('app.timelineHint'),
      note:
        timeline.items.length > 0 ? <b className="count">{timeline.items.length}</b> : undefined,
      className: 'timeline-button',
      shortcut: shortcuts.timeline[0],
      onSelect: () => onOpen('timeline'),
    });
  }
  more.push(
    {
      id: 'queue',
      icon: '☰',
      label: t('app.queue'),
      title: t('app.queueHint'),
      testId: 'menu-queue',
      shortcut: shortcuts.queue[0],
      onSelect: () => onOpen('queue'),
    },
    {
      id: 'reviewer',
      icon: '⌕',
      label: t('app.reviewer'),
      title: t('app.reviewerHint'),
      testId: 'menu-reviewer',
      shortcut: shortcuts.reviewer[0],
      onSelect: () => onOpen('reviewer'),
    },
    {
      id: 'checks',
      icon: '✓',
      label: t('app.checks'),
      title: t('app.checksHint'),
      testId: 'menu-checks',
      shortcut: shortcuts.checks[0],
      onSelect: () => onOpen('checks'),
    },
  );
  return (
    <>
      <header className="session-header">
        <span
          className={`state-dot state-${session.status.state} ${session.status.confirmed ? '' : 'inferred'}`}
        />
        <div className="session-header-text">
          <strong>{session.name}</strong>
          <AccountSwitch session={session} command={agentCommand} />
          {session.worktree && (
            <span
              className="worktree-tag"
              data-testid="session-worktree"
              title={t('app.worktreeHint', {
                repo: session.worktree.repoRoot,
                branch: session.worktree.branch,
                base: session.worktree.base,
              })}
            >
              <span aria-hidden="true">⑂</span> {session.worktree.branch}
            </span>
          )}
          <span
            data-testid="session-status"
            className={`state-label state-label-${session.status.state} ${session.status.confirmed ? '' : 'inferred'}`}
          >
            {statusLabel(t, session.status)}
            {detail && session.status.state !== 'terminou' ? ` (${detail})` : ''}
          </span>
          <button
            className="muted path"
            title={`${session.cwd}\n${t('app.changeFolderHint')}`}
            aria-label={t('app.changeFolder')}
            onClick={onChangeFolder}
          >
            {baseName(session.cwd)}
          </button>
        </div>
        <span className="spacer" />
        {session.queue && (
          <button
            className="queue-button session-action"
            onClick={() => onOpen('queue')}
            title={hint(t('app.queueHint'), shortcuts.queue[0])}
          >
            {t('app.queue')}
            <span className={`count ${session.queue.paused ? 'paused' : ''}`}>
              {session.queue.items}
            </span>
          </button>
        )}
        {session.reviewer && (
          <button
            className={`reviewer-button session-action ${session.reviewer.state === 'ready' ? 'ready' : ''}`}
            data-testid="reviewer-button"
            onClick={() => onOpen('reviewer')}
            title={hint(t('app.reviewerHint'), shortcuts.reviewer[0])}
          >
            {session.reviewer.state === 'ready'
              ? t('app.reviewerReady', { count: session.reviewer.count ?? 0 })
              : t('app.reviewer')}
          </button>
        )}
        {session.checks && (
          <button
            className="checks-button session-action"
            onClick={() => onOpen('checks')}
            title={hint(t('app.checksHint'), shortcuts.checks[0])}
          >
            {t('app.checks')} <ChecksBadge summary={session.checks} />
          </button>
        )}
        {ports.length > 0 && (
          <span className="session-ports" title={t('app.ports')} data-testid="session-ports">
            {ports.slice(0, 4).map((port) => (
              <button
                key={port}
                className="port-chip"
                title={t('app.port', { port })}
                onClick={() => onOpenPort(port)}
              >
                :{port}
              </button>
            ))}
          </span>
        )}
        {session.worktree && (
          <button
            className="branch-button session-action"
            data-testid="branch-button"
            onClick={() => onOpen('branch')}
            title={t('branch.buttonHint')}
          >
            {t('branch.button')}
          </button>
        )}
        <button
          className={`session-action ${changesOpen && panelMode === 'changes' ? 'active' : ''}`}
          onClick={() => onTogglePanel('changes')}
          title={hint(t('app.seeChanges'), shortcuts.toggleChanges[0])}
        >
          {t('app.changes')}
          {changeCount !== null && changeCount > 0 && <span className="count">{changeCount}</span>}
        </button>
        <Menu
          label={t('menu.sessionMore')}
          testId="session-more"
          className="session-action more-button"
          items={more}
        >
          <span aria-hidden="true">⋯</span>
        </Menu>
      </header>
      <ExhaustedBanner key={session.id} session={session} />
    </>
  );
}
