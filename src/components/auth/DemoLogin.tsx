import React, { useState } from 'react';
import { Ambulance, Building2, ShieldCheck, UserRound } from 'lucide-react';
import { INITIAL_AMBULANCES } from '../../data/ambulances';
import { INITIAL_FACILITIES } from '../../data/facilities';
import { DemoRole, DemoSession } from '../../auth/demoSession';

interface DemoLoginProps {
  onLogin: (session: DemoSession) => void;
}

const roleCards: Array<{
  role: DemoRole;
  title: string;
  description: string;
  icon: React.FC<{ className?: string }>;
}> = [
    {
      role: 'reporter',
      title: 'Accident Reporter',
      description: 'Report an incident and track its response.',
      icon: UserRound,
    },
    {
      role: 'driver',
      title: 'Ambulance Driver',
      description: 'Review nearby dispatch offers and respond.',
      icon: Ambulance,
    },
    {
      role: 'hospital',
      title: 'Hospital Coordinator',
      description: 'Manage your facility and incoming requests.',
      icon: Building2,
    },
    {
      role: 'dispatcher',
      title: 'Dispatcher',
      description: 'Open the full simulation command center.',
      icon: ShieldCheck,
    },
  ];

const iconColors: Record<DemoRole, string> = {
  reporter: 'text-rose-600',
  driver: 'text-emerald-600',
  hospital: 'text-blue-600',
  dispatcher: 'text-slate-600',
};

export const DemoLogin: React.FC<DemoLoginProps> = ({ onLogin }) => {
  const [role, setRole] = useState<DemoRole>('reporter');
  const [selectedEntityId, setSelectedEntityId] = useState(
    INITIAL_AMBULANCES[0].id
  );
  const [displayName, setDisplayName] = useState('Demo Reporter');

  const handleRoleChange = (nextRole: DemoRole) => {
    setRole(nextRole);
    if (nextRole === 'reporter') setDisplayName('Demo Reporter');
    if (nextRole === 'dispatcher') setDisplayName('Demo Dispatcher');
    if (nextRole === 'driver') {
      setSelectedEntityId(INITIAL_AMBULANCES[0].id);
      setDisplayName(INITIAL_AMBULANCES[0].callSign);
    }
    if (nextRole === 'hospital') {
      setSelectedEntityId(INITIAL_FACILITIES[0].id);
      setDisplayName(INITIAL_FACILITIES[0].name);
    }
  };

  const handleEntityChange = (id: string) => {
    setSelectedEntityId(id);
    if (role === 'driver') {
      setDisplayName(INITIAL_AMBULANCES.find((ambulance) => ambulance.id === id)?.callSign || id);
    } else if (role === 'hospital') {
      setDisplayName(INITIAL_FACILITIES.find((facility) => facility.id === id)?.name || id);
    }
  };

  const handleLogin = (event: React.FormEvent) => {
    event.preventDefault();
    const session: DemoSession = {
      role,
      userId:
        role === 'driver' || role === 'hospital'
          ? selectedEntityId
          : `${role}-${Date.now()}-${Math.floor(Math.random() * 1000000)}`,
      displayName: displayName.trim(),
      ...(role === 'driver' ? { ambulanceId: selectedEntityId } : {}),
      ...(role === 'hospital' ? { facilityId: selectedEntityId } : {}),
    };
    onLogin(session);
  };

  const selectedRole = roleCards.find((card) => card.role === role)!;
  const SelectedIcon = selectedRole.icon;

  return (
    <main className="min-h-screen bg-slate-950 px-4 py-10 text-slate-100 flex items-center justify-center">
      <div className="w-full max-w-3xl space-y-6">
        <div className="text-center space-y-2">
          <div className="mx-auto w-12 h-12 rounded-2xl bg-blue-600 flex items-center justify-center">
            <ShieldCheck className="w-6 h-6" />
          </div>
          <h1 className="text-3xl font-black">ResQRoutes Demo Access</h1>
          <p className="text-sm text-slate-400">
            Choose a persona for this browser tab. Use separate tabs to try multiple roles.
          </p>
        </div>

        {/* <div className="rounded-xl border border-amber-700/60 bg-amber-950/40 p-4 text-sm text-amber-100">
          <strong>Local demo only:</strong> these role choices are not real authentication. Demo state
          syncs between tabs in the same browser profile; it does not sync across laptops.
        </div> */}

        <form onSubmit={handleLogin} className="bg-white text-slate-900 rounded-2xl p-6 shadow-2xl space-y-5">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {roleCards.map((card) => {
              const Icon = card.icon;
              const isSelected = role === card.role;
              return (
                <button
                  key={card.role}
                  type="button"
                  onClick={() => handleRoleChange(card.role)}
                  className={`text-left rounded-xl border p-4 transition ${isSelected ? 'border-blue-600 ring-2 ring-blue-100 bg-blue-50' : 'border-slate-200 hover:bg-slate-50'
                    }`}
                >
                  <Icon className={`w-5 h-5 mb-2 ${iconColors[card.role]}`} />
                  <div className="font-bold text-sm">{card.title}</div>
                  <p className="text-xs text-slate-500 mt-1">{card.description}</p>
                </button>
              );
            })}
          </div>

          {(role === 'driver' || role === 'hospital') && (
            <label className="block space-y-1">
              <span className="text-xs font-bold uppercase tracking-wide text-slate-500">
                {role === 'driver' ? 'Driver / Ambulance' : 'Hospital facility'}
              </span>
              <select
                value={selectedEntityId}
                onChange={(event) => handleEntityChange(event.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white p-3 text-sm"
              >
                {role === 'driver'
                  ? INITIAL_AMBULANCES.map((ambulance) => (
                    <option key={ambulance.id} value={ambulance.id}>
                      {ambulance.callSign} — {ambulance.type} ({ambulance.id})
                    </option>
                  ))
                  : INITIAL_FACILITIES.map((facility) => (
                    <option key={facility.id} value={facility.id}>
                      {facility.name}
                    </option>
                  ))}
              </select>
            </label>
          )}

          {(role === 'reporter' || role === 'dispatcher') && (
            <label className="block space-y-1">
              <span className="text-xs font-bold uppercase tracking-wide text-slate-500">Display name</span>
              <input
                value={displayName}
                onChange={(event) => setDisplayName(event.target.value)}
                required
                className="w-full rounded-lg border border-slate-300 p-3 text-sm"
              />
            </label>
          )}

          <button
            type="submit"
            className="w-full rounded-lg bg-slate-900 px-4 py-3 text-sm font-bold text-white hover:bg-slate-800 flex items-center justify-center gap-2"
          >
            <SelectedIcon className="w-4 h-4" />
            Enter {selectedRole.title} Dashboard
          </button>
        </form>
      </div>
    </main>
  );
};
