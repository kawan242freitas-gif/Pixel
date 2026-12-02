// AudioWorklet que aplica RNNoise (WASM) ao microfone, quadro a quadro.
// Baseado no modelo de integração do Jitsi Meet.
import { createRNNWasmModuleSync } from '@jitsi/rnnoise-wasm'

const FRAME_SIZE = 480 // 10 ms @ 48 kHz

class RNNoiseProcessor extends AudioWorkletProcessor {
  constructor(options) {
    super()
    this.enabled = options?.processorOptions?.enabled !== false
    this.module = createRNNWasmModuleSync({})
    this.state = this.module._rnnoise_create()
    this.inBuf = this.module._malloc(FRAME_SIZE * 4)
    this.outBuf = this.module._malloc(FRAME_SIZE * 4)
    this.pending = new Float32Array(0)
    this.port.onmessage = (event) => {
      if (event.data?.type === 'enabled') this.enabled = !!event.data.value
    }
  }

  process(inputs, outputs) {
    const input = inputs[0]?.[0]
    const output = outputs[0]?.[0]
    if (!output) return true
    if (!input || !this.enabled) {
      if (input) output.set(input)
      return true
    }

    const samples = new Float32Array(this.pending.length + input.length)
    samples.set(this.pending)
    samples.set(input, this.pending.length)
    const frames = Math.floor(samples.length / FRAME_SIZE)
    const heap = this.module.HEAPF32
    let offset = 0
    for (let frame = 0; frame < frames; frame += 1) {
      const chunk = samples.subarray(offset, offset + FRAME_SIZE)
      for (let i = 0; i < FRAME_SIZE; i += 1) {
        heap[(this.inBuf >> 2) + i] = chunk[i] * 32768
      }
      this.module._rnnoise_process_frame(this.state, this.outBuf, this.inBuf)
      for (let i = 0; i < FRAME_SIZE; i += 1) {
        chunk[i] = heap[(this.outBuf >> 2) + i] / 32768
      }
      offset += FRAME_SIZE
    }
    this.pending = samples.subarray(offset)
    const remaining = samples.subarray(frames * FRAME_SIZE)
    output.set(remaining.length >= output.length ? remaining.subarray(0, output.length) : new Float32Array(output.length))
    return true
  }
}

registerProcessor('rnnoise-processor', RNNoiseProcessor)
