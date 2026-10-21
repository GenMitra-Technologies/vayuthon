import React from 'react';
import { VisitorReport } from '../VisitorReports';

export default function AdminVisitorPanel({ apiBase, token, view }: { apiBase: string; token: string; view: 'list' | 'collections' }) {
  return <VisitorReport apiBase={apiBase} token={token} endpoint="/api/admin/visitors" view={view} admin />;
}
