import type os from 'node:os';
import { describe, expect, it } from 'vitest';
import { BRAND } from '../shared/brand';
import { buildServerInfo, formatBootBanner, getLanAddresses } from './lan';

describe('server/lan', () => {
  it('prioritizes physical RFC1918 IPv4 interfaces over virtual and link-local ones', () => {
    const fakeInterfaces: NodeJS.Dict<os.NetworkInterfaceInfo[]> = {
      Loopback: [
        {
          address: '127.0.0.1',
          netmask: '255.0.0.0',
          family: 'IPv4',
          mac: '00:00:00:00:00:00',
          internal: true,
          cidr: '127.0.0.1/8',
        },
      ],
      'vEthernet (WSL)': [
        {
          address: '172.24.16.1',
          netmask: '255.255.240.0',
          family: 'IPv4',
          mac: '00:15:5d:00:00:01',
          internal: false,
          cidr: '172.24.16.1/20',
        },
      ],
      'Wi-Fi': [
        {
          address: 'fe80::1',
          netmask: 'ffff:ffff:ffff:ffff::',
          family: 'IPv6',
          mac: 'aa:bb:cc:dd:ee:ff',
          internal: false,
          cidr: 'fe80::1/64',
          scopeid: 1,
        },
        {
          address: '192.168.1.42',
          netmask: '255.255.255.0',
          family: 'IPv4',
          mac: 'aa:bb:cc:dd:ee:ff',
          internal: false,
          cidr: '192.168.1.42/24',
        },
      ],
      LinkLocal: [
        {
          address: '169.254.10.20',
          netmask: '255.255.0.0',
          family: 'IPv4',
          mac: '11:22:33:44:55:66',
          internal: false,
          cidr: '169.254.10.20/16',
        },
      ],
    };

    const ips = getLanAddresses(fakeInterfaces);
    expect(ips[0]).toBe('192.168.1.42');
    expect(ips).not.toContain('127.0.0.1');
    expect(ips).not.toContain('fe80::1');
    expect(ips).not.toContain('169.254.10.20');
  });

  it('deprioritizes VirtualBox/VMware/Hyper-V host-only adapters even when named Ethernet on Windows', () => {
    const fakeInterfaces: NodeJS.Dict<os.NetworkInterfaceInfo[]> = {
      'Ethernet 5': [
        {
          address: '192.168.56.1',
          netmask: '255.255.255.0',
          family: 'IPv4',
          mac: '0a:00:27:00:00:0c',
          internal: false,
          cidr: '192.168.56.1/24',
        },
      ],
      'Wi-Fi': [
        {
          address: '10.0.0.46',
          netmask: '255.255.255.0',
          family: 'IPv4',
          mac: '2a:3e:da:b1:2c:3c',
          internal: false,
          cidr: '10.0.0.46/24',
        },
      ],
    };

    const ips = getLanAddresses(fakeInterfaces);
    expect(ips[0]).toBe('10.0.0.46');
  });

  it('builds ServerInfo from LAN addresses or explicit SQUIZ_PUBLIC_URL', () => {
    const lanInfo = buildServerInfo({
      roomCode: 'squiz',
      clientPort: 5173,
      lanAddresses: ['192.168.1.10', '10.0.0.5'],
    });
    expect(lanInfo).toEqual({
      roomCode: 'SQUIZ',
      joinUrls: [
        'http://192.168.1.10:5173/play?room=SQUIZ',
        'http://10.0.0.5:5173/play?room=SQUIZ',
      ],
      brandName: BRAND.name,
    });

    const publicInfo = buildServerInfo({
      roomCode: 'SQUIZ',
      clientPort: 3000,
      publicUrl: 'https://pub-night.example.com///',
      lanAddresses: ['192.168.1.10'],
    });
    expect(publicInfo).toEqual({
      roomCode: 'SQUIZ',
      joinUrls: ['https://pub-night.example.com/play?room=SQUIZ'],
      brandName: BRAND.name,
    });

    const fallbackInfo = buildServerInfo({
      roomCode: 'SQUIZ',
      clientPort: 3000,
      lanAddresses: [],
    });
    expect(fallbackInfo.joinUrls).toEqual(['http://localhost:3000/play?room=SQUIZ']);
  });

  it('formats a boot banner with brand name, room code, host PIN, and join URL', () => {
    const info = buildServerInfo({
      roomCode: 'SQUIZ',
      clientPort: 5173,
      lanAddresses: ['192.168.1.10'],
    });
    const banner = formatBootBanner({
      mode: 'dev',
      port: 3001,
      clientPort: 5173,
      info,
      hostPin: '9876',
      nightTitle: `${BRAND.name} Demo Night`,
      venue: BRAND.defaultVenue,
      clockScale: 0.5,
      restoredFromSnapshot: true,
    });

    expect(banner).toContain(BRAND.name);
    expect(banner).toContain('9876');
    expect(banner).toContain('http://192.168.1.10:5173/play?room=SQUIZ');
    expect(banner).toContain('0.5x');
    expect(banner).toContain('restored');
  });
});
