export interface CertificateData {
  id: string;
  recipient_name?: string | null;
  squad_name?: string | null;
  track?: string | null;
  award_title?: string | null;
  edition_slug?: string | null;
  issued_at?: string | null;
}

const xmlEntities: Record<string, string> = {
  '<': '&lt;',
  '>': '&gt;',
  '&': '&amp;',
  '"': '&quot;',
  "'": '&apos;',
};
const escapeXml = (value: unknown) => String(value ?? '').replace(/[<>&"']/g, (character) => xmlEntities[character]);

const fitNameSize = (name: string) => name.length > 42 ? 38 : name.length > 30 ? 46 : 56;

export function createCertificateSvg(credential: CertificateData, verifyUrl: string) {
  const edition = credential.edition_slug || '2026';
  const name = credential.recipient_name || 'VAYUTHON Builder';
  const award = credential.award_title || 'Official Participant & Solution Builder';
  const track = credential.track || 'Open Innovation';
  const squad = credential.squad_name;
  const issuedDate = credential.issued_at
    ? new Date(credential.issued_at).toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' })
    : 'December 2026';
  const groupLine = squad ? `SQUAD  ·  ${squad}     /     TRACK  ·  ${track}` : `TRACK  ·  ${track}`;
  const cleanVerifyUrl = verifyUrl.replace(/[&<>"']/g, '');

  return `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="850" viewBox="0 0 1200 850" role="img" aria-labelledby="title description">
  <title id="title">VAYUTHON Certificate for ${escapeXml(name)}</title>
  <desc id="description">${escapeXml(award)} certificate issued by GenMitra Innovations LLP.</desc>
  <defs>
    <linearGradient id="paper" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fffefa"/><stop offset="1" stop-color="#f4f0e7"/></linearGradient>
    <linearGradient id="gold" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#d9bd78"/><stop offset=".5" stop-color="#a9823e"/><stop offset="1" stop-color="#e2cb91"/></linearGradient>
  </defs>
  <rect width="1200" height="850" fill="#101d30"/>
  <rect x="25" y="25" width="1150" height="800" rx="3" fill="url(#paper)" stroke="url(#gold)" stroke-width="3"/>
  <rect x="39" y="39" width="1122" height="772" fill="none" stroke="#d8c99f" stroke-width="1"/>
  <path d="M58 155V58h97 M1045 58h97v97 M58 695v97h97 M1045 792h97v-97" fill="none" stroke="#b28a42" stroke-width="2"/>
  <path d="M80 175V80h95 M1025 80h95v95 M80 675v95h95 M1025 770h95v-95" fill="none" stroke="#d9cfb7" stroke-width="1"/>
  <circle cx="600" cy="112" r="37" fill="#14243a" stroke="url(#gold)" stroke-width="2"/>
  <circle cx="600" cy="112" r="29" fill="none" stroke="#d9bd78" stroke-width=".8"/>
  <path d="M585 124l15-27 15 27h-8l-7-13-7 13z" fill="#e2cb91"/>
  <text x="600" y="177" text-anchor="middle" font-family="Georgia, 'Times New Roman', serif" font-size="27" font-weight="700" letter-spacing="7" fill="#14243a">VAYUTHON</text>
  <text x="600" y="202" text-anchor="middle" font-family="Arial, sans-serif" font-size="10" font-weight="700" letter-spacing="3.4" fill="#a9823e">OPEN INNOVATION HACKATHON  ·  ${escapeXml(edition)}</text>
  <line x1="415" y1="229" x2="785" y2="229" stroke="#d9cfb7" stroke-width="1"/>
  <text x="600" y="278" text-anchor="middle" font-family="Georgia, 'Times New Roman', serif" font-size="17" font-style="italic" letter-spacing="1" fill="#6c7785">Certificate of Participation</text>
  <text x="600" y="322" text-anchor="middle" font-family="Arial, sans-serif" font-size="11" font-weight="700" letter-spacing="3.5" fill="#a9823e">PROUDLY PRESENTED TO</text>
  <text x="600" y="395" text-anchor="middle" font-family="Georgia, 'Times New Roman', serif" font-size="${fitNameSize(name)}" font-weight="700" fill="#14243a">${escapeXml(name)}</text>
  <line x1="300" y1="416" x2="900" y2="416" stroke="url(#gold)" stroke-width="1.5"/>
  <text x="600" y="459" text-anchor="middle" font-family="Arial, sans-serif" font-size="20" font-weight="700" fill="#253850">${escapeXml(award)}</text>
  <text x="600" y="496" text-anchor="middle" font-family="Arial, sans-serif" font-size="13" fill="#667281">For creativity, collaboration, and engineering excellence at the 24-hour build sprint.</text>
  <rect x="220" y="527" width="760" height="44" rx="3" fill="#f0eadb"/>
  <text x="600" y="554" text-anchor="middle" font-family="Arial, sans-serif" font-size="12" font-weight="700" letter-spacing=".8" fill="#425267">${escapeXml(groupLine)}</text>
  <line x1="110" y1="625" x2="1090" y2="625" stroke="#ded6c6" stroke-width="1"/>
  <text x="130" y="661" font-family="Arial, sans-serif" font-size="10" font-weight="700" letter-spacing="1.6" fill="#a9823e">ISSUED</text>
  <text x="130" y="686" font-family="Georgia, 'Times New Roman', serif" font-size="16" fill="#253850">${escapeXml(issuedDate)}</text>
  <text x="600" y="660" text-anchor="middle" font-family="Georgia, 'Times New Roman', serif" font-size="16" font-style="italic" fill="#253850">GenMitra Innovations LLP</text>
  <line x1="460" y1="671" x2="740" y2="671" stroke="#b28a42" stroke-width="1"/>
  <text x="600" y="691" text-anchor="middle" font-family="Arial, sans-serif" font-size="9" font-weight="700" letter-spacing="1.5" fill="#7b8490">EVENT ORGANISER</text>
  <circle cx="1030" cy="665" r="34" fill="none" stroke="url(#gold)" stroke-width="2"/>
  <circle cx="1030" cy="665" r="27" fill="none" stroke="#d9cfb7" stroke-width="1"/>
  <path d="M1018 665l8 8 16-19" fill="none" stroke="#a9823e" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>
  <text x="1030" y="711" text-anchor="middle" font-family="Arial, sans-serif" font-size="8" font-weight="700" letter-spacing="1.2" fill="#7b8490">VERIFIED</text>
  <text x="600" y="755" text-anchor="middle" font-family="Arial, sans-serif" font-size="10" font-weight="700" letter-spacing="1" fill="#596678">CREDENTIAL ID  ·  ${escapeXml(credential.id)}</text>
  <text x="600" y="779" text-anchor="middle" font-family="Arial, sans-serif" font-size="10" fill="#87909b">Verify this certificate at  ${escapeXml(cleanVerifyUrl)}</text>
</svg>`;
}
