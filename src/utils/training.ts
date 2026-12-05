import type { ScreeningResult } from "../types";

export const legacyDemoEmail = "asha.demo@raktadrishti.org";
export const trainingUser = { uid: "local-training", email: null };
export const trainingRecordsKey = "rakta_training_records";

export type Preset = "preset_healthy" | "preset_moderate" | "preset_pale";
const presets = {
  preset_healthy: { category: "low", color: "Pink" },
  preset_moderate: { category: "moderate", color: "Light pink" },
  preset_pale: { category: "high", color: "Pale" },
} as const;

export function simulatePreset(preset: Preset): ScreeningResult {
  const { category, color } = presets[preset];
  return {
    assessment: "Simulated training result",
    anaemia_risk_category: category,
    pallor_present: category !== "low",
    conjunctiva_color: color,
    confidence: "medium",
    recommendation: "Practice reviewing the sample and recording its follow-up status.",
    disclaimer: "Training example. This result describes a sample case.",
  };
}
