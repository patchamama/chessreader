import { describe, expect, it } from 'vitest';
import { MotionSampler, pixelDifference } from './motion';

describe('deterministic pixel motion (not piece recognition)', () => {
  it('ignores alpha, normalizes RGB differences and rejects incompatible frames', () => {
    expect(pixelDifference(new Uint8ClampedArray([0, 0, 0, 0]), new Uint8ClampedArray([255, 255, 255, 255]))).toBe(1);
    expect(pixelDifference(new Uint8ClampedArray([3, 4, 5, 0]), new Uint8ClampedArray([3, 4, 5, 255]))).toBe(0);
    expect(() => pixelDifference(new Uint8ClampedArray(4), new Uint8ClampedArray(8))).toThrow();
  });
  it('retains an explicit baseline and compares with last retained snapshot, including exact threshold', () => {
    const sampler = new MotionSampler();
    const black = new Uint8ClampedArray([0, 0, 0, 255]);
    expect(sampler.sample(black, 0.1)).toEqual({ kind: 'baseline', difference: 0 });
    expect(sampler.sample(black, 0.1)).toBeNull();
    expect(sampler.sample(new Uint8ClampedArray([51, 51, 51, 255]), 0.2)).toEqual({ kind: 'change', difference: 0.2 });
    expect(sampler.sample(new Uint8ClampedArray([51, 51, 51, 255]), 0.2)).toBeNull();
  });
});
