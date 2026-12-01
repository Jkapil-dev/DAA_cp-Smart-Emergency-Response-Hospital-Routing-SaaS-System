import { Incident } from '../types/incident';

export interface IncidentActivityItem {
  id: string;
  timestamp: string;
  description: string;
  actor: string;
  location?: string;
}

export function getIncidentActivity(
  history: Incident['notesHistory']
): IncidentActivityItem[] {
  const seen = new Set<string>();

  return history
    .map((event, index) => ({ event, index }))
    .filter(({ event }) => !event.note.startsWith('Status updated to '))
    .filter(({ event }) => {
      const key = JSON.stringify([event.timestamp, event.author, event.note, event.location]);
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .sort(
      (a, b) =>
        Date.parse(b.event.timestamp) - Date.parse(a.event.timestamp) || a.index - b.index
    )
    .map(({ event }) => ({
      id: JSON.stringify([event.timestamp, event.author, event.note, event.location]),
      timestamp: event.timestamp,
      description: event.note,
      actor: event.author,
      location: event.location,
    }));
}
