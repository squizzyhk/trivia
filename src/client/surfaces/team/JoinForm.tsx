/**
 * Team join form (`/play`) — phone-first (360px+), keyboard-friendly.
 *
 * Pre-fills room code from the QR link (`?room=...`), validates team name length,
 * uses >= 16px inputs to prevent iOS Safari auto-zoom, and surfaces clear server
 * errors (e.g. taken team name or unknown room code).
 */

import { useEffect, useState } from 'react';
import { BRAND } from '../../../shared/brand';
import { TEAM_NAME_MAX, TEAM_NAME_MIN } from '../../../shared/protocol';
import { Button } from '../../components/Button';

export interface JoinFormProps {
  initialRoomCode?: string;
  initialName?: string;
  error?: string | null;
  submitting?: boolean;
  onJoin: (params: { code: string; name: string }) => void | Promise<void>;
}

export function validateJoinInputs(
  rawCode: string,
  rawName: string,
): { ok: true; code: string; name: string } | { ok: false; error: string } {
  const code = rawCode.trim().toUpperCase();
  const name = rawName.trim();

  if (!code) {
    return { ok: false, error: 'Enter the room code shown on the big screen.' };
  }
  if (name.length < TEAM_NAME_MIN) {
    return {
      ok: false,
      error: `Team name must be at least ${TEAM_NAME_MIN} characters.`,
    };
  }
  if (name.length > TEAM_NAME_MAX) {
    return {
      ok: false,
      error: `Team name must be at most ${TEAM_NAME_MAX} characters.`,
    };
  }

  return { ok: true, code, name };
}

export function JoinForm({
  initialRoomCode = BRAND.defaultRoomCode,
  initialName = '',
  error = null,
  submitting = false,
  onJoin,
}: JoinFormProps) {
  const [code, setCode] = useState(() => initialRoomCode.trim().toUpperCase());
  const [name, setName] = useState(initialName);
  const [codeDirty, setCodeDirty] = useState(false);
  const [nameDirty, setNameDirty] = useState(false);
  const [validationError, setValidationError] = useState<string | null>(null);

  useEffect(() => {
    if (!codeDirty && initialRoomCode.trim()) {
      setCode(initialRoomCode.trim().toUpperCase());
    }
  }, [initialRoomCode, codeDirty]);

  useEffect(() => {
    if (!nameDirty && initialName) {
      setName(initialName);
    }
  }, [initialName, nameDirty]);

  const activeError = validationError ?? error;
  const trimmedNameLen = name.trim().length;

  return (
    <form
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        const checked = validateJoinInputs(code, name);
        if (!checked.ok) {
          setValidationError(checked.error);
          return;
        }
        setValidationError(null);
        void onJoin({ code: checked.code, name: checked.name });
      }}
      className="flex flex-col gap-3.5"
    >
      <label className="flex flex-col gap-1.5 text-left">
        <span className="font-pixel text-[10px] font-bold uppercase tracking-wider text-brand-gold">
          Room code
        </span>
        <input
          name="roomCode"
          type="text"
          value={code}
          disabled={submitting}
          autoComplete="off"
          autoCorrect="off"
          autoCapitalize="characters"
          spellCheck={false}
          enterKeyHint="next"
          maxLength={24}
          onChange={(e) => {
            setCodeDirty(true);
            setCode(e.target.value.toUpperCase());
            setValidationError(null);
          }}
          placeholder={BRAND.defaultRoomCode}
          className="w-full min-h-12 pixel-well px-3.5 py-2.5 text-base font-pixel tracking-[0.22em] text-brand-gold uppercase placeholder:text-pub-muted/50 focus:outline-none disabled:opacity-60"
        />
      </label>

      <label className="flex flex-col gap-1.5 text-left">
        <span className="flex items-center justify-between font-pixel text-[10px] font-bold uppercase tracking-wider text-brand-teal">
          <span>Team name</span>
          <span className="font-mono text-[11px] font-bold tabular-nums text-pub-muted">
            {trimmedNameLen}/{TEAM_NAME_MAX}
          </span>
        </span>
        <input
          name="teamName"
          type="text"
          value={name}
          disabled={submitting}
          autoComplete="off"
          autoCorrect="off"
          enterKeyHint="go"
          minLength={TEAM_NAME_MIN}
          maxLength={TEAM_NAME_MAX}
          onChange={(e) => {
            setNameDirty(true);
            setName(e.target.value);
            setValidationError(null);
          }}
          placeholder="e.g. Quizzy Rascals"
          className="w-full min-h-12 pixel-well px-3.5 py-2.5 text-base font-semibold text-pub-ink placeholder:text-pub-muted/60 focus:outline-none disabled:opacity-60"
        />
      </label>

      <p className="border-l-[3px] border-brand-pink bg-[#150f36] px-3 py-2 text-xs leading-relaxed text-pub-muted">
        Questions stay on the TV. This phone only locks answers in. If the page reloads,{' '}
        {BRAND.name} puts you back on the same table.
      </p>

      {activeError && (
        <div
          role="alert"
          className="pixel-tag bg-[#3c1121] ![border-color:#ff385c] px-3 py-2 text-sm font-semibold leading-snug text-[#ff9bb0]"
        >
          {activeError}
        </div>
      )}

      <Button type="submit" variant="primary" size="lg" fullWidth disabled={submitting}>
        {submitting ? 'Joining…' : 'Join table'}
      </Button>
    </form>
  );
}
