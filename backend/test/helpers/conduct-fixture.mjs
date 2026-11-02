import { CATEGORIES, SIMPLE_CATEGORIES } from "../../src/services/conduct.ts";

export const fixture = () => ({
  weight: 0.2,
  rounds: ["opening", "midpoint", "closing"].map((id) => ({ id, label: id })),
  items: [
    ...CATEGORIES.map((category, i) => ({
      id: `detailed-${i}`,
      label: category,
      category,
      profile: "detailed",
      mode: "award",
      max: [15, 15, 25, 15, 15, 10, 5][i],
      trigger: "manual",
      rounds_expected: ["opening"],
    })),
    ...SIMPLE_CATEGORIES.map((category, i) => ({
      id: `simple-${i}`,
      label: category === "Behaviour and respect" ? "Behaviour" : category,
      category,
      profile: "simple",
      mode: category === "Behaviour and respect" ? "deduct" : "award",
      max: 10,
      trigger: "manual",
      rounds_expected: ["opening"],
      ...(category === "Behaviour and respect"
        ? { incident_deduction: 2 }
        : {}),
    })),
    ...[
      ["Punctuality", "Punctuality"],
      ["ID and appropriate attire", "Dress and ID"],
      ["Respectful conduct", "Behaviour and respect"],
      ["Helpful and contributes", "Teamwork"],
    ].map(([label, category], i) => ({
      id: `individual-${i}`,
      label,
      category,
      profile: "individual",
      mode: "award",
      max: 5,
      trigger: "manual",
      rounds_expected: ["opening"],
    })),
    {
      id: "bonus-colour",
      label: "Matching team colour/T-shirt",
      category: "Dress and ID",
      profile: "detailed",
      mode: "bonus",
      max: 2,
      trigger: "manual",
      rounds_expected: ["opening"],
    },
    {
      id: "bonus-help",
      label: "Helping others without being asked",
      category: "Teamwork",
      profile: "detailed",
      mode: "bonus",
      max: 3,
      trigger: "manual",
      rounds_expected: ["opening"],
    },
  ],
  reasons: [
    { id: "observed", label: "Observed event guideline issue" },
    { id: "other", label: "Other (observation required)" },
  ],
});
