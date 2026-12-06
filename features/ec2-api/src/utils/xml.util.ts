import { EC2_XMLNS } from '../consts/ec2.const'

/** A value EC2's XML carries: a list becomes `<item>`s, an object its child elements, undefined is left out. */
export type Xml = string | number | boolean | null | undefined | Xml[] | { [name: string]: Xml }

/** An error EC2 answers with, by its code (`InvalidInstanceID.NotFound`) and a message. */
export class Ec2Error extends Error {
  constructor(
    readonly code: string,
    message: string,
    readonly status = 400,
  ) {
    super(message)
  }
}

const escape = (text: string) => text.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`)

export const toXml = (value: Xml): string => {
  if (value === null || value === undefined) return ''
  if (Array.isArray(value)) return value.map((item) => `<item>${toXml(item)}</item>`).join('')
  if (typeof value === 'object')
    return Object.entries(value)
      .filter(([, child]) => child !== undefined)
      .map(([name, child]) => `<${name}>${toXml(child)}</${name}>`)
      .join('')
  return escape(String(value))
}

const xml = (body: string, status = 200) => new Response(`<?xml version="1.0" encoding="UTF-8"?>\n${body}`, { status, headers: { 'content-type': 'text/xml' } })

/** `<ActionResponse>` with a request ID and `body`'s elements. */
export const ec2Response = (action: string, body: Record<string, Xml>) =>
  xml(`<${action}Response xmlns="${EC2_XMLNS}">${toXml({ requestId: crypto.randomUUID(), ...body })}</${action}Response>`)

/** EC2's error shape. */
export const ec2ErrorResponse = (error: Ec2Error) =>
  xml(
    `<Response><Errors><Error>${toXml({ Code: error.code, Message: error.message })}</Error></Errors>${toXml({ RequestID: crypto.randomUUID() })}</Response>`,
    error.status,
  )
