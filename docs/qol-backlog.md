# SquizQuiz live-night QOL backlog

Prioritised for a phone-proof, knowledge-based pub night. Opinion, survey, and room-consensus formats stay out of scope. Items marked **shipped** landed in this pass; the rest are deferred on purpose.

## Must

1. **Host-only “next up” cue — shipped.** The console shows the next beat (round rule, or a spoiler-light question cue) so the host can intro it before it hits the TV. Cues are prompts, categories, or round rules only: no answers, accepted aliases, host notes, wall connections, chronology dates, or map targets. Display and team payloads do not receive the field.
2. **Host shortcut help, plus pause and +10s keys — shipped.** `?` opens an overlay (Space / → still advance). `P` pauses or resumes the open clock. `+` or `=` adds 10 seconds. Shortcuts stay inert while typing or while a confirmation dialog is open.
3. **Export night results JSON — shipped.** The host downloads standings, manual adjustments, and per-question points for revealed questions. The file is a scorecard, not the answer key.
4. **Clearer join and reconnect copy — shipped.** Phones say that questions stay on the TV, reloads restore the same table, and a drop does not wipe locked answers. The TV and host banners still say they are reconnecting, and that the night itself has not been reset.

## Should

5. **Optional host sound cues — shipped.** Off until the host turns **Cues** on. A quiet tone plays on that laptop when answers lock, when the answer is revealed, and on the final podium. The TV does not play them, so a demo laptop does not double the sound.
6. **Optional phone haptics — shipped.** Off until the table turns **Buzz** on. A short vibration on a successful lock, a double tap when that table scores on reveal, and a short pattern if they finish first.
7. **Knowledge callouts — shipped.** After reveal (and on round scores / the podium), a full-marks run of 2+ is “N perfect in a row”. A correct Slow Reveal lock on clue 1 is “sharpest lock · first clue”. The host can see a first-clue lock during marking; the TV and phones get it only at reveal. Callouts are team name plus that fact — never the answer.
8. **Final podium motion — shipped.** Rank cards rise once, with a short gold/teal sparkle on the venue TV. `prefers-reduced-motion` disables both.
9. **TV contrast — shipped.** On `/display` only, muted text and borders are lighter so the board reads from across the room. Host and phone surfaces keep the existing palette.
10. **Play-again guidance — shipped.** On the final podium the host is told the reset dialog keeps joined teams ticked, so a second sitting does not start with a rejoin scramble. Export sits in the top bar before that reset.

## Nice (deferred)

11. **TV-synced audio.** A host toggle stored in the room would let the pub TV play the same cues. Deferred so a single-laptop demo does not honk twice, and so the room snapshot format stays unchanged.
12. **Countdown ticks in the last 5 seconds.** Easy to make the room hate. Leave the existing urgent pulse as the only last-seconds signal.
13. **Lock sweep on the TV.** A per-team animation as each phone locks. Pretty, and easy to clutter The Wall and Pin Drop. The lock count strip already does the job.
14. **Host scratchpad.** A private note field per question. Useful, and a new persisted field for little live-night gain.
15. **PDF scoresheet.** JSON export covers “send the results to the venue”. A printable layout can follow if a pub asks.
16. **Undo last advance.** High regret-saver, and high risk next to the phase machine and the demo-night tests.
17. **Fastest-correct board.** Classic locks do not store a trustworthy timestamp. Slow Reveal’s clue index is the knowledge-based version, and it already ships as the sharpest-lock callout.
18. **Between-round house timer.** A “back in 5” clock for the bar. Not needed to run the built-in night.
19. **Larger host teleprompter.** Next-up is the prep line. A full-screen read-aloud mode can wait.
20. **Custom night upload, multi-room, theme switch.** Out of prototype scope (content is code; one room; the pub palette is the product).
21. **Answer-key export.** Deliberately not shipped. The host laptop should not write the bank into a file that gets emailed around the pub.

`/dev` practice mode already exists and was left as-is.
