import { CATEGORIES } from "../../src/services/conduct.ts";
export const fixture = () => ({
  weight: 0.2,
  rounds: ["opening", "midpoint", "closing"].map((id) => ({ id, label: id })),
  items: [
    ...["detailed", "simple"].flatMap((profile) =>
      CATEGORIES.map((category, i) => ({
        id: `${profile}-${i}`,
        label: category,
        category,
        profile,
        mode: "deduct",
        max:
          i === 0
            ? profile === "detailed"
              ? 40
              : 30
            : profile === "detailed"
              ? 10
              : 5,
        trigger: "manual",
      })),
    ),
    {
      id: "recognition",
      label: "Recognition",
      category: "Teamwork",
      profile: "individual",
      mode: "award",
      max: 20,
      trigger: "manual",
    },
    {
      id: "bonus",
      label: "Exceptional contribution",
      category: "Teamwork",
      profile: "detailed",
      mode: "bonus",
      max: 5,
      trigger: "manual",
    },
  ],
  reasons: [{ id: "observed", label: "Observed event guideline issue" }],
});
