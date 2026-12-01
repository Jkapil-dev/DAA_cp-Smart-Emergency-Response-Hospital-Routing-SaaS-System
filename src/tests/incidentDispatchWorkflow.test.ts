import { describe, expect, it } from 'vitest';
import { Ambulance } from '../types/ambulance';
import { Incident, IncidentObservations } from '../types/incident';
import { evaluateSeverity } from '../engine/severityEngine';
import {
  getAssignedIncidentForAmbulance,
  getPendingAmbulanceOffers,
} from '../services/dispatchOffers';
import {
  appendIncidentActivity,
  withAcceptedAmbulanceDispatch,
  withConfirmedHospitalDestination,
} from '../services/incidentWorkflow';

const observations: IncidentObservations = {
  injuredCount: 1,
  consciousness: 'conscious',
  breathing: 'normal',
  bleeding: 'none',
  suspectedMajorInjury: false,
  trappedInVehicle: false,
  additionalNotes: '',
};

function createIncident(overrides: Partial<Incident> = {}): Incident {
  return {
    id: 'INC-TEST-1',
    title: 'Test incident',
    locationNodeId: 'N-01',
    reportedAt: '2026-12-01T00:00:00.000Z',
    stage: 'ambulance_searching',
    initialObservations: observations,
    currentObservations: observations,
    severityEvaluation: evaluateSeverity(observations),
    offeredAmbulanceIds: ['AMB-1', 'AMB-2'],
    notesHistory: [],
    ...overrides,
  };
}

function createAmbulance(overrides: Partial<Ambulance> = {}): Ambulance {
  return {
    id: 'AMB-1',
    callSign: 'Unit 1',
    type: 'ALS',
    currentNodeId: 'N-01',
    status: 'en_route_scene',
    crewSummary: 'Paramedic crew',
    capabilities: [],
    equipment: [],
    ...overrides,
  };
}

describe('independent ambulance and hospital workflows', () => {
  it('Scenario A: keeps offers available after hospital acceptance, then assigns the accepting driver', () => {
    const incident = createIncident();
    const hospitalAccepted = withConfirmedHospitalDestination(
      incident,
      'HOSP-1',
      false,
      {
        note: 'Hospital accepted the request.',
        author: 'Hospital HOSP-1',
      },
      '2026-12-01T00:01:00.000Z'
    );

    expect(hospitalAccepted.stage).toBe('ambulance_searching');
    expect(getPendingAmbulanceOffers([hospitalAccepted], 'AMB-1', {})).toEqual([
      hospitalAccepted,
    ]);
    expect(getPendingAmbulanceOffers([hospitalAccepted], 'AMB-2', {})).toEqual([
      hospitalAccepted,
    ]);

    const driverAccepted = withAcceptedAmbulanceDispatch(
      hospitalAccepted,
      'AMB-1',
      'Unit 1',
      '2026-12-01T00:02:00.000Z'
    );
    const ambulance = createAmbulance({ currentIncidentId: incident.id });

    expect(driverAccepted.assignedAmbulanceId).toBe('AMB-1');
    expect(driverAccepted.confirmedHospitalId).toBe('HOSP-1');
    expect(driverAccepted.offeredAmbulanceIds).toEqual([]);
    expect(driverAccepted.notesHistory.map((event) => event.note)).toContain(
      'Hospital accepted the request.'
    );
    expect(driverAccepted.notesHistory.map((event) => event.note)).toContain(
      'Ambulance driver accepted the dispatch request.'
    );
    expect(getPendingAmbulanceOffers([driverAccepted], 'AMB-1', {})).toEqual([]);
    expect(getAssignedIncidentForAmbulance([driverAccepted], ambulance)).toBe(driverAccepted);
  });

  it('Scenario B: hospital acceptance preserves an accepted ambulance assignment and dispatch stage', () => {
    const driverAccepted = withAcceptedAmbulanceDispatch(
      createIncident(),
      'AMB-1',
      'Unit 1',
      '2026-12-01T00:01:00.000Z'
    );
    const ambulance = createAmbulance({
      currentIncidentId: driverAccepted.id,
      currentRoutePath: ['N-01', 'N-02', 'N-03'],
      routeProgressIndex: 1,
    });
    const hospitalAccepted = withConfirmedHospitalDestination(
      driverAccepted,
      'HOSP-1',
      false,
      {
        note: 'Hospital accepted the request.',
        author: 'Hospital HOSP-1',
      },
      '2026-12-01T00:02:00.000Z'
    );

    expect(hospitalAccepted.stage).toBe('en_route_scene');
    expect(hospitalAccepted.assignedAmbulanceId).toBe('AMB-1');
    expect(hospitalAccepted.confirmedHospitalId).toBe('HOSP-1');
    expect(hospitalAccepted.notesHistory.map((event) => event.note)).toContain(
      'Ambulance driver accepted the dispatch request.'
    );
    expect(hospitalAccepted.notesHistory.map((event) => event.note)).toContain(
      'Hospital accepted the request.'
    );
    expect(getAssignedIncidentForAmbulance([hospitalAccepted], ambulance)).toBe(
      hospitalAccepted
    );
    expect(ambulance.status).toBe('en_route_scene');
    expect(ambulance.currentRoutePath).toEqual(['N-01', 'N-02', 'N-03']);
    expect(ambulance.routeProgressIndex).toBe(1);
  });

  it('Scenario C: a successful claim hides the offer from other drivers but retains the winner assignment', () => {
    const driverAccepted = withAcceptedAmbulanceDispatch(
      createIncident(),
      'AMB-1',
      'Unit 1',
      '2026-12-01T00:01:00.000Z'
    );
    const claims = {
      [driverAccepted.id]: {
        ambulanceId: 'AMB-1',
        claimedAt: '2026-12-01T00:01:00.000Z',
      },
    };

    expect(getPendingAmbulanceOffers([driverAccepted], 'AMB-2', claims)).toEqual([]);
    expect(
      getAssignedIncidentForAmbulance(
        [driverAccepted],
        createAmbulance({ currentIncidentId: driverAccepted.id })
      )
    ).toBe(driverAccepted);

    const staleOffer = createIncident();
    expect(getPendingAmbulanceOffers([staleOffer], 'AMB-2', claims)).toEqual([]);
  });

  it('Scenario D: hospital diversion records only a hospital event and leaves ambulance offers intact', () => {
    const incident = createIncident();
    const diverted = appendIncidentActivity(
      incident,
      {
        note: 'Hospital declined the request.',
        author: 'Hospital HOSP-1',
      },
      '2026-12-01T00:01:00.000Z'
    );

    expect(diverted.stage).toBe(incident.stage);
    expect(diverted.offeredAmbulanceIds).toEqual(incident.offeredAmbulanceIds);
    expect(diverted.assignedAmbulanceId).toBeUndefined();
    expect(diverted.confirmedHospitalId).toBeUndefined();
    expect(getPendingAmbulanceOffers([diverted], 'AMB-1', {})).toEqual([diverted]);
  });

  it('does not use a destination-confirmed stage to hide valid outstanding offers', () => {
    const hospitalFirstLegacyState = createIncident({ stage: 'destination_confirmed' });

    expect(getPendingAmbulanceOffers([hospitalFirstLegacyState], 'AMB-1', {})).toEqual([
      hospitalFirstLegacyState,
    ]);
  });

  it('hides assigned, terminal, and withdrawn offers', () => {
    const assigned = createIncident({ assignedAmbulanceId: 'AMB-1' });
    const completed = createIncident({ stage: 'completed' });
    const withdrawn = createIncident({ offeredAmbulanceIds: [] });

    expect(
      getPendingAmbulanceOffers([assigned, completed, withdrawn], 'AMB-1', {})
    ).toEqual([]);
  });
});
