import type { ScreeningResult } from "../types";

export function isScreeningResult(value: unknown): value is ScreeningResult {
  if (!value || typeof value !== "object") return false;
  const result = value as Record<string, unknown>;
  const hasText = (key: string, limit: number) => {
    const text = result[key];
    return typeof text === "string" && text.trim().length > 0 && text.length <= limit;
  };
  return !result.error && result.assessable !== false
    && typeof result.anaemia_risk_category === "string"
    && ["low", "moderate", "high"].includes(result.anaemia_risk_category)
    && typeof result.confidence === "string" && ["low", "medium", "high"].includes(result.confidence)
    && typeof result.pallor_present === "boolean"
    && hasText("assessment", 200) && hasText("conjunctiva_color", 100)
    && hasText("recommendation", 1000) && hasText("disclaimer", 1000);
}
