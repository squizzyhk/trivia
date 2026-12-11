import path from 'node:path';
import { isFileServingAllowed, normalizePath, resolveConfig } from 'vite';
import { expect, it } from 'vitest';

it('allows browser dependencies, not private files, in the LAN development configuration', async () => {
  const config = await resolveConfig({ mode: 'development', logLevel: 'silent' }, 'serve');
  const allowed = (file: string) => isFileServingAllowed(config, `/@fs/${normalizePath(path.resolve(file))}`);
  expect(allowed('src/client/main.tsx')).toBe(true);
  expect(allowed('src/client/surfaces/dev/practice-questions.ts')).toBe(true);
  for (const file of ['src/shared/content/demo-night.ts', 'src/server/index.ts', 'tests/e2e.test.ts',
    'src/shared/formats/wall/logic.test.ts', 'scripts/bots.ts', 'docs/demo-script.md',
    '.data/room-SQUIZ.json', '.data/host-pin', '.env', 'node_modules/.vitest-cache/example']) {
    expect(allowed(file), file).toBe(false);
  }
});
