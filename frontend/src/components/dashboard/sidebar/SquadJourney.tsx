import React from 'react';
import type { TeamData, DashboardTab } from '../types';

interface SquadJourneyProps {
  team: TeamData | null;
  onNavigateTab?: (tab: DashboardTab) => void;
}

export default function SquadJourney({ team, onNavigateTab }: SquadJourneyProps) {
  const isPaymentComplete = team?.status === 'confirmed' || team?.status === 'checked_in';
  const isSubmissionComplete = Boolean(team?.submissionProgress?.finalLinks || team?.submission);

  const steps = [
    {
      id: 'registration',
      number: 1,
      title: 'Registration',
      circleState: 'completed' as const,
      badge: {
        text: 'Completed',
        variant: 'success' as const,
      },
      tab: 'team' as DashboardTab,
    },
    {
      id: 'payment',
      number: 2,
      title: 'Payment',
      circleState: isPaymentComplete ? ('completed' as const) : ('pending' as const),
      badge: {
        text: isPaymentComplete ? 'Completed' : 'Pending',
        variant: isPaymentComplete ? ('success' as const) : ('warning' as const),
      },
      tab: 'payment' as DashboardTab,
    },
    {
      id: 'submission',
      number: 3,
      title: 'Submission',
      circleState: isSubmissionComplete ? ('completed' as const) : ('upcoming' as const),
      badge: {
        text: isSubmissionComplete ? 'Submitted' : isPaymentComplete ? 'Not started' : 'Opens after payment',
        variant: isSubmissionComplete ? ('success' as const) : ('muted' as const),
      },
      tab: isPaymentComplete ? ('deliverables' as DashboardTab) : undefined,
    },
    {
      id: 'judging',
      number: 4,
      title: 'Judging',
      circleState: 'upcoming' as const,
      badge: null,
      tab: undefined,
    },
    {
      id: 'results',
      number: 5,
      title: 'Results',
      circleState: 'upcoming' as const,
      badge: null,
      tab: undefined,
    },
  ];

  // In the design, step 1 is completed and the connecting line to step 2 is active (orange).
  // Line 2 -> 3 is active if payment is completed.
  // Line 3 -> 4 is active if submission is completed.
  // Line 4 -> 5 is upcoming.
  const connectors = [
    { active: true },
    { active: isPaymentComplete },
    { active: isSubmissionComplete },
    { active: false },
  ];

  return (
    <section className="squad-journey-card" aria-labelledby="squad-journey-title">
      <div className="squad-journey-header">
        <span className="squad-journey-icon" aria-hidden="true">
          <svg
            width="22"
            height="22"
            viewBox="0 0 24 24"
            fill="none"
            stroke="#6366F1"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z" />
            <polyline points="3.27 6.96 12 12.01 20.73 6.96" />
            <line x1="12" y1="22.08" x2="12" y2="12" />
          </svg>
        </span>
        <h2 id="squad-journey-title" className="squad-journey-title">
          Your Journey
        </h2>
      </div>

      <div className="squad-journey-scroll">
        <ol className="squad-journey-stepper">
          {steps.map((step, index) => {
            const isClickable = Boolean(step.tab && onNavigateTab);

            return (
              <React.Fragment key={step.id}>
                <li
                  className={`squad-journey-step is-${step.circleState}${isClickable ? ' is-clickable' : ''}`}
                  onClick={() => {
                    if (step.tab && onNavigateTab) {
                      onNavigateTab(step.tab);
                    }
                  }}
                  role={isClickable ? 'button' : undefined}
                  tabIndex={isClickable ? 0 : undefined}
                  onKeyDown={(e) => {
                    if (isClickable && (e.key === 'Enter' || e.key === ' ')) {
                      e.preventDefault();
                      step.tab && onNavigateTab && onNavigateTab(step.tab);
                    }
                  }}
                  title={isClickable ? `Go to ${step.title}` : undefined}
                >
                  <div className={`squad-journey-circle is-${step.circleState}`}>
                    {step.number}
                  </div>

                  <span className="squad-journey-step-label">{step.title}</span>

                  {step.badge ? (
                    <span className={`squad-journey-badge is-${step.badge.variant}`}>
                      {step.badge.text}
                    </span>
                  ) : (
                    <span className="squad-journey-badge-spacer" aria-hidden="true" />
                  )}
                </li>

                {index < connectors.length && (
                  <div
                    className={`squad-journey-line${connectors[index].active ? ' is-active' : ''}`}
                    aria-hidden="true"
                  />
                )}
              </React.Fragment>
            );
          })}
        </ol>
      </div>
    </section>
  );
}
