import type { DatabaseConnection } from './connection.ts';

interface WorkflowEmail {
  id: number;
  team_id: string | null;
  team_name: string;
  recipient: string;
  event_type: string;
  deadline: string | null;
  attempts: number;
}

export class WorkflowEmailService {
  private readonly connection: DatabaseConnection;

  constructor(connection: DatabaseConnection) {
    this.connection = connection;
  }

  async claim(edition: string): Promise<WorkflowEmail[]> {
    this.connection.assertCanExecute();
    const { client, isLive } = this.connection;
    if (!isLive || !client) return [];
    const { error: enqueueError } = await client.rpc('enqueue_deadline_emails', { p_edition: edition });
    if (enqueueError) throw enqueueError;
    const { data, error } = await client.rpc('claim_workflow_emails', { p_edition: edition });
    if (error) throw error;
    return data ?? [];
  }

  async markSent(id: number, attempt: number) {
    this.connection.assertCanExecute();
    const { client, isLive } = this.connection;
    if (!isLive || !client) return;
    const { error } = await client.from('workflow_email_queue')
      .update({ sent_at: new Date().toISOString() }).eq('id', id).eq('attempts', attempt);
    if (error) throw error;
  }
}
