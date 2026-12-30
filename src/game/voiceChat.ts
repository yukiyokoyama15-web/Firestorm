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
  bundlePolicy: 'max-bundle',
  iceCandidatePoolSize: 4,
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
    { urls: 'stun:stun2.l.google.com:19302' },
    { urls: 'stun:stun.cloudflare.com:3478' },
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
  lastOfferAt: number;
  lastPlayRetryAt: number;
  lastTrackId: string;
  makingOffer: boolean;
}

/**
 * Real-time WebRTC mesh voice chat within the active room/team.
 * Signaling is relayed over the active multiplayer transport (WS or Firebase P2P).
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
  private gestureUnlockBound = false;

  constructor(onChange?: (snap: VoiceChatSnapshot) => void) {
    this.onChange = onChange;
  }

  private readonly handleUserGestureUnlock = () => {
    if (!this.enabled) return;
    if (this.audioCtx && this.audioCtx.state === 'suspended') {
      void this.audioCtx.resume().catch(() => {});
    }
    this.unlockAllRemoteAudio();
  };

  private bindGestureUnlock() {
    if (this.gestureUnlockBound || typeof window === 'undefined') return;
    this.gestureUnlockBound = true;
    window.addEventListener('pointerdown', this.handleUserGestureUnlock, { passive: true, capture: true });
    window.addEventListener('touchstart', this.handleUserGestureUnlock, { passive: true, capture: true });
    window.addEventListener('keydown', this.handleUserGestureUnlock, { passive: true, capture: true });
    window.addEventListener('click', this.handleUserGestureUnlock, { passive: true, capture: true });
  }

  private unbindGestureUnlock() {
    if (!this.gestureUnlockBound || typeof window === 'undefined') return;
    this.gestureUnlockBound = false;
    window.removeEventListener('pointerdown', this.handleUserGestureUnlock, { capture: true });
    window.removeEventListener('touchstart', this.handleUserGestureUnlock, { capture: true });
    window.removeEventListener('keydown', this.handleUserGestureUnlock, { capture: true });
    window.removeEventListener('click', this.handleUserGestureUnlock, { capture: true });
  }

  private unlockAllRemoteAudio() {
    for (const p of this.peers.values()) {
      p.audioEl.muted = this.speakerMuted;
      p.audioEl.volume = 1.0;
      if (!this.speakerMuted && p.audioEl.srcObject && (p.audioEl.paused || p.audioEl.readyState < 2)) {
        void p.audioEl.play().catch(() => {});
      }
    }
  }

  private tryPlayAudio(entry: PeerEntry) {
    entry.audioEl.muted = this.speakerMuted;
    entry.audioEl.volume = 1.0;
    if (this.speakerMuted) return;
    void entry.audioEl.play().catch(() => {
      // Will retry automatically on next user gesture (pointerdown/touchstart/click)
    });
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
    this.lastSentMuted = true;
    this.lastSentSpeaking = false;
    this.error = null;

    this.bindGestureUnlock();

    this.unsubscribeSignal = this.transport.subscribeVoice({
      onPeersList: (list) => this.syncPeers(list),
      onOffer: (data) => void this.handleOffer(data),
      onAnswer: (data) => void this.handleAnswer(data),
      onIce: (data) => void this.handleIce(data),
      onVoiceState: (data) => this.handleVoiceState(data),
      onPeerLeave: (uid) => this.removePeer(uid),
    });

    this.transport.requestVoicePeers();
    // Periodically refresh peers, recover stalled offers, and keep remote audio unlocked
    this.peerPollTimer = window.setInterval(() => {
      if (!this.enabled || !this.transport.isConnected()) return;
      this.transport.requestVoicePeers();
      const now = Date.now();
      for (const entry of Array.from(this.peers.values())) {
        const failed =
          entry.pc.connectionState === 'failed' ||
          entry.pc.connectionState === 'closed' ||
          entry.pc.iceConnectionState === 'failed';
        if (failed && now - entry.lastOfferAt > 5000) {
          const peerUid = entry.uid;
          const peerName = entry.name;
          this.removePeer(peerUid);
          const fresh = this.ensurePeer(peerUid, peerName);
          if (this.myUid.localeCompare(peerUid) < 0) {
            void this.renegotiateOffer(fresh);
          }
          continue;
        }
        if (
          !entry.connected &&
          !entry.makingOffer &&
          this.myUid.localeCompare(entry.uid) < 0 &&
          now - entry.lastOfferAt > 4000
        ) {
          void this.renegotiateOffer(entry, true);
        }
      }
      this.unlockAllRemoteAudio();
    }, 2500);

    this.emit();
  }

  public stopSession() {
    this.unbindGestureUnlock();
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
    this.unlockAllRemoteAudio();
    if (!this.micMuted) {
      // Mute mic cleanly
      this.micMuted = true;
      this.isSpeaking = false;
      this.applyLocalTrackEnabled(false);
      this.pushVoiceState(true, false, true);
      this.emit();
      return;
    }

    // Request mic permission only when user opens microphone
    let freshCapture = false;
    if (!this.localStream || this.localStream.getAudioTracks().every((t) => t.readyState === 'ended')) {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        this.error = 'Microfone não suportado neste navegador/WebView.';
        this.emit();
        return;
      }
      try {
        let stream: MediaStream;
        try {
          stream = await navigator.mediaDevices.getUserMedia({
            audio: {
              echoCancellation: true,
              noiseSuppression: true,
              autoGainControl: true,
            },
            video: false,
          });
        } catch {
          // Fallback for Android WebView / OEM devices that reject strict audio constraints
          stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
        }
        this.localStream = stream;
        this.error = null;
        freshCapture = true;
        this.setupVad(stream);
      } catch (err) {
        const errName = (err as { name?: string })?.name || '';
        if (errName === 'NotFoundError' || errName === 'DevicesNotFoundError') {
          this.error = 'Nenhum microfone encontrado neste aparelho.';
        } else if (errName === 'NotReadableError' || errName === 'TrackStartError') {
          this.error = 'Microfone ocupado por outro app/chamada no aparelho.';
        } else {
          this.error = 'Permissão de microfone negada nas configurações do aparelho/navegador.';
        }
        this.micMuted = true;
        this.emit();
        return;
      }
    }

    this.micMuted = false;
    this.applyLocalTrackEnabled(true);
    this.pushVoiceState(false, this.isSpeaking, true);
    this.transport.requestVoicePeers();

    // Ensure every peer actually has our track AND sendrecv negotiated in SDP
    for (const entry of this.peers.values()) {
      const attached = await this.attachOrReplaceLocalTrack(entry.pc);
      if (freshCapture || attached.addedNew || attached.needsRenegotiation || !entry.connected) {
        void this.renegotiateOffer(entry);
      }
    }

    // Android WebView can interrupt <audio> playback briefly when switching to voice communication mode
    this.unlockAllRemoteAudio();
    window.setTimeout(() => {
      if (this.enabled) this.unlockAllRemoteAudio();
    }, 260);
    this.emit();
  }

  public toggleSpeaker(): void {
    this.speakerMuted = !this.speakerMuted;
    for (const p of this.peers.values()) {
      p.audioEl.muted = this.speakerMuted;
      p.audioEl.volume = 1.0;
      if (!this.speakerMuted && p.audioEl.srcObject) {
        void p.audioEl.play().catch(() => {});
      }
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
      if (this.audioCtx) {
        this.audioCtx.close().catch(() => {});
        this.audioCtx = null;
        this.analyser = null;
      }
      this.audioCtx = new Ctx();
      if (this.audioCtx.state === 'suspended') {
        void this.audioCtx.resume().catch(() => {});
      }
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
        const speakingNow = avg > 14;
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

  private pushVoiceState(muted: boolean, speaking: boolean, force = false) {
    if (!force && this.lastSentMuted === muted && this.lastSentSpeaking === speaking) return;
    this.lastSentMuted = muted;
    this.lastSentSpeaking = speaking;
    this.transport.sendVoiceState(muted, speaking);
  }

  private async attachOrReplaceLocalTrack(
    pc: RTCPeerConnection
  ): Promise<{ addedNew: boolean; needsRenegotiation: boolean }> {
    if (!this.localStream) return { addedNew: false, needsRenegotiation: false };
    const track = this.localStream.getAudioTracks()[0];
    if (!track) return { addedNew: false, needsRenegotiation: false };
    track.enabled = !this.micMuted;

    const transceivers = pc.getTransceivers();
    for (const tc of transceivers) {
      if (tc.receiver?.track?.kind === 'audio' || tc.sender?.track?.kind === 'audio' || tc.mid !== null) {
        if (tc.sender) {
          if (tc.direction === 'recvonly' || tc.direction === 'inactive') {
            try {
              tc.direction = 'sendrecv';
            } catch {}
          }
          const dirOk = tc.currentDirection === 'sendrecv' || tc.currentDirection === 'sendonly';
          if (tc.sender.track?.id === track.id) {
            return { addedNew: false, needsRenegotiation: !dirOk };
          }
          const hadTrack = Boolean(tc.sender.track);
          try {
            await tc.sender.replaceTrack(track);
            return { addedNew: false, needsRenegotiation: !hadTrack || !dirOk };
          } catch {
            // Fall back to addTrack
          }
        }
      }
    }

    const senders = pc.getSenders();
    if (!senders.some((s) => s.track && s.track.id === track.id)) {
      pc.addTrack(track, this.localStream);
      return { addedNew: true, needsRenegotiation: true };
    }
    return { addedNew: false, needsRenegotiation: false };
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
    audioEl.setAttribute('webkit-playsinline', 'true');
    audioEl.volume = 1.0;
    audioEl.muted = this.speakerMuted;
    audioEl.style.position = 'fixed';
    audioEl.style.left = '-9999px';
    audioEl.style.width = '1px';
    audioEl.style.height = '1px';
    audioEl.style.opacity = '0';
    audioEl.style.pointerEvents = 'none';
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
      lastOfferAt: 0,
      lastPlayRetryAt: 0,
      lastTrackId: '',
      makingOffer: false,
    };

    audioEl.addEventListener('pause', () => {
      if (!this.enabled || this.speakerMuted || !audioEl.srcObject) return;
      const now = Date.now();
      if (now - entry.lastPlayRetryAt < 400) return;
      entry.lastPlayRetryAt = now;
      this.tryPlayAudio(entry);
    });

    pc.onicecandidate = (ev) => {
      if (ev.candidate) {
        this.transport.sendRtcIce(uid, ev.candidate.toJSON());
      }
    };

    pc.oniceconnectionstatechange = () => {
      if (pc.iceConnectionState === 'failed' && typeof pc.restartIce === 'function') {
        try {
          pc.restartIce();
        } catch {
          // Handled by peer poll renegotiation
        }
      }
    };

    pc.ontrack = (ev) => {
      const incomingTrack = ev.track;
      const stream =
        ev.streams && ev.streams[0] && ev.streams[0].getAudioTracks().some((t) => t.id === incomingTrack.id)
          ? ev.streams[0]
          : new MediaStream([incomingTrack]);
      if (entry.lastTrackId !== incomingTrack.id || audioEl.srcObject !== stream) {
        entry.lastTrackId = incomingTrack.id;
        audioEl.srcObject = stream;
      }
      incomingTrack.addEventListener('unmute', () => {
        this.tryPlayAudio(entry);
      });
      this.tryPlayAudio(entry);
    };

    pc.onconnectionstatechange = () => {
      const state = pc.connectionState;
      const connected = state === 'connected';
      if (entry.connected !== connected) {
        entry.connected = connected;
        if (connected) {
          this.tryPlayAudio(entry);
          this.pushVoiceState(this.micMuted, this.isSpeaking, true);
        }
        this.emit();
      }
      if (state === 'failed' || state === 'closed') {
        entry.connected = false;
        this.emit();
      }
    };

    if (this.localStream) {
      void this.attachOrReplaceLocalTrack(pc);
    } else if (this.myUid.localeCompare(uid) < 0) {
      // Pre-allocate bidirectional audio m-line so later unmuting doesn't stall on recvonly negotiation
      try {
        pc.addTransceiver('audio', { direction: 'sendrecv' });
      } catch {
        // Fallback if addTransceiver is unavailable
      }
    }

    this.peers.set(uid, entry);
    return entry;
  }

  private async renegotiateOffer(entry: PeerEntry, rollbackIfPending = false) {
    try {
      if (entry.makingOffer) return;
      if (entry.pc.signalingState === 'have-local-offer' && rollbackIfPending) {
        await entry.pc.setLocalDescription({ type: 'rollback' } as RTCSessionDescriptionInit).catch(() => {});
      }
      if (entry.pc.signalingState !== 'stable') return;
      entry.makingOffer = true;
      entry.lastOfferAt = Date.now();
      if (this.localStream) {
        await this.attachOrReplaceLocalTrack(entry.pc);
      }
      const offer = await entry.pc.createOffer({ offerToReceiveAudio: true });
      await entry.pc.setLocalDescription(offer);
      this.transport.sendRtcOffer(entry.uid, entry.pc.localDescription || offer);
    } catch {
      // Ignore transient signaling errors
    } finally {
      entry.makingOffer = false;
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
    let addedNewPeer = false;
    const now = Date.now();
    for (const peer of list) {
      if (!peer.uid || peer.uid === this.myUid) continue;
      const already = this.peers.has(peer.uid);
      const entry = this.ensurePeer(peer.uid, peer.name);
      if (!already) {
        addedNewPeer = true;
        // Polite-peer deterministic initiator avoids SDP glare when both players join simultaneously
        if (this.myUid.localeCompare(peer.uid) < 0) {
          void this.renegotiateOffer(entry);
        }
      } else if (
        !entry.connected &&
        !entry.makingOffer &&
        this.myUid.localeCompare(peer.uid) < 0 &&
        now - entry.lastOfferAt > 1500
      ) {
        // Retry immediately when transport becomes ready (e.g., DataChannel opens)
        void this.renegotiateOffer(entry, true);
      }
    }
    if (addedNewPeer) {
      this.pushVoiceState(this.micMuted, this.isSpeaking, true);
    }
    this.emit();
  }

  private async handleOffer(data: { fromUid: string; fromName: string; sdp: RTCSessionDescriptionInit }) {
    if (!this.enabled) return;
    const entry = this.ensurePeer(data.fromUid, data.fromName);
    try {
      const offerCollision = entry.makingOffer || entry.pc.signalingState !== 'stable';
      const polite = this.myUid.localeCompare(data.fromUid) > 0;
      const staleLocalOffer =
        !entry.makingOffer &&
        entry.pc.signalingState === 'have-local-offer' &&
        !entry.connected &&
        Date.now() - entry.lastOfferAt > 3500;
      if (offerCollision && !polite && !staleLocalOffer) {
        return;
      }
      if (offerCollision && (polite || staleLocalOffer)) {
        await entry.pc.setLocalDescription({ type: 'rollback' } as RTCSessionDescriptionInit).catch(() => {});
      }
      await entry.pc.setRemoteDescription(new RTCSessionDescription(data.sdp));
      await this.attachOrReplaceLocalTrack(entry.pc);
      for (const tc of entry.pc.getTransceivers()) {
        if (tc.receiver?.track?.kind === 'audio' && (tc.direction === 'recvonly' || tc.direction === 'inactive')) {
          try {
            tc.direction = 'sendrecv';
          } catch {}
        }
      }
      const answer = await entry.pc.createAnswer();
      await entry.pc.setLocalDescription(answer);
      this.transport.sendRtcAnswer(data.fromUid, entry.pc.localDescription || answer);
      for (const cand of entry.pendingIce.splice(0)) {
        await entry.pc.addIceCandidate(new RTCIceCandidate(cand)).catch(() => {});
      }
      this.tryPlayAudio(entry);
      this.emit();
    } catch {
      // Ignore malformed SDP offers
    }
  }

  private async handleAnswer(data: { fromUid: string; sdp: RTCSessionDescriptionInit }) {
    const entry = this.peers.get(data.fromUid);
    if (!entry) return;
    try {
      if (entry.pc.signalingState !== 'have-local-offer') return;
      await entry.pc.setRemoteDescription(new RTCSessionDescription(data.sdp));
      for (const cand of entry.pendingIce.splice(0)) {
        await entry.pc.addIceCandidate(new RTCIceCandidate(cand)).catch(() => {});
      }
      this.tryPlayAudio(entry);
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
