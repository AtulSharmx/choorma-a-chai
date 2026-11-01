import { test } from 'node:test';
import assert from 'node:assert/strict';
import { afterSlide } from './sidebar.ts';

test('a slide right opens the sidebar, left closes it, a small nudge changes nothing', () => {
  assert.equal(afterSlide(true, 30), false);
  assert.equal(afterSlide(false, -30), true);
  assert.equal(afterSlide(true, 29), true);
  assert.equal(afterSlide(false, -29), false);
  assert.equal(afterSlide(false, 200), false); // already open: stays open
  assert.equal(afterSlide(true, -200), true);
});
