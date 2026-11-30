import React, { useEffect, useState } from 'react';
import { SimulationProvider, useSimulation } from './context/SimulationContext';
import { DemoRole, DemoSession, clearDemoSession, readDemoSession, saveDemoSession } from './auth/demoSession';
import { DemoLogin } from './components/auth/DemoLogin';
import { Sidebar, NavTab } from './components/layout/Sidebar';
import { Header } from './components/layout/Header';
import { OverviewTab } from './components/dashboard/OverviewTab';
import { IncidentsTab } from './components/incidents/IncidentsTab';
import { AmbulanceDispatchTab } from './components/dispatch/AmbulanceDispatchTab';
import { HospitalsTab } from './components/hospitals/HospitalsTab';
import { AlgorithmLabTab } from './components/algorithms/AlgorithmLabTab';
import { ScenariosTab } from './components/scenarios/ScenariosTab';
import { IncidentReportModal } from './components/incidents/IncidentReportModal';
import { ReporterDashboard } from './components/reporter/ReporterDashboard';
import { DriverDashboard } from './components/driver/DriverDashboard';
import { HospitalDashboard } from './components/hospital/HospitalDashboard';
import { PoliceCoordinationPanel } from './components/police/PoliceCoordinationPanel';

function AppContent() {
  const [activeTab, setActiveTab] = useState<NavTab>('overview');
  const [isReportModalOpen, setIsReportModalOpen] = useState(false);
  const [session, setSession] = useState<DemoSession | null>(readDemoSession);
  const { setSelectedAmbulanceId, setSelectedHospitalId, demoSyncError, resetSimulationData } =
    useSimulation();

  useEffect(() => {
    if (session?.ambulanceId) setSelectedAmbulanceId(session.ambulanceId);
    if (session?.facilityId) setSelectedHospitalId(session.facilityId);
  }, [session, setSelectedAmbulanceId, setSelectedHospitalId]);

  const handleLogin = (nextSession: DemoSession) => {
    saveDemoSession(nextSession);
    setSession(nextSession);
  };

  const handleLogout = () => {
    clearDemoSession();
    setSession(null);
    setActiveTab('overview');
  };

  if (!session) {
    return <DemoLogin onLogin={handleLogin} />;
  }

  if (session.role !== 'dispatcher') {
    const roleTitles: Record<DemoRole, string> = {
      reporter: 'Accident Reporter',
      driver: 'Ambulance Driver',
      hospital: 'Hospital Coordinator',
      dispatcher: 'Dispatcher',
    };

    return (
      <div className="min-h-screen bg-slate-100 text-slate-800">
        <header className="sticky top-0 z-30 bg-slate-950 text-white px-4 sm:px-8 py-4 flex items-center justify-between gap-4 shadow-lg">
          <div>
            <div className="font-black tracking-tight">ResQRoutes</div>
            <div className="text-[11px] text-slate-400">{roleTitles[session.role]} portal</div>
          </div>
          <div className="flex items-center gap-3">
            <div className="text-right">
              <div className="text-xs font-bold">{session.displayName}</div>
              <div className="text-[10px] text-emerald-300">Local demo session</div>
            </div>
            <button
              onClick={handleLogout}
              className="rounded-lg border border-slate-700 px-3 py-2 text-xs font-semibold hover:bg-slate-800"
            >
              Sign out
            </button>
          </div>
        </header>

        {demoSyncError && (
          <div className="mx-auto mt-4 max-w-5xl rounded-lg border border-amber-300 bg-amber-50 p-3 text-xs text-amber-900 flex items-center justify-between gap-3">
            <span>{demoSyncError}</span>
            <button
              onClick={resetSimulationData}
              className="shrink-0 rounded-md bg-amber-900 px-3 py-1.5 font-bold text-white"
            >
              Reset demo data
            </button>
          </div>
        )}

        <main className="p-4 sm:p-6">
          {session.role === 'reporter' && (
            <ReporterDashboard reporterUserId={session.userId} reporterName={session.displayName} />
          )}
          {session.role === 'driver' && (
            <DriverDashboard lockedAmbulanceId={session.ambulanceId} />
          )}
          {session.role === 'hospital' && (
            <HospitalDashboard lockedFacilityId={session.facilityId} />
          )}
        </main>
        <footer className="px-4 py-6 text-center text-[11px] text-slate-500">
          Academic simulation only. This is not a real emergency dispatch service.
        </footer>
      </div>
    );
  }

  return (
    <div className="flex min-h-screen bg-slate-100 text-slate-800 antialiased font-sans">
      {/* Persistent Left Sidebar */}
      <Sidebar
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        onOpenReportModal={() => setIsReportModalOpen(true)}
      />

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0 overflow-hidden">
        {/* Top Header with Role Switcher */}
        <Header activeTab={activeTab} onSelectTab={setActiveTab} />
        <div className="bg-amber-50 border-b border-amber-200 px-6 py-2 flex items-center justify-between text-xs text-amber-900">
          <span>
            Local demo session: {session.displayName}. Shared demo data works across tabs in this browser only.
          </span>
          <button onClick={handleLogout} className="font-bold underline">
            Sign out
          </button>
        </div>
        {demoSyncError && (
          <div className="bg-rose-50 border-b border-rose-200 px-6 py-2 flex items-center justify-between text-xs text-rose-900">
            <span>{demoSyncError}</span>
            <button onClick={resetSimulationData} className="font-bold underline">
              Reset demo data
            </button>
          </div>
        )}

        {/* Tab Body View */}
        <main className="flex-1 p-6 overflow-y-auto max-w-7xl w-full mx-auto space-y-8">
          {/* Role Dashboard A: Incident Reporter */}
          {activeTab === 'reporter' && <ReporterDashboard />}

          {/* Role Dashboard B: Ambulance Driver Cockpit */}
          {activeTab === 'driver' && <DriverDashboard />}

          {/* Role Dashboard C: Hospital Coordinator */}
          {activeTab === 'hospital' && <HospitalDashboard />}

          {/* Police & Traffic Coordination Panel */}
          {activeTab === 'police' && <PoliceCoordinationPanel />}

          {/* Operations & Command Center */}
          {activeTab === 'overview' && (
            <OverviewTab
              onSelectTab={setActiveTab}
              onOpenReportModal={() => setIsReportModalOpen(true)}
            />
          )}

          {activeTab === 'incidents' && (
            <IncidentsTab onOpenReportModal={() => setIsReportModalOpen(true)} />
          )}

          {activeTab === 'dispatch' && <AmbulanceDispatchTab />}

          {activeTab === 'hospitals' && <HospitalsTab />}

          {/* DAA Algorithm Lab */}
          {activeTab === 'algorithm-lab' && <AlgorithmLabTab />}

          {/* Automated System Scenarios */}
          {activeTab === 'scenarios' && <ScenariosTab />}

          {/* Academic DAA Simulation Disclaimer */}
          <footer className="mt-12 pt-6 pb-4 border-t border-slate-200 text-center text-xs text-slate-500 space-y-1">
            <p className="font-semibold text-slate-700">
              ResQRoutes — Smart Emergency Response & Hospital Routing SaaS Platform (DAA Academic Project)
            </p>
            <p className="text-[11px] text-slate-400">
              Deterministic rule-based triage • Dijkstra & A* Graph Optimization • Expanding Square-Grid Ambulance Discovery •
              Simulated road network, medical census, and traffic alerts.
            </p>
          </footer>
        </main>
      </div>

      {/* Global Incident Intake Modal */}
      <IncidentReportModal
        isOpen={isReportModalOpen}
        onClose={() => setIsReportModalOpen(false)}
      />
    </div>
  );
}

export default function App() {
  return (
    <SimulationProvider>
      <AppContent />
    </SimulationProvider>
  );
}
