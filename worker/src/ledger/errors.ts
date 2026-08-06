export class InsufficientCreditsError extends Error {
  readonly code = 'INSUFFICIENT_CREDITS';

  constructor(message = 'Insufficient credits for this operation.') {
    super(message);
    this.name = 'InsufficientCreditsError';
  }
}

export class LedgerConflictError extends Error {
  readonly code: string;

  constructor(code: string, message: string) {
    super(message);
    this.name = 'LedgerConflictError';
    this.code = code;
  }
}
