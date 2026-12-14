// How many printed pages the resume takes. The paper is laid out at A4 width (794px at 96dpi)
// with a 1123px page height, which is what the print stylesheet sends to the printer.
export const PAGE_HEIGHT_PX = 1123;
// A page's worth of rounding from zoomed rendering should not read as a spill.
export const PAGE_TOLERANCE_PX = 2;
const LINE_HEIGHT_PX = 21; // 10.5pt at 1.45 line-height

export function pageFit(contentHeight, pageHeight = PAGE_HEIGHT_PX) {
  const height = Number.isFinite(contentHeight) && contentHeight > 0 ? contentHeight : 0;
  const pages = Math.max(1, Math.ceil((height - PAGE_TOLERANCE_PX) / pageHeight));
  const over = pages > 1 ? Math.max(0, Math.round(height - pageHeight * (pages - 1))) : 0;
  return {
    pages,
    overflowPx: over,
    linesOver: pages > 1 ? Math.max(1, Math.ceil(over / LINE_HEIGHT_PX)) : 0,
  };
}

export const fitLabel = (fit) => `${fit.pages} page${fit.pages > 1 ? 's' : ''}`;

export const fitNote = (fit) => (fit.pages > 1 ? `about ${fit.linesOver} line${fit.linesOver === 1 ? '' : 's'} over` : '');

export const fitTitle = (fit) => (fit.pages > 1
  ? `This resume runs onto page ${fit.pages} when printed. Trim a few lines, or try the Compact template.`
  : 'This resume fits on one printed A4 page.');
