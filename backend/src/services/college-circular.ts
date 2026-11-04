/** Editable institutional drafts; submitting an application does not grant OD approval. */
export function buildCollegeCircularKit(college: {
  name: string;
  coordinatorName?: string | null;
  coordinatorEmail?: string | null;
  principalName?: string | null;
  principalDesignation?: string | null;
}) {
  const contact = [college.coordinatorName, college.coordinatorEmail].filter(Boolean).join(' — ') || '[Institution SPOC contact]';
  return {
    circular_draft: `${college.name}
DRAFT — FOR INSTITUTIONAL REVIEW AND APPROVAL
Ref: [Circular number]    Date: [Issue date]

Subject: On-Duty (OD) permission to participate in VAYUTHON 2026

Students of ${college.name} who are registered for VAYUTHON 2026, scheduled for 19–20 December 2026 at Chalapathi University, Guntur, may request On-Duty permission through the institution's usual approval process.

The Institution SPOC should verify each student's registration and submit the participant list for approval. OD permission, attendance treatment, travel arrangements, and any applicable conditions remain subject to institutional approval and rules. Students should provide participation evidence after the event as required by the institution.

Institution SPOC: ${contact}

${college.principalName || '[Approving authority name]'}
${college.principalDesignation || 'Principal / Director / HOD'}
[Signature and institutional seal]

This is an editable draft. It is not an issued circular or confirmation of OD approval.`,
    whatsapp_message: `Students of ${college.name}: VAYUTHON 2026 takes place on 19–20 December 2026 at Chalapathi University, Guntur. Visit the official VAYUTHON website for registration and event details. For campus coordination and OD requests, contact ${contact}. OD permission is subject to institutional approval.`,
  };
}
