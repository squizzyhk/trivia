/**
 * Landing page (`/`) — Quiplash-meets-16-bit arcade title screen with three bold surface portals.
 * Responsive from 360px portrait phones to 1920x1080 venue TV displays.
 */

import type React from 'react';
import { useEffect, useState } from 'react';
import { BRAND } from '../../../shared/brand';
import { Logo } from '../../components/Logo';
import {
  PixelIconDeck,
  PixelIconPhone,
  PixelIconTv,
  PixelMascot,
  PixelSpark,
} from '../../components/PixelArt';
import { fetchServerInfo } from '../../lib/socket';

interface SurfaceRoute {
  href: string;
  slot: string;
  badge: string;
  label: string;
  detail: string;
  cta: string;
  stripeClass: string;
  badgeClass: string;
  ctaBgClass: string;
  shadowHex: string;
  tiltClass: string;
  icon: React.ReactNode;
}

const ROUTES: readonly SurfaceRoute[] = [
  {
    href: '/host',
    slot: 'P1 · DECK',
    badge: 'Laptop / Tablet',
    label: 'Host Console',
    detail: 'Run the night, control the clocks, review answers, and manage teams.',
    cta: 'Open Host Console',
    stripeClass: 'bg-brand-gold text-ink-black',
    badgeClass: 'bg-brand-gold text-ink-black -rotate-1',
    ctaBgClass: 'bg-brand-gold text-ink-black group-hover:bg-brand-gold-bright',
    shadowHex: '#ffd426',
    tiltClass: 'md:hover:-rotate-1',
    icon: <PixelIconDeck className="w-10 h-10 sm:w-12 sm:h-12 shrink-0" />,
  },
  {
    href: '/display',
    slot: 'TV · STAGE',
    badge: '16:9 Pub TV',
    label: 'Venue Display',
    detail: 'Full-screen venue view with QR join code, live clues, maps, and podium.',
    cta: 'Open Venue Display',
    stripeClass: 'bg-brand-teal text-ink-black',
    badgeClass: 'bg-brand-teal text-ink-black rotate-1',
    ctaBgClass: 'bg-brand-teal text-ink-black group-hover:bg-[#6ef7eb]',
    shadowHex: '#18e6d5',
    tiltClass: 'md:hover:rotate-1',
    icon: <PixelIconTv className="w-10 h-10 sm:w-12 sm:h-12 shrink-0" />,
  },
  {
    href: '/play',
    slot: 'PAD · PLAY',
    badge: 'Table Phone',
    label: 'Join as Team',
    detail: 'One controller per table. Scan the TV QR or enter the room code to play.',
    cta: 'Join a Table',
    stripeClass: 'bg-brand-green text-ink-black',
    badgeClass: 'bg-brand-green text-ink-black -rotate-1',
    ctaBgClass: 'bg-brand-green text-ink-black group-hover:bg-[#78f58a]',
    shadowHex: '#3ce856',
    tiltClass: 'md:hover:-rotate-1',
    icon: <PixelIconPhone className="w-10 h-10 sm:w-12 sm:h-12 shrink-0" />,
  },
];

export function HomePage() {
  const [roomCode, setRoomCode] = useState<string>(BRAND.defaultRoomCode);

  useEffect(() => {
    let active = true;
    void fetchServerInfo().then((info) => {
      if (active && info.roomCode) {
        setRoomCode(info.roomCode);
      }
    });
    return () => {
      active = false;
    };
  }, []);

  return (
    <main className="relative min-h-[100dvh] w-full flex flex-col justify-between stage-sunburst text-pub-ink overflow-hidden">
      <div aria-hidden="true" className="pixel-checker-party w-full shrink-0" />
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 pixel-scanlines opacity-35" />

      <div className="relative z-10 flex-1 w-full flex flex-col items-center justify-center px-4 py-8 sm:px-8 sm:py-12 2xl:px-16 2xl:py-16">
        <div className="w-full max-w-5xl 2xl:max-w-6xl flex flex-col items-center gap-8 sm:gap-11 2xl:gap-14 text-center">
          <header className="flex flex-col items-center gap-5">
            {/* Live broadcast marquee strip */}
            <div className="inline-flex flex-wrap items-center justify-center gap-2.5 pixel-frame-sm bg-pub-surface px-4 py-1.5 text-xs sm:text-sm">
              <span className="h-2.5 w-2.5 bg-brand-pink border border-ink-black shrink-0" aria-hidden="true" />
              <span className="font-pixel uppercase tracking-wider text-pub-ink">
                {BRAND.defaultVenue}
              </span>
              <span aria-hidden="true" className="font-pixel text-brand-gold">
                //
              </span>
              <span className="inline-flex items-center gap-1.5 font-pixel uppercase text-pub-muted">
                <span>Room</span>
                <strong className="bg-ink-black border border-brand-gold px-2 py-0.5 tracking-[0.2em] text-brand-gold">
                  {roomCode}
                </strong>
              </span>
            </div>

            {/* Expressive title lockup + pixel game-show host buddy */}
            <div className="relative flex flex-col sm:flex-row items-center justify-center gap-3 sm:gap-5">
              <PixelSpark
                color="#ffd426"
                className="hidden md:block absolute -left-10 top-1 w-6 h-6 pixel-twinkle"
              />
              <PixelMascot
                mood="hyped"
                className="w-16 h-16 sm:w-20 sm:h-20 shrink-0 pixel-bob drop-shadow-[4px_4px_0_#090617]"
              />
              <Logo size="lg" showTagline className="items-center sm:items-start" />
              <PixelSpark
                color="#ff3b9a"
                className="hidden md:block absolute -right-11 bottom-3 w-5 h-5 pixel-twinkle"
              />
            </div>
          </header>

          {/* Three chunky arcade cartridge portals */}
          <nav
            aria-label="Choose a surface"
            className="grid grid-cols-1 md:grid-cols-3 gap-6 sm:gap-6 2xl:gap-8 w-full"
          >
            {ROUTES.map((route) => (
              <a
                key={route.href}
                href={route.href}
                style={{ '--portal-shadow': route.shadowHex } as React.CSSProperties}
                className={[
                  'group flex flex-col justify-between pixel-portal bg-pub-surface hover:bg-[#2c2069] text-left focus-visible:outline-3 focus-visible:outline-offset-4 focus-visible:outline-brand-gold min-h-[180px] sm:min-h-[240px] 2xl:min-h-[300px]',
                  route.tiltClass,
                ].join(' ')}
              >
                <div>
                  {/* Cartridge label stripe */}
                  <div
                    className={[
                      'flex items-center justify-between gap-2 border-b-[3px] border-ink-black px-4 py-1.5 font-pixel text-[10px] sm:text-[11px] font-bold uppercase tracking-widest',
                      route.stripeClass,
                    ].join(' ')}
                  >
                    <span>{route.slot}</span>
                    <span className="inline-flex gap-1" aria-hidden="true">
                      <span className="h-2 w-2 bg-ink-black/80" />
                      <span className="h-2 w-2 bg-ink-black/40" />
                    </span>
                  </div>

                  <div className="p-5 sm:p-6 2xl:p-8">
                    <div className="flex items-start justify-between gap-3">
                      <span
                        className={[
                          'inline-flex items-center pixel-tag px-2.5 py-1 font-pixel text-[10px] sm:text-[11px] font-bold uppercase tracking-wider leading-none',
                          route.badgeClass,
                        ].join(' ')}
                      >
                        {route.badge}
                      </span>
                      {route.icon}
                    </div>
                    <h2 className="mt-4 font-display text-3xl sm:text-3xl 2xl:text-4xl text-pub-ink leading-none pixel-shadow">
                      {route.label}
                    </h2>
                    <p className="mt-2.5 text-sm sm:text-base 2xl:text-xl text-pub-muted leading-snug font-medium">
                      {route.detail}
                    </p>
                  </div>
                </div>

                {/* Chunky action footer strip */}
                <div
                  className={[
                    'border-t-[3px] border-ink-black px-5 py-3 sm:px-6 2xl:px-8 2xl:py-4 flex items-center justify-between gap-2 font-pixel text-xs sm:text-sm 2xl:text-base font-bold uppercase tracking-wider transition-colors',
                    route.ctaBgClass,
                  ].join(' ')}
                >
                  <span>{route.cta}</span>
                  <span
                    aria-hidden="true"
                    className="transition-transform duration-75 group-hover:translate-x-1.5"
                  >
                    ▶
                  </span>
                </div>
              </a>
            ))}
          </nav>

          {/* Retro dev cartridge banner */}
          <div className="pixel-frame-sm bg-[#1b1342] px-5 py-2.5 inline-flex flex-wrap items-center justify-center gap-2 text-xs sm:text-sm text-pub-muted">
            <span className="pixel-tag bg-brand-pink text-pub-ink font-pixel text-[10px] font-bold uppercase px-2 py-0.5">
              SANDBOX
            </span>
            <span>Testing formats offline? Open the</span>
            <a
              href="/dev"
              className="font-pixel text-xs text-brand-gold underline decoration-2 underline-offset-4 hover:text-brand-gold-bright"
            >
              /dev format playground
            </a>
            <span>.</span>
          </div>
        </div>
      </div>

      <div aria-hidden="true" className="pixel-checker w-full shrink-0" />
    </main>
  );
}
