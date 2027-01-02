import { hint } from '../lib/format';
import { useT } from '../lib/i18n';
import { useAppState } from '../lib/store';
import { Menu } from './Menu';

/** The screens shown in place of the terminal, one at a time. Each is also a shortcut action. */
export type MainView = 'overview' | 'board' | 'pulls' | 'background' | 'usage';

interface Props {
  view: MainView | null;
  onView(view: MainView): void;
  onNew(): void;
  onVoice(): void;
  /** Without a group, asks for a new one. */
  onNewGroup(): void;
}

/** The top of the list of sessions: a new one, and everything else by name in a menu. */
export function SidebarToolbar({ view, onView, onNew, onVoice, onNewGroup }: Props) {
  const t = useT();
  const shortcuts = useAppState((s) => s.prefs.shortcuts);
  // Background commands: how many run, and how many fell by themselves.
  const running = useAppState(
    (s) => Object.values(s.background.runs).filter((r) => r.status === 'running').length,
  );
  const fell = useAppState(
    (s) =>
      Object.values(s.background.runs).filter((r) => r.status === 'exited' || r.status === 'failed')
        .length,
  );
  // My pull requests whose pipeline failed.
  const failing = useAppState(
    (s) => s.pulls.pulls.filter((p) => p.mine && p.pipeline.state === 'failure').length,
  );
  const badge = (count: number, testId: string) =>
    count > 0 && (
      <span className="pulls-badge" data-testid={testId}>
        {count}
      </span>
    );
  const item = (id: MainView, icon: string, label: string, extra = {}) => ({
    id,
    icon,
    label,
    title: t(`${id}.open`),
    shortcut: shortcuts[id][0],
    active: view === id,
    testId: `${id}-button`,
    onSelect: () => onView(id),
    ...extra,
  });
  return (
    <div className="sidebar-header">
      <button
        className="primary new-session-button"
        onClick={onNew}
        title={hint(t('shortcut.newSession'), shortcuts.newSession[0])}
      >
        {t('sidebar.new')}
      </button>
      <button
        className="voice-button"
        data-testid="voice-button"
        aria-label={t('shortcut.voice')}
        title={hint(t('shortcut.voice'), shortcuts.voice[0])}
        onClick={onVoice}
      >
        <span aria-hidden="true">🎤</span>
      </button>
      <Menu
        label={t('menu.more')}
        testId="more-menu"
        className={`more-button ${view ? 'active' : ''}`}
        items={[
          item('overview', '▦', t('menu.overview')),
          item('pulls', '⇄', t('menu.pulls'), {
            note: badge(failing, 'pulls-badge') || undefined,
          }),
          item('usage', '$', t('menu.usage')),
          item('board', '☷', t('menu.board')),
          item('background', '▶', t('menu.background'), {
            note: badge(fell, 'background-badge') || (running > 0 ? running : undefined),
          }),
          {
            id: 'group',
            icon: '⊞',
            label: t('menu.newGroup'),
            title: t('sidebar.newGroup'),
            shortcut: shortcuts.newGroup[0],
            testId: 'new-group-button',
            separated: true,
            onSelect: onNewGroup,
          },
        ]}
      >
        <span aria-hidden="true">⋯</span>
        {badge(failing + fell, 'more-badge')}
      </Menu>
    </div>
  );
}
