import { status } from 'elysia'
import type { JsMsg } from '@nats-io/jetstream'
import { withNats } from './connection.service'

// The subject that acknowledges the message: every JsMsg has it, but its interface leaves it out.
const replyOf = (m: JsMsg) => (m as JsMsg & { reply: string }).reply

/** A message handed out by `receive`: ack it with its `receipt` before the visibility timeout, or it comes back. */
export type Received = { receipt: string; body: string; receiveCount: number; sentAt: Date }

/** Publishes `body` on `subject` and returns its sequence number in the stream. */
export const send = (projectId: string, serviceId: string, subject: string, body: string) =>
  withNats(projectId, serviceId, async ({ js }) => ({ sequence: (await js.publish(subject, body)).seq }))

/** Takes up to `max` messages from the stream's consumer, waiting up to `waitSeconds` (at least one) for the first. */
export const receive = (projectId: string, serviceId: string, stream: string, consumer: string, max: number, waitSeconds: number) =>
  withNats(projectId, serviceId, async ({ js }) => {
    const found = await js.consumers.get(stream, consumer).catch(() => undefined)
    if (!found) throw status(404, 'Not found')
    const received: Received[] = []
    for await (const m of await found.fetch({ max_messages: max, expires: Math.max(waitSeconds, 1) * 1000 }))
      received.push({ receipt: replyOf(m), body: m.string(), receiveCount: m.info.deliveryCount, sentAt: new Date(m.info.timestampNanos / 1_000_000) })
    return received
  })

/** Acknowledges received messages, so they aren't delivered again. A receipt must be one of the stream's. */
export const ack = (projectId: string, serviceId: string, stream: string, receipts: string[]) =>
  withNats(projectId, serviceId, async ({ nc }) => {
    if (receipts.some((receipt) => !receipt.startsWith(`$JS.ACK.${stream}.`))) throw status(400, 'A receipt is not from this queue or subscription')
    for (const receipt of receipts) nc.publish(receipt, '+ACK')
    await nc.flush()
  })
