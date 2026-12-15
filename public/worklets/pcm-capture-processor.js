/**
 * AudioWorkletProcessor that captures mono audio from the browser microphone,
 * downsamples from the AudioContext's native sampleRate (often 44.1kHz or 48kHz)
 * to 16,000 Hz 16-bit little-endian PCM, and posts chunks (~40ms = 640 samples)
 * back to the main thread along with an RMS level for the waveform UI.
 */
class PcmCaptureProcessor extends AudioWorkletProcessor {
  constructor(options) {
    super();
    this.targetRate = (options && options.processorOptions && options.processorOptions.targetSampleRate) || 16000;
    this.sourceRate = sampleRate;
    this.buffer = [];
    this.chunkSamples = 640; // 40ms at 16kHz
    this.resampleIndex = 0;
  }

  process(inputs) {
    const input = inputs[0];
    if (!input || input.length === 0 || !input[0]) {
      return true;
    }

    const channel = input[0];
    const ratio = this.sourceRate / this.targetRate;

    // Linear interpolation downsample to 16kHz
    while (this.resampleIndex < channel.length) {
      const idx0 = Math.floor(this.resampleIndex);
      const idx1 = Math.min(idx0 + 1, channel.length - 1);
      const frac = this.resampleIndex - idx0;
      const sample = channel[idx0] * (1 - frac) + channel[idx1] * frac;
      const clamped = Math.max(-1, Math.min(1, sample));
      const int16 = clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff;
      this.buffer.push(int16 | 0);
      this.resampleIndex += ratio;
    }
    this.resampleIndex -= channel.length;

    while (this.buffer.length >= this.chunkSamples) {
      const slice = this.buffer.splice(0, this.chunkSamples);
      const pcm = new Int16Array(slice.length);
      let sumSq = 0;
      for (let i = 0; i < slice.length; i++) {
        pcm[i] = slice[i];
        const norm = slice[i] / 32768;
        sumSq += norm * norm;
      }
      const rms = Math.sqrt(sumSq / slice.length);
      this.port.postMessage(
        { type: "pcm", buffer: pcm.buffer, rms },
        [pcm.buffer]
      );
    }

    return true;
  }
}

registerProcessor("pcm-capture-processor", PcmCaptureProcessor);

