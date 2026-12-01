import type { Incident } from '../types/incident';

export type IncidentActivityEntry = Omit<Incident['notesHistory'][number], 'timestamp'>;

export function appendIncidentActivity(
  incident: Incident,
  entry: IncidentActivityEntry,
  timestamp = new Date().toISOString()
): Incident {
  return {
    ...incident,
    notesHistory: [{ timestamp, ...entry }, ...incident.notesHistory],
  };
}

export function withConfirmedHospitalDestination(
  incident: Incident,
  hospitalId: string,
  overrideConfirmed: boolean | undefined,
  activity: IncidentActivityEntry,
  timestamp = new Date().toISOString()
): Incident {
  return appendIncidentActivity(
    {
      ...incident,
      confirmedHospitalId: hospitalId,
      capacityOverrideConfirmed: overrideConfirmed ?? incident.capacityOverrideConfirmed,
    },
    activity,
    timestamp
  );
}

export function withAcceptedAmbulanceDispatch(
  incident: Incident,
  ambulanceId: string,
  callSign: string,
  acceptedAt = new Date().toISOString()
): Incident {
  return {
    ...incident,
    stage: 'en_route_scene',
    assignedAmbulanceId: ambulanceId,
    offeredAmbulanceIds: [],
    notesHistory: [
      {
        timestamp: acceptedAt,
        note: 'Ambulance started travelling towards the incident.',
        author: `Unit ${callSign} Driver`,
      },
      {
        timestamp: acceptedAt,
        note: `Ambulance ${callSign} assigned to the incident.`,
        author: 'Dispatch System',
      },
      {
        timestamp: acceptedAt,
        note: 'Ambulance driver accepted the dispatch request.',
        author: `Unit ${callSign} Driver`,
      },
      ...incident.notesHistory,
    ],
  };
}
