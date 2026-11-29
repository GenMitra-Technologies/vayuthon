const floor = { kind: 'floor', count: 2, total: 80, innovation: 20, execution: 20, demonstration: 20, impact: 20 };
export const projectReportPilots = [
  {
    title: 'Field monitor',
    summary: 'A low-cost sensor measures water levels and sends alerts when they rise above a set threshold.',
    floorMinReviews: 2,
    rounds: [
      { kind: 'floor', count: 1, total: 67, innovation: 25, execution: 10, demonstration: 25, impact: 7 },
      { ...floor, kind: 'legacy' },
    ],
    notes: {
      strengths: 'The prototype translated a live water-level change into a visible alert. The dashboard made it easy to identify which sensor triggered the alert.',
      improvements: 'Calibrate against a reference gauge so the alert threshold reflects actual depth. Add an offline status so a disconnected sensor cannot be mistaken for a safe reading.',
      nextSteps: 'Compare 20 readings with a reference gauge and aim for at least 18 within 2 cm. Then disconnect the sensor and verify the dashboard flags the data as stale.',
    },
  },
  {
    title: 'Clinic queue',
    summary: 'A check-in tool helps clinic staff see which patients are waiting and call the next patient.',
    floorMinReviews: 2,
    rounds: [floor, { kind: 'final', count: 3, total: 89, innovation: 21, execution: 23, demonstration: 23, impact: 22 }],
    notes: {
      strengths: 'The demo covered check-in through consultation. The staff view surfaced waiting time alongside queue position.',
      improvements: 'Handle simultaneous calls from two desks to avoid duplicate assignments. Limit the information shown in the waiting room to protect patient privacy.',
      nextSteps: 'Run 10 scripted trials with two desks calling at the same time and confirm each ticket is assigned once. Then have a staff volunteer test the recovery flow.',
    },
  },
  {
    title: 'Campus repair tracker',
    summary: 'Students can file maintenance requests and track their status.',
    floorMinReviews: 2,
    rounds: [],
    notes: {
      strengths: 'The submission defines a clear workflow from reporting a fault to tracking its resolution. The project summary identifies a specific campus user group.',
      improvements: 'The submission describes the workflow, and a recorded walkthrough would let reviewers verify it. Define a staff handoff so requests have a clear owner.',
      nextSteps: 'Record a walkthrough showing one request submitted, assigned, and resolved. Ask a volunteer to complete the same flow and record where they need help.',
    },
  },
];
