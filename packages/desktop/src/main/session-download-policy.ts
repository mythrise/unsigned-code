import type { Session } from "electron"

const protectedSessions = new WeakSet<Session>()

export function blockSessionDownloads(session: Session) {
  if (protectedSessions.has(session)) return false
  protectedSessions.add(session)
  session.on("will-download", (event) => event.preventDefault())
  return true
}
