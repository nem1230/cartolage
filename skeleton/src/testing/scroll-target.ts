import fc from 'fast-check';

/** A call recorder with no test-framework dependency. */
export interface Spy {
  (...args: unknown[]): void;
  readonly calls: unknown[][];
}

function makeSpy(): Spy {
  const calls: unknown[][] = [];
  const spy = ((...args: unknown[]): void => {
    calls.push(args);
  }) as Spy;
  Object.defineProperty(spy, 'calls', { value: calls });
  return spy;
}

export interface ScrollTargetSpies {
  scrollIntoView: Spy;
  focus: Spy;
  click: Spy;
  blur: Spy;
}

export type ScrollTargetKind =
  | 'null'
  | 'undefined'
  | 'no-scroll-member'
  | 'scroll-not-function'
  | 'full';

export interface ScrollTargetCase {
  kind: ScrollTargetKind;
  /** The value to hand to the code under test. */
  target: unknown;
  /** Present only for kind `full`. */
  spies?: ScrollTargetSpies;
}

function make(kind: ScrollTargetKind): ScrollTargetCase {
  switch (kind) {
    case 'null':
      return { kind, target: null };
    case 'undefined':
      return { kind, target: undefined };
    case 'no-scroll-member':
      return { kind, target: { id: 'row-a' } };
    case 'scroll-not-function':
      return { kind, target: { scrollIntoView: 5 } };
    case 'full': {
      const spies: ScrollTargetSpies = {
        scrollIntoView: makeSpy(),
        focus: makeSpy(),
        click: makeSpy(),
        blur: makeSpy(),
      };
      return { kind, target: { ...spies }, spies };
    }
  }
}

const KINDS: readonly ScrollTargetKind[] = [
  'null',
  'undefined',
  'no-scroll-member',
  'scroll-not-function',
  'full',
];

/** Yields a fresh target (with fresh spies) on every run. */
export const arbScrollTarget: fc.Arbitrary<ScrollTargetCase> = fc
  .constantFrom(...KINDS)
  .map((kind) => make(kind));
