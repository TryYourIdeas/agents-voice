// What the /share page reads from the bot's outbox (Outbound Sharing in docs/domain/).
export type DeliveryResult = 'not_sent' | 'sent' | 'failed'
export interface Delivery { recipientId: string; recipientName: string; result: DeliveryResult; at?: string; error?: string }
export interface OutboundMessage {
  id: string
  device: string
  queuedAt: string
  queuedFrom: string
  text?: string
  file?: { name: string; mimeType: string; size: number }
  deliveries: Delivery[]
  status: 'pending' | 'sending' | 'sent' | 'partly_failed'
}
export interface Recipient { id: string; name: string; isGroup: boolean }

export const STATUS_LABELS: Record<OutboundMessage['status'], string> = {
  pending: 'Pending', sending: 'Sending', sent: 'Sent', partly_failed: 'Partly failed',
}

export function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`
}

/** The last delivery to each recipient. */
export function latestDeliveries(message: OutboundMessage): Delivery[] {
  return [...new Map(message.deliveries.map((d) => [d.recipientId, d])).values()]
}

export function resultLabel(d: Delivery): string {
  return d.result === 'sent' ? 'Sent' : d.result === 'failed' ? `Failed: ${d.error}` : 'Not sent yet'
}
