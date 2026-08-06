/**
 * Capability class = first id segment (role package).
 * Fallback / pre-quote remaps stay inside the same class (ADR-0015).
 */
export function capabilityClassOf(workerId: string): string {
  const head = workerId.split('.')[0]?.trim();
  return head && head.length > 0 ? head : workerId;
}
