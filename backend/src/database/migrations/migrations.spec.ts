import { readdirSync } from 'node:fs';
import { migrations } from './index.js';

describe('migrations registry', () => {
  it('registers every migration file in index.ts', () => {
    const files = readdirSync(import.meta.dirname).filter(
      (f) => /^\d+-.+\.ts$/.test(f) && !f.endsWith('.spec.ts'),
    );
    const registered = migrations.map((m) => m.name);

    // Generated files are named <timestamp>-<Name>.ts and export class <Name><timestamp>.
    for (const file of files) {
      const [timestamp, name] = file.replace(/\.ts$/, '').split('-');
      expect(
        registered,
        `${file} is not listed in migrations/index.ts`,
      ).toContain(`${name}${timestamp}`);
    }
    expect(migrations).toHaveLength(files.length);
  });
});
