import React, { useState, useCallback, useMemo } from "react";
import {
  Code,
  Cpu,
  Activity,
  Zap,
  Flag,
  Loader2,
  RefreshCw,
  AlertTriangle,
  CheckCircle,
  ChevronDown,
} from "lucide-react";
import "./App.css";
import CodeViewer from "./components/CodeViewer";
import ResultCard from "./components/ResultCard";
import CFGViewer from "./components/CFGViewer";

// Using a custom nanoid implementation because actual nanoid import might not work in all environments
const generateId = () => Math.random().toString(36).substring(2, 9);

// --- CONFIGURATION ---
const API_BASE_URL = "http://localhost:8000/api";
const ANALYSIS_URL = "http://localhost:8000";

// --- SAMPLE CODE WITH MULTIPLE EMBEDDED BUGS ---
// Context: Faulty firmware routine for an embedded pressure sensor. Bugs include:
// 1) Off-by-one buffer scan that reads past the ring buffer (for-loop uses <=).
// 2) Racey buffer access because volatile samples are overwritten while averaging.
// 3) Broken wrap condition (writeIdx > BUFFER_SIZE) that skips slot 0 for long runs.
// 4) Underflow logic in isSensorStale that treats unsigned wrap as "huge positive".
// 5) Catastrophic recovery that zeroes out the entire buffer when a spike happens.
const SAMPLE_CODE_BUG = `#include <stdint.h>
#define BUFFER_SIZE 8

volatile uint16_t sensorBuffer[BUFFER_SIZE];
static uint8_t writeIdx = 0;
static uint8_t readIdx = 0;

float readPressurePsi(void) {
    uint32_t total = 0;
    for (uint8_t i = 0; i <= BUFFER_SIZE; ++i) {        // BUG 1: <= reads past the buffer
        total += sensorBuffer[i];                        // BUG 2: no double-buffering while DMA fills
    }

    if (total < 100) {                                  // BUG 3: returns negative PSI which UI can't handle
        return -2.5f;
    }
    return (total / BUFFER_SIZE) * 0.125f;
}

void logSample(uint16_t sample) {
    sensorBuffer[writeIdx++] = sample;
    if (writeIdx > BUFFER_SIZE) {                       // BUG 4: skips index 0 forever after first overflow
        writeIdx = 0;
    }

    if (sample > 4095) {                                // BUG 5: wipes calibration history on benign spikes
        for (uint8_t i = 0; i < BUFFER_SIZE; ++i) {
            sensorBuffer[i] = 0;
        }
    }
}

uint8_t isSensorStale(void) {
    if ((writeIdx - readIdx) > BUFFER_SIZE) {           // BUG 6: unsigned underflow reads as huge number
        return 1;
    }
    return 0;
}
`;
const FILE_NAME = "pressure_sensor.c"; // Mock file name

const INITIAL_STATE = {
  cfg_id: null,
  total_branches: 0,
  required_inputs: [],
  population: [],
  ga_session_id: generateId(), // Auto-generate
  project_id: generateId(), // Auto-generate
  tarantula_scores: [],
  report: [],
  loading: false,
  error: null,
  step: 0,
  sourceCode: SAMPLE_CODE_BUG,
  execution_data: null,
};

// --- MAIN APPLICATION COMPONENT ---
const App = () => {
  const [state, setState] = useState(INITIAL_STATE);
  const [collapsedSections, setCollapsedSections] = useState({
    hero: false,
    source: false,
    controls: false,
    results: false,
  });
  const [collapsedStages, setCollapsedStages] = useState({
    f1: false,
    f2: false,
    f3: false,
    f4: false,
    f5: false,
    f6: false,
  });
  const {
    cfg_id,
    total_branches,
    required_inputs,
    population,
    tarantula_scores,
    report,
    loading,
    error,
    step,
    sourceCode,
    ga_session_id,
    project_id,
    execution_data,
  } = state;

  const runApi = useCallback(async (endpoint, method, data = {}) => {
    setState((s) => ({ ...s, loading: true, error: null }));
    try {
      const isAnalysis =
        endpoint.startsWith("/analysis") || endpoint.startsWith("/ga");
      const url = isAnalysis
        ? `${ANALYSIS_URL}${endpoint}`
        : `${API_BASE_URL}${endpoint}`;

      const response = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: method !== "GET" ? JSON.stringify(data) : null,
      });

      if (!response.ok) {
        const errorData = await response
          .json()
          .catch(() => ({ detail: `Received status ${response.status}.` }));
        const detail = errorData.detail || JSON.stringify(errorData, null, 2);
        throw new Error(`[${response.status}] ${detail.substring(0, 200)}`);
      }

      return await response.json();
    } catch (e) {
      console.error("API Error:", e);
      const msg = e && e.message ? e.message : String(e);
      setState((s) => ({ ...s, error: msg || "Unknown network error" }));
      return null;
    } finally {
      setState((s) => ({ ...s, loading: false }));
    }
  }, []);

  const handleReset = () => {
    setState({
      ...INITIAL_STATE,
      ga_session_id: generateId(),
      project_id: generateId(),
      sourceCode: SAMPLE_CODE_BUG,
    });
  };

  // --- STEP 1: Generate CFG (F1) ---
  const handleStep1CFG = useCallback(async () => {
    const response = await runApi("/analysis/generate-cfg", "POST", {
      filename: FILE_NAME,
      source_code: sourceCode,
    });

    if (response) {
      // Use complexity as a proxy for total branches
      const branches = response.complexity || 3;
      setState((s) => ({
        ...s,
        cfg_id: response.cfg_id,
        required_inputs: response.required_inputs || ["int", "int"],
        total_branches: branches,
        step: 1,
      }));
    }
  }, [runApi, sourceCode]);

  // --- STEP 2: Initialize GA (F2) ---
  const handleStep2GA = useCallback(async () => {
    if (!cfg_id)
      return setState((s) => ({
        ...s,
        error: "Step 1 required: CFG ID is missing.",
      }));

    const response = await runApi("/ga/initialize", "POST", {
      cfg_id: cfg_id,
      population_size: 10,
    });

    if (response) {
      setState((s) => ({
        ...s,
        population: response.individuals || [],
        step: 2,
      }));
    }
  }, [runApi, cfg_id]);

  // --- STEP 3: MOCK Execution and Fitness Evaluation (F3) ---
  const handleStep3Fitness = useCallback(async () => {
    if (!population.length || !total_branches)
      return setState((s) => ({
        ...s,
        error: "Step 2 required: Population data is missing.",
      }));

    // --- MOCKING TEST EXECUTION RESULTS ---
    // We simulate a small, controlled set of executions based on the generated population.
    const mockExecutionData = population
      .slice(0, 5)
      .map((individual, index) => {
        const [a, b] = individual.genes;

        // Simulating a failure case (e.g., if a=b, and the code expects a<b)
        // We force two test cases to fail and three to pass.
        const result = index === 0 || index === 1 ? "fail" : "pass";

        // Failing tests (index 0, 1) hit the ELSE IF/ELSE paths (Lines 2, 5).
        // Passing tests (index 2, 3, 4) hit the IF path (Lines 2, 3).
        const executed_branches =
          result === "fail"
            ? ["L2", "L5"] // Hit the check (L2) and the inner if path (L5)
            : ["L2", "L3"]; // Hit the check (L2) and the return path (L3)

        return {
          test_id: individual.id,
          inputs: individual.genes.map(String),
          executed_branches: executed_branches,
          result: result,
        };
      });

    // Prepare payload for F3 endpoint
    const testCasesForF3 = mockExecutionData.map((data) => ({
      test_id: data.test_id,
      inputs: data.inputs,
      executed_branches: data.executed_branches,
    }));

    const response = await runApi(
      `/fitness/evaluate/${ga_session_id}`,
      "POST",
      {
        test_cases: testCasesForF3,
        total_branches: total_branches,
      }
    );

    if (response) {
      setState((s) => ({
        ...s,
        step: 3,
        execution_data: mockExecutionData, // Store raw execution data for F5
      }));
    }
  }, [runApi, population, total_branches, ga_session_id]);

  // --- STEP 4: Apply Tarantula (F5) ---
  const handleStep4Tarantula = useCallback(async () => {
    if (!execution_data)
      return setState((s) => ({
        ...s,
        error: "Step 3 required: Execution data is missing.",
      }));

    // Prepare data for F5 endpoint
    const coverageDataMap = {};
    const testResults = {};

    execution_data.forEach((data) => {
      testResults[data.test_id] = data.result;

      data.executed_branches.forEach((branchId) => {
        // Mock line number extraction (L2 -> 2, L5 -> 5)
        const lineNum = parseInt(branchId.replace("L", ""), 10);
        if (!coverageDataMap[lineNum]) coverageDataMap[lineNum] = [];
        coverageDataMap[lineNum].push(data.test_id);
      });
    });

    const coverageData = Object.entries(coverageDataMap).map(
      ([line, tests]) => ({
        line_number: parseInt(line),
        tests_executed: tests,
      })
    );

    const response = await runApi(
      "/tarantula/fault-localization/tarantula",
      "POST",
      {
        coverage_data: coverageData,
        test_results: testResults,
      }
    );

    if (response) {
      setState((s) => ({
        ...s,
        tarantula_scores: (response.suspiciousness_scores || []).sort(
          (a, b) => b.suspiciousness - a.suspiciousness
        ),
        step: 4,
      }));
    }
  }, [runApi, execution_data]);

  // --- STEP 5: Generate Report (F6) ---
  const hydrateReportWithSource = useCallback(
    (items, source) => {
      const lines = (source || "").split("\n");
      return (items || []).map((entry) => {
        const lineIndex = (entry.line_number || 1) - 1;
        const fallbackLine =
          lines[lineIndex] || "<Code not found or line out of range>";
        const codeNeedsHelp =
          !entry.code || /file not found/i.test(entry.code || "");
        return {
          ...entry,
          code: codeNeedsHelp ? fallbackLine : entry.code,
        };
      });
    },
    []
  );

  const handleStep5Report = useCallback(async () => {
    if (!tarantula_scores.length)
      return setState((s) => ({
        ...s,
        error: "Step 4 required: Tarantula scores are missing.",
      }));
    // Try server-side report generation. Include source code so the server
    // doesn't need to open files on disk. If the server fails (e.g., file
    // access problems), fall back to a local report builder.
    const response = await runApi("/fault-localization/report", "POST", {
      suspiciousness_scores: tarantula_scores,
      default_file_name: FILE_NAME,
      source_code: sourceCode,
    });

    if (response && response.fault_localization_report) {
      const enriched = hydrateReportWithSource(
        response.fault_localization_report,
        sourceCode
      );
      setState((s) => ({
        ...s,
        report: enriched,
        step: 5,
      }));
      return;
    }

    // Fallback: generate a minimal local report from tarantula scores
    const generateLocalReport = (scores, source) => {
      const base = scores.map((s) => ({
        file_name: FILE_NAME,
        line_number: s.line_number,
        suspiciousness: s.suspiciousness,
        code: s.code,
      }));
      return hydrateReportWithSource(base, source);
    };

    const localReport = generateLocalReport(tarantula_scores, sourceCode);
    setState((s) => ({ ...s, report: localReport, step: 5 }));
  }, [runApi, tarantula_scores, hydrateReportWithSource, sourceCode]);

  // --- RENDERING LOGIC ---
  const shortId = (value) => (value ? `${value.slice(0, 6)}…` : "—");
  const toggleSection = (key) =>
    setCollapsedSections((prev) => ({ ...prev, [key]: !prev[key] }));
  const toggleStage = (key) =>
    setCollapsedStages((prev) => ({ ...prev, [key]: !prev[key] }));

  const getButton = (label, handler, requiredStep, icon) => (
    <button
      className={`flex items-center justify-center w-full px-4 py-3 text-sm font-bold rounded-lg shadow-md transition duration-150 ${
        step === requiredStep - 1 && !loading
          ? "bg-green-600 hover-bg-green-700 text-white"
          : "bg-slate-600 text-gray-300 cursor-not-allowed"
      }`}
      onClick={handler}
      disabled={step !== requiredStep - 1 || loading}
    >
      {loading && step === requiredStep - 1 ? (
        <Loader2 className="w-4 h-4 mr-2 animate-spin" />
      ) : (
        React.createElement(icon, { className: "w-4 h-4 mr-2" })
      )}
      {label}
    </button>
  );

  const SectionCard = ({
    sectionKey,
    icon: Icon,
    iconColor = "text-green-400",
    title,
    subtitle,
    children,
    accent = false,
  }) => {
    const collapsed = collapsedSections[sectionKey];
    return (
      <section
        className={`section-card ${accent ? "section-accent" : ""}`}
        aria-expanded={!collapsed}
      >
        <div className="section-header">
          <div className="section-title">
            {Icon && <Icon className={`w-5 h-5 mr-2 ${iconColor}`} />}
            {title}
          </div>
          <button
            className="collapse-toggle"
            onClick={() => toggleSection(sectionKey)}
            aria-label={`${collapsed ? "Expand" : "Collapse"} ${title}`}
          >
            <span>{collapsed ? "Expand" : "Collapse"}</span>
            <ChevronDown
              className="w-4 h-4 ml-1"
              style={{
                transform: collapsed ? "rotate(-90deg)" : "rotate(0deg)",
                transition: "transform 0.2s ease",
              }}
            />
          </button>
        </div>
        {subtitle && <p className="section-subtitle">{subtitle}</p>}
        {!collapsed && children}
      </section>
    );
  };

  const StageBlock = ({
    stageKey,
    icon: Icon,
    iconColor = "text-green-400",
    title,
    children,
    accent = false,
  }) => {
    if (!stageKey) return null;
    const collapsed = collapsedStages[stageKey];
    return (
      <div
        className={`stage-card stack-card ${accent ? "stage-accent" : ""}`}
        aria-expanded={!collapsed}
      >
        <div className="stage-head">
          <div className="stage-title">
            {Icon && <Icon className={`w-4 h-4 mr-2 ${iconColor}`} />}
            {title}
          </div>
          <button
            className="collapse-toggle"
            onClick={() => toggleStage(stageKey)}
            aria-label={`${collapsed ? "Expand" : "Collapse"} ${title}`}
          >
            <span>{collapsed ? "Expand" : "Collapse"}</span>
            <ChevronDown
              className="w-4 h-4 ml-1"
              style={{
                transform: collapsed ? "rotate(-90deg)" : "rotate(0deg)",
                transition: "transform 0.2s ease",
              }}
            />
          </button>
        </div>
        {!collapsed && children}
      </div>
    );
  };

  return (
    <div className="min-h-screen bg-slate-900 text-white p-4 sm-p-8 font-inter">
      <div className="max-w-5xl mx-auto space-y-10">
        <SectionCard
          sectionKey="hero"
          icon={Flag}
          title="Embedded Fault Localization"
          subtitle="Run the full F1 → F6 workflow against your `localhost:8000` backend with orchestrated controls, no manual IDs required."
        >
          <div className="chip-row">
            <span className="chip chip-accent">Project • {shortId(project_id)}</span>
            <span className="chip chip-accent">GA Session • {shortId(ga_session_id)}</span>
            <span className={`chip ${loading ? "chip-warn" : "chip-accent"}`}>
              {loading ? "Pipeline Running" : "Pipeline Idle"}
            </span>
          </div>
        </SectionCard>

        <SectionCard
          sectionKey="source"
          icon={Code}
          title="Faulty Firmware Under Test"
          subtitle="An intentionally brittle pressure-sensor driver with DMA race conditions, buffer corruption, and stale-sample detection bugs to challenge the Tarantula analyzer."
        >
          <CodeViewer title={`Source Code: ${FILE_NAME}`} content={sourceCode} />
        </SectionCard>

        <SectionCard
          sectionKey="controls"
          icon={Cpu}
          title="Guided Control Center"
          subtitle="Trigger each phase sequentially—buttons unlock only when the previous diagnostic completes."
        >
          {error && (
            <div className="bg-red-900-50 border border-red-600 text-red-200 p-3 mb-4 rounded-lg flex items-start">
              <AlertTriangle className="w-5 h-5 mr-2 flex-shrink-0" />
              <p className="text-sm font-mono">
                <span className="font-bold">Error:</span> {error}
              </p>
            </div>
          )}
          <div className="space-y-3 flex-grow">
            {getButton(
              "1. Generate CFG & Inputs (F1)",
              handleStep1CFG,
              1,
              Code
            )}
            {getButton(
              "2. Initialize Test Population (F2)",
              handleStep2GA,
              2,
              Cpu
            )}
            {getButton(
              "3. Mock Execute & Evaluate (F3)",
              handleStep3Fitness,
              3,
              Activity
            )}
            {getButton(
              "4. Calculate Suspiciousness (F5)",
              handleStep4Tarantula,
              4,
              Zap
            )}
            {getButton(
              "5. Generate Final Report (F6)",
              handleStep5Report,
              5,
              Flag
            )}
          </div>
          <div className="mt-6 border-t border-slate-700 pt-4">
            <button
              className="flex items-center justify-center w-full px-4 py-2 text-sm font-semibold rounded-lg shadow-md bg-amber-600 hover-bg-amber-700 text-white transition duration-150"
              onClick={handleReset}
            >
              <RefreshCw className="w-4 h-4 mr-2" />
              Reset Pipeline
            </button>
          </div>
        </SectionCard>

        <SectionCard
          sectionKey="results"
          icon={Zap}
          iconColor="text-yellow-400"
          title="Diagnostic Results Stack"
          subtitle="Toggle individual F-stages to focus on the slice of the pipeline you care about."
        >
          <div className="space-y-4">
            {cfg_id && (
              <StageBlock
                stageKey="f1"
                icon={Code}
                iconColor="text-blue-400"
                title="F1 • CFG Analysis"
              >
                <div className="space-y-2 text-slate-300">
                  <p>
                    <strong>CFG ID (Auto):</strong>{" "}
                    <span className="font-mono text-sm">{cfg_id}</span>
                  </p>
                  <p>
                    <strong>Required Inputs:</strong>{" "}
                    {required_inputs.join(", ")}
                  </p>
                  <p>
                    <strong>Total Branches (Proxy):</strong> {total_branches}
                  </p>
                  <p className="mt-2 text-green-300 flex items-center">
                    <CheckCircle className="w-4 h-4 mr-1" /> Ready for Test
                    Generation.
                  </p>
                  <div className="mt-4">
                    <CFGViewer source={sourceCode} />
                  </div>
                </div>
              </StageBlock>
            )}

            {population.length > 0 && (
              <StageBlock
                stageKey="f2"
                icon={Cpu}
                iconColor="text-purple-400"
                title="F2 • Generated Test Cases"
              >
                <div className="space-y-2 text-slate-300">
                  <p>
                    <strong>Session ID (Auto):</strong>{" "}
                    <span className="font-mono text-sm">{ga_session_id}</span>
                  </p>
                  <p>
                    <strong>Population Size:</strong> {population.length}
                  </p>
                  <div className="max-h-32 overflow-y-auto mt-2 pr-1">
                    {population.map((ind, i) => (
                      <p
                        key={ind.id}
                        className="text-xs font-mono bg-slate-900 p-1 rounded my-1"
                      >
                        Case {i + 1}: [{ind.genes.join(", ")}]
                      </p>
                    ))}
                  </div>
                </div>
              </StageBlock>
            )}

            {execution_data && (
              <StageBlock
                stageKey="f3"
                icon={Activity}
                iconColor="text-green-400"
                title="F3 • Mock Execution & Fitness"
              >
                <div className="space-y-2 text-slate-300">
                  <p>
                    <strong>Total Tests Executed:</strong>{" "}
                    {execution_data.length}
                  </p>
                  <p>
                    <strong>Failing Tests:</strong>{" "}
                    {execution_data.filter((d) => d.result === "fail").length}
                  </p>
                  <p>
                    <strong>Unique Branches Tested:</strong> {total_branches}
                  </p>
                  <p className="mt-2 text-green-300 flex items-center">
                    <CheckCircle className="w-4 h-4 mr-1" /> Data ready for
                    Fault Localization.
                  </p>
                </div>
              </StageBlock>
            )}

            {execution_data && (
              <StageBlock
                stageKey="f4"
                icon={RefreshCw}
                iconColor="text-amber-400"
                title="F4 • Coverage Playback"
              >
                <table className="min-w-full divide-y divide-slate-700 text-xs sm-text-sm">
                  <thead className="bg-slate-800 text-slate-400 uppercase">
                    <tr>
                      <th className="px-3 py-2 text-left">Test</th>
                      <th className="px-3 py-2 text-left">Inputs</th>
                      <th className="px-3 py-2 text-left">Branches</th>
                      <th className="px-3 py-2 text-left">Result</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-700 text-slate-200">
                    {execution_data.map((run) => (
                      <tr key={run.test_id}>
                        <td className="px-3 py-2 font-mono">{run.test_id}</td>
                        <td className="px-3 py-2 font-mono">
                          {run.inputs.join(", ")}
                        </td>
                        <td className="px-3 py-2 font-mono">
                          {run.executed_branches.join(", ")}
                        </td>
                        <td
                          className={`px-3 py-2 font-semibold ${
                            run.result === "fail"
                              ? "text-red-400"
                              : "text-green-400"
                          }`}
                        >
                          {run.result.toUpperCase()}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </StageBlock>
            )}

            {tarantula_scores.length > 0 && (
              <StageBlock
                stageKey="f5"
                icon={Zap}
                iconColor="text-yellow-400"
                title="F5 • Tarantula Suspiciousness"
              >
                <table className="min-w-full divide-y divide-slate-700 text-sm">
                  <thead className="bg-slate-700">
                    <tr>
                      <th className="px-4 py-2 text-left text-xs font-medium text-slate-400 uppercase">
                        Line
                      </th>
                      <th className="px-4 py-2 text-left text-xs font-medium text-slate-400 uppercase">
                        Suspiciousness
                      </th>
                      <th className="px-4 py-2 text-left text-xs font-medium text-slate-400 uppercase">
                        Failed
                      </th>
                      <th className="px-4 py-2 text-left text-xs font-medium text-slate-400 uppercase">
                        Passed
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-700">
                    {tarantula_scores.slice(0, 5).map((s) => (
                      <tr
                        key={s.line_number}
                        className={
                          s.suspiciousness > 0.8 ? "bg-red-900-40" : "bg-slate-900"
                        }
                      >
                        <td className="px-4 py-2 whitespace-nowrap text-green-400 font-bold">
                          {s.line_number}
                        </td>
                        <td className="px-4 py-2 whitespace-nowrap font-extrabold text-red-400">
                          {s.suspiciousness}
                        </td>
                        <td className="px-4 py-2 whitespace-nowrap text-slate-300">
                          {s.failed_count}
                        </td>
                        <td className="px-4 py-2 whitespace-nowrap text-slate-300">
                          {s.passed_count}
                        </td>
                      </tr>
                    ))}
                    {tarantula_scores.length > 5 && (
                      <tr>
                        <td
                          colSpan={4}
                          className="text-center text-xs text-slate-500 py-1"
                        >
                          ...showing top 5 lines.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </StageBlock>
            )}

            {report.length > 0 && (
              <StageBlock
                stageKey="f6"
                icon={Flag}
                iconColor="text-red-400"
                title="F6 • Fault Localization Report"
                accent
              >
                <div className="space-y-4">
                  {report.map((item, index) => (
                    <div
                      key={index}
                      className="p-4 bg-slate-900 rounded-lg shadow-inner border border-slate-700"
                    >
                      <p className="text-lg font-bold flex justify-between items-center mb-1">
                        <span className="text-blue-400">
                          {item.file_name}: Line {item.line_number}
                        </span>
                        <span
                          className={`text-xl font-extrabold px-3 py-1 rounded-full shadow-sm ${
                            item.suspiciousness >= 0.8
                              ? "bg-red-800 text-red-200"
                              : "bg-yellow-800 text-yellow-200"
                          }`}
                        >
                          {item.suspiciousness}
                        </span>
                      </p>
                      <pre className="text-sm font-mono bg-gray-900 text-white p-3 rounded overflow-x-auto whitespace-pre-wrap">
                        {item.code || "<Code not found or line out of range>"}
                      </pre>
                    </div>
                  ))}
                </div>
              </StageBlock>
            )}
          </div>
        </SectionCard>
      </div>
    </div>
  );
};

// ResultCard component is imported from ./components/ResultCard

export default App;
