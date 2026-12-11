/**
 * Host console (`/host`) surface — PIN gate + live host control console.
 * Owned by T12.
 */

import { useCallback, useEffect, useState } from 'react';
import { BRAND } from '../../../shared/brand';
import type { ServerInfo } from '../../../shared/protocol';
import { fetchServerInfo } from '../../lib/socket';
import { clearHostPin, loadHostPin, saveHostPin } from '../../lib/storage';
import { useRoom } from '../../lib/useRoom';
import { HostConsole } from './HostConsole';
import { PinGate } from './PinGate';

function isTransientConnectError(message: string): boolean {
  return /reconnect|reach the server|superseded|disconnected|disposed/i.test(message);
}

export function HostPage() {
  const { view, status, error, serverOffsetMs, connect, disconnect, sendHostAction } =
    useRoom('host', null);

  const [serverInfo, setServerInfo] = useState<ServerInfo | null>(null);
  const [pinError, setPinError] = useState<string | null>(null);

  // Fetch room code and LAN join URLs on mount, then auto-connect if a host PIN is saved.
  useEffect(() => {
    let active = true;

    void fetchServerInfo().then((info) => {
      if (!active) return;
      setServerInfo(info);

      const savedPin = loadHostPin();
      if (!savedPin) return;

      void connect({ code: info.roomCode, pin: savedPin }).then((ack) => {
        if (!active) return;
        if (!ack.ok) {
          if (!isTransientConnectError(ack.error)) {
            clearHostPin();
          }
          setPinError(ack.error);
        }
      });
    });

    return () => {
      active = false;
    };
  }, [connect]);

  const handlePinSubmit = useCallback(
    async (roomCode: string, pin: string) => {
      setPinError(null);
      const ack = await connect({ code: roomCode, pin });
      if (ack.ok) {
        saveHostPin(pin);
      } else {
        if (!isTransientConnectError(ack.error)) {
          clearHostPin();
        }
        setPinError(ack.error);
      }
    },
    [connect],
  );

  const handleSignOut = useCallback(() => {
    clearHostPin();
    setPinError(null);
    disconnect();
  }, [disconnect]);

  if (!view) {
    return (
      <PinGate
        defaultRoomCode={serverInfo?.roomCode ?? BRAND.defaultRoomCode}
        status={status}
        error={pinError ?? error}
        onSubmit={handlePinSubmit}
      />
    );
  }

  return (
    <HostConsole
      view={view}
      status={status}
      serverOffsetMs={serverOffsetMs}
      serverInfo={serverInfo}
      onAction={sendHostAction}
      onSignOut={handleSignOut}
    />
  );
}
