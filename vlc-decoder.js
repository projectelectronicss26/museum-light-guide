/*
 * vlc-decoder.js - turns camera brightness readings into museum data packets.
 *
 * Signal chain (mirrors arduino/MuseumLightBeacon/MuseumLightBeacon.ino):
 *
 *   brightness of the aim box, one value per camera frame
 *     -> adaptive threshold (midpoint between recent darkest and brightest)
 *     -> LED ON/OFF "runs" with timestamps
 *     -> bits  (run length / bit time, rounded)
 *     -> bytes (UART framing: start bit 0, 8 data bits LSB first, stop bit 1)
 *     -> packets (sync byte, header, payload, CRC-8)
 *
 * Two tricks make this work at camera speed (30 fps, sometimes 24, with
 * jittery and dropped frames):
 *   - Each LED switch is timed by interpolating between frames, then snapped to
 *     the Arduino's fixed bit-time grid, whose phase is learned from every switch.
 *   - The ON and OFF brightness levels are tracked continuously, so the
 *     threshold follows the camera's auto-exposure.
 *
 * Works in the browser (window.VLC) and in Node (require) for testing.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.VLC = factory();
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const SYNC_ID = 0xA1;     // ID packet:   A1, artworkId, chunkCount, crc
  const SYNC_TEXT = 0xA2;   // text packet: A2, artworkId, index, length, data..., crc
  const MAX_CHUNK = 64;

  function crc8(bytes, len) {
    if (len === undefined) len = bytes.length;
    let crc = 0;
    for (let i = 0; i < len; i++) {
      crc ^= bytes[i];
      for (let b = 0; b < 8; b++) {
        crc = (crc & 0x80) ? ((crc << 1) ^ 0x07) & 0xFF : (crc << 1) & 0xFF;
      }
    }
    return crc;
  }

  function bytesToText(bytes) {
    if (typeof TextDecoder !== 'undefined') {
      return new TextDecoder('utf-8').decode(new Uint8Array(bytes));
    }
    return String.fromCharCode.apply(null, bytes);
  }

  const noop = function () {};

  class LightDecoder {
    /**
     * @param {object} opts
     *   bitMs       - bit time in ms, must match BIT_US/1000 on the Arduino (default 100)
     *   gapBits     - a steady-ON run longer than this marks a packet gap (default 11)
     *   windowMs    - how far back to look for the darkest/brightest level (default 3000)
     *   minContrast - smallest bright-dark difference treated as a real signal (default 6)
     *   onPacket(p) - verified packet: {type:'id', artworkId, chunkCount}
     *                                  or {type:'text', artworkId, index, text}
     *   onPartial(p)- text packet still arriving: {artworkId, index, text}, or null when it ends
     */
    constructor(opts) {
      opts = opts || {};
      this.bitMs = opts.bitMs || 100;
      this.gapBits = opts.gapBits || 11;
      this.windowMs = opts.windowMs || 3000;
      this.minContrast = opts.minContrast !== undefined ? opts.minContrast : 6;
      this.hysteresis = opts.hysteresis !== undefined ? opts.hysteresis : 0.08;
      this.onPacket = opts.onPacket || noop;
      this.onPartial = opts.onPartial || noop;
      this.onByte = opts.onByte || noop;

      this.stats = { frames: 0, bytes: 0, packets: 0, crcErrors: 0, framingErrors: 0 };
      this.samples = [];        // recent {t, v} for the adaptive threshold
      this.threshold = null;
      this.lo = 0;
      this.hi = 0;
      this.hasSignal = false;
      this._resetLink();
    }

    /** 'searching' (no blinking light), 'locked' (light found), 'receiving' (inside a packet) */
    get state() {
      if (!this.hasSignal) return 'searching';
      if (this.pkt.length > 0 || this.uState === 'DATA' || this.uState === 'STOP') return 'receiving';
      return 'locked';
    }

    /** Forget everything (e.g. when the camera timestamps change source). */
    reset() {
      this.samples = [];
      this.hasSignal = false;
      this._resetLink();
    }

    /** Feed one camera frame: t = timestamp in ms, v = average brightness of the aim box. */
    push(t, v) {
      this.stats.frames++;

      // ---- 1. Adaptive threshold from the recent darkest and brightest values ----
      const s = this.samples;
      s.push({ t: t, v: v });
      let drop = 0;
      while (drop < s.length && s[drop].t < t - this.windowMs) drop++;
      if (drop) s.splice(0, drop);
      let lo = Infinity, hi = -Infinity;
      for (let i = 0; i < s.length; i++) {
        if (s[i].v < lo) lo = s[i].v;
        if (s[i].v > hi) hi = s[i].v;
      }
      this.lo = lo;
      this.hi = hi;
      this.hasSignal = (hi - lo) >= this.minContrast;

      if (!this.hasSignal) {
        if (this.level !== null) this._resetLink();
        this.threshold = (lo + hi) / 2;
        this._remember(t, v);
        return;
      }

      // ---- 2. Decide ON/OFF ----
      // The threshold sits halfway between the tracked ON and OFF brightness, which
      // follows the camera's auto-exposure. Until those are known, use darkest/brightest.
      let onL = this.onLevel, offL = this.offLevel;
      if (onL === null || offL === null || onL - offL < this.minContrast / 2) { onL = hi; offL = lo; }
      const thr = (onL + offL) / 2;
      const h = this.hysteresis * (onL - offL);   // a little hysteresis against noise
      this.threshold = thr;

      if (this.level === null) {
        // First frame with a usable signal. We don't know when this level began.
        this.level = v > thr ? 1 : 0;
        this.lastEdgeT = t;
      } else if ((this.level === 0 && v > thr + h) || (this.level === 1 && v < thr - h)) {
        this._onEdge(this._crossingTime(t, v, thr), this.level ^ 1);
      } else if (!this.idleHandled && (t - this.lastEdgeT) / this.bitMs > this.gapBits) {
        // ---- 3. Same level for a long time ----
        this.idleHandled = true;
        if (this.level === 1) {
          // Steady ON = gap between packets: finish the last byte and close the packet.
          if (this.grid) this._pushBits(1, this.gapBits);
          this._endPacket();
          this.uState = 'IDLE';
        } else {
          // Steady OFF = the LED stopped sending (phone moved away, station idle).
          this._resetUart();
          this._abortPacket();
        }
        this.grid = null;
      }

      // Track the ON and OFF brightness. Two similar frames in a row are a steady
      // level (half-lit transition frames are left out); they update whichever
      // level they are closer to, so the threshold follows auto-exposure changes.
      const p1 = this.prev1;
      if (p1 && Math.abs(v - p1.v) < 0.25 * (onL - offL)) {
        const a = 0.2;
        if (Math.abs(p1.v - onL) < Math.abs(p1.v - offL)) {
          this.onLevel = this.onLevel === null ? p1.v : this.onLevel + a * (p1.v - this.onLevel);
        } else {
          this.offLevel = this.offLevel === null ? p1.v : this.offLevel + a * (p1.v - this.offLevel);
        }
      }
      this._remember(t, v);
    }

    // ---------------- internals ----------------

    _remember(t, v) {
      this.prev2 = this.prev1;
      this.prev1 = { t: t, v: v, l: this.level };
    }

    // When did the brightness cross the threshold? Interpolate between the two
    // frames on either side of it (the crossing may be one frame back because of hysteresis).
    _crossingTime(t, v, thr) {
      const cur = { t: t, v: v };
      const between = function (a, b) {
        if (!a || a.v === b.v || (a.v - thr) * (b.v - thr) > 0) return null;
        return a.t + (thr - a.v) / (b.v - a.v) * (b.t - a.t);
      };
      let tc = between(this.prev1, cur);
      if (tc === null) tc = between(this.prev2, this.prev1);
      if (tc === null) tc = this.prev1 ? (this.prev1.t + t) / 2 : t;
      return tc;
    }

    // The Arduino switches the LED only on a fixed grid of bit times. Each edge is
    // snapped to the nearest grid slot, and the grid's phase is refined from every
    // edge. This tolerates almost half a bit of timing error per edge, so a 30 fps
    // camera (or 24 fps with dropped frames) still decodes 100 ms bits.
    _onEdge(tc, newLevel) {
      const g = this.grid;
      if (!g) {
        this.grid = { origin: tc, k: 0, n: 1 };
      } else {
        const k = Math.round((tc - g.origin) / this.bitMs);
        if (k > g.k) {
          this._pushBits(this.level, k - g.k);
          g.k = k;
        }
        // k === g.k means a noise blip shorter than half a bit: it adds no bits.
        g.n = Math.min(g.n + 1, 16);
        g.origin += (tc - (g.origin + k * this.bitMs)) / g.n;
      }
      this.level = newLevel;
      this.lastEdgeT = tc;
      this.idleHandled = false;
    }

    _resetLink() {
      this.level = null;
      this.lastEdgeT = 0;
      this.idleHandled = false;
      this.grid = null;
      this.prev1 = null;
      this.prev2 = null;
      this.onLevel = null;
      this.offLevel = null;
      this._resetUart();
      if (this.pkt && this.pkt.length) this._abortPacket();
      this.pkt = [];
    }

    _resetUart() {
      // WAIT_GAP: ignore everything until a packet gap, so we start in step.
      this.uState = 'WAIT_GAP';
      this.uBit = 0;
      this.uByte = 0;
    }

    _pushBits(level, n) {
      for (let i = 0; i < n; i++) this._uartBit(level);
    }

    _uartBit(b) {
      switch (this.uState) {
        case 'WAIT_GAP':
          return;
        case 'IDLE':                       // waiting for a start bit
          if (b === 0) { this.uState = 'DATA'; this.uBit = 0; this.uByte = 0; }
          return;
        case 'DATA':
          if (b) this.uByte |= (1 << this.uBit);
          if (++this.uBit === 8) this.uState = 'STOP';
          return;
        case 'STOP':
          if (b === 1) {
            this.uState = 'IDLE';
            this._onByte(this.uByte);
          } else {
            this.stats.framingErrors++;
            this._abortPacket();
            this.uState = 'WAIT_GAP';
          }
          return;
      }
    }

    _onByte(b) {
      this.stats.bytes++;
      this.onByte(b);
      const p = this.pkt;
      if (p.length === 0 && b !== SYNC_ID && b !== SYNC_TEXT) {
        this.uState = 'WAIT_GAP';          // not the start of a packet: resync at next gap
        return;
      }
      p.push(b);

      if (p[0] === SYNC_TEXT && p.length >= 4) {
        if (p[3] < 1 || p[3] > MAX_CHUNK) { this._abortPacket(); this.uState = 'WAIT_GAP'; return; }
        const dataEnd = 4 + p[3];
        if (p.length > 4 && p.length <= dataEnd) {
          this.onPartial({ artworkId: p[1], index: p[2], text: bytesToText(p.slice(4, p.length)) });
        }
      }

      const need = this._expectedLength(p);
      if (need !== null && p.length >= need) {
        this._endPacket();
        this.uState = 'WAIT_GAP';          // a gap always follows a packet
      }
    }

    _expectedLength(p) {
      if (p[0] === SYNC_ID) return 4;
      if (p[0] === SYNC_TEXT) return p.length >= 4 ? 5 + p[3] : null;
      return null;
    }

    _endPacket() {
      const p = this.pkt;
      if (!p.length) return;
      const need = this._expectedLength(p);
      if (need === null || p.length !== need) { this._abortPacket(); return; }
      if (crc8(p, p.length - 1) !== p[p.length - 1]) {
        this.stats.crcErrors++;
        this._abortPacket();
        return;
      }
      this.pkt = [];
      this.stats.packets++;
      if (p[0] === SYNC_TEXT) this.onPartial(null);
      if (p[0] === SYNC_ID) {
        this.onPacket({ type: 'id', artworkId: p[1], chunkCount: p[2] });
      } else {
        this.onPacket({ type: 'text', artworkId: p[1], index: p[2], text: bytesToText(p.slice(4, 4 + p[3])) });
      }
    }

    _abortPacket() {
      const wasText = this.pkt && this.pkt[0] === SYNC_TEXT;
      this.pkt = [];
      if (wasText) this.onPartial(null);
    }
  }

  // ---------------- Encoder (same format as the Arduino; used by demo mode and tests) ----------------

  function buildPackets(opts) {
    const artworkId = opts.artworkId;
    const chunkSize = opts.chunkSize || 32;
    const sendText = opts.sendText !== false;
    const data = Array.from(new TextEncoder().encode(opts.text || ''));
    const count = sendText ? Math.ceil(data.length / chunkSize) : 0;
    const withCrc = function (arr) { arr.push(crc8(arr)); return arr; };
    const packets = [withCrc([SYNC_ID, artworkId, count])];
    for (let i = 0; i < count; i++) {
      const part = data.slice(i * chunkSize, (i + 1) * chunkSize);
      packets.push(withCrc([SYNC_TEXT, artworkId, i, part.length].concat(part)));
    }
    return packets;
  }

  /** LED pattern, one entry per bit time (1 = ON), for a list of packets. */
  function packetsToBits(packets, gapBits) {
    if (gapBits === undefined) gapBits = 15;
    const bits = [];
    packets.forEach(function (p) {
      p.forEach(function (b) {
        bits.push(0);
        for (let i = 0; i < 8; i++) bits.push((b >> i) & 1);
        bits.push(1);
      });
      for (let i = 0; i < gapBits; i++) bits.push(1);
    });
    return bits;
  }

  return { LightDecoder: LightDecoder, crc8: crc8, buildPackets: buildPackets, packetsToBits: packetsToBits,
           SYNC_ID: SYNC_ID, SYNC_TEXT: SYNC_TEXT };
}));
