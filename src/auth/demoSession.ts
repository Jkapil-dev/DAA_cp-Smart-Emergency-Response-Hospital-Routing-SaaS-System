export type DemoRole = 'reporter' | 'driver' | 'hospital' | 'dispatcher';

export interface DemoSession {
  role: DemoRole;
  userId: string;
  displayName: string;
  ambulanceId?: string;
  facilityId?: string;
}

const SESSION_KEY = 'resqroute:demo-session:v1';

export function readDemoSession(): DemoSession | null {
  try {
    const stored = sessionStorage.getItem(SESSION_KEY);
    if (!stored) return null;

    const session = JSON.parse(stored) as DemoSession;
    const roles: DemoRole[] = ['reporter', 'driver', 'hospital', 'dispatcher'];
    if (
      !session.userId ||
      !session.displayName ||
      !roles.includes(session.role) ||
      (session.role === 'driver' && !session.ambulanceId) ||
      (session.role === 'hospital' && !session.facilityId)
    ) {
      throw new Error('Stored demo session is incomplete.');
    }

    return session;
  } catch (error) {
    console.error('Unable to read demo session.', error);
    sessionStorage.removeItem(SESSION_KEY);
    return null;
  }
}

export function saveDemoSession(session: DemoSession): void {
  sessionStorage.setItem(SESSION_KEY, JSON.stringify(session));
}

export function clearDemoSession(): void {
  sessionStorage.removeItem(SESSION_KEY);
}
