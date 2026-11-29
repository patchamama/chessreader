import { useEffect, useRef, useState } from 'react';
import { CaptureSession, type PendingArtifact } from './capture';
import type { LabEvent, SourceTime } from './api';
import { browserFrame, recordAudio, startSampling } from './media';

interface Props {
  entryId: string;
  now: () => SourceTime;
  retain: (artifact: PendingArtifact) => void;
  event: (entryId: string, event: LabEvent) => void;
  fail: (error: unknown) => void;
  lock: (active: boolean) => void;
}
export function CapturePanel({ entryId, now, retain, event, fail, lock }: Props) {
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);
  const [cameraId, setCameraId] = useState('');
  const [microphoneId, setMicrophoneId] = useState('');
  const [cameraActive, setCameraActive] = useState(false);
  const [audioActive, setAudioActive] = useState(false);
  const [audioRecording, setAudioRecording] = useState(false);
  const [sampling, setSampling] = useState(false);
  const [threshold, setThreshold] = useState(0.08);
  const [intervalMs, setIntervalMs] = useState(1000);
  const video = useRef<HTMLVideoElement>(null);
  const camera = useRef(new CaptureSession(constraints => navigator.mediaDevices.getUserMedia(constraints)));
  const microphone = useRef(new CaptureSession(constraints => navigator.mediaDevices.getUserMedia(constraints)));
  const motionStop = useRef<(() => void) | null>(null);
  const cameraRequest = useRef(0);
  const audioRequest = useRef(0);
  const callbacks = useRef({ now, retain, event, fail });
  callbacks.current = { now, retain, event, fail };
  useEffect(() => { lock(cameraActive || audioActive); }, [cameraActive, audioActive, lock]);
  useEffect(() => () => {
    cameraRequest.current++;
    audioRequest.current++;
    camera.current.stop();
    microphone.current.stop();
  }, []);

  const enumerate = async () => {
    try {
      if (!navigator.mediaDevices?.enumerateDevices) throw new Error('Media devices unavailable; use localhost or HTTPS in a supported browser');
      setDevices(await navigator.mediaDevices.enumerateDevices());
    } catch (error) { fail(error); }
  };
  const unlockDeviceLabels = async (kind: 'camera' | 'microphone') => {
    const session = kind === 'camera' ? camera.current : microphone.current;
    const requestRef = kind === 'camera' ? cameraRequest : audioRequest;
    const setRequested = kind === 'camera' ? setCameraActive : setAudioActive;
    const request = ++requestRef.current;
    setRequested(true);
    try {
      // Explicit privacy gesture: permission may briefly activate this source, but no bytes are retained.
      await session.start(entryId, kind === 'camera' ? { video: true, audio: false } : { audio: true, video: false });
      if (request !== requestRef.current) return;
      session.stop();
      await enumerate();
    } catch (error) { if (request === requestRef.current) fail(error); }
    finally {
      if (request === requestRef.current) { session.stop(); setRequested(false); }
    }
  };
  const stopCamera = () => {
    cameraRequest.current++;
    motionStop.current?.();
    motionStop.current = null;
    camera.current.stop();
    if (video.current) video.current.srcObject = null;
    setCameraActive(false);
    setSampling(false);
  };
  const startCamera = async () => {
    const request = ++cameraRequest.current;
    setCameraActive(true);
    try {
      if (!cameraId) throw new Error('Select a browser-offered camera first');
      const stream = await camera.current.start(entryId, { video: { deviceId: { exact: cameraId } }, audio: false });
      if (!video.current) { camera.current.stop(); return; }
      video.current.srcObject = stream;
      await video.current.play();
      if (request !== cameraRequest.current || !camera.current.active) return;
      const started = now();
      camera.current.addCleanup(() => {
        const finished = callbacks.current.now();
        callbacks.current.event(entryId, { ...finished, source: 'motion', kind: 'camera-stop', details: { started, finished, coverage: 'sampled-only; motion may have been off' } });
      });
      event(entryId, { ...started, source: 'motion', kind: 'camera-start', details: { deviceId: cameraId, coverage: 'preview-only-until-motion-start' } });
    } catch (error) {
      if (request !== cameraRequest.current) return;
      camera.current.stop(); setCameraActive(false); fail(error);
    }
  };
  const startMotion = () => {
    try {
      motionStop.current = startSampling(camera.current, {
        intervalMs, threshold,
        frame: () => browserFrame(video.current!), now,
        retain: artifact => callbacks.current.retain(artifact),
        fail: error => { setSampling(false); callbacks.current.fail(error); },
      });
      setSampling(true);
      event(entryId, { ...now(), source: 'motion', kind: 'sampling-start', details: { intervalMs, threshold, coverage: 'sampled-only; gaps possible; encoding adds latency' } });
    } catch (error) { fail(error); }
  };
  const stopMotion = () => {
    motionStop.current?.();
    motionStop.current = null;
    setSampling(false);
    event(entryId, { ...now(), source: 'motion', kind: 'sampling-stop', details: { coverage: 'sampled-only' } });
  };
  const startAudio = async () => {
    const request = ++audioRequest.current;
    setAudioActive(true);
    try {
      if (!microphoneId) throw new Error('Select a browser-offered microphone first');
      if (typeof MediaRecorder === 'undefined') throw new Error('MediaRecorder unsupported; import an audio file instead');
      const stream = await microphone.current.start(entryId, { audio: { deviceId: { exact: microphoneId } }, video: false });
      recordAudio(microphone.current, stream, {
        now,
        retain: artifact => callbacks.current.retain(artifact),
        fail: error => { if (request === audioRequest.current) { setAudioActive(false); setAudioRecording(false); } callbacks.current.fail(error); },
        stopped: () => { if (request === audioRequest.current) { setAudioActive(false); setAudioRecording(false); } },
      });
      setAudioRecording(true);
    } catch (error) {
      if (request !== audioRequest.current) return;
      microphone.current.stop(); setAudioActive(false); fail(error);
    }
  };
  return <section aria-labelledby="capture-heading">
    <h2 id="capture-heading">Explicit camera and microphone capture</h2>
    <p>No source starts automatically. iPhone is available only if the OS exposes it as a webcam. The microphone may hear a phone speaker; it cannot read Android internal audio.</p>
    <button onClick={() => void enumerate()} disabled={cameraActive || audioActive}>List browser-offered devices</button>
    <p>If device IDs/labels are hidden, these separate permission gestures briefly activate the default source, immediately stop it, then refresh the list. They do not record or retain media.</p>
    <button disabled={!entryId || cameraActive || audioActive} onClick={() => void unlockDeviceLabels('camera')}>Grant camera permission to reveal devices (brief activation)</button>
    <button disabled={!entryId || cameraActive || audioActive} onClick={() => void unlockDeviceLabels('microphone')}>Grant microphone permission to reveal devices (brief activation)</button>
    <label>Camera <select value={cameraId} disabled={cameraActive} onChange={e => setCameraId(e.target.value)}>
      <option value="">Select camera</option>
      {devices.filter(d => d.kind === 'videoinput').map((d, i) => <option key={d.deviceId || i} value={d.deviceId}>{d.label || `Camera ${i + 1} (label hidden until permission)`}</option>)}
    </select></label>
    <button disabled={!entryId || !cameraId || cameraActive} onClick={() => void startCamera()}>Start camera preview</button>
    <button disabled={!cameraActive} onClick={stopCamera}>Stop camera</button>
    <p role="status">Camera: {cameraActive ? 'requested/live — verify visible preview' : 'off'}. Motion: {sampling ? 'sampling' : 'off'}.</p>
    <video ref={video} autoPlay muted playsInline aria-label="Live camera preview" />
    <p>Pixel difference only, not piece identity, completed moves, or RGB command semantics. Motion start retains a visible baseline. Later samples compare to the last retained frame at 320px width; events between samples can be missed.</p>
    <label>Change threshold (0–1) <input type="number" min="0.001" max="1" step="0.01" value={threshold} disabled={sampling} onChange={e => setThreshold(Number(e.target.value))} /></label>
    <label>Minimum sampling gap (ms) <input type="number" min="100" max="60000" step="100" value={intervalMs} disabled={sampling} onChange={e => setIntervalMs(Number(e.target.value))} /></label>
    <button disabled={!cameraActive || sampling} onClick={startMotion}>Start motion / retain baseline</button>
    <button disabled={!sampling} onClick={stopMotion}>Stop motion sampling</button>
    <label>Microphone <select value={microphoneId} disabled={audioActive} onChange={e => setMicrophoneId(e.target.value)}>
      <option value="">Select microphone</option>
      {devices.filter(d => d.kind === 'audioinput').map((d, i) => <option key={d.deviceId || i} value={d.deviceId}>{d.label || `Microphone ${i + 1} (label hidden until permission)`}</option>)}
    </select></label>
    <button disabled={!entryId || !microphoneId || audioActive} onClick={() => void startAudio()}>Start microphone recording</button>
    <button disabled={!audioActive} onClick={() => { audioRequest.current++; microphone.current.stop(); setAudioActive(false); setAudioRecording(false); }}>Stop microphone and retain audio</button>
    <p role="status">Microphone: {audioRecording ? 'RECORDING' : audioActive ? 'permission requested / brief activation; not yet recording' : 'off' }.</p>
  </section>;
}
