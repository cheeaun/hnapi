import { describe, expect, it } from 'vitest';
import { mapLimit } from '../src/limit.js';

describe('mapLimit', () => {
  it('caps concurrent tasks and preserves result order', async () => {
    let active = 0;
    let peak = 0;
    const results = await mapLimit([1, 2, 3, 4, 5, 6, 7, 8], 3, async (n) => {
      active++;
      peak = Math.max(peak, active);
      await new Promise((resolve) => setTimeout(resolve, 5));
      active--;
      return n * 2;
    });

    expect(peak).toBe(3);
    expect(results).toEqual([2, 4, 6, 8, 10, 12, 14, 16]);
  });

  it('propagates rejections', async () => {
    await expect(
      mapLimit([1, 2], 1, async (n) => {
        if (n === 2) throw new Error('nope');
        return n;
      })
    ).rejects.toThrow('nope');
  });
});
