import { describe, it, expect } from 'vitest';
import net from 'node:net';
import { parseLsofOutput } from '../tools/process-posix.js';
import { findPortOwners, killProcess, openTerminal } from '../tools/process.js';
import type { KillSignal } from '../tools/types.js';

function listenOnEphemeral(): Promise<{ server: net.Server; port: number }> {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      if (!address || typeof address === 'string') {
        reject(new Error('Unexpected server address'));
        return;
      }
      resolve({ server, port: address.port });
    });
  });
}

function closeServer(server: net.Server): Promise<void> {
  return new Promise((resolve) => server.close(() => resolve()));
}

describe('parseLsofOutput', () => {
  it('groups listeners by PID and collects multiple addresses', () => {
    const output = [
      'p100',
      'cnode',
      'Llykos',
      'f20',
      'PTCP',
      'n127.0.0.1:3000',
      'f21',
      'PTCP',
      'n[::1]:3000',
      'p200',
      'cpython3',
      'Lroot',
      'f5',
      'PTCP',
      'n*:8080',
    ].join('\n');

    expect(parseLsofOutput(output)).toEqual([
      {
        pid: 100,
        command: 'node',
        user: 'lykos',
        addresses: ['127.0.0.1:3000', '[::1]:3000'],
      },
      { pid: 200, command: 'python3', user: 'root', addresses: ['*:8080'] },
    ]);
  });

  it('falls back to unknown for missing command and user', () => {
    const output = 'p300\nf3\nPTCP\nn*:5000';
    expect(parseLsofOutput(output)).toEqual([
      { pid: 300, command: 'unknown', user: 'unknown', addresses: ['*:5000'] },
    ]);
  });

  it('returns an empty list for empty output', () => {
    expect(parseLsofOutput('')).toEqual([]);
  });
});

describe('port owner lookup', () => {
  const isSupported = process.platform === 'darwin' || process.platform === 'linux';

  it('rejects invalid port numbers', async () => {
    expect((await findPortOwners(0)).success).toBe(false);
    expect((await findPortOwners(65536)).success).toBe(false);
    expect((await findPortOwners(1.5)).success).toBe(false);
  });

  it('finds the current process listening on an ephemeral port', async () => {
    if (!isSupported) return;
    const { server, port } = await listenOnEphemeral();
    try {
      const result = await findPortOwners(port);
      expect(result.success).toBe(true);
      expect(result.port).toBe(port);
      expect(result.selfPid).toBe(process.pid);
      expect(result.owners?.some((owner) => owner.pid === process.pid)).toBe(true);
    } finally {
      await closeServer(server);
    }
  });

  it('reports no owners for a closed port', async () => {
    if (!isSupported) return;
    const { server, port } = await listenOnEphemeral();
    await closeServer(server);
    const result = await findPortOwners(port);
    expect(result.success).toBe(true);
    expect(result.owners).toEqual([]);
  });
});

describe('kill process', () => {
  it('rejects invalid PIDs and protected processes', async () => {
    expect((await killProcess(0, 'SIGTERM')).success).toBe(false);
    expect((await killProcess(-5, 'SIGTERM')).success).toBe(false);
    expect((await killProcess(1, 'SIGTERM')).success).toBe(false);
    expect((await killProcess(process.pid, 'SIGTERM')).success).toBe(false);
    expect((await killProcess(999999, 'SIGKILL' as KillSignal)).success).toBe(false);
  });
});

describe('open terminal', () => {
  it('rejects relative and non-directory paths', async () => {
    expect((await openTerminal('relative/path')).success).toBe(false);
    expect((await openTerminal('/definitely-does-not-exist-ws-open-terminal')).success).toBe(false);
  });
});
