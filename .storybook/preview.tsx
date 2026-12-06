import type { Preview } from '@storybook/react-vite';
import { withThemeByDataAttribute } from '@storybook/addon-themes';
import 'pretendard/dist/web/variable/pretendardvariable-dynamic-subset.css';
import '../src/styles/tailwind.css';

const preview: Preview = {
  parameters: {
    layout: 'padded',
    backgrounds: { disable: true },
    controls: { expanded: true },
    options: {
      storySort: { order: ['소개', '기초', '컴포넌트', '화면'] },
    },
    viewport: {
      options: {
        mobile: { name: '모바일 (390)', styles: { width: '390px', height: '844px' } },
        tablet: { name: '태블릿 (820)', styles: { width: '820px', height: '1180px' } },
        desktop: { name: '데스크톱 (1440)', styles: { width: '1440px', height: '900px' } },
      },
    },
  },
  decorators: [
    withThemeByDataAttribute({
      themes: { Light: 'light', Dark: 'dark' },
      defaultTheme: 'Light',
      attributeName: 'data-theme',
    }),
  ],
};
export default preview;
