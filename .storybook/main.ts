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
    // next/link·next/navigation이 process.env를 읽음(Vite 브라우저엔 process가 없음)
    cfg.define = { ...cfg.define, 'process.env': {} };
    return cfg;
  },
};
export default config;
