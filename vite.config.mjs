/**
 * Rubra VPS: Interface build configuration.
 *
 * @author Bypass-dev
 * @copyright 2026 Bypass-dev
 * @license MIT
 */
import { defineConfig } from 'vite';

export default defineConfig({
  base: './',
  build: {
    // Inlined fonts would be blocked by the Content Security Policy.
    assetsInlineLimit: 0,
    rolldownOptions: {
      onLog(level, log, handler) {
        const modulePath = (log.id ?? log.loc?.file ?? '').replaceAll('\\', '/');
        // Electron renders this bundle entirely on the client.
        if (level === 'warn' && log.code === 'MODULE_LEVEL_DIRECTIVE' &&
            /(?:^|\/)node_modules\/framer-motion\//.test(modulePath) &&
            log.message.includes('"use client"')) return;
        handler(level, log);
      }
    }
  }
});
