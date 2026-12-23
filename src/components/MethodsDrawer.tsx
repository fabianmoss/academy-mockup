import { useEffect, useRef } from 'react';

export function MethodsDrawer({ open, onClose }: { open: boolean; onClose: () => void }) {
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    closeRef.current?.focus();
    return () => document.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="methods-overlay"
      role="presentation"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <aside
        className="methods-drawer"
        role="dialog"
        aria-modal="true"
        aria-labelledby="methods-title"
      >
        <header className="methods-head">
          <div>
            <span className="methods-kicker">About this repository</span>
            <h2 id="methods-title">About &amp; Methods</h2>
          </div>
          <button
            ref={closeRef}
            type="button"
            className="methods-close"
            onClick={onClose}
            aria-label="Close About & Methods"
          >
            ✕
          </button>
        </header>
        <div className="methods-body">
          <section>
            <h3>Project</h3>
            <p>
              <em>German Music Cultures</em> is an interactive repository and compendium of diverse
              heritages and creativities in a post-migration society. This prototype demonstrates
              how recordings can be presented together with playback-linked signal analyses,
              manual annotations and provenance information. It is a collaboration between the
              Institut für Musikforschung at Julius-Maximilians-Universität Würzburg, CAIDAS, the
              ZPD and the Staatliches Institut für Musikforschung Preußischer Kulturbesitz in
              Berlin.
            </p>
          </section>
          <section>
            <h3>Musical Culture Units (MCUs)</h3>
            <p>
              Items are grouped by provisional Musical Culture Units. In this mockup each current
              tradition has its own editable MCU label; future additions can share an MCU or
              refine its definition. MCU assignments are placeholders and should be reviewed by
              curators.
            </p>
          </section>
          <section>
            <h3>Signal analysis</h3>
            <p>
              The analysis pipeline computes beat and tempo, multi-pitch salience and f0
              candidates, tonal-center estimates, a self-similarity matrix with novelty curve,
              and voice-quality/timbre features. Open <strong>Method details</strong> inside any
              figure for estimator parameters and diagnostics. Estimates are exploratory: check
              the reliability badges and diagnostic strips before drawing conclusions, and treat
              12-TET pitch-class names as approximate references.
            </p>
            <p>
              The Python pipeline in <code>scripts/</code> uses librosa, Essentia and Praat
              (parselmouth); the frontend is built with React, TypeScript and hand-drawn Canvas
              charts.
            </p>
          </section>
          <section>
            <h3>Video &amp; annotations</h3>
            <p>
              Audiovisual items embed the source YouTube clip through the IFrame API while analysis
              runs on a locally extracted audio segment. Annotation timings use local clip time
              (0:00 = source segment start). Current annotations and metadata are placeholders
              demonstrating the interface.
            </p>
          </section>
          <section>
            <h3>Rights, provenance &amp; licences</h3>
            <p>
              Recordings remain the property of their rights holders. Provenance, rights-holder and
              licence fields in this mockup contain placeholders pending editorial review, and
              annotation texts are provisional. The password gate is casual access control only,
              not server-side protection of static assets. Analyses are exploratory and not
              authoritative musicological transcriptions.
            </p>
          </section>
        </div>
      </aside>
    </div>
  );
}
