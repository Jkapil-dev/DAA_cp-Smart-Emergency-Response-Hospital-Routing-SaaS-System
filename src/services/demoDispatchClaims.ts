const CLAIMS_KEY = 'resqroute:dispatch-claims:v1';
export const DEMO_DISPATCH_CLAIMS_CHANGED_EVENT = 'resqroute:dispatch-claims-changed';

export interface DemoDispatchClaim {
  ambulanceId: string;
  claimedAt: string;
}

export type DemoDispatchClaims = Record<string, DemoDispatchClaim>;

export function readDemoDispatchClaims(): DemoDispatchClaims {
  const stored = localStorage.getItem(CLAIMS_KEY);
  if (!stored) return {};

  const claims = JSON.parse(stored) as DemoDispatchClaims;
  if (!claims || typeof claims !== 'object' || Array.isArray(claims)) {
    throw new Error('Stored dispatch claims have an unsupported shape.');
  }
  return claims;
}

export async function tryClaimDemoIncident(
  incidentId: string,
  ambulanceId: string
): Promise<boolean> {
  if (!navigator.locks) {
    throw new Error('This browser does not support safe multi-tab dispatch claiming.');
  }

  return navigator.locks.request(`resqroute:claim:${incidentId}`, () => {
    const claims = readDemoDispatchClaims();
    if (claims[incidentId]) return false;

    claims[incidentId] = {
      ambulanceId,
      claimedAt: new Date().toISOString(),
    };
    localStorage.setItem(CLAIMS_KEY, JSON.stringify(claims));
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new Event(DEMO_DISPATCH_CLAIMS_CHANGED_EVENT));
    }
    return true;
  });
}

export function clearDemoDispatchClaims(): void {
  localStorage.removeItem(CLAIMS_KEY);
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event(DEMO_DISPATCH_CLAIMS_CHANGED_EVENT));
  }
}

export function isDemoDispatchClaimsEvent(event: StorageEvent): boolean {
  return event.key === CLAIMS_KEY;
}
