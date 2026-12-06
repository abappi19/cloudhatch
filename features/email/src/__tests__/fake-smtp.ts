// A fake SMTP server for the tests: speaks enough of RFC 5321 for nodemailer, keeps each message, and
// refuses recipients by their local part: `bounce@` gets 550 (for good), `later@` gets 451 (try again).
export type Received = { from: string; to: string[]; data: string }

export function startFakeSmtp() {
  const received: Received[] = []
  type State = { buffer: string; from: string; to: string[]; data?: string[] }
  const server = Bun.listen<State>({
    hostname: '127.0.0.1',
    port: 0,
    socket: {
      open(socket) {
        socket.data = { buffer: '', from: '', to: [] }
        socket.write('220 fake ESMTP\r\n')
      },
      data(socket, chunk) {
        const s = socket.data
        s.buffer += chunk.toString()
        let end: number
        while ((end = s.buffer.indexOf('\r\n')) >= 0) {
          const line = s.buffer.slice(0, end)
          s.buffer = s.buffer.slice(end + 2)
          if (s.data) {
            if (line === '.') {
              received.push({ from: s.from, to: s.to, data: s.data.join('\r\n') })
              Object.assign(s, { from: '', to: [], data: undefined })
              socket.write('250 2.0.0 queued as fake\r\n')
            } else s.data.push(line.startsWith('..') ? line.slice(1) : line)
            continue
          }
          const verb = line.slice(0, 4).toUpperCase()
          if (verb === 'EHLO' || verb === 'HELO') socket.write('250-fake\r\n250 8BITMIME\r\n')
          else if (verb === 'MAIL') {
            s.from = line.match(/<(.*)>/)?.[1] ?? ''
            socket.write('250 OK\r\n')
          } else if (verb === 'RCPT') {
            const to = line.match(/<(.*)>/)?.[1] ?? ''
            if (to.startsWith('bounce@')) socket.write('550 5.1.1 No such user\r\n')
            else if (to.startsWith('later@')) socket.write('451 4.3.0 Try again later\r\n')
            else {
              s.to.push(to)
              socket.write('250 OK\r\n')
            }
          } else if (verb === 'DATA') {
            if (!s.to.length) socket.write('554 No valid recipients\r\n')
            else {
              s.data = []
              socket.write('354 Go on\r\n')
            }
          } else if (verb === 'RSET') {
            Object.assign(s, { from: '', to: [] })
            socket.write('250 OK\r\n')
          } else if (verb === 'QUIT') {
            socket.write('221 Bye\r\n')
            socket.end()
          } else socket.write('250 OK\r\n')
        }
      },
    },
  })
  return { received, port: server.port, stop: () => server.stop(true) }
}
