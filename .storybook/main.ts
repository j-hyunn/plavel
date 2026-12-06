import type { StorybookConfig } from '@storybook/react-vite';
import tailwindcss from '@tailwindcss/vite';
import { fileURLToPath } from 'node:url';

const config: StorybookConfig = {
  stories: ['../src/**/*.mdx', '../src/**/*.stories.@(ts|tsx)'],
  addons: ['@storybook/addon-docs', '@storybook/addon-themes'],
  framework: { name: '@storybook/react-vite', options: {} },
  staticDirs: ['../public'],
  core: { disableTelemetry: true },
  async viteFinal(cfg) {
    cfg.plugins = [...(cfg.plugins ?? []), tailwindcss()];
    // shadcn 경로 별칭: @/ = src/ (Next.js 앱과 같음)
    cfg.resolve = { ...cfg.resolve, alias: { ...(cfg.resolve?.alias as object), '@': fileURLToPath(new URL('../src', import.meta.url)) } };
    return cfg;
  },
};
export default config;
