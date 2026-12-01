import { describe, expect, it } from 'vitest';
import { getIncidentActivity } from '../services/incidentActivity';

describe('incident activity log', () => {
  it('keeps only recorded events and sorts them newest first', () => {
    const activity = getIncidentActivity([
      {
        timestamp: '2025-01-01T10:00:00.000Z',
        note: 'Incident reported successfully.',
        author: 'Reporter',
        location: 'Central Avenue',
      },
      {
        timestamp: '2025-01-01T10:05:00.000Z',
        note: 'Status updated to EN ROUTE SCENE.',
        author: 'System',
      },
      {
        timestamp: '2025-01-01T10:02:00.000Z',
        note: 'Ambulance driver accepted the dispatch request.',
        author: 'Unit A-1 Driver',
      },
      {
        timestamp: '2025-01-01T10:02:00.000Z',
        note: 'Ambulance driver accepted the dispatch request.',
        author: 'Unit A-1 Driver',
      },
    ]);

    expect(activity.map((event) => event.description)).toEqual([
      'Ambulance driver accepted the dispatch request.',
      'Incident reported successfully.',
    ]);
    expect(activity[1].location).toBe('Central Avenue');
    expect(new Set(activity.map((event) => event.id)).size).toBe(2);
  });

  it('does not infer ambulance events from hospital acceptance', () => {
    const activity = getIncidentActivity([
      {
        timestamp: '2025-01-01T10:10:00.000Z',
        note: 'Hospital accepted the request and confirmed City Hospital as the destination.',
        author: 'Hospital City Hospital',
        location: 'City Hospital',
      },
    ]);

    expect(activity).toHaveLength(1);
    expect(activity[0].description).toContain('Hospital accepted');
    expect(activity.some((event) => /ambulance|pickup|transport|arrived/i.test(event.description))).toBe(
      false
    );
  });

  it('shows arrival and pickup only when those events are recorded', () => {
    const acceptedOnly = getIncidentActivity([
      {
        timestamp: '2025-01-01T10:02:00.000Z',
        note: 'Ambulance driver accepted the dispatch request.',
        author: 'Unit A-1 Driver',
      },
    ]);
    expect(acceptedOnly.map((event) => event.description)).toEqual([
      'Ambulance driver accepted the dispatch request.',
    ]);

    const actualEvents = getIncidentActivity([
      {
        timestamp: '2025-01-01T10:15:00.000Z',
        note: 'Patient pickup confirmed.',
        author: 'Crew A-1',
      },
      {
        timestamp: '2025-01-01T10:12:00.000Z',
        note: 'Ambulance arrived at the incident location.',
        author: 'Unit A-1 Crew',
      },
    ]);
    expect(actualEvents.map((event) => event.description)).toEqual([
      'Patient pickup confirmed.',
      'Ambulance arrived at the incident location.',
    ]);
  });
});
