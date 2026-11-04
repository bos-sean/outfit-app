const tests = [];

export function test(name, fn) {
  tests.push({ name, fn });
}

export function assert(cond, msg = 'expected condition to be true') {
  if (!cond) throw new Error(msg);
}

export function assertEqual(a, b) {
  const left = JSON.stringify(a);
  const right = JSON.stringify(b);
  if (left !== right) throw new Error(`expected ${right}, got ${left}`);
}

export async function assertRejects(promiseFn, check) {
  let error = null;
  try {
    await promiseFn();
  } catch (e) {
    error = e;
  }
  if (!error) throw new Error('expected a rejection');
  if (check) check(error);
}

export async function run() {
  let passed = 0;
  const failures = [];
  for (const t of tests) {
    try {
      await t.fn();
      passed++;
    } catch (e) {
      failures.push(`FAIL ${t.name}: ${e.message}`);
    }
  }
  const el = document.getElementById('results');
  report(el, [...failures, `${passed} passed, ${failures.length} failed`].join('\n'));
}

// Shows results on the page and hands them to tests/run.py when it's the one running them.
export function report(el, text) {
  el.textContent = text;
  fetch('/__results', { method: 'POST', body: text }).catch(() => {});
}
