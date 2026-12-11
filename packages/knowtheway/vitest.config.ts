import { defineConfig, type Plugin } from 'vitest/config';

// Matches the tsup `.css: text` loader: a CSS import resolves to its source as a string.
const cssAsText: Plugin = {
  name: 'ktw-css-as-text',
  enforce: 'pre',
  async resolveId(source, importer) {
    if (!source.endsWith('.css')) return null;
    const resolved = await this.resolve(source, importer, { skipSelf: true });
    return resolved ? `${resolved.id}?raw` : null;
  },
};

export default defineConfig({
  plugins: [cssAsText],
  test: {
    environment: 'jsdom',
    include: ['test/**/*.test.ts'],
  },
});
