// The spend screen: what each session, task, model and kind of work spent, in tokens and in
// estimated dollars, read from the conversation files of the agents.
import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import {
  totalTokens,
  USAGE_PERIODS,
  type UsagePeriod,
  type UsageReport,
  type UsageTotals,
} from '@shared/usage';
import { errorMessage } from '../lib/format';
import { useT } from '../lib/i18n';
import { useAppState } from '../lib/store';

interface Props {
  onClose(): void;
  /** Opens a session that is still in the list. */
  onOpen(id: string): void;
}

type Metric = 'cost' | 'tokens';

/** While the screen is open, the numbers follow the agents at this pace. */
const REFRESH_MS = 30_000;
/** Sessions listed; the rest add up in the totals above. */
const SESSION_ROWS = 20;

interface Row {
  key: string;
  label: string;
  meta?: string;
  tag?: string;
  totals: UsageTotals;
  onClick?: () => void;
}

export function UsageView({ onClose, onOpen }: Props) {
  const t = useT();
  const language = useAppState((s) => s.prefs.language);
  const [period, setPeriod] = useState<UsagePeriod>('7d');
  const [metric, setMetric] = useState<Metric | null>(null);
  const [report, setReport] = useState<UsageReport | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const root = useRef<HTMLElement>(null);

  const load = useCallback(() => {
    setLoading(true);
    window.api
      .invoke('usage:report', period)
      .then((r) => {
        setReport(r);
        setError(null);
      })
      .catch((err) => setError(errorMessage(err)))
      .finally(() => setLoading(false));
  }, [period]);

  useEffect(() => root.current?.focus(), []);
  useEffect(() => {
    load();
    const timer = setInterval(load, REFRESH_MS);
    return () => clearInterval(timer);
  }, [load]);

  const fmt = useMemo(() => {
    const compact = new Intl.NumberFormat(language, {
      notation: 'compact',
      maximumFractionDigits: 1,
    });
    const usd = new Intl.NumberFormat(language, {
      style: 'currency',
      currency: 'USD',
      maximumFractionDigits: 2,
      minimumFractionDigits: 2,
    });
    const pct = new Intl.NumberFormat(language, { style: 'percent', maximumFractionDigits: 0 });
    return {
      tokens: (n: number) => compact.format(Math.round(n)),
      cost: (n: number) => (n > 0 && n < 0.01 ? `< ${usd.format(0.01)}` : usd.format(n)),
      pct: (n: number) => pct.format(n),
    };
  }, [language]);

  // Dollars rank the rows when something has a price; with only unpriced models, tokens do.
  const shown: Metric = metric ?? (report && report.total.costUsd > 0 ? 'cost' : 'tokens');
  const valueOf = (totals: UsageTotals) =>
    shown === 'cost' ? totals.costUsd : totalTokens(totals);
  const format = (value: number) => (shown === 'cost' ? fmt.cost(value) : fmt.tokens(value));
  const costText = (totals: UsageTotals) =>
    totals.costUsd > 0 || !totals.unpricedTokens ? fmt.cost(totals.costUsd) : t('usage.unpriced');
  const display = (totals: UsageTotals) =>
    shown === 'cost' ? costText(totals) : fmt.tokens(totalTokens(totals));
  const tooltip = (label: string, totals: UsageTotals) =>
    t('usage.tooltip', {
      label,
      tokens: fmt.tokens(totalTokens(totals)),
      input: fmt.tokens(totals.input),
      cache: fmt.tokens(totals.cacheRead + totals.cacheWrite),
      output: fmt.tokens(totals.output),
      cost: costText(totals),
    });

  const onKey = (event: KeyboardEvent) => {
    if (event.key === 'Escape') {
      event.stopPropagation();
      onClose();
    }
  };

  const clearClosed = () => {
    void window.api.invoke('usage:clearClosed').then(load);
  };

  const total = report?.total;
  const empty = report && report.total.requests === 0;

  return (
    <section
      ref={root}
      className="board usage-view"
      aria-label={t('usage.title')}
      tabIndex={-1}
      data-testid="usage-view"
      onKeyDown={onKey}
    >
      <header className="board-header">
        <h2>{t('usage.title')}</h2>
        <div className="overview-filters" role="radiogroup" aria-label={t('usage.period')}>
          {USAGE_PERIODS.map((value) => (
            <button
              key={value}
              role="radio"
              aria-checked={period === value}
              className={period === value ? 'active' : ''}
              data-testid={`usage-period-${value}`}
              onClick={() => setPeriod(value)}
            >
              {t(`usage.period.${value}`)}
            </button>
          ))}
        </div>
        <div className="overview-filters" role="radiogroup" aria-label={t('usage.metric')}>
          {(['cost', 'tokens'] as const).map((value) => (
            <button
              key={value}
              role="radio"
              aria-checked={shown === value}
              className={shown === value ? 'active' : ''}
              data-testid={`usage-metric-${value}`}
              onClick={() => setMetric(value)}
            >
              {value === 'cost' ? t('usage.col.cost') : t('usage.col.tokens')}
            </button>
          ))}
        </div>
        <span className="pulls-spacer" />
        {loading && <span className="muted usage-loading">{t('usage.loading')}</span>}
        <button onClick={load} disabled={loading} data-testid="usage-refresh">
          {t('usage.refresh')}
        </button>
        <button
          onClick={clearClosed}
          title={t('usage.clearClosedHint')}
          disabled={!report?.sessions.some((s) => !s.open)}
          data-testid="usage-clear-closed"
        >
          {t('usage.clearClosed')}
        </button>
        <button
          className="icon-button"
          aria-label={t('usage.close')}
          title={t('usage.close')}
          onClick={onClose}
        >
          ×
        </button>
      </header>
      {error && (
        <p className="board-note error" role="alert">
          {error}
        </p>
      )}
      <div className="usage-body">
        {empty && (
          <p className="muted usage-empty" data-testid="usage-empty">
            {t('usage.empty')}
          </p>
        )}
        {total && !empty && report && (
          <>
            <div className="usage-tiles" data-testid="usage-tiles">
              <Tile label={t('usage.tile.cost')} testId="usage-total-cost">
                {fmt.cost(total.costUsd)}
                {total.unpricedTokens > 0 && (
                  <small>
                    {t('usage.tile.unpriced', { tokens: fmt.tokens(total.unpricedTokens) })}
                  </small>
                )}
              </Tile>
              <Tile label={t('usage.tile.tokens')} testId="usage-total-tokens">
                {fmt.tokens(totalTokens(total))}
                <small>
                  {t('usage.col.output')}: {fmt.tokens(total.output)}
                </small>
              </Tile>
              <Tile label={t('usage.tile.cache')}>
                {fmt.pct(totalTokens(total) ? total.cacheRead / totalTokens(total) : 0)}
                <small>{fmt.tokens(total.cacheRead)}</small>
              </Tile>
              <Tile label={t('usage.tile.requests')}>{fmt.tokens(total.requests)}</Tile>
              {report.planUsedPct !== null && (
                <Tile label={t('usage.tile.plan')}>
                  {t('usage.tile.planValue', { pct: Math.round(report.planUsedPct) })}
                </Tile>
              )}
            </div>
            <p className="muted usage-note">{t('usage.costNote')}</p>

            <DayChart
              title={t('usage.byDay')}
              days={report.days.map((d) => ({
                key: d.day,
                label: new Date(`${d.day}T12:00:00`).toLocaleDateString(language, {
                  day: '2-digit',
                  month: '2-digit',
                }),
                value: valueOf(d.totals),
                tip: tooltip(d.day, d.totals),
              }))}
              format={format}
            />

            <div className="usage-grid">
              <Breakdown
                title={t('usage.bySession')}
                testId="usage-sessions"
                rows={report.sessions.slice(0, SESSION_ROWS).map((s) => ({
                  key: s.id,
                  label: s.name,
                  meta: [s.group, s.models.join(', ')].filter(Boolean).join(' · '),
                  tag: s.open ? undefined : t('usage.closed'),
                  totals: s.totals,
                  onClick: s.open ? () => onOpen(s.id) : undefined,
                }))}
                valueOf={valueOf}
                display={display}
                tooltip={tooltip}
                total={valueOf(total)}
                fmtPct={fmt.pct}
              />
              <Breakdown
                title={t('usage.byPart')}
                hint={t('usage.byPartHint')}
                testId="usage-parts"
                rows={report.parts.map((p) => ({
                  key: p.part,
                  label: t(`usage.part.${p.part}`),
                  totals: p.totals,
                }))}
                valueOf={valueOf}
                display={display}
                tooltip={tooltip}
                total={valueOf(total)}
                fmtPct={fmt.pct}
              />
              <Breakdown
                title={t('usage.byModel')}
                testId="usage-models"
                rows={report.models.map((m) => ({
                  key: m.model,
                  label: m.model,
                  // In dollars the value itself says so.
                  tag: m.priced || shown === 'cost' ? undefined : t('usage.unpriced'),
                  totals: m.totals,
                }))}
                valueOf={valueOf}
                display={display}
                tooltip={tooltip}
                total={valueOf(total)}
                fmtPct={fmt.pct}
              />
              <Breakdown
                title={t('usage.byTask')}
                testId="usage-tasks"
                empty={t('usage.noTasks')}
                rows={report.tasks.map((task) => ({
                  key: task.title,
                  label: task.title,
                  meta:
                    task.sessions === 1
                      ? t('usage.oneSession')
                      : t('usage.sessions', { count: task.sessions }),
                  totals: task.totals,
                }))}
                valueOf={valueOf}
                display={display}
                tooltip={tooltip}
                total={valueOf(total)}
                fmtPct={fmt.pct}
              />
            </div>
          </>
        )}
      </div>
    </section>
  );
}

function Tile({
  label,
  testId,
  children,
}: {
  label: string;
  testId?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="usage-tile" data-testid={testId}>
      <span className="usage-tile-label">{label}</span>
      <span className="usage-tile-value">{children}</span>
    </div>
  );
}

interface BreakdownProps {
  title: string;
  hint?: string;
  testId: string;
  empty?: string;
  rows: Row[];
  valueOf(totals: UsageTotals): number;
  /** The value of a row as it reads: the cost, or tokens, or that it has no price. */
  display(totals: UsageTotals): string;
  tooltip(label: string, totals: UsageTotals): string;
  total: number;
  fmtPct(n: number): string;
}

/** One list of what spent the most, each with a bar the size of its share of the largest. */
function Breakdown({
  title,
  hint,
  testId,
  empty,
  rows,
  valueOf,
  display,
  tooltip,
  total,
  fmtPct,
}: BreakdownProps) {
  const sorted = [...rows].sort((a, b) => valueOf(b.totals) - valueOf(a.totals));
  const max = Math.max(...sorted.map((r) => valueOf(r.totals)), 0);
  return (
    <div className="usage-card" data-testid={testId}>
      <h3 title={hint}>{title}</h3>
      {sorted.length === 0 && empty && <p className="muted">{empty}</p>}
      <ol className="usage-rows">
        {sorted.map((row) => {
          const value = valueOf(row.totals);
          const Tag = row.onClick ? 'button' : 'div';
          return (
            <li key={row.key}>
              <Tag
                className={`usage-row ${row.onClick ? 'clickable' : ''}`}
                title={tooltip(row.label, row.totals)}
                data-testid="usage-row"
                {...(row.onClick && { onClick: row.onClick, type: 'button' as const })}
              >
                <span className="usage-row-label">
                  <span className="usage-row-name">{row.label}</span>
                  {row.tag && <span className="usage-tag">{row.tag}</span>}
                  {row.meta && <span className="usage-row-meta muted">{row.meta}</span>}
                </span>
                <span className="usage-row-value">{display(row.totals)}</span>
                <span className="usage-row-share muted">{total ? fmtPct(value / total) : ''}</span>
                <span className="usage-bar" aria-hidden="true">
                  <span style={{ width: `${max ? (value / max) * 100 : 0}%` }} />
                </span>
              </Tag>
            </li>
          );
        })}
      </ol>
    </div>
  );
}

/** Spend of each day, one column each, oldest on the left. */
function DayChart({
  title,
  days,
  format,
}: {
  title: string;
  days: Array<{ key: string; label: string; value: number; tip: string }>;
  format(value: number): string;
}) {
  const max = Math.max(...days.map((d) => d.value), 0);
  const peak = days.find((d) => d.value === max);
  return (
    <div className="usage-card usage-days" data-testid="usage-days">
      <h3>{title}</h3>
      <div className="usage-day-bars" role="list">
        {days.map((day) => (
          <div
            key={day.key}
            className="usage-day"
            role="listitem"
            title={day.tip}
            aria-label={`${day.label}: ${format(day.value)}`}
          >
            <span className="usage-day-value">{day === peak ? format(day.value) : ''}</span>
            <span className="usage-day-track">
              <span style={{ height: `${max ? Math.max(2, (day.value / max) * 100) : 0}%` }} />
            </span>
            <span className="usage-day-label muted">{day.label}</span>
          </div>
        ))}
      </div>
    </div>
  );
}
