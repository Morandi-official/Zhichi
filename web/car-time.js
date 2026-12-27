// No I/O. The room must gate both directions by the current one-way follow grant.
// Use the same estimated server clock (ms) at sampling, receipt and polling.
const keys = ['id', 'pos', 'playing', 'duration', 'stamp']
const int = n => Number.isSafeInteger(n) && n >= 0
const clock = n => Number.isFinite(n) && n >= 0 ? Math.round(n) : -1
export const idOk = id => typeof id === 'string' && /^[1-9]\d{0,18}$/.test(id) &&
  (id.length < 19 || id <= '9223372036854775807')
const timesOk = s => int(s.duration) && s.duration > 0 && s.duration <= 86400000 &&
  int(s.pos) && s.pos <= s.duration && typeof s.playing === 'boolean'
const fresh = (stamp, now) => int(now) && int(stamp) && now - stamp <= 5000 && stamp - now <= 1000
const position = (s, now) => Math.min(s.duration, s.pos + (s.playing ? Math.max(0, now - s.stamp) : 0))
// A genuine pause, resume or scrub can supersede a pending correction.
// Ordinary progress (including whole-second rounding) is not a transport event.
export const transportChanged = (old, next) =>
  old.playing !== next.playing || Math.abs(next.pos - position(old, next.stamp)) > 1000

// The adapter must supply a verified public catalogue ID, never a file ID or URL.
// Temporary buffering and scrubbing are not explicit pause gestures.
// Don't propagate those transient positions or infer a pause on the other end.
export function packet(state, stamp) {
  if (!state || state.seeking || state.buffering || !idOk(state.id) || !timesOk(state)) return null
  stamp = clock(stamp)
  if (!int(stamp)) return null
  const {id, duration} = state
  const pos = state.ended ? duration : state.pos
  return {id, pos, playing: state.playing && pos < duration, duration, stamp}
}

// Accept only the exact flat transport schema. Drop the envelope in the room code.
export function parse(raw, now) {
  if (typeof raw === 'string') {
    if (raw.length > 256) return null
    try { raw = JSON.parse(raw) } catch { return null }
  }
  if (!raw || typeof raw !== 'object' || Array.isArray(raw) ||
      Object.keys(raw).length !== keys.length ||
      !keys.every(k => Object.prototype.hasOwnProperty.call(raw, k))) return null
  const {id, pos, playing, duration, stamp} = raw
  if (!idOk(id) || !timesOk(raw) || !fresh(stamp, clock(now)) || (playing && pos === duration)) return null
  return {id, pos, playing, duration, stamp}
}

export class CarFollower {
  constructor() { this.stop() }

  // End of grant/peer/room or explicit user stop. Never pause an unrelated player.
  stop() {
    this.latest = -1
    this._clear('idle')
  }

  _clear(status) {
    this.status = status
    this.target = null
    this.confirmSince = -1
    this.releaseAt = 0
    this.command = null
    this.drift = null
  }

  receive(raw, now) {
    const next = parse(raw, now)
    if (!next || next.stamp <= this.latest) return false
    this.latest = next.stamp
    const old = this.target
    if (next.pos === next.duration) {
      this._clear('ended') // keep latest to reject in-flight older frames
      return true
    }
    if (!old || old.id !== next.id) {
      this._clear('pending')
    } else if (transportChanged(old, next)) {
      // A new host gesture supersedes pending corrections, even during buffering.
      this.command = this.drift = null
    }
    this.target = next
    return true
  }

  _wait(status) {
    this.status = status
    return null
  }

  // Pure state machine. CarWire scopes this to one mutually selected track.
  // No remote navigation or queue stepping. Recheck identity in the player.
  step(local, now) {
    now = clock(now)
    const s = this.target
    if (!s || !int(now)) return null
    if (!fresh(s.stamp, now)) {
      // Suspend corrections until a fresh sample arrives.
      this.confirmSince = -1
      this.command = this.drift = null
      return this._wait('stale')
    }
    const pos = position(s, now)
    if (pos >= s.duration) {
      this._clear('ended')
      return null
    }
    if (local && (local.buffering || local.seeking)) {
      this.confirmSince = -1
      return this._wait('busy')
    }
    if (!local || local.id !== s.id) {
      this.confirmSince = -1
      this.command = this.drift = null
      return this._wait('waiting-track')
    }
    // A differing edition or a short preview must not be forced to a full-track offset.
    if (!timesOk(local) || local.ended || Math.abs(local.duration - s.duration) > 1000 ||
        pos >= local.duration) {
      this.confirmSince = -1
      return this._wait('unconfirmed-media')
    }
    if (this.confirmSince < 0) this.confirmSince = now
    if (now - this.confirmSince < 120 || now < this.releaseAt) return this._wait('settling')
    const delta = pos - local.pos
    // This player's seek callback truncates milliseconds to whole seconds.
    // Tolerate rounding plus a poll interval. Never chase a sub-second error.
    let type
    if (!s.playing && local.playing) type = 'pause'
    else if (Math.abs(delta) > 1500) {
      // Smaller moving errors need a second independent host sample.
      if (s.playing && local.playing && Math.abs(delta) < 3000) {
        const sign = Math.sign(delta)
        if (!this.drift || this.drift.sign !== sign) this.drift = {sign, stamp:s.stamp}
        if (this.drift.stamp === s.stamp) return this._wait('checking-drift')
      }
      type = 'seek'
    } else if (s.playing && !local.playing) type = 'play'
    else {
      this.command = this.drift = null
      return this._wait('synced')
    }
    if (!this.command || this.command.type !== type) this.command = {type, attempts:0, after:0}
    const cmd = this.command
    if (now < cmd.after) return this._wait('pending-ack')
    if (cmd.attempts >= 3) return this._wait('control-limit')
    cmd.attempts++
    cmd.after = now + 1500
    this.releaseAt = now + 250
    this.drift = null
    this.status = type
    return type === 'seek' ? {type, id:s.id, pos} : {type, id:s.id}
  }
}
