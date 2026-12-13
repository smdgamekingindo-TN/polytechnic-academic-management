import { describe, expect, it } from 'vitest';

describe('PAMS web foundation', () => {
  it('has a configured browser test environment', () => {
    expect(typeof document).toBe('object');
  });
});