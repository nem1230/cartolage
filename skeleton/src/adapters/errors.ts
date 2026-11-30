export class AdapterValidationError extends Error {
  readonly code = 'ADAPTER_VALIDATION';
  readonly adapterId: string;
  readonly featureIndex: number | null;
  readonly reason: string;

  constructor(adapterId: string, featureIndex: number | null, reason: string) {
    super(
      `Adapter "${adapterId}" returned invalid data` +
        (featureIndex === null ? '' : ` at feature ${featureIndex}`) +
        `: ${reason}`,
    );
    this.name = 'AdapterValidationError';
    this.adapterId = adapterId;
    this.featureIndex = featureIndex;
    this.reason = reason;
  }
}

export class UnknownAdapterError extends Error {
  readonly code = 'UNKNOWN_ADAPTER';
  readonly adapterId: string;

  constructor(adapterId: string) {
    super(`Unknown adapter "${adapterId}"`);
    this.name = 'UnknownAdapterError';
    this.adapterId = adapterId;
  }
}

export class AdapterFailureError extends Error {
  readonly code = 'ADAPTER_FAILURE';
  readonly adapterId: string;
  readonly primary: unknown;
  readonly fallback: unknown;

  constructor(adapterId: string, primary: unknown, fallback: unknown) {
    super(`Adapter "${adapterId}" failed: primary and fallback both unavailable`);
    this.name = 'AdapterFailureError';
    this.adapterId = adapterId;
    this.primary = primary;
    this.fallback = fallback;
  }
}
