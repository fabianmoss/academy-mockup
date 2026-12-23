import type { ReactNode } from 'react';

export type BadgeTone = 'good' | 'warn' | 'neutral';
export type DiagItem = { label: string; value: string; warn?: boolean };
export type FigureTab = { number: number; title: string };

export function FigureTabs({
  tabs,
  active,
  onSelect,
}: {
  tabs: FigureTab[];
  active: number;
  onSelect: (n: number) => void;
}) {
  return (
    <div className="fig-tabs" role="tablist" aria-label="Analysis figures">
      {tabs.map((tab) => {
        const isActive = active === tab.number;
        return (
          <button
            key={tab.number}
            id={`figure-tab-${tab.number}`}
            type="button"
            role="tab"
            className={`fig-tab ${isActive ? 'active' : ''}`}
            aria-selected={isActive}
            aria-controls={`figure-body-${tab.number}`}
            tabIndex={isActive ? 0 : -1}
            onClick={() => onSelect(tab.number)}
            onKeyDown={(e) => {
              if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
              e.preventDefault();
              const idx = tabs.findIndex((t) => t.number === tab.number);
              const dir = e.key === 'ArrowRight' ? 1 : -1;
              const next = tabs[(idx + dir + tabs.length) % tabs.length];
              onSelect(next.number);
              requestAnimationFrame(() =>
                document.getElementById(`figure-tab-${next.number}`)?.focus(),
              );
            }}
          >
            <span className="fig-tab-title">{tab.title}</span>
          </button>
        );
      })}
    </div>
  );
}

export function Figure({
  number,
  badge,
  tone = 'neutral',
  caption,
  method,
  diagnostics,
  active,
  children,
}: {
  number: number;
  badge?: string;
  tone?: BadgeTone;
  caption: ReactNode;
  method: string;
  diagnostics?: DiagItem[];
  active: boolean;
  children: ReactNode;
}) {
  if (!active) return null;
  const bodyId = `figure-body-${number}`;
  return (
    <figure
      className="figure-card open"
      id={bodyId}
      role="tabpanel"
      aria-labelledby={`figure-tab-${number}`}
    >
      <figcaption>
        <div className="fig-head">
          <span className="fig-num">Figure {number}</span>
          <div className="fig-head-right">
            {badge && <span className={`badge ${tone}`}>{badge}</span>}
          </div>
        </div>
        <p className="fig-caption">{caption}</p>
      </figcaption>
      <div className="fig-body">{children}</div>
      {diagnostics && diagnostics.length > 0 && (
        <div className="diag-row" aria-label="Estimator diagnostics">
          {diagnostics.map((d) => (
            <span key={d.label} className={`diag-item ${d.warn ? 'warn' : ''}`}>
              <span className="diag-label">{d.label}</span>
              <span className="diag-value">{d.value}</span>
            </span>
          ))}
        </div>
      )}
      <details className="fig-method-details">
        <summary>Method details</summary>
        <p>{method}</p>
      </details>
    </figure>
  );
}
