const SAMPLE_RATE = 16_000;
const MAX_SECONDS = 29;

export interface BrowserRecording {
  stop(): Promise<Blob>;
  cancel(): Promise<void>;
}

export async function startMarathiRecording(): Promise<BrowserRecording> {
  if (!navigator.mediaDevices?.getUserMedia || typeof AudioContext === "undefined") {
    throw new Error("Microphone unavailable. Use the mobile app or a secure browser connection.");
  }

  const context = new AudioContext();
  let microphone: MediaStream | undefined;
  const release = async () => {
    microphone?.getTracks().forEach((track) => track.stop());
    if (context.state !== "closed") await context.close();
  };

  try {
    await context.resume();
    microphone = await navigator.mediaDevices.getUserMedia({ audio: {
      channelCount: 1, noiseSuppression: true, echoCancellation: true,
    } });
    await context.audioWorklet.addModule("/voice-capture.js");
    const source = context.createMediaStreamSource(microphone);
    const recorder = new AudioWorkletNode(context, "complaint-voice-capture");
    const mute = context.createGain();
    mute.gain.value = 0;
    source.connect(recorder).connect(mute).connect(context.destination);

    const chunks: Float32Array[] = [];
    let count = 0;
    recorder.port.onmessage = ({ data }: MessageEvent<Float32Array>) => {
      const remaining = context.sampleRate * MAX_SECONDS - count;
      if (remaining <= 0) return;
      const samples = data.subarray(0, remaining);
      chunks.push(samples);
      count += samples.length;
    };
    const cleanup = async () => {
      recorder.port.close();
      source.disconnect();
      recorder.disconnect();
      mute.disconnect();
      await release();
    };

    return {
      cancel: cleanup,
      stop: async () => {
        const rate = context.sampleRate;
        await cleanup();
        if (count < rate / 2) throw new Error("Record at least half a second of speech.");

        const offline = new OfflineAudioContext(1, Math.floor(count * SAMPLE_RATE / rate), SAMPLE_RATE);
        const input = offline.createBuffer(1, count, rate);
        let offset = 0;
        for (const chunk of chunks) {
          input.getChannelData(0).set(chunk, offset);
          offset += chunk.length;
        }
        const buffer = offline.createBufferSource();
        buffer.buffer = input;
        buffer.connect(offline.destination);
        buffer.start();
        return encodeWav((await offline.startRendering()).getChannelData(0));
      },
    };
  } catch (error) {
    await release();
    throw error;
  }
}

function encodeWav(samples: Float32Array): Blob {
  const buffer = new ArrayBuffer(44 + samples.length * 2);
  const view = new DataView(buffer);
  for (const [offset, label] of [[0, "RIFF"], [8, "WAVEfmt "], [36, "data"]] as const) {
    for (let i = 0; i < label.length; i++) view.setUint8(offset + i, label.charCodeAt(i));
  }
  view.setUint32(4, buffer.byteLength - 8, true);
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, SAMPLE_RATE, true);
  view.setUint32(28, SAMPLE_RATE * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  view.setUint32(40, samples.length * 2, true);
  samples.forEach((value, i) => {
    const clamped = Math.max(-1, Math.min(1, value));
    view.setInt16(44 + i * 2, clamped * (clamped < 0 ? 32768 : 32767), true);
  });
  return new Blob([buffer], { type: "audio/wav" });
}
