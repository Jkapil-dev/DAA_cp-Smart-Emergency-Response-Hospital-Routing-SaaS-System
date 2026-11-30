import React, { createContext, useContext, useState, useMemo, useCallback, useEffect } from 'react';
import { CityNetwork, RoutingObjective, RouteResult } from '../types/graph';
import { Incident, IncidentObservations, DispatchStage } from '../types/incident';
import { MedicalFacility, HospitalRecommendationResult } from '../types/hospital';
import { Ambulance, AmbulanceRecommendation } from '../types/ambulance';
import { GridConfig, GridSearchResult } from '../types/grid';
import { PoliceAlert, TrafficIntervention } from '../types/police';
import { AuditEvent, AuditCategory } from '../types/audit';
import { getInitialCityNetwork } from '../data/cityGraph';
import { getInitialFacilities } from '../data/facilities';
import { getInitialAmbulances } from '../data/ambulances';
import { getInitialIncidents } from '../data/defaultIncidents';
import { evaluateSeverity } from '../engine/severityEngine';
import { selectBestAmbulance } from '../engine/ambulanceEngine';
import { recommendHospital, createHospitalIncomingNotice } from '../engine/hospitalEngine';
import { searchAmbulanceExpandingGrid, DEFAULT_GRID_CONFIG } from '../engine/gridDiscoveryEngine';
import { createPoliceAlertForIncident, generateTrafficControlIntervention } from '../engine/policeEngine';
import { aStar } from '../algorithms/astar';
import { dijkstra } from '../algorithms/dijkstra';
import {
  isSharedSimulationStorageEvent,
  readSharedSimulationState,
  writeSharedSimulationState,
} from '../services/demoSimulationSync';
import { clearDemoDispatchClaims } from '../services/demoDispatchClaims';
import { getNearestOfferGroup } from '../services/dispatchOffers';

export type UserRole = 'reporter' | 'driver' | 'hospital' | 'dispatcher' | 'algorithm_lab' | 'scenarios';

interface SimulationContextValue {
  network: CityNetwork;
  facilities: MedicalFacility[];
  ambulances: Ambulance[];
  incidents: Incident[];
  activeIncidentId: string | null;
  activeIncident: Incident | null;
  routingAlgorithm: 'dijkstra' | 'astar';
  routingObjective: RoutingObjective;
  highlightedRoute: RouteResult | null;
  activeHospitalRecommendation: HospitalRecommendationResult | null;
  activeAmbulanceRecommendation: AmbulanceRecommendation | null;

  // Multi-role & Simulation state
  activeRole: UserRole;
  selectedHospitalId: string;
  selectedAmbulanceId: string;
  gridConfig: GridConfig;
  latestGridResult: GridSearchResult | null;
  policeAlerts: PoliceAlert[];
  auditEvents: AuditEvent[];
  demoSyncError: string | null;

  // Setters & Role Switching
  setActiveRole: (role: UserRole) => void;
  setSelectedHospitalId: (id: string) => void;
  setSelectedAmbulanceId: (id: string) => void;
  setActiveIncidentId: (id: string | null) => void;
  setRoutingAlgorithm: (algo: 'dijkstra' | 'astar') => void;
  setRoutingObjective: (obj: RoutingObjective) => void;
  setHighlightedRoute: (route: RouteResult | null) => void;
  setGridConfig: (config: GridConfig) => void;

  // Workflow Actions
  createIncident: (
    title: string,
    locationNodeId: string,
    observations: IncidentObservations,
    reporterUserId?: string
  ) => Incident;
  updateIncidentObservations: (
    incidentId: string,
    newObs: IncidentObservations,
    noteText?: string
  ) => void;
  dispatchAmbulanceToIncident: (incidentId: string, ambulanceId: string) => void;
  driverAcknowledgeDispatch: (
    ambulanceId: string,
    incidentId: string,
    accept: boolean,
    declineReason?: string
  ) => void;
  declineDispatchOffer: (incidentId: string, ambulanceId: string, reason: string) => void;
  driverStepMovement: (ambulanceId: string) => void;
  driverMarkArrivalAtScene: (ambulanceId: string, incidentId: string) => void;
  driverSubmitOnSceneReport: (
    ambulanceId: string,
    incidentId: string,
    newObs: IncidentObservations,
    equipment: string[],
    noteText: string
  ) => void;
  driverMarkPatientLoaded: (ambulanceId: string, incidentId: string) => void;
  driverMarkArrivalAtHospital: (ambulanceId: string, incidentId: string) => void;
  confirmHospitalDestination: (
    incidentId: string,
    hospitalId: string,
    overrideConfirmed?: boolean
  ) => void;
  hospitalRespond: (
    hospitalId: string,
    incidentId: string,
    response: 'accepted' | 'divert' | 'capacity_override',
    notes?: string
  ) => void;
  policeAcknowledgeAlert: (alertId: string, officerId?: string) => void;
  policeAddIntervention: (
    alertId: string,
    type: TrafficIntervention['type'],
    targetLocation: string,
    notes?: string
  ) => void;
  advanceIncidentStage: (incidentId: string, newStage: DispatchStage) => void;
  toggleRoadBlock: (edgeId: string) => void;
  updateFacilityBeds: (facilityId: string, newAvailableBeds: number) => void;
  updateFacilityResources: (facilityId: string, updates: Partial<MedicalFacility>) => void;
  resetSimulationData: () => void;
  triggerGridSearchForIncident: (incidentId: string) => GridSearchResult | null;
  updateAmbulanceCrewReport: (
    ambulanceId: string,
    incidentId: string,
    newObservations: IncidentObservations,
    crewNote: string
  ) => void;
}

const SimulationContext = createContext<SimulationContextValue | null>(null);

export const SimulationProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [initialShared] = useState(readSharedSimulationState);
  const [demoSyncError, setDemoSyncError] = useState<string | null>(initialShared.error);
  const [syncEnabled, setSyncEnabled] = useState(!initialShared.error);
  const [network, setNetwork] = useState<CityNetwork>(
    () => initialShared.state?.network || getInitialCityNetwork()
  );
  const [facilities, setFacilities] = useState<MedicalFacility[]>(
    () => initialShared.state?.facilities || getInitialFacilities()
  );
  const [ambulances, setAmbulances] = useState<Ambulance[]>(
    () => initialShared.state?.ambulances || getInitialAmbulances()
  );
  const [incidents, setIncidents] = useState<Incident[]>(
    () => initialShared.state?.incidents || getInitialIncidents()
  );
  const [activeIncidentId, setActiveIncidentId] = useState<string | null>('INC-2026-081');
  const [routingAlgorithm, setRoutingAlgorithm] = useState<'dijkstra' | 'astar'>('dijkstra');
  const [routingObjective, setRoutingObjective] = useState<RoutingObjective>('travelTime');
  const [highlightedRoute, setHighlightedRoute] = useState<RouteResult | null>(null);

  // Multi-role state
  const [activeRole, setActiveRole] = useState<UserRole>('dispatcher');
  const [selectedHospitalId, setSelectedHospitalId] = useState<string>('HOSP-TRAUMA-1');
  const [selectedAmbulanceId, setSelectedAmbulanceId] = useState<string>('AMB-101');
  const [gridConfig, setGridConfig] = useState<GridConfig>(DEFAULT_GRID_CONFIG);
  const [latestGridResult, setLatestGridResult] = useState<GridSearchResult | null>(null);
  const [declinedMap, setDeclinedMap] = useState<Record<string, string[]>>({}); // incidentId -> declined ambulanceIds

  // Initial police alerts from initial incidents
  const [policeAlerts, setPoliceAlerts] = useState<PoliceAlert[]>(() => {
    if (initialShared.state) return initialShared.state.policeAlerts;
    const initNet = getInitialCityNetwork();
    const initIncs = getInitialIncidents();
    return initIncs.map((inc) => createPoliceAlertForIncident(inc, initNet, inc.assignedAmbulanceId));
  });

  // Audit event log
  const [auditEvents, setAuditEvents] = useState<AuditEvent[]>(() => initialShared.state?.auditEvents || [
    {
      id: 'AUD-001',
      timestamp: new Date().toISOString(),
      category: 'incident',
      action: 'System Initialized',
      actor: 'Simulation Engine',
      input: { initialIncidents: 3, ambulances: 4, hospitals: 5 },
      outcome: 'Ready',
      reason: 'Deterministic benchmark state loaded.',
    },
  ]);

  useEffect(() => {
    const handleStorage = (event: StorageEvent) => {
      if (!isSharedSimulationStorageEvent(event) || !event.newValue) return;
      const { state, error } = readSharedSimulationState();
      if (error) {
        setDemoSyncError(error);
        return;
      }
      if (!state) return;

      setNetwork(state.network);
      setFacilities(state.facilities);
      setAmbulances(state.ambulances);
      setIncidents(state.incidents);
      setPoliceAlerts(state.policeAlerts);
      setAuditEvents(state.auditEvents);
      setDemoSyncError(null);
    };

    window.addEventListener('storage', handleStorage);
    return () => window.removeEventListener('storage', handleStorage);
  }, []);

  useEffect(() => {
    if (!syncEnabled) return;
    try {
      writeSharedSimulationState({
        network,
        facilities,
        ambulances,
        incidents,
        policeAlerts,
        auditEvents,
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unknown storage error.';
      console.error('Unable to synchronize shared simulation data.', error);
      setDemoSyncError(`Shared demo data could not be saved: ${message}`);
    }
  }, [network, facilities, ambulances, incidents, policeAlerts, auditEvents, syncEnabled]);

  const logAudit = useCallback(
    (
      category: AuditCategory,
      action: string,
      actor: string,
      input: Record<string, any>,
      outcome: string,
      reason: string,
      incidentId?: string
    ) => {
      const newEvent: AuditEvent = {
        id: `AUD-${Date.now()}-${Math.floor(100 + Math.random() * 900)}`,
        timestamp: new Date().toISOString(),
        incidentId,
        category,
        action,
        actor,
        input,
        outcome,
        reason,
      };
      setAuditEvents((prev) => [newEvent, ...prev.slice(0, 199)]); // keep recent 200
    },
    []
  );

  // Active Incident
  const activeIncident = useMemo(() => {
    return incidents.find((inc) => inc.id === activeIncidentId) || null;
  }, [incidents, activeIncidentId]);

  // Dynamic recommendations for active incident
  const activeAmbulanceRecommendation = useMemo(() => {
    if (!activeIncident) return null;
    const excluded = declinedMap[activeIncident.id] || [];
    return selectBestAmbulance(ambulances, activeIncident, network, {
      algorithm: routingAlgorithm,
      objective: routingObjective,
      discoveryMethod: 'grid_expansion',
      excludedAmbulanceIds: excluded,
    });
  }, [ambulances, activeIncident, network, routingAlgorithm, routingObjective, declinedMap]);

  const activeHospitalRecommendation = useMemo(() => {
    if (!activeIncident) return null;
    return recommendHospital(facilities, activeIncident, network, {
      algorithm: routingAlgorithm,
      objective: routingObjective,
      isProvisional:
        activeIncident.stage !== 'destination_confirmed' && activeIncident.stage !== 'en_route_hospital',
    });
  }, [facilities, activeIncident, network, routingAlgorithm, routingObjective]);

  // Trigger grid search explicitly for an incident
  const triggerGridSearchForIncident = useCallback(
    (incidentId: string): GridSearchResult | null => {
      const inc = incidents.find((i) => i.id === incidentId);
      if (!inc) return null;
      const excluded = declinedMap[incidentId] || [];
      const res = searchAmbulanceExpandingGrid(ambulances, inc, network, {
        config: gridConfig,
        algorithm: routingAlgorithm,
        objective: routingObjective,
        excludedAmbulanceIds: excluded,
      });
      setLatestGridResult(res);
      logAudit(
        'grid_discovery',
        'Expanding Grid Search Executed',
        'GridDiscoveryEngine',
        { incidentId, ringsSearched: res.searchedRings.length, candidatesEvaluated: res.evaluatedCandidates.length },
        res.selectedAmbulanceId ? `Discovered ${res.selectedAmbulanceId}` : 'Escalated / No Unit Found',
        res.selectionReason,
        incidentId
      );
      return res;
    },
    [incidents, ambulances, network, gridConfig, routingAlgorithm, routingObjective, declinedMap, logAudit]
  );

  // Action: Create Incident (Complete automated pipeline)
  const createIncident = useCallback(
    (
      title: string,
      locationNodeId: string,
      observations: IncidentObservations,
      reporterUserId?: string
    ): Incident => {
      const evaluation = evaluateSeverity(observations);
      const newId = `INC-${new Date().getFullYear()}-${Date.now()}-${Math.floor(100 + Math.random() * 900)}`;
      const node = network.nodes.find((n) => n.id === locationNodeId);

      const newIncident: Incident = {
        id: newId,
        title,
        locationNodeId,
        locationAddress: node ? `${node.name} (${node.zone} Sector)` : `Node ${locationNodeId}`,
        coordinates: node ? { x: node.x, y: node.y } : { x: 500, y: 300 },
        reportedAt: new Date().toISOString(),
        stage: 'ambulance_searching',
        initialObservations: observations,
        currentObservations: observations,
        severityEvaluation: evaluation,
        reportedByUserId: reporterUserId,
        offeredAmbulanceIds: [],
        rejectedHospitalIds: [],
        notesHistory: [
          {
            timestamp: new Date().toISOString(),
            note: `Emergency reported. Deterministic triage assessed as ${evaluation.severity.toUpperCase()}.${
              evaluation.missingInformation.length > 0 ? ` (Preserving ${evaluation.missingInformation.length} unknown fields)` : ''
            }`,
            author: 'Triage Rule Engine',
          },
        ],
      };

      logAudit(
        'incident',
        'Incident Created',
        observations.callerName ? `Reporter: ${observations.callerName}` : 'Citizen Portal',
        { title, locationNodeId, severity: evaluation.severity },
        newId,
        'Deterministic rules evaluated intake criteria.',
        newId
      );

      // Automated Step 1: Create simulated police alert
      const polAlert = createPoliceAlertForIncident(newIncident, network);
      newIncident.policeAlertId = polAlert.id;
      setPoliceAlerts((prev) => [polAlert, ...prev]);
      logAudit(
        'police_traffic',
        'Police Alert Dispatched',
        'Automated Workflow',
        { alertId: polAlert.id, assistance: polAlert.assistanceTypeRequested },
        polAlert.status,
        'Simulated police traffic assistance alert queued and delivered.',
        newId
      );

      // Automated Step 2: Notify suitable candidate hospitals with provisional resource requests
      const hospitalRec = recommendHospital(facilities, newIncident, network, {
        algorithm: routingAlgorithm,
        objective: routingObjective,
      });

      if (hospitalRec.recommendedFacility) {
        newIncident.provisionalHospitalId = hospitalRec.recommendedFacility.id;
        const notice = createHospitalIncomingNotice(hospitalRec.recommendedFacility, newIncident, 12);
        setFacilities((prev) =>
          prev.map((f) => {
            if (f.id === hospitalRec.recommendedFacility!.id) {
              const currentRequests = f.incomingRequests || [];
              return {
                ...f,
                incomingRequests: [notice, ...currentRequests],
              };
            }
            return f;
          })
        );
        logAudit(
          'hospital_coordination',
          'Provisional Hospital Notification',
          'Automated Workflow',
          { hospitalId: hospitalRec.recommendedFacility.id, bedsRequested: notice.resourceRequest.bedsRequested },
          'Notification Queued',
          hospitalRec.justification,
          newId
        );
      }

      // Automated Step 3: Execute expanding square-grid ambulance discovery
      const gridResult = searchAmbulanceExpandingGrid(ambulances, newIncident, network, {
        config: gridConfig,
        algorithm: routingAlgorithm,
        objective: routingObjective,
      });
      setLatestGridResult(gridResult);

      let finalIncident = { ...newIncident };

      if (gridResult.selectedAmbulanceId) {
        const offeredIds = getNearestOfferGroup(gridResult);

        finalIncident.stage = 'ambulance_searching';
        finalIncident.offeredAmbulanceIds = offeredIds;
        finalIncident.notesHistory.push({
          timestamp: new Date().toISOString(),
          note: `Dispatch offer sent to ${offeredIds.length} nearby eligible driver(s) from Ring ${gridResult.selectedRingIndex}. First acceptance claims the incident.`,
          author: 'Grid Discovery Engine',
        });
      } else {
        finalIncident.stage = 'escalated';
        finalIncident.notesHistory.push({
          timestamp: new Date().toISOString(),
          note: gridResult.escalationReason || 'Fleet exhausted during grid search. Mutual aid required.',
          author: 'Grid Discovery Engine',
        });
      }

      setIncidents((prev) => [finalIncident, ...prev]);
      setActiveIncidentId(newId);
      return finalIncident;
    },
    [network, facilities, ambulances, routingAlgorithm, routingObjective, gridConfig, logAudit]
  );

  const declineDispatchOffer = useCallback(
    (incidentId: string, ambulanceId: string, reason: string) => {
      const incident = incidents.find((item) => item.id === incidentId);
      const ambulance = ambulances.find((item) => item.id === ambulanceId);
      if (!incident || !ambulance || incident.stage !== 'ambulance_searching') return;

      const declinedIds = [...new Set([...(declinedMap[incidentId] || []), ambulanceId])];
      const remainingOffers = (incident.offeredAmbulanceIds || []).filter((id) => id !== ambulanceId);
      setDeclinedMap((previous) => ({ ...previous, [incidentId]: declinedIds }));
      setAmbulances((previous) =>
        previous.map((item) =>
          item.id === ambulanceId
            ? {
                ...item,
                declineHistory: [
                  ...(item.declineHistory || []),
                  { incidentId, reason, timestamp: new Date().toISOString() },
                ],
              }
            : item
        )
      );

      if (remainingOffers.length > 0) {
        setIncidents((previous) =>
          previous.map((item) =>
            item.id === incidentId
              ? {
                  ...item,
                  offeredAmbulanceIds: remainingOffers,
                  notesHistory: [
                    {
                      timestamp: new Date().toISOString(),
                      note: `${ambulance.callSign} declined the dispatch offer (${reason}). Remaining nearby drivers may still accept.`,
                      author: `${ambulance.callSign} Driver`,
                    },
                    ...item.notesHistory,
                  ],
                }
              : item
          )
        );
        return;
      }

      const nextWave = searchAmbulanceExpandingGrid(ambulances, incident, network, {
        config: gridConfig,
        algorithm: routingAlgorithm,
        objective: routingObjective,
        excludedAmbulanceIds: declinedIds,
      });
      setLatestGridResult(nextWave);
      const nextOffers = getNearestOfferGroup(nextWave);

      setIncidents((previous) =>
        previous.map((item) =>
          item.id === incidentId
            ? {
                ...item,
                stage: nextOffers.length > 0 ? 'ambulance_searching' : 'escalated',
                offeredAmbulanceIds: nextOffers,
                notesHistory: [
                  {
                    timestamp: new Date().toISOString(),
                    note:
                      nextOffers.length > 0
                        ? `${ambulance.callSign} declined (${reason}). Dispatch offer expanded to the next nearby driver group.`
                        : `${ambulance.callSign} declined (${reason}). No eligible driver remains; mutual aid is required.`,
                    author: 'Grid Discovery Engine',
                  },
                  ...item.notesHistory,
                ],
              }
            : item
        )
      );
      logAudit(
        'driver_action',
        'Dispatch Offer Declined',
        ambulance.callSign,
        { incidentId, ambulanceId, reason },
        nextOffers.length > 0 ? 'Next Driver Group Notified' : 'Mutual Aid Required',
        nextWave.selectionReason,
        incidentId
      );
    },
    [
      incidents,
      ambulances,
      network,
      gridConfig,
      routingAlgorithm,
      routingObjective,
      declinedMap,
      logAudit,
    ]
  );

  // Action: Driver Acknowledges Dispatch (Accept or Decline with Reason)
  const driverAcknowledgeDispatch = useCallback(
    (ambulanceId: string, incidentId: string, accept: boolean, declineReason?: string) => {
      const inc = incidents.find((i) => i.id === incidentId);
      const amb = ambulances.find((a) => a.id === ambulanceId);
      if (!inc || !amb) return;

      const router = routingAlgorithm === 'astar' ? aStar : dijkstra;

      if (accept) {
        // Driver accepted!
        const route = router(network, amb.currentNodeId, inc.locationNodeId, routingObjective);
        const node = network.nodes.find((n) => n.id === amb.currentNodeId);

        setAmbulances((prev) =>
          prev.map((a) => {
            if (a.id === ambulanceId) {
              return {
                ...a,
                status: 'en_route_scene',
                currentIncidentId: incidentId,
                reservedForIncidentId: undefined,
                currentRoutePath: route.path,
                routeProgressIndex: 0,
                simulatedCoordinates: node ? { x: node.x, y: node.y } : undefined,
              };
            }
            return a;
          })
        );

        setIncidents((prev) =>
          prev.map((i) => {
            if (i.id === incidentId) {
              return {
                ...i,
                stage: 'en_route_scene',
                assignedAmbulanceId: ambulanceId,
                offeredAmbulanceIds: [],
                notesHistory: [
                  {
                    timestamp: new Date().toISOString(),
                    note: `Driver ${amb.callSign} accepted dispatch. Unit en route to scene (ETA: ${route.totalTravelTimeMinutes} min).`,
                    author: `Unit ${amb.callSign} Driver`,
                  },
                  ...i.notesHistory,
                ],
              };
            }
            return i;
          })
        );

        // Update police alert with assigned vehicle
        setPoliceAlerts((prev) =>
          prev.map((p) => {
            if (p.incidentId === incidentId) {
              return {
                ...p,
                ambulanceAssignedCallSign: amb.callSign,
                status: 'intervention_active',
              };
            }
            return p;
          })
        );

        logAudit(
          'driver_action',
          'Dispatch Accepted',
          amb.callSign,
          { incidentId, ambulanceId, etaMinutes: route.totalTravelTimeMinutes },
          'En Route to Scene',
          'Driver acknowledged dispatch and activated GPS route guidance.',
          incidentId
        );
      } else {
        // Driver declined with reason!
        const reasonText = declineReason || 'Driver reporting technical or crew issue';

        // 1. Release reservation on declining ambulance
        setAmbulances((prev) =>
          prev.map((a) => {
            if (a.id === ambulanceId) {
              const hist = a.declineHistory || [];
              return {
                ...a,
                status: 'available',
                currentIncidentId: undefined,
                reservedForIncidentId: undefined,
                declineHistory: [
                  ...hist,
                  { incidentId, reason: reasonText, timestamp: new Date().toISOString() },
                ],
              };
            }
            return a;
          })
        );

        // 2. Track in declined map
        const newDeclined = [...(declinedMap[incidentId] || []), ambulanceId];
        setDeclinedMap((prev) => ({ ...prev, [incidentId]: newDeclined }));

        logAudit(
          'driver_action',
          'Dispatch Declined',
          amb.callSign,
          { incidentId, ambulanceId, declineReason: reasonText },
          'Reservation Released',
          `Driver declined assignment: ${reasonText}. Triggering expanding grid retry.`,
          incidentId
        );

        // 3. Automated retry: search next candidate or expand grid ring
        const retryResult = searchAmbulanceExpandingGrid(ambulances, inc, network, {
          config: gridConfig,
          algorithm: routingAlgorithm,
          objective: routingObjective,
          excludedAmbulanceIds: newDeclined,
        });
        setLatestGridResult(retryResult);

        if (retryResult.selectedAmbulanceId) {
          const nextId = retryResult.selectedAmbulanceId;
          setAmbulances((prev) =>
            prev.map((a) => {
              if (a.id === nextId) {
                return {
                  ...a,
                  status: 'reserved',
                  reservedForIncidentId: incidentId,
                  currentIncidentId: incidentId,
                };
              }
              return a;
            })
          );

          setIncidents((prev) =>
            prev.map((i) => {
              if (i.id === incidentId) {
                return {
                  ...i,
                  stage: 'ambulance_assigned',
                  assignedAmbulanceId: nextId,
                  notesHistory: [
                    {
                      timestamp: new Date().toISOString(),
                      note: `Unit ${ambulanceId} declined (${reasonText}). Expanding grid re-assigned next candidate ${nextId}.`,
                      author: 'Grid Discovery Engine',
                    },
                    ...i.notesHistory,
                  ],
                };
              }
              return i;
            })
          );
          setSelectedAmbulanceId(nextId);
        } else {
          setIncidents((prev) =>
            prev.map((i) => {
              if (i.id === incidentId) {
                return {
                  ...i,
                  stage: 'escalated',
                  notesHistory: [
                    {
                      timestamp: new Date().toISOString(),
                      note: `Unit ${ambulanceId} declined (${reasonText}). Fleet search exhausted across all rings. Escalated to regional mutual aid.`,
                      author: 'Grid Discovery Engine',
                    },
                    ...i.notesHistory,
                  ],
                };
              }
              return i;
            })
          );
        }
      }
    },
    [incidents, ambulances, network, routingAlgorithm, routingObjective, gridConfig, declinedMap, logAudit]
  );

  // Action: Step Driver Simulated Movement along Route
  const driverStepMovement = useCallback(
    (ambulanceId: string) => {
      setAmbulances((prev) =>
        prev.map((amb) => {
          if (amb.id !== ambulanceId) return amb;
          if (!amb.currentRoutePath || amb.currentRoutePath.length === 0) return amb;

          const currentIndex = amb.routeProgressIndex ?? 0;
          const nextIndex = Math.min(currentIndex + 1, amb.currentRoutePath.length - 1);
          const nextNodeId = amb.currentRoutePath[nextIndex];
          const node = network.nodes.find((n) => n.id === nextNodeId);

          return {
            ...amb,
            currentNodeId: nextNodeId,
            routeProgressIndex: nextIndex,
            simulatedCoordinates: node ? { x: node.x, y: node.y } : amb.simulatedCoordinates,
          };
        })
      );
    },
    [network]
  );

  // Action: Mark Arrival at Scene
  const driverMarkArrivalAtScene = useCallback(
    (ambulanceId: string, incidentId: string) => {
      setAmbulances((prev) =>
        prev.map((a) => {
          if (a.id === ambulanceId) {
            return { ...a, status: 'on_scene' };
          }
          return a;
        })
      );

      setIncidents((prev) =>
        prev.map((inc) => {
          if (inc.id === incidentId) {
            return {
              ...inc,
              stage: 'scene_arrived',
              notesHistory: [
                {
                  timestamp: new Date().toISOString(),
                  note: `Unit ${ambulanceId} arrived at accident scene. On-scene triage commencing.`,
                  author: `Unit ${ambulanceId} Crew`,
                },
                ...inc.notesHistory,
              ],
            };
          }
          return inc;
        })
      );

      logAudit(
        'driver_action',
        'Arrival at Scene',
        `Ambulance ${ambulanceId}`,
        { incidentId },
        'On Scene',
        'Ambulance confirmed physical arrival at accident scene.',
        incidentId
      );
    },
    [logAudit]
  );

  // Action: Driver Submits Updated On-Scene Field Report
  const driverSubmitOnSceneReport = useCallback(
    (
      ambulanceId: string,
      incidentId: string,
      newObs: IncidentObservations,
      equipment: string[],
      noteText: string
    ) => {
      const newEvaluation = evaluateSeverity(newObs);

      setAmbulances((prev) =>
        prev.map((a) => {
          if (a.id === ambulanceId) {
            return { ...a, verifiedEquipment: equipment };
          }
          return a;
        })
      );

      setIncidents((prev) =>
        prev.map((inc) => {
          if (inc.id === incidentId) {
            return {
              ...inc,
              stage: 'assessment_updated',
              currentObservations: newObs,
              severityEvaluation: newEvaluation,
              notesHistory: [
                {
                  timestamp: new Date().toISOString(),
                  note: `[Field Paramedic Assessment]: Severity evaluated as ${newEvaluation.severity.toUpperCase()}. ${noteText}`,
                  author: `Crew ${ambulanceId}`,
                },
                ...inc.notesHistory,
              ],
            };
          }
          return inc;
        })
      );

      logAudit(
        'triage_severity',
        'Field Assessment Updated',
        `Paramedic Unit ${ambulanceId}`,
        { incidentId, newSeverity: newEvaluation.severity, equipmentCount: equipment.length },
        newEvaluation.severity,
        `On-scene observation update re-triggered triage rules: ${newEvaluation.reasons.join('; ')}`,
        incidentId
      );
    },
    [logAudit]
  );

  // Action: Confirm Destination Hospital
  const confirmHospitalDestination = useCallback(
    (incidentId: string, hospitalId: string, overrideConfirmed?: boolean) => {
      const router = routingAlgorithm === 'astar' ? aStar : dijkstra;
      const inc = incidents.find((i) => i.id === incidentId);
      const hosp = facilities.find((f) => f.id === hospitalId);

      // Safeguard: Never change an already confirmed and locked destination
      if (inc?.confirmedHospitalId && inc.confirmedHospitalId !== hospitalId) {
        logAudit(
          'hospital_coordination',
          'Confirmation Ignored: Destination Already Locked',
          `Facility ${hospitalId}`,
          { incidentId, requestedHospitalId: hospitalId, lockedHospitalId: inc.confirmedHospitalId },
          'Ignored',
          `Destination already confirmed and locked to ${inc.confirmedHospitalId}. Cannot change to ${hospitalId}.`,
          incidentId
        );
        return;
      }

      setIncidents((prev) =>
        prev.map((i) => {
          if (i.id === incidentId) {
            return {
              ...i,
              // DO NOT modify i.stage: hospital acceptance is an independent coordination event
              // that must not alter the ambulance dispatch lifecycle stage.
              confirmedHospitalId: hospitalId,
              capacityOverrideConfirmed: overrideConfirmed ?? i.capacityOverrideConfirmed,
              notesHistory: [
                {
                  timestamp: new Date().toISOString(),
                  note: `Destination confirmed: ${hosp ? hosp.name : hospitalId}${
                    overrideConfirmed ? ' [Emergency Capacity Override Authorized]' : ''
                  }.`,
                  author: 'Hospital Coordination',
                },
                ...i.notesHistory,
              ],
            };
          }
          return i;
        })
      );

      // Pre-calculate route to hospital for assigned ambulance if already assigned
      if (inc && hosp && inc.assignedAmbulanceId) {
        const assignedAmbulance = ambulances.find(
          (ambulance) => ambulance.id === inc.assignedAmbulanceId
        );
        const routeSourceNodeId =
          assignedAmbulance?.currentNodeId || inc.locationNodeId;
        const route = router(network, routeSourceNodeId, hosp.nodeId, routingObjective);
        setHighlightedRoute(route);

        // If the ambulance is already transporting, update its navigation route to the confirmed hospital
        if (assignedAmbulance?.status === 'transporting') {
          setAmbulances((prev) =>
            prev.map((ambulance) =>
              ambulance.id === inc.assignedAmbulanceId
                ? {
                    ...ambulance,
                    currentRoutePath: route.path,
                    routeProgressIndex: 0,
                  }
                : ambulance
            )
          );
        }
      }

      logAudit(
        'hospital_coordination',
        'Destination Confirmed',
        'Hospital Coordinator',
        { incidentId, hospitalId, overrideConfirmed },
        'Confirmed',
        `Destination finalized to ${hosp?.name || hospitalId}.`,
        incidentId
      );
    },
    [incidents, facilities, ambulances, network, routingAlgorithm, routingObjective, logAudit]
  );

  // Action: Hospital Responds to Incoming Emergency
  const hospitalRespond = useCallback(
    (
      hospitalId: string,
      incidentId: string,
      response: 'accepted' | 'divert' | 'capacity_override',
      notes?: string
    ) => {
      const inc = incidents.find((i) => i.id === incidentId);
      if (!inc) return;

      const targetFacility = facilities.find((f) => f.id === hospitalId);
      const incomingReq = targetFacility?.incomingRequests?.find((r) => r.incidentId === incidentId);

      // Validation 1: Incoming request must exist
      if (!incomingReq) {
        logAudit(
          'hospital_coordination',
          'Stale Hospital Response Ignored',
          `Facility ${hospitalId}`,
          { hospitalId, incidentId },
          'Ignored',
          `Ignored response from facility ${hospitalId}: no incoming request found for incident ${incidentId}.`,
          incidentId
        );
        return;
      }

      // Validation 2: A confirmed destination cannot be overwritten or diverted
      if (inc.confirmedHospitalId) {
        logAudit(
          'hospital_coordination',
          'Response Ignored: Destination Locked',
          `Facility ${hospitalId}`,
          { incidentId, hospitalId, confirmedHospitalId: inc.confirmedHospitalId },
          'Ignored',
          `Cannot process response from facility ${hospitalId}: destination is already confirmed and locked to ${inc.confirmedHospitalId}.`,
          incidentId
        );
        return;
      }

      // Validation 3: Incoming request must still be pending (or capacity_override)
      if (incomingReq.status !== 'pending' && incomingReq.status !== 'capacity_override') {
        logAudit(
          'hospital_coordination',
          'Stale Hospital Response Ignored',
          `Facility ${hospitalId}`,
          { hospitalId, incidentId, currentStatus: incomingReq.status },
          'Ignored',
          `Ignored response from facility ${hospitalId}: incoming request already in '${incomingReq.status}' status.`,
          incidentId
        );
        return;
      }

      // Validation 4: The hospital has not previously rejected the incident
      if (inc.rejectedHospitalIds?.includes(hospitalId)) {
        logAudit(
          'hospital_coordination',
          'Stale Hospital Response Ignored',
          `Facility ${hospitalId}`,
          { hospitalId, incidentId, rejectedHospitalIds: inc.rejectedHospitalIds },
          'Ignored',
          `Ignored response from facility ${hospitalId} as it has already explicitly rejected/diverted incident ${incidentId}.`,
          incidentId
        );
        return;
      }

      // Validation 5: The hospital must be the currently assigned provisional destination
      if (inc.provisionalHospitalId !== hospitalId) {
        logAudit(
          'hospital_coordination',
          'Stale Hospital Response Ignored',
          `Facility ${hospitalId}`,
          {
            hospitalId,
            incidentId,
            activeProvisionalHospitalId: inc.provisionalHospitalId,
          },
          'Ignored',
          `Ignored response from facility ${hospitalId} as it is not the active provisional destination for incident ${incidentId}.`,
          incidentId
        );
        return;
      }

      // Case B: Hospital accepts
      if (response === 'accepted' || response === 'capacity_override') {
        setFacilities((prev) =>
          prev.map((f) => {
            if (f.id === hospitalId) {
              const reqs = (f.incomingRequests || []).map((r) => {
                if (r.incidentId === incidentId) {
                  return { ...r, status: response, notes: notes || r.notes };
                }
                return r;
              });
              return { ...f, incomingRequests: reqs };
            }
            return f;
          })
        );

        confirmHospitalDestination(incidentId, hospitalId, response === 'capacity_override');

        logAudit(
          'hospital_coordination',
          `Hospital Response: ${response.toUpperCase()}`,
          `Facility ${hospitalId}`,
          { hospitalId, incidentId, response },
          response,
          notes || `Hospital coordinator recorded status ${response}. Destination locked.`,
          incidentId
        );
        return;
      }

      // Case D: Hospital explicitly rejects / diverts
      if (response === 'divert') {
        const divertingFacility = facilities.find((f) => f.id === hospitalId);
        const updatedRejectedIds = Array.from(
          new Set([...(inc.rejectedHospitalIds || []), hospitalId])
        );

        // 1. Update the diverting hospital's request status to 'divert'
        const updatedFacilities = facilities.map((f) => {
          if (f.id === hospitalId) {
            const reqs = (f.incomingRequests || []).map((r) => {
              if (r.incidentId === incidentId) {
                return { ...r, status: 'divert' as const, notes: notes || r.notes };
              }
              return r;
            });
            return { ...f, incomingRequests: reqs };
          }
          return f;
        });

        // 2. Incident snapshot with newly rejected hospital included
        const incidentSnapshot: Incident = {
          ...inc,
          rejectedHospitalIds: updatedRejectedIds,
        };

        // 3. Recalculate recommendation using the latest hospital resource availability,
        // incident severity and existing routing algorithm, excluding every previously rejected hospital
        const recommendation = recommendHospital(
          updatedFacilities,
          incidentSnapshot,
          network,
          {
            algorithm: routingAlgorithm,
            objective: routingObjective,
            excludedFacilityIds: updatedRejectedIds,
          }
        );

        const router = routingAlgorithm === 'astar' ? aStar : dijkstra;

        // Branch 1: Next eligible hospital is found
        if (recommendation.recommendedFacility) {
          const nextHospital = recommendation.recommendedFacility;
          const etaMinutes = recommendation.recommendedRoute
            ? Math.round(recommendation.recommendedRoute.totalTravelTimeMinutes)
            : 10;
          const newNotice = createHospitalIncomingNotice(
            nextHospital,
            incidentSnapshot,
            etaMinutes
          );

          // Make the new request visible in the respective hospital dashboard
          const facilitiesWithNewNotice = updatedFacilities.map((f) => {
            if (f.id === nextHospital.id) {
              const existing = f.incomingRequests || [];
              const filtered = existing.filter((r) => r.incidentId !== incidentId);
              return {
                ...f,
                incomingRequests: [newNotice, ...filtered],
              };
            }
            return f;
          });
          setFacilities(facilitiesWithNewNotice);

          const rerouteNote = {
            timestamp: new Date().toISOString(),
            note: `Divert/rejection reported by ${divertingFacility?.name || hospitalId}. Rerouted to next eligible facility: ${nextHospital.name} (${etaMinutes} min ETA). ${recommendation.justification}`,
            author: 'Hospital Coordination',
          };

          setIncidents((prev) =>
            prev.map((i) => {
              if (i.id === incidentId) {
                return {
                  ...i,
                  // Do NOT modify incident.stage or ambulance properties on hospital rejection
                  provisionalHospitalId: nextHospital.id,
                  rejectedHospitalIds: updatedRejectedIds,
                  notesHistory: [rerouteNote, ...i.notesHistory],
                };
              }
              return i;
            })
          );

          if (inc.assignedAmbulanceId && recommendation.recommendedRoute) {
            setHighlightedRoute(recommendation.recommendedRoute);
            const assignedAmb = ambulances.find((a) => a.id === inc.assignedAmbulanceId);
            if (assignedAmb?.status === 'transporting') {
              const route = router(
                network,
                assignedAmb.currentNodeId,
                nextHospital.nodeId,
                routingObjective
              );
              setAmbulances((prev) =>
                prev.map((a) =>
                  a.id === inc.assignedAmbulanceId
                    ? { ...a, currentRoutePath: route.path, routeProgressIndex: 0 }
                    : a
                )
              );
            }
          }

          logAudit(
            'hospital_coordination',
            'Hospital Divert & Rerouting',
            `Facility ${hospitalId} -> ${nextHospital.id}`,
            {
              incidentId,
              rejectedHospitalId: hospitalId,
              newProvisionalHospitalId: nextHospital.id,
              allRejectedHospitalIds: updatedRejectedIds,
              etaMinutes,
            },
            'Rerouted',
            `Incident rerouted to ${nextHospital.name} after ${divertingFacility?.name || hospitalId} reported divert.`,
            incidentId
          );
        } else {
          // Branch 2: No eligible hospital remains -> dispatcher intervention required
          setFacilities(updatedFacilities);

          const interventionNote = {
            timestamp: new Date().toISOString(),
            note: `Divert/rejection reported by ${divertingFacility?.name || hospitalId}. NO ELIGIBLE HOSPITAL REMAINING: ${recommendation.interventionReason || recommendation.justification}. Immediate dispatcher mutual-aid intervention required.`,
            author: 'Dispatcher Intervention Required',
          };

          setIncidents((prev) =>
            prev.map((i) => {
              if (i.id === incidentId) {
                return {
                  ...i,
                  // Do NOT cancel ambulance offers or unassign ambulance! Do NOT overwrite incident.stage!
                  provisionalHospitalId: undefined, // Do not retain rejected hospital as active destination
                  rejectedHospitalIds: updatedRejectedIds,
                  notesHistory: [interventionNote, ...i.notesHistory],
                };
              }
              return i;
            })
          );

          logAudit(
            'hospital_coordination',
            'Hospital Rejection: Intervention Required',
            `Facility ${hospitalId}`,
            {
              incidentId,
              rejectedHospitalId: hospitalId,
              allRejectedHospitalIds: updatedRejectedIds,
              interventionReason: recommendation.interventionReason,
            },
            'Intervention Required',
            `All eligible hospitals have rejected/diverted or are ineligible. Immediate regional dispatcher mutual-aid intervention required.`,
            incidentId
          );
        }
      }
    },
    [
      incidents,
      facilities,
      ambulances,
      network,
      routingAlgorithm,
      routingObjective,
      confirmHospitalDestination,
      logAudit,
    ]
  );

  // Action: Driver Marks Patient Loaded & Begins Transport
  const driverMarkPatientLoaded = useCallback(
    (ambulanceId: string, incidentId: string) => {
      const inc = incidents.find((i) => i.id === incidentId);
      if (!inc) return;

      const targetHospitalId = inc.confirmedHospitalId ?? inc.provisionalHospitalId;
      const isDiverted = targetHospitalId ? inc.rejectedHospitalIds?.includes(targetHospitalId) : true;
      const hosp = targetHospitalId ? facilities.find((f) => f.id === targetHospitalId) : null;

      if (!targetHospitalId || !hosp || isDiverted) {
        logAudit(
          'driver_action',
          'Transport Blocked',
          `Ambulance ${ambulanceId}`,
          { incidentId, targetHospitalId },
          'No Valid Destination',
          'Patient transport cannot activate: no valid or non-diverted destination hospital available. Dispatcher mutual aid intervention required.',
          incidentId
        );
        return;
      }

      const router = routingAlgorithm === 'astar' ? aStar : dijkstra;
      const ambulance = ambulances.find((item) => item.id === ambulanceId);

      const destNodeId = hosp.nodeId;
      const route = router(
        network,
        ambulance?.currentNodeId || inc.locationNodeId,
        destNodeId,
        routingObjective
      );

      setAmbulances((prev) =>
        prev.map((a) => {
          if (a.id === ambulanceId) {
            return {
              ...a,
              status: 'transporting',
              currentRoutePath: route.path,
              routeProgressIndex: 0,
            };
          }
          return a;
        })
      );

      setIncidents((prev) =>
        prev.map((i) => {
          if (i.id === incidentId) {
            return {
              ...i,
              stage: 'en_route_hospital',
              notesHistory: [
                {
                  timestamp: new Date().toISOString(),
                  note: `Patient loaded. Transporting to ${hosp.name} (${
                    inc.confirmedHospitalId ? 'Confirmed Destination' : 'Provisional Destination'
                  }) via ${route.totalDistanceKm}km corridor.`,
                  author: `Crew ${ambulanceId}`,
                },
                ...i.notesHistory,
              ],
            };
          }
          return i;
        })
      );

      setHighlightedRoute(route);

      logAudit(
        'driver_action',
        'Patient Transport Initiated',
        `Ambulance ${ambulanceId}`,
        {
          incidentId,
          destination: hosp.name,
          isConfirmed: Boolean(inc.confirmedHospitalId),
          etaMinutes: route.totalTravelTimeMinutes,
        },
        'Transporting to Hospital',
        `Patient secured on board. Emergency transport route activated to ${hosp.name}.`,
        incidentId
      );
    },
    [incidents, facilities, ambulances, network, routingAlgorithm, routingObjective, logAudit]
  );

  // Action: Driver Marks Arrival at Hospital & Closes Incident
  const driverMarkArrivalAtHospital = useCallback(
    (ambulanceId: string, incidentId: string) => {
      const inc = incidents.find((i) => i.id === incidentId);
      const hospId = inc?.confirmedHospitalId || inc?.provisionalHospitalId;

      // Update hospital bed capacity to reflect patient admission
      if (hospId) {
        setFacilities((prev) =>
          prev.map((f) => {
            if (f.id === hospId) {
              return {
                ...f,
                availableBeds: Math.max(0, f.availableBeds - (inc?.currentObservations.injuredCount || 1)),
              };
            }
            return f;
          })
        );
      }

      setAmbulances((prev) =>
        prev.map((a) => {
          if (a.id === ambulanceId) {
            return {
              ...a,
              status: 'available',
              currentIncidentId: undefined,
              currentRoutePath: [],
              routeProgressIndex: 0,
            };
          }
          return a;
        })
      );

      setIncidents((prev) =>
        prev.map((i) => {
          if (i.id === incidentId) {
            return {
              ...i,
              stage: 'completed',
              notesHistory: [
                {
                  timestamp: new Date().toISOString(),
                  note: 'Patient transferred to emergency resuscitation team. Incident lifecycle successfully completed.',
                  author: `Hospital ER Receiving Desk`,
                },
                ...i.notesHistory,
              ],
            };
          }
          return i;
        })
      );

      setHighlightedRoute(null);

      logAudit(
        'incident',
        'Incident Completed',
        'Emergency Coordinator',
        { incidentId, ambulanceId, hospitalId: hospId },
        'Closed',
        'End-to-end simulated emergency workflow successfully completed.',
        incidentId
      );
    },
    [incidents, logAudit]
  );

  // Action: Police Acknowledges Alert
  const policeAcknowledgeAlert = useCallback(
    (alertId: string, officerId: string = 'Traffic Dispatcher #12') => {
      setPoliceAlerts((prev) =>
        prev.map((p) => {
          if (p.id === alertId) {
            return {
              ...p,
              status: 'acknowledged',
              acknowledgedAt: new Date().toISOString(),
              acknowledgedBy: officerId,
            };
          }
          return p;
        })
      );
      logAudit(
        'police_traffic',
        'Police Alert Acknowledged',
        officerId,
        { alertId },
        'Acknowledged',
        'Officer confirmed situational awareness and active corridor monitoring.'
      );
    },
    [logAudit]
  );

  // Action: Police Adds Traffic Intervention
  const policeAddIntervention = useCallback(
    (
      alertId: string,
      type: TrafficIntervention['type'],
      targetLocation: string,
      notes?: string
    ) => {
      setPoliceAlerts((prev) =>
        prev.map((p) => {
          if (p.id === alertId) {
            const intervention = generateTrafficControlIntervention(p, type, targetLocation);
            if (notes) intervention.notes = notes;
            return {
              ...p,
              status: 'intervention_active',
              interventions: [...p.interventions, intervention],
            };
          }
          return p;
        })
      );
      logAudit(
        'police_traffic',
        `Intervention Active: ${type}`,
        'Traffic Division',
        { alertId, type, targetLocation },
        'Active',
        notes || `Traffic control intervention deployed at ${targetLocation}.`
      );
    },
    [logAudit]
  );

  // Action: Update Incident Observations
  const updateIncidentObservations = useCallback(
    (incidentId: string, newObs: IncidentObservations, noteText?: string) => {
      const newEvaluation = evaluateSeverity(newObs);

      setIncidents((prev) =>
        prev.map((inc) => {
          if (inc.id !== incidentId) return inc;

          const historyEntry = {
            timestamp: new Date().toISOString(),
            note:
              noteText ||
              `Assessment updated: Severity re-evaluated from ${inc.severityEvaluation.severity} to ${newEvaluation.severity}.`,
            author: 'Incident Coordinator',
          };

          return {
            ...inc,
            stage: inc.stage === 'reported' ? 'reported' : 'assessment_updated',
            currentObservations: newObs,
            severityEvaluation: newEvaluation,
            notesHistory: [historyEntry, ...inc.notesHistory],
          };
        })
      );
    },
    []
  );

  // Action: Dispatch Ambulance Directly
  const dispatchAmbulanceToIncident = useCallback(
    (incidentId: string, ambulanceId: string) => {
      driverAcknowledgeDispatch(ambulanceId, incidentId, true);
    },
    [driverAcknowledgeDispatch]
  );

  // Action: Crew Report
  const updateAmbulanceCrewReport = useCallback(
    (
      ambulanceId: string,
      incidentId: string,
      newObservations: IncidentObservations,
      crewNote: string
    ) => {
      driverSubmitOnSceneReport(ambulanceId, incidentId, newObservations, [], crewNote);
    },
    [driverSubmitOnSceneReport]
  );

  // Action: Advance Stage
  const advanceIncidentStage = useCallback((incidentId: string, newStage: DispatchStage) => {
    setIncidents((prev) =>
      prev.map((inc) => {
        if (inc.id !== incidentId) return inc;
        return {
          ...inc,
          stage: newStage,
          notesHistory: [
            {
              timestamp: new Date().toISOString(),
              note: `Status updated to ${newStage.replace(/_/g, ' ').toUpperCase()}.`,
              author: 'System Workflow',
            },
            ...inc.notesHistory,
          ],
        };
      })
    );
  }, []);

  // Action: Toggle Road Blockage
  const toggleRoadBlock = useCallback((edgeId: string) => {
    setNetwork((prev) => ({
      ...prev,
      edges: prev.edges.map((e) => {
        if (e.id === edgeId) {
          return { ...e, isBlocked: !e.isBlocked };
        }
        return e;
      }),
    }));
  }, []);

  // Action: Update Facility Beds
  const updateFacilityBeds = useCallback((facilityId: string, newAvailableBeds: number) => {
    setFacilities((prev) =>
      prev.map((f) => {
        if (f.id === facilityId) {
          return {
            ...f,
            availableBeds: Math.max(0, newAvailableBeds),
            emergencyStatus: newAvailableBeds === 0 ? 'divert' : 'open',
          };
        }
        return f;
      })
    );
  }, []);

  // Action: Update Facility Resources
  const updateFacilityResources = useCallback((facilityId: string, updates: Partial<MedicalFacility>) => {
    setFacilities((prev) =>
      prev.map((f) => {
        if (f.id === facilityId) {
          return { ...f, ...updates };
        }
        return f;
      })
    );
  }, []);

  // Action: Reset Data
  const resetSimulationData = useCallback(() => {
    setSyncEnabled(true);
    setDemoSyncError(null);
    clearDemoDispatchClaims();
    setNetwork(getInitialCityNetwork());
    const initFac = getInitialFacilities();
    setFacilities(initFac);
    setAmbulances(getInitialAmbulances());
    const initIncs = getInitialIncidents();
    setIncidents(initIncs);
    setActiveIncidentId('INC-2026-081');
    setHighlightedRoute(null);
    setDeclinedMap({});
    const initNet = getInitialCityNetwork();
    setPoliceAlerts(initIncs.map((inc) => createPoliceAlertForIncident(inc, initNet, inc.assignedAmbulanceId)));
    setAuditEvents([
      {
        id: `AUD-${Date.now()}`,
        timestamp: new Date().toISOString(),
        category: 'incident',
        action: 'Simulation Reset',
        actor: 'Dispatcher',
        input: {},
        outcome: 'Initial State Restored',
        reason: 'Manual reset requested.',
      },
    ]);
  }, []);

  return (
    <SimulationContext.Provider
      value={{
        network,
        facilities,
        ambulances,
        incidents,
        activeIncidentId,
        activeIncident,
        routingAlgorithm,
        routingObjective,
        highlightedRoute,
        activeHospitalRecommendation,
        activeAmbulanceRecommendation,
        activeRole,
        selectedHospitalId,
        selectedAmbulanceId,
        gridConfig,
        latestGridResult,
        policeAlerts,
        auditEvents,
        demoSyncError,
        setActiveRole,
        setSelectedHospitalId,
        setSelectedAmbulanceId,
        setActiveIncidentId,
        setRoutingAlgorithm,
        setRoutingObjective,
        setHighlightedRoute,
        setGridConfig,
        createIncident,
        updateIncidentObservations,
        dispatchAmbulanceToIncident,
        driverAcknowledgeDispatch,
        declineDispatchOffer,
        driverStepMovement,
        driverMarkArrivalAtScene,
        driverSubmitOnSceneReport,
        driverMarkPatientLoaded,
        driverMarkArrivalAtHospital,
        confirmHospitalDestination,
        hospitalRespond,
        policeAcknowledgeAlert,
        policeAddIntervention,
        advanceIncidentStage,
        toggleRoadBlock,
        updateFacilityBeds,
        updateFacilityResources,
        resetSimulationData,
        triggerGridSearchForIncident,
        updateAmbulanceCrewReport,
      }}
    >
      {children}
    </SimulationContext.Provider>
  );
};

export function useSimulation(): SimulationContextValue {
  const context = useContext(SimulationContext);
  if (!context) {
    throw new Error('useSimulation must be used within a SimulationProvider');
  }
  return context;
}
