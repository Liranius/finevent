import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { devNull } from 'node:os';

import { describe, expect, it } from 'vitest';

interface Step {
  id?: string;
  run?: string;
  env?: Record<string, string>;
}
interface Job {
  steps: Step[];
  outputs: Record<string, string>;
}
type Gate = 'checks' | 'browser';
interface Workflow {
  jobs: {
    checks: Job;
    browser: Job & { container: { image: string } };
    quality: { needs: string[]; steps: Step[] };
  };
}
const require = createRequire(import.meta.url);
const yaml = require('js-yaml') as { load: (source: string) => Workflow };
const { jobs } = yaml.load(
  readFileSync(new URL('../.github/workflows/ci.yml', import.meta.url), 'utf8'),
);

function successfulSteps(job: Gate) {
  return Object.fromEntries(
    jobs[job].steps
      .filter((step) => step.id && step.id !== 'verify')
      .map((step) => [step.id, { outcome: 'success' }]),
  );
}

function verify(job: Gate, results: Record<string, { outcome: string }>, event = 'pull_request') {
  const verifier = jobs[job].steps.find((step) => step.id === 'verify')?.run;
  if (!verifier) throw new Error('Missing CI step verifier');
  const script = verifier
    .replace(/^node --input-type=module <<'NODE'\r?\n/, '')
    .replace(/\r?\nNODE\s*$/, '');
  return spawnSync(process.execPath, ['--input-type=module', '-e', script], {
    encoding: 'utf8',
    env: {
      ...process.env,
      STEP_RESULTS: JSON.stringify(results),
      GITHUB_EVENT_NAME: event,
      GITHUB_JOB: job,
      GITHUB_OUTPUT: devNull,
    },
  });
}

describe('CI required-step gate', () => {
  it('uses the locked Playwright version and an immutable browser image', () => {
    const { version } = require('@playwright/test/package.json') as { version: string };
    const [image, digest] = jobs.browser.container.image.split('@');
    expect(image).toBe(`mcr.microsoft.com/playwright:v${version}-noble`);
    expect(digest).toMatch(/^sha256:[a-f0-9]{64}$/);
  });

  it('requires commit validation only for PR runs', () => {
    const { commits: _commits, ...withoutCommits } = successfulSteps('checks');
    expect(verify('checks', withoutCommits, 'push').status).toBe(0);
    expect(verify('checks', withoutCommits).status).toBe(1);
  });

  for (const job of ['checks', 'browser'] as const) {
    const success = successfulSteps(job);
    it(`requires the ${job} job and its verified output for Quality`, () => {
      expect(jobs.quality.needs).toContain(job);
      expect(jobs[job].outputs.verified).toBe('${{ steps.verify.outputs.verified }}');
      const gate = jobs.quality.steps[0]!;
      const result = job === 'browser' ? 'BROWSER_RESULT' : 'CHECKS_RESULT';
      const verified = job === 'browser' ? 'BROWSER_VERIFIED' : 'STEPS_VERIFIED';
      expect(gate.env?.[result]).toBe('${{ needs.' + job + '.result }}');
      expect(gate.env?.[verified]).toBe('${{ needs.' + job + '.outputs.verified }}');
      expect(gate.run).toContain(`test "$${result}" = success`);
      expect(gate.run).toContain(`test "$${verified}" = true`);
    });

    it(`accepts a completed ${job} job`, () => {
      expect(verify(job, success).status).toBe(0);
    });

    it.each(['failure', 'skipped', 'cancelled'])(
      `rejects %s in every required ${job} step`,
      (outcome) => {
        for (const id of Object.keys(success)) {
          const result = verify(job, { ...success, [id]: { outcome } });
          expect({ id, status: result.status }).toEqual({ id, status: 1 });
          expect(result.stderr).toContain(id);
        }
      },
    );
  }

  it.each(['e2e', 'pilot'])('rejects a missing %s result', (id) => {
    const { [id]: _missing, ...remaining } = successfulSteps('browser');
    expect(verify('browser', remaining).status).toBe(1);
  });
});
