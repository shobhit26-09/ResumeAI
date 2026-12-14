import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { PAGE_HEIGHT_PX, pageFit, fitLabel, fitNote, fitTitle } from '../src/lib/page-fit.js';

describe('page fit counts printed pages', () => {
  it('treats an empty or unmeasured page as one page', () => {
    for (const value of [0, -50, null, undefined, NaN, 'tall']) {
      const fit = pageFit(value);
      assert.equal(fit.pages, 1, String(value));
      assert.equal(fit.linesOver, 0);
      assert.equal(fit.overflowPx, 0);
    }
  });
  it('keeps content that just reaches the page bottom on one page', () => {
    assert.equal(pageFit(PAGE_HEIGHT_PX).pages, 1);
    assert.equal(pageFit(PAGE_HEIGHT_PX + 1).pages, 1, 'rounding from zoomed rendering is not a spill');
    assert.equal(pageFit(PAGE_HEIGHT_PX + 3).pages, 2);
  });
  it('counts a second page and how far it runs', () => {
    const fit = pageFit(PAGE_HEIGHT_PX + 42);
    assert.equal(fit.pages, 2);
    assert.equal(fit.overflowPx, 42);
    assert.equal(fit.linesOver, 2);
    assert.equal(fitLabel(fit), '2 pages');
    assert.match(fitNote(fit), /about 2 lines over/);
    assert.match(fitTitle(fit), /runs onto page 2/);
  });
  it('counts a third page', () => {
    const fit = pageFit(PAGE_HEIGHT_PX * 2 + 10);
    assert.equal(fit.pages, 3);
    assert.equal(fit.overflowPx, 10);
    assert.equal(fit.linesOver, 1);
  });
  it('says one page plainly when it fits', () => {
    const fit = pageFit(900);
    assert.equal(fitLabel(fit), '1 page');
    assert.equal(fitNote(fit), '');
    assert.match(fitTitle(fit), /fits on one printed A4 page/);
  });
});
