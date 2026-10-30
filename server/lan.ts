import { networkInterfaces } from 'node:os';

const WIFI = /wi-?fi|wlan|wireless/i;

/**
 * This laptop's addresses on the local network, Wi-Fi first (that's the one phones use).
 * ponytail: skips 192.168.56.x, VirtualBox's built-in adapter; other virtual adapters would still be listed.
 */
export function lanAddresses(): string[] {
  return Object.entries(networkInterfaces())
    .flatMap(([name, list]) =>
      (list ?? [])
        .filter((a) => a.family === 'IPv4' && !a.internal && !a.address.startsWith('192.168.56.'))
        .map((a) => ({ name, address: a.address })),
    )
    .sort((a, b) => Number(WIFI.test(b.name)) - Number(WIFI.test(a.name)))
    .map((a) => a.address);
}
