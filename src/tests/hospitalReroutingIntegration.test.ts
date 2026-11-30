import { describe, it, expect } from 'vitest';
import { getInitialCityNetwork } from '../data/cityGraph';
import { getInitialFacilities } from '../data/facilities';
import { getInitialAmbulances } from '../data/ambulances';
import { Incident, IncidentObservations } from '../types/incident';
import { MedicalFacility } from '../types/hospital';
import { Ambulance } from '../types/ambulance';
import { evaluateSeverity } from '../engine/severityEngine';
import { recommendHospital, createHospitalIncomingNotice } from '../engine/hospitalEngine';
import { searchAmbulanceExpandingGrid } from '../engine/gridDiscoveryEngine';
import { getNearestOfferGroup } from '../services/dispatchOffers';

describe('Independent Hospital and Ambulance Workflow Integration', () => {
  const network = getInitialCityNetwork();

  // Test simulation harness mimicking SimulationContext state logic
  function createHarness() {
    let facilities: MedicalFacility[] = getInitialFacilities();
    let ambulances: Ambulance[] = getInitialAmbulances();
    let incidents: Incident[] = [];
    const auditLogs: string[] = [];

    function reportIncident(obs: IncidentObservations, locationNodeId: string = 'N-07'): Incident {
      const severity = evaluateSeverity(obs);
      const inc: Incident = {
        id: `INC-TEST-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
        title: 'Emergency Test Incident',
        locationNodeId,
        reportedAt: new Date().toISOString(),
        stage: 'ambulance_searching',
        initialObservations: obs,
        currentObservations: obs,
        severityEvaluation: severity,
        offeredAmbulanceIds: [],
        rejectedHospitalIds: [],
        notesHistory: [],
      };

      // Step 2: Notify suitable candidate hospital
      const rec = recommendHospital(facilities, inc, network);
      if (rec.recommendedFacility) {
        inc.provisionalHospitalId = rec.recommendedFacility.id;
        const notice = createHospitalIncomingNotice(rec.recommendedFacility, inc, 12);
        facilities = facilities.map((f) => {
          if (f.id === rec.recommendedFacility!.id) {
            return {
              ...f,
              incomingRequests: [notice, ...(f.incomingRequests || [])],
            };
          }
          return f;
        });
      }

      // Step 3: Ambulance expanding grid search & offers
      const gridResult = searchAmbulanceExpandingGrid(ambulances, inc, network);
      if (gridResult.selectedAmbulanceId) {
        inc.stage = 'ambulance_searching';
        inc.offeredAmbulanceIds = getNearestOfferGroup(gridResult);
      } else {
        inc.stage = 'escalated';
      }

      incidents.push(inc);
      return inc;
    }

    function confirmHospitalDestination(incidentId: string, hospitalId: string, overrideConfirmed: boolean = false) {
      const inc = incidents.find((i) => i.id === incidentId);
      if (!inc) return;

      // Safeguard: Never change locked confirmed destination
      if (inc.confirmedHospitalId && inc.confirmedHospitalId !== hospitalId) {
        auditLogs.push(`Confirmation Ignored: Destination already confirmed to ${inc.confirmedHospitalId}`);
        return;
      }

      // IMPORTANT: Hospital acceptance must NOT alter incident.stage or ambulance dispatch properties
      inc.confirmedHospitalId = hospitalId;
      inc.capacityOverrideConfirmed = overrideConfirmed;
      auditLogs.push(`Destination confirmed: ${hospitalId}`);
    }

    function hospitalRespond(
      hospitalId: string,
      incidentId: string,
      response: 'accepted' | 'divert' | 'capacity_override',
      notes?: string
    ) {
      const inc = incidents.find((i) => i.id === incidentId);
      if (!inc) return;

      const targetFacility = facilities.find((f) => f.id === hospitalId);
      const incomingReq = targetFacility?.incomingRequests?.find((r) => r.incidentId === incidentId);

      // Validation 1: Incoming request must exist
      if (!incomingReq) {
        auditLogs.push(`Stale Response Ignored: No request at ${hospitalId}`);
        return;
      }

      // Validation 2: A confirmed destination cannot be overwritten or diverted
      if (inc.confirmedHospitalId) {
        auditLogs.push(`Response Ignored: Destination locked to ${inc.confirmedHospitalId}`);
        return;
      }

      // Validation 3: Incoming request must be pending or capacity_override
      if (incomingReq.status !== 'pending' && incomingReq.status !== 'capacity_override') {
        auditLogs.push(`Duplicate Response Ignored from ${hospitalId} (${incomingReq.status})`);
        return;
      }

      // Validation 4: The hospital has not previously rejected the incident
      if (inc.rejectedHospitalIds?.includes(hospitalId)) {
        auditLogs.push(`Stale Response Ignored from ${hospitalId} (already rejected)`);
        return;
      }

      // Validation 5: The hospital must be the currently assigned provisional destination
      if (inc.provisionalHospitalId !== hospitalId) {
        auditLogs.push(`Stale Response Ignored from ${hospitalId} (not active provisional)`);
        return;
      }

      // Case B: Acceptance
      if (response === 'accepted' || response === 'capacity_override') {
        facilities = facilities.map((f) => {
          if (f.id === hospitalId) {
            const reqs = (f.incomingRequests || []).map((r) =>
              r.incidentId === incidentId ? { ...r, status: response, notes: notes || r.notes } : r
            );
            return { ...f, incomingRequests: reqs };
          }
          return f;
        });
        confirmHospitalDestination(incidentId, hospitalId, response === 'capacity_override');
        return;
      }

      // Case D: Hospital explicitly rejects / diverts
      if (response === 'divert') {
        const updatedRejectedIds = Array.from(
          new Set([...(inc.rejectedHospitalIds || []), hospitalId])
        );

        // 1. Update diverting hospital request status
        facilities = facilities.map((f) => {
          if (f.id === hospitalId) {
            const reqs = (f.incomingRequests || []).map((r) =>
              r.incidentId === incidentId ? { ...r, status: 'divert' as const, notes: notes || r.notes } : r
            );
            return { ...f, incomingRequests: reqs };
          }
          return f;
        });

        // 2. Incident snapshot
        const incidentSnapshot: Incident = {
          ...inc,
          rejectedHospitalIds: updatedRejectedIds,
        };

        // 3. Recalculate recommendation
        const recommendation = recommendHospital(facilities, incidentSnapshot, network, {
          excludedFacilityIds: updatedRejectedIds,
        });

        if (recommendation.recommendedFacility) {
          const nextHospital = recommendation.recommendedFacility;
          const etaMinutes = recommendation.recommendedRoute
            ? Math.round(recommendation.recommendedRoute.totalTravelTimeMinutes)
            : 10;
          const newNotice = createHospitalIncomingNotice(nextHospital, incidentSnapshot, etaMinutes);

          facilities = facilities.map((f) => {
            if (f.id === nextHospital.id) {
              const existing = f.incomingRequests || [];
              const filtered = existing.filter((r) => r.incidentId !== incidentId);
              return { ...f, incomingRequests: [newNotice, ...filtered] };
            }
            return f;
          });

          // Update provisional hospital WITHOUT altering ambulance stage or offers
          inc.provisionalHospitalId = nextHospital.id;
          inc.rejectedHospitalIds = updatedRejectedIds;
          auditLogs.push(`Rerouted from ${hospitalId} to ${nextHospital.id}`);
        } else {
          // No eligible hospital remains -> dispatcher intervention required
          // DO NOT cancel ambulance offers or unassign ambulance!
          inc.provisionalHospitalId = undefined;
          inc.rejectedHospitalIds = updatedRejectedIds;
          auditLogs.push(`Intervention required: all hospitals rejected or ineligible`);
        }
      }
    }

    function acceptAmbulanceOffer(incidentId: string, ambulanceId: string): boolean {
      const inc = incidents.find((i) => i.id === incidentId);
      const amb = ambulances.find((a) => a.id === ambulanceId);
      if (!inc || !amb || inc.stage !== 'ambulance_searching') return false;

      // Ambulance claims the incident
      inc.assignedAmbulanceId = ambulanceId;
      inc.offeredAmbulanceIds = []; // Competing offers removed
      inc.stage = 'en_route_scene';

      amb.status = 'dispatched';
      amb.currentIncidentId = incidentId;
      auditLogs.push(`Ambulance ${ambulanceId} claimed incident ${incidentId}`);
      return true;
    }

    function driverMarkPatientLoaded(ambulanceId: string, incidentId: string): boolean {
      const inc = incidents.find((i) => i.id === incidentId);
      if (!inc) return false;

      const targetHospitalId = inc.confirmedHospitalId ?? inc.provisionalHospitalId;
      const isDiverted = targetHospitalId ? inc.rejectedHospitalIds?.includes(targetHospitalId) : true;
      const hosp = targetHospitalId ? facilities.find((f) => f.id === targetHospitalId) : null;

      if (!targetHospitalId || !hosp || isDiverted) {
        auditLogs.push(`Transport Blocked: No valid destination for ${ambulanceId}`);
        return false;
      }

      const amb = ambulances.find((a) => a.id === ambulanceId);
      if (amb) {
        amb.status = 'transporting';
      }
      inc.stage = 'en_route_hospital';
      auditLogs.push(`Transport initiated to ${hosp.name} (${inc.confirmedHospitalId ? 'Confirmed' : 'Provisional'})`);
      return true;
    }

    function driverMarkArrivalAtHospital(ambulanceId: string, incidentId: string) {
      const inc = incidents.find((i) => i.id === incidentId);
      const amb = ambulances.find((a) => a.id === ambulanceId);
      const hospId = inc?.confirmedHospitalId ?? inc?.provisionalHospitalId;

      if (hospId) {
        facilities = facilities.map((f) =>
          f.id === hospId ? { ...f, availableBeds: Math.max(0, f.availableBeds - 1) } : f
        );
      }
      if (amb) {
        amb.status = 'available';
        amb.currentIncidentId = undefined;
      }
      if (inc) {
        inc.stage = 'completed';
      }
      auditLogs.push(`Ambulance ${ambulanceId} released and available`);
    }

    return {
      getFacilities: () => facilities,
      getAmbulances: () => ambulances,
      getIncidents: () => incidents,
      getAuditLogs: () => auditLogs,
      reportIncident,
      confirmHospitalDestination,
      hospitalRespond,
      acceptAmbulanceOffer,
      driverMarkPatientLoaded,
      driverMarkArrivalAtHospital,
    };
  }

  const criticalObs: IncidentObservations = {
    injuredCount: 2,
    consciousness: 'unconscious',
    breathing: 'difficult',
    bleeding: 'severe_uncontrolled',
    suspectedMajorInjury: true,
    trappedInVehicle: true,
    additionalNotes: 'Severe two-car rollover',
    photoUrls: [],
  };

  it('Case 1: Incident creation sends both ambulance offers and a hospital notification', () => {
    const harness = createHarness();
    const inc = harness.reportIncident(criticalObs, 'N-07');

    // Hospital notification generated immediately
    expect(inc.provisionalHospitalId).toBe('HOSP-TRAUMA-1');
    const hosp1 = harness.getFacilities().find((f) => f.id === 'HOSP-TRAUMA-1');
    const hospitalNotice = hosp1?.incomingRequests?.find((r) => r.incidentId === inc.id);
    expect(hospitalNotice).toBeDefined();
    expect(hospitalNotice?.status).toBe('pending');

    // Ambulance offers generated immediately
    expect(inc.stage).toBe('ambulance_searching');
    expect(inc.offeredAmbulanceIds?.length).toBeGreaterThan(0);
    expect(inc.assignedAmbulanceId).toBeUndefined();
  });

  it('Case 2: Hospital accepts before any ambulance accepts: ambulance offers remain visible', () => {
    const harness = createHarness();
    const inc = harness.reportIncident(criticalObs, 'N-07');
    const originalOffers = [...(inc.offeredAmbulanceIds || [])];

    // Hospital accepts BEFORE any ambulance acts
    harness.hospitalRespond('HOSP-TRAUMA-1', inc.id, 'accepted', 'Trauma bay prepped');

    // Ambulance offers must remain visible and available
    expect(inc.offeredAmbulanceIds).toEqual(originalOffers);
    expect(inc.offeredAmbulanceIds?.length).toBeGreaterThan(0);
  });

  it('Case 3: Hospital acceptance does not change incident.stage', () => {
    const harness = createHarness();
    const inc = harness.reportIncident(criticalObs, 'N-07');

    expect(inc.stage).toBe('ambulance_searching');

    harness.hospitalRespond('HOSP-TRAUMA-1', inc.id, 'accepted');

    // Stage must strictly remain ambulance_searching so drivers can claim it
    expect(inc.stage).toBe('ambulance_searching');
  });

  it('Case 4: Hospital acceptance does not modify offeredAmbulanceIds', () => {
    const harness = createHarness();
    const inc = harness.reportIncident(criticalObs, 'N-07');
    const originalOffers = [...(inc.offeredAmbulanceIds || [])];

    harness.hospitalRespond('HOSP-TRAUMA-1', inc.id, 'accepted');

    expect(inc.offeredAmbulanceIds).toEqual(originalOffers);
  });

  it('Case 5: Ambulance subsequently accepts successfully after hospital acceptance', () => {
    const harness = createHarness();
    const inc = harness.reportIncident(criticalObs, 'N-07');
    const claimingDriverId = inc.offeredAmbulanceIds![0];

    // Hospital accepts first
    harness.hospitalRespond('HOSP-TRAUMA-1', inc.id, 'accepted');
    expect(inc.confirmedHospitalId).toBe('HOSP-TRAUMA-1');

    // Driver subsequently accepts
    const claimed = harness.acceptAmbulanceOffer(inc.id, claimingDriverId);
    expect(claimed).toBe(true);
    expect(inc.assignedAmbulanceId).toBe(claimingDriverId);
    expect(inc.stage).toBe('en_route_scene');
    expect(inc.confirmedHospitalId).toBe('HOSP-TRAUMA-1');
  });

  it('Case 6: Ambulance acceptance removes competing ambulance offers as before', () => {
    const harness = createHarness();
    const inc = harness.reportIncident(criticalObs, 'N-07');
    const claimingDriverId = inc.offeredAmbulanceIds![0];

    expect(inc.offeredAmbulanceIds!.length).toBeGreaterThan(0);

    harness.acceptAmbulanceOffer(inc.id, claimingDriverId);

    // Competing offers removed
    expect(inc.offeredAmbulanceIds).toEqual([]);
    expect(inc.assignedAmbulanceId).toBe(claimingDriverId);
  });

  it('Case 7: Hospital rejects before ambulance acceptance: next hospital gets notified, but ambulance offers remain active', () => {
    const harness = createHarness();
    const inc = harness.reportIncident(criticalObs, 'N-07');
    const originalOffers = [...(inc.offeredAmbulanceIds || [])];

    // Hospital 1 rejects before ambulance claims
    harness.hospitalRespond('HOSP-TRAUMA-1', inc.id, 'divert', 'Over capacity');

    // Next hospital notified
    expect(inc.provisionalHospitalId).toBe('HOSP-TRAUMA-2');
    const hosp2 = harness.getFacilities().find((f) => f.id === 'HOSP-TRAUMA-2');
    expect(hosp2?.incomingRequests?.find((r) => r.incidentId === inc.id)).toBeDefined();

    // Ambulance dispatch state and offers remain completely active
    expect(inc.stage).toBe('ambulance_searching');
    expect(inc.offeredAmbulanceIds).toEqual(originalOffers);
    expect(inc.assignedAmbulanceId).toBeUndefined();
  });

  it('Case 8: Hospital rejects after ambulance acceptance: the assigned ambulance remains assigned', () => {
    const harness = createHarness();
    const inc = harness.reportIncident(criticalObs, 'N-07');
    const assignedAmbulanceId = inc.offeredAmbulanceIds![0];

    // Ambulance claims the incident
    harness.acceptAmbulanceOffer(inc.id, assignedAmbulanceId);
    expect(inc.assignedAmbulanceId).toBe(assignedAmbulanceId);
    expect(inc.stage).toBe('en_route_scene');

    // Hospital 1 now rejects
    harness.hospitalRespond('HOSP-TRAUMA-1', inc.id, 'divert');

    // Hospital rerouted, but assigned ambulance remains untouched
    expect(inc.provisionalHospitalId).toBe('HOSP-TRAUMA-2');
    expect(inc.assignedAmbulanceId).toBe(assignedAmbulanceId);
    expect(inc.stage).toBe('en_route_scene');
  });

  it('Case 9: Hospital does not respond: provisional hospital remains the planned destination', () => {
    const harness = createHarness();
    const inc = harness.reportIncident(criticalObs, 'N-07');

    // No hospital response recorded
    expect(inc.confirmedHospitalId).toBeUndefined();
    expect(inc.provisionalHospitalId).toBe('HOSP-TRAUMA-1');
    expect(inc.rejectedHospitalIds).toEqual([]);
  });

  it('Case 10: Ambulance can begin patient transport to the provisional hospital without explicit acceptance', () => {
    const harness = createHarness();
    const inc = harness.reportIncident(criticalObs, 'N-07');
    const assignedAmbulanceId = inc.offeredAmbulanceIds![0];

    // Ambulance accepts and arrives on scene
    harness.acceptAmbulanceOffer(inc.id, assignedAmbulanceId);

    // Hospital has NOT accepted (confirmedHospitalId is undefined)
    expect(inc.confirmedHospitalId).toBeUndefined();
    expect(inc.provisionalHospitalId).toBe('HOSP-TRAUMA-1');

    // Patient loaded: transport initiates using provisional destination
    const started = harness.driverMarkPatientLoaded(assignedAmbulanceId, inc.id);
    expect(started).toBe(true);
    expect(inc.stage).toBe('en_route_hospital');
    const amb = harness.getAmbulances().find((a) => a.id === assignedAmbulanceId);
    expect(amb?.status).toBe('transporting');
  });

  it('Case 11: Explicitly accepted hospital remains locked as destination', () => {
    const harness = createHarness();
    const inc = harness.reportIncident(criticalObs, 'N-07');

    harness.hospitalRespond('HOSP-TRAUMA-1', inc.id, 'accepted');
    expect(inc.confirmedHospitalId).toBe('HOSP-TRAUMA-1');

    // Attempting subsequent divert on confirmed destination is ignored
    harness.hospitalRespond('HOSP-TRAUMA-1', inc.id, 'divert');
    expect(inc.confirmedHospitalId).toBe('HOSP-TRAUMA-1');
    expect(harness.getAuditLogs()).toContain('Response Ignored: Destination locked to HOSP-TRAUMA-1');
  });

  it('Case 12: Previously rejected hospitals cannot be selected again', () => {
    const harness = createHarness();
    const inc = harness.reportIncident(criticalObs, 'N-07');

    harness.hospitalRespond('HOSP-TRAUMA-1', inc.id, 'divert');

    expect(inc.rejectedHospitalIds).toEqual(['HOSP-TRAUMA-1']);
    expect(inc.provisionalHospitalId).toBe('HOSP-TRAUMA-2');
    expect(inc.provisionalHospitalId).not.toBe('HOSP-TRAUMA-1');
  });

  it('Case 13: No eligible hospital triggers dispatcher intervention', () => {
    const harness = createHarness();
    const inc = harness.reportIncident(criticalObs, 'N-07');
    const originalOffers = [...(inc.offeredAmbulanceIds || [])];

    // Both trauma centers reject critical trauma
    harness.hospitalRespond('HOSP-TRAUMA-1', inc.id, 'divert');
    harness.hospitalRespond('HOSP-TRAUMA-2', inc.id, 'divert');

    // No eligible hospital remains
    expect(inc.provisionalHospitalId).toBeUndefined();
    expect(inc.rejectedHospitalIds).toEqual(['HOSP-TRAUMA-1', 'HOSP-TRAUMA-2']);
    expect(harness.getAuditLogs()).toContain('Intervention required: all hospitals rejected or ineligible');

    // Ambulance offers still remain active for responder care
    expect(inc.offeredAmbulanceIds).toEqual(originalOffers);
  });

  it('Case 14: Existing ambulance completion and release behavior remains intact', () => {
    const harness = createHarness();
    const inc = harness.reportIncident(criticalObs, 'N-07');
    const assignedAmbulanceId = inc.offeredAmbulanceIds![0];

    // Lifecycle sequence
    harness.acceptAmbulanceOffer(inc.id, assignedAmbulanceId);
    harness.hospitalRespond('HOSP-TRAUMA-1', inc.id, 'accepted');
    harness.driverMarkPatientLoaded(assignedAmbulanceId, inc.id);

    // Arrive at hospital & release ambulance
    const initialBeds = harness.getFacilities().find((f) => f.id === 'HOSP-TRAUMA-1')!.availableBeds;
    harness.driverMarkArrivalAtHospital(assignedAmbulanceId, inc.id);

    expect(inc.stage).toBe('completed');
    const amb = harness.getAmbulances().find((a) => a.id === assignedAmbulanceId);
    expect(amb?.status).toBe('available');
    expect(amb?.currentIncidentId).toBeUndefined();

    const finalBeds = harness.getFacilities().find((f) => f.id === 'HOSP-TRAUMA-1')!.availableBeds;
    expect(finalBeds).toBe(initialBeds - 1);
  });
});
