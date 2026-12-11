import os from 'node:os';
import { BRAND } from '../shared/brand';
import type { ServerInfo } from '../shared/protocol';

export interface LanAddressCandidate {
  interfaceName: string;
  address: string;
  mac?: string;
}

const VIRTUAL_IFACE_PATTERN =
  /vethernet|wsl|docker|virtualbox|vmware|hyper-v|vbox|tailscale|zerotier|tun|tap|bridge|utun|lo/i;

const VIRTUAL_MAC_PREFIXES = [
  '0a:00:27', // VirtualBox Host-Only
  '08:00:27', // VirtualBox
  '00:50:56', // VMware
  '00:0c:29', // VMware
  '00:05:69', // VMware
  '00:15:5d', // Hyper-V / WSL
  '52:54:00', // QEMU / KVM
] as const;

function isVirtualMac(mac: string | undefined): boolean {
  if (!mac) return false;
  const normalized = mac.trim().toLowerCase().replace(/-/g, ':');
  return VIRTUAL_MAC_PREFIXES.some((prefix) => normalized.startsWith(prefix));
}

function scoreCandidate(candidate: LanAddressCandidate): number {
  let score = 0;
  const { interfaceName, address, mac } = candidate;

  if (address.startsWith('192.168.')) score += 40;
  else if (address.startsWith('10.')) score += 30;
  else if (/^172\.(1[6-9]|2\d|3[01])\./.test(address)) score += 20;
  else if (address.startsWith('169.254.')) score -= 50;

  if (/^(wi-fi|wifi|wlan|en0|ethernet|eth0)/i.test(interfaceName)) score += 25;
  if (VIRTUAL_IFACE_PATTERN.test(interfaceName)) score -= 40;
  if (isVirtualMac(mac) || address === '192.168.56.1') score -= 60;

  return score;
}

/**
 * Discover non-internal IPv4 LAN addresses from OS network interfaces,
 * ordered with physical LAN interfaces (Wi-Fi / Ethernet, RFC1918) first.
 */
export function getLanAddresses(
  interfaces: NodeJS.Dict<os.NetworkInterfaceInfo[]> = os.networkInterfaces(),
): string[] {
  const candidates: LanAddressCandidate[] = [];
  const seen = new Set<string>();

  for (const [interfaceName, entries] of Object.entries(interfaces)) {
    if (!entries) continue;
    for (const entry of entries) {
      const isIPv4 = entry.family === 'IPv4' || (entry.family as unknown) === 4;
      if (!isIPv4 || entry.internal || !entry.address) continue;
      if (seen.has(entry.address)) continue;
      seen.add(entry.address);
      candidates.push({ interfaceName, address: entry.address, mac: entry.mac });
    }
  }

  candidates.sort((a, b) => scoreCandidate(b) - scoreCandidate(a));

  const nonLinkLocal = candidates.filter((c) => !c.address.startsWith('169.254.'));
  const preferred = nonLinkLocal.length > 0 ? nonLinkLocal : candidates;
  return preferred.map((c) => c.address);
}

export interface BuildServerInfoOptions {
  roomCode: string;
  /** Port where the client web app is reachable (5173 in dev, server port in prod). */
  clientPort: number;
  /** Optional explicit public base URL (`SQUIZ_PUBLIC_URL`). */
  publicUrl?: string;
  /** Optional pre-discovered LAN IPv4 addresses (defaults to `getLanAddresses()`). */
  lanAddresses?: string[];
}

/**
 * Build the `GET /api/info` response payload with team join URLs.
 */
export function buildServerInfo(options: BuildServerInfoOptions): ServerInfo {
  const code = options.roomCode.trim().toUpperCase();
  const query = `/play?room=${encodeURIComponent(code)}`;

  const trimmedPublic = options.publicUrl?.trim();
  if (trimmedPublic) {
    const base = trimmedPublic.replace(/\/+$/, '');
    return {
      roomCode: code,
      joinUrls: [`${base}${query}`],
      brandName: BRAND.name,
    };
  }

  const ips = options.lanAddresses ?? getLanAddresses();
  const joinUrls =
    ips.length > 0
      ? ips.map((ip) => `http://${ip}:${options.clientPort}${query}`)
      : [`http://localhost:${options.clientPort}${query}`];

  return {
    roomCode: code,
    joinUrls,
    brandName: BRAND.name,
  };
}

export interface BootBannerOptions {
  mode: 'dev' | 'prod';
  port: number;
  clientPort: number;
  info: ServerInfo;
  hostPin: string;
  nightTitle: string;
  venue: string;
  clockScale: number;
  restoredFromSnapshot: boolean;
}

/**
 * Render the console boot banner showing brand, room code, host PIN, and join URLs.
 */
export function formatBootBanner(options: BootBannerOptions): string {
  const primaryJoinUrl = options.info.joinUrls[0] ?? `http://localhost:${options.clientPort}/play`;
  const clientBase = `http://localhost:${options.clientPort}`;
  const lines = [
    `${options.info.brandName} server (${options.mode})`,
    `Night:    ${options.nightTitle} — ${options.venue}`,
    `Room:     ${options.info.roomCode}`,
    `Host PIN: ${options.hostPin}`,
    `Join URL: ${primaryJoinUrl}`,
    `Host URL: ${clientBase}/host`,
    `Display:  ${clientBase}/display`,
    `Server:   http://localhost:${options.port}`,
    `Clock:    ${options.clockScale}x (${options.restoredFromSnapshot ? 'restored from .data snapshot' : 'fresh lobby'})`,
  ];

  const width = Math.max(...lines.map((l) => l.length)) + 4;
  const top = `┌${'─'.repeat(width)}┐`;
  const bottom = `└${'─'.repeat(width)}┘`;
  const body = lines.map((line) => `│  ${line.padEnd(width - 4)}  │`);

  return [top, ...body, bottom].join('\n');
}
