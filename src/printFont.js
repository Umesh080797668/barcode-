// D-DIN as data URIs, for print/preview documents that can't load the app's stylesheet
import regular from '../electron/fonts/D-DIN.woff?inline';
import bold from '../electron/fonts/D-DIN-Bold.woff2?inline';

export const PRINT_FONT_CSS = `
  @font-face { font-family: 'D-DIN'; font-weight: 400; src: url(${regular}) format('woff'); }
  @font-face { font-family: 'D-DIN'; font-weight: 500 900; src: url(${bold}) format('woff2'); }
`;
