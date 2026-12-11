import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { BRAND } from '../../shared/brand';
import type { ClockState, TeamScore } from '../../shared/types';
import { HomePage } from '../surfaces/home/HomePage';
import { Button } from './Button';
import { ConnectionBadge } from './ConnectionBadge';
import { Countdown } from './Countdown';
import { JoinQR } from './JoinQR';
import { Leaderboard } from './Leaderboard';
import { Logo } from './Logo';
import { Panel } from './Panel';

const SAMPLE_SCORES: TeamScore[] = [
  {
    teamId: 't1',
    teamName: 'Quizzy Rascals',
    rank: 1,
    total: 32,
    roundTotal: 10,
    adjustmentsTotal: 0,
  },
  {
    teamId: 't2',
    teamName: 'Les Quizerables',
    rank: 1,
    total: 32,
    roundTotal: 8,
    adjustmentsTotal: 2,
  },
  {
    teamId: 't3',
    teamName: 'Agatha Quiztie',
    rank: 3,
    total: 24,
    roundTotal: 6,
    adjustmentsTotal: 0,
  },
];

describe('shared UI components and HomePage', () => {
  it('renders Logo with brand name and tagline from BRAND', () => {
    const html = renderToStaticMarkup(<Logo size="tv" showTagline />);
    expect(html).toContain(BRAND.name);
    expect(html).toContain(BRAND.tagline);
  });

  it('renders Countdown whole seconds, warning colour in last 5s, and never negative', () => {
    const now = Date.now();

    const normalClock: ClockState = {
      stageIndex: 0,
      stageCount: 1,
      endsAt: now + 15_000,
      durationMs: 30_000,
    };
    const normalHtml = renderToStaticMarkup(<Countdown clock={normalClock} />);
    expect(normalHtml).toContain('data-urgent="false"');
    expect(normalHtml).toContain('text-brand-gold');

    const urgentClock: ClockState = {
      stageIndex: 0,
      stageCount: 1,
      endsAt: now + 4_200,
      durationMs: 30_000,
    };
    const urgentHtml = renderToStaticMarkup(<Countdown clock={urgentClock} size="tv" />);
    expect(urgentHtml).toContain('data-urgent="true"');
    expect(urgentHtml).toContain('text-brand-red');
    expect(urgentHtml).toMatch(/>[45]s</);

    const expiredClock: ClockState = {
      stageIndex: 0,
      stageCount: 1,
      endsAt: now - 10_000,
      durationMs: 30_000,
    };
    const expiredHtml = renderToStaticMarkup(<Countdown clock={expiredClock} />);
    expect(expiredHtml).toContain('>0s<');
    expect(expiredHtml).not.toMatch(/-\d+s/);
    expect(expiredHtml).toContain('text-brand-red');

    const pausedClock: ClockState = {
      stageIndex: 0,
      stageCount: 1,
      endsAt: now + 10_000,
      durationMs: 30_000,
      pausedRemainingMs: 12_000,
    };
    const pausedHtml = renderToStaticMarkup(<Countdown clock={pausedClock} />);
    expect(pausedHtml).toContain('12s');
    expect(pausedHtml).toContain('Paused');

    const nullHtml = renderToStaticMarkup(<Countdown clock={null} />);
    expect(nullHtml).toContain('--');
  });

  it('renders ConnectionBadge for every status and compact mode', () => {
    for (const status of ['idle', 'connecting', 'live', 'reconnecting', 'error'] as const) {
      const html = renderToStaticMarkup(<ConnectionBadge status={status} />);
      expect(html).toContain(`data-status="${status}"`);
    }
    const compactHtml = renderToStaticMarkup(<ConnectionBadge status="live" compact />);
    expect(compactHtml).not.toContain('>Live<');
    expect(compactHtml).toContain('title="Live"');
  });

  it('renders a scannable JoinQR SVG with room code and URL', () => {
    const url = `http://192.168.1.25:5173/play?room=${BRAND.defaultRoomCode}`;
    const html = renderToStaticMarkup(<JoinQR url={url} roomCode={BRAND.defaultRoomCode} size={240} />);
    expect(html).toContain('<svg');
    expect(html).toContain('<path');
    expect(html).toContain(BRAND.defaultRoomCode);
    expect(html).toContain(url);

    const hiddenUrlHtml = renderToStaticMarkup(
      <JoinQR url={url} roomCode={BRAND.defaultRoomCode} showUrl={false} />,
    );
    expect(hiddenUrlHtml).not.toContain(url);
  });

  it('renders Leaderboard with shared tie ranks, podium, highlight, and round points', () => {
    const html = renderToStaticMarkup(
      <Leaderboard
        scores={SAMPLE_SCORES}
        podium
        variant="tv"
        highlightTeamId="t2"
        showRoundPoints
      />,
    );
    expect(html).toContain('Quizzy Rascals');
    expect(html).toContain('Les Quizerables');
    expect(html).toContain('Agatha Quiztie');
    expect(html).toContain('#1');
    expect(html).toContain('#3');
    expect(html).toContain('You');
    expect(html).toContain('+10');

    const emptyHtml = renderToStaticMarkup(<Leaderboard scores={[]} />);
    expect(emptyHtml).toContain('No teams on the board yet.');
  });

  it('renders Button and Panel preserving frozen prop contracts', () => {
    const html = renderToStaticMarkup(
      <Panel title="Round 1" subtitle="Quick Squiz" tone="accent" headerRight={<span>Live</span>}>
        <Button variant="primary" size="xl" fullWidth>
          Start clock
        </Button>
      </Panel>,
    );
    expect(html).toContain('Round 1');
    expect(html).toContain('Quick Squiz');
    expect(html).toContain('Start clock');
    expect(html).toContain('w-full');
  });

  it('renders HomePage with brand logo, tagline, and links to all surfaces', () => {
    const html = renderToStaticMarkup(<HomePage />);
    expect(html).toContain(BRAND.name);
    expect(html).toContain(BRAND.tagline);
    expect(html).toContain('href="/host"');
    expect(html).toContain('href="/display"');
    expect(html).toContain('href="/play"');
    expect(html).toContain('href="/dev"');
  });
});
