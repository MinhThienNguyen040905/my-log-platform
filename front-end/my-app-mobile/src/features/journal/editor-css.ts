import { Palette } from '@/constants/theme';

/**
 * Chữ trong WebView của editor: serif, nền trong suốt trên trang giấy có dòng kẻ. Dòng kẻ vẽ theo từng đoạn, không
 * vẽ chung cho cả trang, nên chữ luôn nằm trên dòng dù bài có ảnh; `lh` giữ khớp khi máy phóng to chữ.
 */
export const EDITOR_CSS = `
  * { font-family: 'Noto Serif', 'Droid Serif', Georgia, serif; }
  body, .ProseMirror { background: transparent; color: ${Palette.ink}; font-size: 18px; line-height: 30px; margin: 0; padding: 0; }
  .ProseMirror { padding: 4px 0 0; outline: none; }
  .ProseMirror p, .ProseMirror h1, .ProseMirror h2, .ProseMirror h3, .ProseMirror::after {
    background: linear-gradient(transparent calc(100% - 2px), #7C93B550 calc(100% - 2px), #7C93B550 calc(100% - 1px), transparent calc(100% - 1px)) 0 0 / 100% 30px;
    background-size: 100% 1lh; }
  .ProseMirror::after { content: ''; display: block; height: 210px; }
  p { margin: 0; } h1 { font-size: 26px; } h2 { font-size: 22px; } h3 { font-size: 19px; }
  h1, h2, h3 { font-family: system-ui, sans-serif; font-weight: 800; line-height: 34px; margin: 14px 0 0; }
  blockquote { border-left: 4px solid ${Palette.ink}; margin: 0; padding: 0 0 0 14px; color: ${Palette.secondary}; }
  ul, ol { margin: 0; padding-left: 24px; }
  mark { background: ${Palette.accent}; } code { font-family: monospace; background: ${Palette.muted}; padding: 0 3px; border-radius: 4px; }
  .is-editor-empty:first-child::before { color: ${Palette.secondary}; }
  img { display: block; box-sizing: border-box; max-width: 100%; height: auto; margin: 10px 0; border: 2px solid ${Palette.ink}; border-radius: 12px; }
`;
