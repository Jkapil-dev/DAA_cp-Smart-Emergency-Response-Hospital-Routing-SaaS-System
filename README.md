# ResQRoute: Smart Emergency Response & Hospital Routing SaaS System

> **Design and Analysis of Algorithms (DAA) Capstone Project**  
> *Deterministic Graph Optimization, Admissible Heuristic Routing, & Rule-Based Emergency Triage*

---

## 1. Project Overview & Disclaimer

**ResQRoute** is a specialized emergency response and medical facility routing software simulator. It explores how deterministic graph algorithms and explainable rule-based clinical decision systems can optimize emergency response times and clinical acuity matching in simulated urban networks.

> **CRITICAL DISCLAIMER:**  
> **This application is strictly an academic algorithm simulation.** It is **not** a production 911 dispatch console, clinically validated triage tool, or real-time hospital admission platform. It relies on simulated city graphs, synthetic road traffic/closure states, and simulated facility bed censuses.

---

## 2. Core Technical Architecture & Algorithms

### A. Graph Algorithms
The simulated city network is modeled as a directed/undirected weighted graph $G = (V, E)$ where:
- **Vertices ($V$):** Represent urban intersections, ambulance stations/depots, hospital emergency bays, and urgent care clinics.
- **Edges ($E$):** Represent roads with road length ($\text{km}$), speed limits ($\text{km/h}$), calculated base travel time ($\text{minutes} = \frac{\text{distance}}{\text{speed}} \times 60$), and real-time blockage status ($\text{isBlocked}$).

#### 1. Dijkstra's Algorithm
- **Role:** Computes single-source shortest paths on non-negative weighted graphs.
- **Data Structure:** Min-Heap Priority Queue ($O(\log |V|)$ insertion and deletion).
- **Time Complexity:** $O((|V| + |E|) \log |V|)$
- **Space Complexity:** $O(|V| + |E|)$ for adjacency representation, distance maps, and predecessor arrays.

#### 2. A* Search Algorithm
- **Role:** Directs search toward the destination vertex using an admissible heuristic $f(n) = g(n) + h(n)$.
- **Admissible Heuristics:**
  - **Objective: Minimum Distance ($\text{km}$):** Straight-line Euclidean distance lower-bound $h(u) \le d_{\text{road}}(u, \text{target})$.
  - **Objective: Minimum Travel Time ($\text{minutes}$):** Euclidean lower-bound divided by the maximum possible network speed limit ($80\text{ km/h}$):
    $$h(u) = \frac{\text{EuclideanDistance}(u, \text{target})}{\text{MaxNetworkSpeed}}$$
    Because no vehicle on the network can exceed this maximum speed and straight-line distance is always $\le$ actual road distance, $h(n)$ is **strictly admissible and consistent**, guaranteeing optimal paths while reducing evaluated nodes.

#### 3. Multi-Objective Routing
Users can select between **Minimum Travel Time** and **Minimum Distance**. In urban road topologies, a high-speed highway often takes less travel time despite longer distance, while surface streets offer shorter distance at lower speeds. ResQRoute correctly finds different optimal paths for each objective (demonstrated in Scenario 11).

---

## 3. Explainable Rule-Based Severity Engine

Instead of opaque black-box machine learning models, ResQRoute uses a **deterministic, explainable rule engine** with strict priority levels:

| Priority | Severity Level | Decisive Conditions / Triggers | Mandatory Destination | Ambulance Required |
| :--- | :--- | :--- | :--- | :--- |
| **1 (Highest)** | **CRITICAL** | Unconscious/unresponsive, absent breathing, severe uncontrolled bleeding, or trapped in vehicle | Level 1/2 Trauma Center | ALS (Advanced Life Support) |
| **2** | **SEVERE** | Semi-conscious, difficult breathing, suspected major trauma (head/spine/chest), or $\ge 3$ victims | Level 1/2 Trauma Center | ALS (Advanced Life Support) |
| **3** | **MODERATE** | Controlled bleeding, 2 victims, or non-life-threatening fracture requiring surgical evaluation | General Hospital or Trauma Center | BLS or ALS |
| **4 (Lowest)** | **MINOR** | Normal vitals, conscious, superficial lacerations, ambulatory | Urgent Care Clinic (preferred) | BLS |

### Key Rule Engine Properties:
- **Strict Precedence:** Critical rules override any lower-priority signals and log explicit override records.
- **Passive Visual Evidence:** Attached photographs are displayed as visual previews for the human operator; they do not alter deterministic severity rules.
- **Dynamic Recalculation:** When on-scene crews submit updated vitals, severity and destination recommendations recalculate automatically.

---

## 4. Hospital Recommendation & Capacity Override Policy

Hospital selection prioritizes **clinical suitability over simple geographic proximity**:
1. **Clinic Exclusion:** Low-acuity community clinics are **strictly excluded** for Critical and Severe trauma patients, even if located directly across the street from the accident.
2. **Capacity Override for Critical Trauma:** If the closest or only reachable Trauma Center reports $0$ available beds, it is **NOT excluded** from critical trauma triage. It is flagged with an **Emergency Capacity Override**, requiring dispatcher coordination with the charge physician.
3. **Moderate & Minor Acuity Divert:** Moderate and minor cases respect bed availability; facilities with $0$ beds are diverted to avoid emergency department overcrowding.
4. **Transparent Intervention:** If no suitable facility is reachable (e.g., all trauma center access bridges are blocked), the system triggers a **Dispatcher Mutual-Aid Intervention Alert** rather than unsafely routing to an inadequate clinic.

---

## 5. Two-Stage Dispatch Workflow

1. **Stage 1 (Pre-arrival Preparation):**
   - Incident intake and initial severity evaluation.
   - Offer the incident to up to three eligible nearby drivers (ALS prioritized for critical/severe); the first driver to accept claims it.
   - Compute provisional hospital routes in parallel to minimize decision latency.
2. **Stage 2 (Post-assessment / Patient Pickup):**
   - Field crew submits updated observations and vital signs via on-scene report.
   - Severity and destination re-evaluated in real time.
   - Dispatcher confirms destination and initiates hospital transport.

---

---

## 5. Multi-Role Coordination Platform & Automated Workflow

ResQRoutes implements an end-to-end automated emergency lifecycle with synchronized multi-role views:

1. **Dashboard A: Citizen / Incident Reporter (`/reporter`):**
   - High-urgency one-tap triage reporting with single/multiple casualty selectors.
   - Preserves partial/unknown fields (e.g. unknown consciousness, trapped status) without blocking dispatch.
   - Live passenger-style emergency tracking: assigned ambulance ID, GPS coordinates, ETA countdown, and route status.

2. **Dashboard B: Ambulance Driver Cockpit (`/driver`):**
   - In-cab tablet interface with high-contrast night styling and oversized buttons.
   - Turn-by-turn routing navigation with simulated GPS location updates.
   - Dispatch assignment acceptance/rejection (with mandatory decline reason prompt).
   - In-transit on-scene patient assessment reporting and state advancement (`En Route` -> `On Scene` -> `Patient Loaded` -> `At Hospital`).

3. **Dashboard C: Hospital Coordinator Console (`/hospital`):**
   - Facility switcher with live bed, ICU, blood bank (O-neg), ventilator, and trauma team counts.
   - Incoming emergency queue receiving automated provisional resource reservations.
   - Clinical decisioning controls: Accept Patient, Divert (with automatic re-route recommendation), and Emergency Capacity Override.

4. **Integrated Police Coordination Panel (`/police`):**
   - Real-time incident intake monitoring with automated severity-based police alerts.
   - Traffic interventions: Green Corridor signal preemption, congestion perimeter clearing, detour routings, and high-speed emergency escorts.

---

## 6. Uber-Inspired Expanding Square-Grid Ambulance Discovery

Rather than scanning the entire vehicle fleet indiscriminately, ResQRoutes implements a spatial index grid partition:
- **Grid Partition:** City canvas is discretized into a 4-column $\times$ 3-row spatial grid ($4 \times 3 = 12$ uniform cells).
- **Ring-by-Ring Expansion:** Searches outwards starting from the incident's cell (**Ring 0**) using Chebyshev distance ($\text{Ring } 1, 2, \dots$).
- **Graph-Based Ranking:** Candidates within active grid cells are ranked not by naive straight-line distance, but by **actual graph travel time** along open, unblocked roads.
- **Complexity Advantage:** Evaluates $O(k)$ local candidates instead of $O(|A|)$ full-fleet scans, while falling back gracefully to adjacent rings until an eligible unit is secured.

---

## 7. Algorithm & Performance Lab

The interactive **Algorithm Lab** provides empirical comparisons:
- **Routing Engine:** Side-by-side execution of **Dijkstra** vs. **A***, measuring execution runtime ($\mu s$), visited nodes, path lengths, and heuristic efficiency.
- **Discovery Engine:** Benchmark of **Expanding Square-Grid Search** vs. **Full-Fleet Scan**, tracking evaluated candidates, scan latency, and unit qualification rates.

---

## 8. Automated Scenario Test Suite (18 Scenarios, 23 Tests)

The application includes an in-app scenario runner and automated Vitest test suite (`npm test`) covering all 18 specified scenarios:

1. `SCENARIO-01`: Minor accident routes to suitable nearby clinic.
2. `SCENARIO-02`: Inadequate nearby clinic is excluded for severe accident.
3. `SCENARIO-03`: Critical incident requires Level 1/2 trauma center.
4. `SCENARIO-04`: Trauma hospital with 0 beds remains eligible under capacity override.
5. `SCENARIO-05`: General hospital with 0 beds diverted for moderate incident.
6. `SCENARIO-06`: Occupied/busy ambulance is bypassed in favor of next available unit.
7. `SCENARIO-07`: Road closure on primary bridge forces automatic bypass detour.
8. `SCENARIO-08`: Graph disconnection (closed drawbridge) reports failure clearly.
9. `SCENARIO-09`: Complete trauma cutoff triggers dispatcher mutual-aid intervention.
10. `SCENARIO-10`: Crew on-scene vitals update recalculates triage and destination.
11. `SCENARIO-11`: Distance vs. Travel Time objectives produce diverging optimal paths.
12. `SCENARIO-12`: Critical indicators override and suppress lower-severity signals.
13. `SCENARIO-13`: Attached photographs serve as visual preview without altering logic.
14. `SCENARIO-14`: Provisional hospital route prepared while ambulance is en route to scene.
15. `SCENARIO-15`: Expanding grid finds eligible unit in Ring 0 without full-fleet search.
16. `SCENARIO-16`: Ambulance candidate ranking prioritizes graph travel time over grid proximity.
17. `SCENARIO-17`: Driver decline marks unit declined and re-dispatches next best candidate.
18. `SCENARIO-18`: Hospital divert triggers automatic re-route to next qualified hospital.

---

## 9. Installation & Quick Start

### Prerequisites
- **Node.js:** v18.0.0 or later (v25.x tested)
- **npm:** v9.0.0 or later

### Install Dependencies
```bash
npm install
```

### Run Automated Test Suite
```bash
npm test
```
All 23 tests (18 system scenarios + 5 graph algorithm unit tests) run in Vitest.

### Start Local Development Server
```bash
npm run dev
```
Open your browser to `http://localhost:5177/` (or port printed in console).

### Try the Multi-Role Demo
- Open the development URL in three tabs in the **same browser profile**.
- Sign in as an Accident Reporter in one tab, an Ambulance Driver in another, and a Hospital Coordinator in the third.
- Submit an incident from the reporter tab. Eligible nearby drivers receive the offer; the first acceptance updates the shared incident, and other driver tabs lose the offer.
- Each tab has its own demo persona, while simulation data is synchronized through browser storage.

This is a local demonstration mode, not real authentication. Tabs in the same browser profile share state; separate browser profiles and separate laptops do not. To demonstrate across devices, configure the planned hosted Supabase backend before deployment.

### Build for Production
```bash
npm run build
```

---

## 10. Known Limitations & Scope Boundaries

- **Simulated Environment:** Does not interface with real-world computer-aided dispatch (CAD) or live hospital Electronic Health Record (EHR) systems.
- **Static Map Graph:** Road network is a simulated topology modeled in SVG rather than a GIS vector tile service.
- **Rule Engine Scope:** Designed as an educational demonstration of deterministic prioritization, not a substitute for formal protocols like Manchester Triage or START.
- **No Paid APIs or AI Models:** Purely deterministic algorithms (Dijkstra, A*), spatial grid indexing, and simulated real-time event drivers.

