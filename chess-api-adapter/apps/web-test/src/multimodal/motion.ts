/** Mean absolute RGB delta in [0,1]. No chess/semantic inference. */
export function pixelDifference(previous: Uint8ClampedArray, current: Uint8ClampedArray): number {
  if (!previous.length || previous.length !== current.length || current.length % 4 !== 0) {
    throw new Error('Motion requires non-empty RGBA frames of identical dimensions');
  }
  let total = 0;
  for (let i = 0; i < current.length; i += 4) {
    for (let channel = 0; channel < 3; channel++) total += Math.abs(current[i + channel] - previous[i + channel]);
  }
  return total / (current.length / 4 * 3 * 255);
}
export class MotionSampler {
  private retained?: Uint8ClampedArray;
  sample(frame: Uint8ClampedArray, threshold: number): { kind: 'baseline' | 'change'; difference: number } | null {
    if (!Number.isFinite(threshold) || threshold <= 0 || threshold > 1) throw new Error('Threshold must be >0 and ≤1');
    if (!this.retained) {
      if (!frame.length || frame.length % 4) throw new Error('Invalid RGBA frame');
      this.retained = frame.slice();
      return { kind: 'baseline', difference: 0 };
    }
    const difference = pixelDifference(this.retained, frame);
    if (difference < threshold) return null;
    this.retained = frame.slice();
    return { kind: 'change', difference };
  }
}
