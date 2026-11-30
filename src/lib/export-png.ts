import { toPng } from 'html-to-image';

/**
 * Captures an HTML element as a high-DPI PNG image and triggers a browser download.
 */
export async function exportElementToPng(element: HTMLElement, filename: string): Promise<void> {
  const backgroundColor =
    document.documentElement.dataset.theme === 'light' ? '#ffffff' : '#0f172a';

  const dataUrl = await toPng(element, {
    cacheBust: true,
    pixelRatio: 2,
    backgroundColor,
  });

  const link = document.createElement('a');
  link.download = filename;
  link.href = dataUrl;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}
