// The phone can't hold both AI models at once, so model runs take turns, even after a Cancel.
let tail = Promise.resolve();

export function runExclusive(work) {
  const run = tail.then(work);
  tail = run.catch(() => {});
  return run;
}
