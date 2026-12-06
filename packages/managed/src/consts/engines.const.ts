import type { Engine } from '../types/engine.type'
import { nats } from './engines/nats.const'
import { postgresql } from './engines/postgresql.const'
import { umami } from './engines/umami.const'
import { valkey } from './engines/valkey.const'
import { zot } from './engines/zot.const'

/** Every engine the managed services offer, by name. */
export const engines = { postgresql, valkey, nats, umami, zot } satisfies Record<string, Engine>

export type EngineName = keyof typeof engines
