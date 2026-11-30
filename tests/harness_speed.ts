/**
 * Whether timing checks are skipped. CI services, GitHub Actions among them,
 * set CI; their shared runners are too slow and uneven for timing limits, so
 * tests that only time code skip there and mixed tests keep their other
 * checks.
 */
export const HARNESS_SPEED_SKIPPED = (process.env['CI'] ?? '') !== '' && process.env['CI'] !== 'false';
