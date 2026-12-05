import assert from "node:assert/strict";
import test from "node:test";
import { isScreeningResult } from "../src/utils/screening";
import { simulatePreset } from "../src/utils/training";

const moderate = simulatePreset("preset_moderate");

test("accepts all three complete screening categories", () => {
  for (const category of ["low", "moderate", "high"]) {
    assert.equal(isScreeningResult({ ...moderate, anaemia_risk_category: category }), true);
  }
});

test("rejects incomplete, invalid and unassessable results", () => {
  for (const value of [
    null, {}, { anaemia_risk_category: "low" }, { ...moderate, assessable: false },
    { ...moderate, confidence: "certain" }, { ...moderate, recommendation: " " },
    { ...moderate, anaemia_risk_category: "unknown" }, { ...moderate, pallor_present: "false" },
    { ...moderate, error: "unavailable" }, { ...moderate, disclaimer: "x".repeat(1001) },
  ]) assert.equal(isScreeningResult(value), false);
});

test("each preset returns its labeled simulated category", () => {
  assert.equal(simulatePreset("preset_healthy").anaemia_risk_category, "low");
  assert.equal(moderate.anaemia_risk_category, "moderate");
  assert.equal(simulatePreset("preset_pale").anaemia_risk_category, "high");
  assert.match(moderate.disclaimer, /Training example/);
});
