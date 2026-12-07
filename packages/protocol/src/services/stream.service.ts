import { CHUNK_BYTES } from '../schemas/frames.schema'

type ChunkFrame = { type: 'chunk'; id: string; data: string } | { type: 'end'; id: string; error?: string }

// Past this much waiting to go out on the socket, the sender waits for it to drain.
const HIGH_WATER = 8 * 1024 * 1024

/**
 * Sends `body` as the `chunk` frames of call `id`, then its `end`, waiting while the socket has more than
 * HIGH_WATER queued (`buffered`), so a large body never piles up in memory on this side.
 */
export async function sendChunks(id: string, body: ReadableStream<Uint8Array> | Uint8Array, send: (frame: ChunkFrame) => unknown, buffered: () => number) {
  try {
    const reader = (body instanceof Uint8Array ? new Blob([body as Uint8Array<ArrayBuffer>]).stream() : body).getReader()
    for (let part = await reader.read(); !part.done; part = await reader.read()) {
      for (let at = 0; at < part.value.length; at += CHUNK_BYTES) {
        while (buffered() > HIGH_WATER) await Bun.sleep(5)
        send({ type: 'chunk', id, data: Buffer.from(part.value.subarray(at, at + CHUNK_BYTES)).toString('base64') })
      }
    }
    send({ type: 'end', id })
  } catch (error) {
    send({ type: 'end', id, error: (error as Error).message })
  }
}

/**
 * A body arriving as `chunk` frames: `stream` to read it, and `push` to feed it each `chunk` or `end`.
 * ponytail: the reader can't slow the sender down, so a reader much slower than the network buffers here;
 * add credits per call if that bites.
 */
export function receiveChunks() {
  let controller!: ReadableStreamDefaultController<Uint8Array>
  const stream = new ReadableStream<Uint8Array>({ start: (c) => void (controller = c) })
  const push = (frame: ChunkFrame) => {
    if (frame.type === 'chunk') controller.enqueue(Buffer.from(frame.data, 'base64'))
    else if (frame.error) controller.error(new Error(frame.error))
    else controller.close()
  }
  return { stream, push }
}
