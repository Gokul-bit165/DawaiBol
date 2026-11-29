import type {
  CallEventBody, CallView, CareSettings, Dashboard, Evaluation, LanguageList, Medication, MedicationRow,
  SchedulePreview, Slot, TestRun, WeeklyReport,
} from "./types";

export class ApiError extends Error {
  constructor(public status: number, public code: string, message: string) {
    super(message);
  }
}

async function request<T>(path: string, body?: unknown, method?: string): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`/api${path}`, {
      method: method ?? (body === undefined ? "GET" : "POST"),
      headers: body === undefined ? undefined : { "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(10_000),
    });
  } catch {
    throw new ApiError(0, "offline", "Cannot reach the server. Nothing was saved.");
  }
  const data = await response.json().catch(() => null);
  if (!response.ok || data === null) {
    throw new ApiError(response.status, data?.error?.code ?? "server_error",
      data?.error?.message ?? `The server failed (${response.status}). Nothing was saved.`);
  }
  return data as T;
}

export const api = {
  languages: () => request<LanguageList>("/languages"),
  dashboard: () => request<Dashboard>("/dashboard"),
  settings: () => request<CareSettings>("/settings"),
  saveSettings: (settings: CareSettings) => request<CareSettings>("/settings", settings, "PUT"),
  schedule: () => request<SchedulePreview>("/schedule"),
  sampleExtraction: () =>
    request<{ simulated: boolean; medications: MedicationRow[] }>("/prescriptions/sample-extraction"),
  confirmPrescription: (source: "sample_extraction" | "manual", medications: MedicationRow[]) =>
    request<{ medications: Medication[] }>("/prescriptions/confirm", {
      source,
      medications: medications.map(({ confidence: _confidence, ...row }) => row),
    }),
  createCall: (slot: Slot, language: string, fast_retry: boolean) =>
    request<CallView>("/calls", { slot, language, fast_retry }),
  activeCall: () => request<{ call: CallView | null }>("/calls/active"),
  call: (id: string) => request<CallView>(`/calls/${id}`),
  callEvent: (id: string, event: CallEventBody) => request<CallView>(`/calls/${id}/events`, event),
  acknowledge: (id: number) => request(`/alerts/${id}/acknowledge`, undefined, "POST"),
  weekly: () => request<WeeklyReport>("/reports/weekly"),
  classify: (text: string, language: string, source: "mic" | "typed", confidence: number | null) =>
    request<Evaluation>("/classify", { text, language, source, confidence }),
  runTests: () => request<TestRun>("/testlab/run", undefined, "POST"),
  reset: () => request("/demo/reset", undefined, "POST"),
};
