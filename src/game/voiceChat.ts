import { onlineClient, VoiceSignalHandlers } from './network';
import { VoicePeerState } from './types';

export interface VoiceSignalTransport {
  isConnected: () => boolean;
  subscribeVoice: (handlers: VoiceSignalHandlers) => () => void;
  requestVoicePeers: () => void;
  sendVoiceState: (muted: boolean, speaking: boolean) => void;
  sendRtcOffer: (toUid: string, sdp: RTCSessionDescriptionInit) => void;
  sendRtcAnswer: (toUid: string, sdp: RTCSessionDescriptionInit) => void;
  sendRtcIce: (toUid: string, candidate: RTCIceCandidateInit) => void;
}

export interface VoiceChatSnapshot {
  enabled: boolean;
  micMuted: boolean;
  speakerMuted: boolean;
  isSpeaking: boolean;
  error: string | null;
  peers: VoicePeerState[];
}

const RTC_CONFIG: RTCConfiguration = {
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
  ],
};

interface PeerEntry {
  uid: string;
  name: string;
  pc: RTCPeerConnection;
  audioEl: HTMLAudioElement;
  pendingIce: RTCIceCandidateInit[];
  muted: boolean;
  speaking: boolean;
  connected: boolean;
}

/**
 * Real-time WebRTC mesh voice chat restricted strictly to players on the same team
 * inside the active room. Signaling is relayed exclusively via the authenticated WS server.
 */
export class TeamVoiceChat {
  private myUid = '';
  private enabled = false;
  private micMuted = false;
  private speakerMuted = false;
  private isSpeaking = false;
  private error: string | null = null;

  private localStream: MediaStream | null = null;
  private audioCtx: AudioContext | null = null;
  private analyser: AnalyserNode | null = null;
  private vadTimer: number | null = null;
  private peerPollTimer: number | null = null;
  private lastSentSpeaking = false;
  private lastSentMuted = false;

  private peers = new Map<string, PeerEntry>();
  private transport: VoiceSignalTransport = onlineClient;
  private unsubscribeSignal: (() => void) | null = null;
  private onChange?: (snap: VoiceChatSnapshot) => void;

  constructor(onChange?: (snap: VoiceChatSnapshot) => void) {
    this.onChange = onChange;
  }

  public getSnapshot(): VoiceChatSnapshot {
    const peerList: VoicePeerState[] = [];
    for (const p of this.peers.values()) {
      peerList.push({
        uid: p.uid,
        name: p.name,
        muted: p.muted,
        speaking: p.speaking,
        connected: p.connected,
      });
    }
    return {
      enabled: this.enabled,
      micMuted: this.micMuted,
      speakerMuted: this.speakerMuted,
      isSpeaking: this.isSpeaking,
      error: this.error,
      peers: peerList,
    };
  }

  private emit() {
    this.onChange?.(this.getSnapshot());
  }

  public startSession(myUid: string, transport: VoiceSignalTransport = onlineClient) {
    if (this.enabled && this.myUid === myUid && this.transport === transport) return;
    this.stopSession();
    this.myUid = myUid;
    this.transport = transport;
    this.enabled = true;
    this.micMuted = true; // start muted until user explicitly opens mic (privacy & browser policy)
    this.speakerMuted = false;
    this.isSpeaking = false;
    this.error = null;

    this.unsubscribeSignal = this.transport.subscribeVoice({
      onPeersList: (list) => this.syncPeers(list),
      onOffer: (data) => void this.handleOffer(data),
      onAnswer: (data) => void this.handleAnswer(data),
      onIce: (data) => void this.handleIce(data),
      onVoiceState: (data) => this.handleVoiceState(data),
      onPeerLeave: (uid) => this.removePeer(uid),
    });

    this.transport.requestVoicePeers();
    // Periodically refresh ally list in case teammates reconnect or join mid-match
    this.peerPollTimer = window.setInterval(() => {
      if (this.enabled && this.transport.isConnected()) {
        this.transport.requestVoicePeers();
      }
    }, 6000);

    this.emit();
  }

  public stopSession() {
    if (this.vadTimer !== null) {
      window.clearInterval(this.vadTimer);
      this.vadTimer = null;
    }
    if (this.peerPollTimer !== null) {
      window.clearInterval(this.peerPollTimer);
      this.peerPollTimer = null;
    }
    if (this.unsubscribeSignal) {
      this.unsubscribeSignal();
      this.unsubscribeSignal = null;
    }
    for (const uid of Array.from(this.peers.keys())) {
      this.removePeer(uid);
    }
    if (this.localStream) {
      this.localStream.getTracks().forEach((tr) => tr.stop());
      this.localStream = null;
    }
    if (this.audioCtx) {
      this.audioCtx.close().catch(() => {});
      this.audioCtx = null;
      this.analyser = null;
    }
    this.enabled = false;
    this.isSpeaking = false;
    this.error = null;
    this.emit();
  }

  public async toggleMic(): Promise<void> {
    if (!this.enabled) return;
    if (!this.micMuted) {
      // Mute mic cleanly
      this.micMuted = true;
      this.isSpeaking = false;
      this.applyLocalTrackEnabled(false);
      this.pushVoiceState(true, false);
      this.emit();
      return;
    }

    // Request mic permission only when user opens microphone
    if (!this.localStream) {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        this.error = 'Microfone não suportado neste navegador.';
        this.emit();
        return;
      }
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: {
            echoCancellation: true,
            noiseSuppression: true,
            autoGainControl: true,
          },
          video: false,
        });
        this.localStream = stream;
        this.error = null;
        this.setupVad(stream);
        // Attach local audio track to all existing peer connections and renegotiate
        for (const entry of this.peers.values()) {
          this.attachLocalTracks(entry.pc);
          void this.renegotiateOffer(entry);
        }
      } catch {
        this.error = 'Permissão de microfone negada.';
        this.micMuted = true;
        this.emit();
        return;
      }
    }

    this.micMuted = false;
    this.applyLocalTrackEnabled(true);
    this.pushVoiceState(false, this.isSpeaking);
    this.transport.requestVoicePeers();
    this.emit();
  }

  public toggleSpeaker(): void {
    this.speakerMuted = !this.speakerMuted;
    for (const p of this.peers.values()) {
      p.audioEl.muted = this.speakerMuted;
    }
    this.emit();
  }

  private applyLocalTrackEnabled(active: boolean) {
    if (!this.localStream) return;
    for (const track of this.localStream.getAudioTracks()) {
      track.enabled = active;
    }
  }

  private setupVad(stream: MediaStream) {
    try {
      const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!Ctx) return;
      this.audioCtx = new Ctx();
      const src = this.audioCtx.createMediaStreamSource(stream);
      this.analyser = this.audioCtx.createAnalyser();
      this.analyser.fftSize = 256;
      src.connect(this.analyser);
      const buf = new Uint8Array(this.analyser.frequencyBinCount);

      if (this.vadTimer !== null) window.clearInterval(this.vadTimer);
      this.vadTimer = window.setInterval(() => {
        if (!this.analyser || this.micMuted) {
          if (this.isSpeaking) {
            this.isSpeaking = false;
            this.pushVoiceState(this.micMuted, false);
            this.emit();
          }
          return;
        }
        this.analyser.getByteFrequencyData(buf);
        let sum = 0;
        for (let i = 0; i < buf.length; i++) sum += buf[i];
        const avg = sum / buf.length;
        const speakingNow = avg > 16;
        if (speakingNow !== this.isSpeaking) {
          this.isSpeaking = speakingNow;
          this.pushVoiceState(false, speakingNow);
          this.emit();
        }
      }, 110);
    } catch {
      // Ignore VAD setup failure on constrained contexts
    }
  }

  private pushVoiceState(muted: boolean, speaking: boolean) {
    if (this.lastSentMuted === muted && this.lastSentSpeaking === speaking) return;
    this.lastSentMuted = muted;
    this.lastSentSpeaking = speaking;
    this.transport.sendVoiceState(muted, speaking);
  }

  private attachLocalTracks(pc: RTCPeerConnection) {
    if (!this.localStream) return;
    const senders = pc.getSenders();
    for (const track of this.localStream.getAudioTracks()) {
      track.enabled = !this.micMuted;
      if (!senders.some((s) => s.track && s.track.id === track.id)) {
        pc.addTrack(track, this.localStream);
      }
    }
  }

  private ensurePeer(uid: string, name: string): PeerEntry {
    const existing = this.peers.get(uid);
    if (existing) {
      if (name && existing.name !== name) existing.name = name;
      return existing;
    }

    const pc = new RTCPeerConnection(RTC_CONFIG);
    const audioEl = document.createElement('audio');
    audioEl.autoplay = true;
    audioEl.setAttribute('playsinline', 'true');
    audioEl.muted = this.speakerMuted;
    audioEl.style.display = 'none';
    document.body.appendChild(audioEl);

    const entry: PeerEntry = {
      uid,
      name: name || 'Aliado',
      pc,
      audioEl,
      pendingIce: [],
      muted: true,
      speaking: false,
      connected: false,
    };

    pc.onicecandidate = (ev) => {
      if (ev.candidate) {
        this.transport.sendRtcIce(uid, ev.candidate.toJSON());
      }
    };

    pc.ontrack = (ev) => {
      if (ev.streams && ev.streams[0]) {
        audioEl.srcObject = ev.streams[0];
        void audioEl.play().catch(() => {});
      }
    };

    pc.onconnectionstatechange = () => {
      const state = pc.connectionState;
      const connected = state === 'connected';
      if (entry.connected !== connected) {
        entry.connected = connected;
        this.emit();
      }
      if (state === 'failed' || state === 'closed') {
        entry.connected = false;
        this.emit();
      }
    };

    this.attachLocalTracks(pc);
    this.peers.set(uid, entry);
    return entry;
  }

  private async renegotiateOffer(entry: PeerEntry) {
    try {
      if (entry.pc.signalingState !== 'stable') return;
      const offer = await entry.pc.createOffer({ offerToReceiveAudio: true });
      await entry.pc.setLocalDescription(offer);
      this.transport.sendRtcOffer(entry.uid, offer);
    } catch {
      // Ignore transient signaling errors
    }
  }

  private syncPeers(list: Array<{ uid: string; name: string }>) {
    if (!this.enabled) return;
    const activeSet = new Set(list.map((p) => p.uid));
    for (const existingUid of Array.from(this.peers.keys())) {
      if (!activeSet.has(existingUid)) {
        this.removePeer(existingUid);
      }
    }
    for (const peer of list) {
      if (!peer.uid || peer.uid === this.myUid) continue;
      const already = this.peers.has(peer.uid);
      const entry = this.ensurePeer(peer.uid, peer.name);
      // Polite-peer deterministic initiator avoids SDP glare when both players join simultaneously
      if (!already && this.myUid.localeCompare(peer.uid) < 0) {
        void this.renegotiateOffer(entry);
      }
    }
    this.emit();
  }

  private async handleOffer(data: { fromUid: string; fromName: string; sdp: RTCSessionDescriptionInit }) {
    if (!this.enabled) return;
    const entry = this.ensurePeer(data.fromUid, data.fromName);
    try {
      if (entry.pc.signalingState !== 'stable') {
        await entry.pc.setLocalDescription({ type: 'rollback' } as RTCSessionDescriptionInit).catch(() => {});
      }
      await entry.pc.setRemoteDescription(new RTCSessionDescription(data.sdp));
      this.attachLocalTracks(entry.pc);
      const answer = await entry.pc.createAnswer();
      await entry.pc.setLocalDescription(answer);
      this.transport.sendRtcAnswer(data.fromUid, answer);
      for (const cand of entry.pendingIce.splice(0)) {
        await entry.pc.addIceCandidate(new RTCIceCandidate(cand)).catch(() => {});
      }
      this.emit();
    } catch {
      // Ignore malformed SDP offers
    }
  }

  private async handleAnswer(data: { fromUid: string; sdp: RTCSessionDescriptionInit }) {
    const entry = this.peers.get(data.fromUid);
    if (!entry) return;
    try {
      await entry.pc.setRemoteDescription(new RTCSessionDescription(data.sdp));
      for (const cand of entry.pendingIce.splice(0)) {
        await entry.pc.addIceCandidate(new RTCIceCandidate(cand)).catch(() => {});
      }
      this.emit();
    } catch {
      // Ignore stale answers
    }
  }

  private async handleIce(data: { fromUid: string; candidate: RTCIceCandidateInit }) {
    const entry = this.peers.get(data.fromUid);
    if (!entry) return;
    try {
      if (entry.pc.remoteDescription) {
        await entry.pc.addIceCandidate(new RTCIceCandidate(data.candidate));
      } else if (entry.pendingIce.length < 32) {
        entry.pendingIce.push(data.candidate);
      }
    } catch {
      // Ignore invalid ICE candidate
    }
  }

  private handleVoiceState(data: { uid: string; muted: boolean; speaking: boolean }) {
    const entry = this.peers.get(data.uid);
    if (!entry) return;
    entry.muted = data.muted;
    entry.speaking = !data.muted && data.speaking;
    this.emit();
  }

  private removePeer(uid: string) {
    const entry = this.peers.get(uid);
    if (!entry) return;
    this.peers.delete(uid);
    try {
      entry.pc.close();
    } catch {}
    entry.audioEl.srcObject = null;
    entry.audioEl.remove();
    this.emit();
  }
}
