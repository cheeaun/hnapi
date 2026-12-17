/**
 * @param {number} max
 * @returns {<T>(fn: () => Promise<T>) => Promise<T>}
 */
export function createLimiter(max) {
  let active = 0;
  /** @type {Array<() => void>} */
  const queue = [];

  const pump = () => {
    while (active < max && queue.length) {
      active++;
      const run = /** @type {() => void} */ (queue.shift());
      run();
    }
  };

  return (fn) =>
    new Promise((resolve, reject) => {
      queue.push(() => {
        Promise.resolve()
          .then(fn)
          .then(resolve, reject)
          .finally(() => {
            active--;
            pump();
          });
      });
      pump();
    });
}

/**
 * @template T, R
 * @param {T[]} items
 * @param {number} max
 * @param {(item: T, index: number) => Promise<R>} fn
 * @returns {Promise<R[]>}
 */
export function mapLimit(items, max, fn) {
  const limit = createLimiter(max);
  return Promise.all(items.map((item, index) => limit(() => fn(item, index))));
}
