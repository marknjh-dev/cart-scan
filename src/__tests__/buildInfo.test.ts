import { describe, expect, it } from 'vitest';
import { formatBuildLabels, formatBuildTimestamp } from '../utils/buildInfo';

describe('buildInfo utilities', () => {
  it('formats CI build numbers for banner badge and Start Screen', () => {
    const labels = formatBuildLabels({
      version: '1.1.0',
      buildNumber: '2',
      commitSha: 'abc1234',
      builtAt: '2026-12-31T22:45:00.000Z',
    });

    expect(labels.bannerBadge).toBe('v1.1.0 · #2');
    expect(labels.startScreenLabel).toContain('v1.1.0 · Build #2 · abc1234 · ');
    expect(labels.tooltip).toContain('Build #2');
    expect(labels.tooltip).toContain('abc1234');
  });

  it('formats local dev builds cleanly', () => {
    const labels = formatBuildLabels({
      version: 'v1.1.0',
      buildNumber: 'local',
      commitSha: 'dev',
      builtAt: 'not-a-date',
    });

    expect(labels.bannerBadge).toBe('v1.1.0 · local');
    expect(labels.startScreenLabel).toBe('v1.1.0 · Local build · dev · not-a-date');
  });

  it('formats valid ISO timestamps into readable text', () => {
    const formatted = formatBuildTimestamp('2026-12-31T22:45:00.000Z');
    expect(formatted.length).toBeGreaterThan(4);
    expect(formatted).not.toBe('2026-12-31T22:45:00.000Z');
  });
});
