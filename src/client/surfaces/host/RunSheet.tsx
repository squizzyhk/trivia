/**
 * Run sheet sidebar showing every round and question with done / current / upcoming status.
 */

import { FORMAT_META } from '../../../shared/formats/index';
import type { Phase, RunSheetRound } from '../../../shared/types';
import { Panel } from '../../components/Panel';

export interface RunSheetProps {
  rounds: RunSheetRound[];
  phase: Phase;
}

export function RunSheet({ rounds, phase }: RunSheetProps) {
  const totalQuestions = rounds.reduce((sum, r) => sum + r.questions.length, 0);
  const doneQuestions = rounds.reduce(
    (sum, r) => sum + r.questions.filter((q) => q.status === 'done').length,
    0,
  );
  const progressPct =
    totalQuestions > 0 ? Math.round((doneQuestions / totalQuestions) * 100) : 0;

  return (
    <Panel
      title="Run Sheet"
      subtitle={`${doneQuestions}/${totalQuestions} questions complete`}
      padding="sm"
    >
      {/* Segmented arcade meter */}
      <div className="mb-3 h-3 w-full overflow-hidden border-2 border-ink-black bg-[#100b29] shadow-[inset_2px_2px_0_0_#090617]">
        <div
          className="h-full pixel-meter-fill transition-all duration-200"
          style={{ width: `${phase === 'final' ? 100 : progressPct}%` }}
        />
      </div>

      <ol className="flex flex-col gap-2">
        {rounds.map((round) => {
          const isCurrent = round.status === 'current';
          const isDone = round.status === 'done';

          return (
            <li
              key={round.id}
              data-round-status={round.status}
              className={[
                'border-2 border-ink-black px-3 py-2.5 transition-colors',
                isCurrent
                  ? 'bg-[#34267c] shadow-[inset_3px_0_0_0_#ffd426,3px_3px_0_0_#090617]'
                  : isDone
                    ? 'bg-[#19153c] shadow-[inset_3px_0_0_0_#3ce856]'
                    : 'bg-[#161036]',
              ].join(' ')}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <span
                    aria-hidden="true"
                    className={[
                      'inline-flex h-5 w-5 shrink-0 items-center justify-center border border-ink-black font-pixel text-[10px] font-bold',
                      isDone
                        ? 'bg-brand-green text-ink-black'
                        : isCurrent
                          ? 'bg-brand-gold text-ink-black'
                          : 'bg-pub-elevated text-pub-muted',
                    ].join(' ')}
                  >
                    {isDone ? '✓' : round.index + 1}
                  </span>
                  <span
                    className={[
                      'text-sm font-bold truncate',
                      isCurrent
                        ? 'text-pub-ink'
                        : isDone
                          ? 'text-pub-ink/80'
                          : 'text-pub-muted',
                    ].join(' ')}
                  >
                    {round.name}
                  </span>
                </div>

                <span
                  className={[
                    'shrink-0 font-pixel text-[9px] font-bold uppercase tracking-wider',
                    isCurrent
                      ? 'text-brand-gold'
                      : isDone
                        ? 'text-brand-green'
                        : 'text-pub-muted/75',
                  ].join(' ')}
                >
                  {round.status}
                </span>
              </div>

              {round.questions.length > 0 && (
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {round.questions.map((q) => {
                    const meta = FORMAT_META[q.kind];
                    return (
                      <span
                        key={q.id}
                        data-question-status={q.status}
                        title={`${q.label} · ${meta.defaultRoundName} (${q.status})`}
                        className={[
                          'inline-flex items-center gap-1 border border-ink-black px-1.5 py-0.5 font-pixel text-[10px] tabular-nums leading-none',
                          q.status === 'current'
                            ? 'bg-brand-gold text-ink-black font-bold shadow-[2px_2px_0_0_#090617]'
                            : q.status === 'done'
                              ? 'bg-[#173626] text-brand-green'
                              : 'bg-pub-surface text-pub-muted',
                        ].join(' ')}
                      >
                        {q.status === 'done' && <span aria-hidden="true">✓</span>}
                        {q.label}
                      </span>
                    );
                  })}
                </div>
              )}
            </li>
          );
        })}
      </ol>
    </Panel>
  );
}
