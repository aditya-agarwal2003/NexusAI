import { expect } from "vitest";

export async function establishConsent(agent, optional = []) {
  const { body: status } = await agent.get("/consent").expect(200);
  const result = await agent.post("/consent/accept").send({
    revision: status.revision,
    versions: status.versions,
    purposes: [...status.requiredPurposes, ...optional],
    ageConfirmed: true,
  }).expect(200);
  expect(result.body.coreAccepted).toBe(true);
  return result.body;
}
