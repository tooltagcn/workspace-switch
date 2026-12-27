import type { ProcessPlatform } from './process-platform.js';

function unsupported(): never {
  throw new Error('Port lookup is not supported on this platform yet');
}

export const win32ProcessPlatform: ProcessPlatform = {
  platform: 'win32',
  async findPortOwners() {
    unsupported();
  },
  killProcess() {
    unsupported();
  },
  async openTerminal() {
    unsupported();
  },
};
