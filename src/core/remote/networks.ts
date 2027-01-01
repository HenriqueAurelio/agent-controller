import os from 'node:os';
import type { RemoteNetwork } from '@shared/remote';

type Interfaces = ReturnType<typeof os.networkInterfaces>;

/** Adapters of virtual machines and containers: a phone never reaches the computer by them. */
const VIRTUAL = /vEthernet|hyper-v|wsl|docker|virtualbox|vmware|vmnet|^br-|^veth|^virbr/i;

const isTailscale = (ip: string) => {
  const [a, b] = ip.split('.').map(Number);
  return a === 100 && b! >= 64 && b! <= 127;
};
const isPrivate = (ip: string) => {
  const [a, b] = ip.split('.').map(Number);
  return a === 10 || (a === 192 && b === 168) || (a === 172 && b! >= 16 && b! <= 31);
};

/**
 * The address of this computer in each network the server may listen on. One that is public is
 * never offered: nothing of the app is to be reached from the internet directly.
 */
export function networkAddresses(
  interfaces: Interfaces = os.networkInterfaces(),
): Partial<Record<RemoteNetwork, string>> {
  const found: Partial<Record<RemoteNetwork, string>> = { local: '127.0.0.1' };
  for (const [name, list] of Object.entries(interfaces)) {
    if (VIRTUAL.test(name)) continue;
    for (const item of list ?? []) {
      if (item.internal || item.family !== 'IPv4') continue;
      if (isTailscale(item.address)) found.tailscale ??= item.address;
      else if (isPrivate(item.address)) found.lan ??= item.address;
    }
  }
  return found;
}
