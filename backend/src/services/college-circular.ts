/** Editable institutional drafts; submitting an application does not grant OD approval. */
export function buildCollegeCircularKit(college: {
  name: string;
  coordinatorName?: string | null;
  coordinatorEmail?: string | null;
  principalName?: string | null;
  principalDesignation?: string | null;
}) {
  const contact = [college.coordinatorName, college.coordinatorEmail].filter(Boolean).join(' — ') || '[Institution SPOC contact]';
  const eventDates = '19–20 December 2026';
  const venue = 'Chalapathi University, Guntur';
  const website = 'https://vayuthon.genmitra.com/';

  return {
    circular_draft: `${college.name}
ON-DUTY CIRCULAR
Draft for institutional review

Circular No. [Reference number]
Date of issue: [DD Month YYYY]

To: Heads of Department, faculty coordinators and participating students
Subject: On-Duty (OD) permission for VAYUTHON 2026

Event dates: ${eventDates}
Venue: ${venue}

Students registered for VAYUTHON 2026 may apply for On-Duty (OD) permission through the Institution SPOC. Applicants should provide their registration confirmation and follow their department’s submission process.

The Institution SPOC will verify registrations and forward the participant list to the approving authority for review. OD permission and attendance treatment are subject to institutional approval and applicable college rules. Approved participants should submit proof of participation after the event as required by the institution.

Institution SPOC: ${contact}

${college.principalName || '[Approving authority name]'}
${college.principalDesignation || '[Designation]'}
[Signature and institutional seal]`,
    whatsapp_message: `*VAYUTHON 2026 | Student Announcement*

Dear students,

You are invited to register for VAYUTHON 2026.

*Dates:* ${eventDates}
*Venue:* ${venue}
*Registration and event details:* ${website}

If you need On-Duty (OD) permission, share your registration confirmation with the Institution SPOC and follow your department’s approval process. OD permission is subject to institutional approval.

*Institution SPOC:* ${contact}`,
  };
}
