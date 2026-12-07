import { index, integer, sqliteTable, text, uniqueIndex } from 'drizzle-orm/sqlite-core'
import { createdAt, id, time } from '@cloudhatch/db/schema/columns.schema'
import { projects } from '@cloudhatch/db/schema/orgs.schema'

export const domainStatuses = ['pending', 'verified', 'failed'] as const
export const messageStatuses = ['queued', 'sent', 'bounced', 'failed'] as const
export const eventTypes = ['delivery', 'bounce', 'complaint', 'failure'] as const

/**
 * A domain a project sends from. It is `verified` once its TXT record shows the token; its DKIM private key
 * is stored sealed and signs every message from it.
 */
export const emailDomains = sqliteTable(
  'email_domains',
  {
    id: id('emd'),
    projectId: text('project_id')
      .notNull()
      .references(() => projects.id),
    name: text('name').notNull(), // example.com
    status: text('status', { enum: domainStatuses }).notNull().default('pending'),
    verificationToken: text('verification_token').notNull(),
    dkimSelector: text('dkim_selector').notNull(),
    dkimPublicKey: text('dkim_public_key').notNull(), // base64 DER, as the DKIM record's p=
    dkimPrivateKey: text('dkim_private_key').notNull(), // sealed PEM
    verifiedAt: time('verified_at'),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex('email_domains_project_name').on(t.projectId, t.name)],
)

/** A message a project sent, one row per send request. */
export const emailMessages = sqliteTable(
  'email_messages',
  {
    id: id('msg'),
    projectId: text('project_id')
      .notNull()
      .references(() => projects.id),
    domainId: text('domain_id')
      .notNull()
      .references(() => emailDomains.id, { onDelete: 'cascade' }),
    from: text('from').notNull(),
    to: text('to', { mode: 'json' }).$type<string[]>().notNull(),
    replyTo: text('reply_to'),
    subject: text('subject').notNull(),
    text: text('text'),
    html: text('html'),
    status: text('status', { enum: messageStatuses }).notNull().default('queued'),
    error: text('error'),
    sentAt: time('sent_at'),
    createdAt: createdAt(),
  },
  (t) => [index('email_messages_project_created').on(t.projectId, t.createdAt)],
)

/** What happened to each recipient: delivered, bounced (refused for good), a complaint, or a failure to send. */
export const emailEvents = sqliteTable(
  'email_events',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    projectId: text('project_id')
      .notNull()
      .references(() => projects.id),
    messageId: text('message_id').references(() => emailMessages.id, { onDelete: 'set null' }),
    type: text('type', { enum: eventTypes }).notNull(),
    recipient: text('recipient').notNull(),
    detail: text('detail'),
    createdAt: createdAt(),
  },
  (t) => [index('email_events_project_recipient').on(t.projectId, t.recipient)],
)

/** A project's sending limit: messages a day, counting each recipient. A project without a row has the default. */
export const emailLimits = sqliteTable('email_limits', {
  projectId: text('project_id')
    .primaryKey()
    .references(() => projects.id),
  perDay: integer('per_day').notNull(),
})

export type EmailDomain = typeof emailDomains.$inferSelect
export type EmailMessage = typeof emailMessages.$inferSelect
