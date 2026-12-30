import {
  sendFirebaseRtcSignal,
  subscribeFirebaseRtcSignals,
  FirebaseRtcSignalMessage,
} from './firebaseBackend';
import { OnlineMatchBridge, OnlineMatchHandlers, VoiceSignalHandlers } from './network';
import {
  CarModelId,
  CarSkinId,
  CharacterId,
  EmoteId,
  GlooSkinId,
  MatchMode,
  MatchPhase,
  MatchStartPayload,
  RemotePlayerState,
  SyncedBotState,
  SyncedBuildPiece,
  SyncedSandboxBarrelItem,
  SyncedSandboxBuilding,
  SyncedSandboxRamp,
  SyncedSandboxVehicle,
  SyncedVehicleState,
  TeamSize,
  WeaponId,
  WeaponSkinId,
} from './types';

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

interface P2PPeer {
  uid: string;
  name: string;
  pc: RTCPeerConnection;
  eventsDc: RTCDataChannel | null;
  syncDc: RTCDataChannel | null;
  pendingIce: RTCIceCandidateInit[];
  makingOffer: boolean;
  connected: boolean;
  createdAt: number;
  lastOfferAt: number;
}

interface HostBotRecord extends SyncedBotState {
  name: string;
  maxHp: number;
  killedAt?: number;
}

export class FirebaseP2PMatchManager {
  private roomId = '';
  private myUid = '';
  private myName = 'Jogador';
  private hostUid: string | null = null;
  private botHostUid: string | null = null;
  private matchMode: MatchMode = 'classic';
  private teamSize: TeamSize = 'solo';

  private peers = new Map<string, P2PPeer>();
  private roomPlayers = new Map<string, { uid: string; name: string }>();
  private unsubSignals: (() => void) | null = null;
  private watchdogTimer: number | null = null;

  private matchHandlers = new Set<OnlineMatchHandlers>();
  private voiceHandlers = new Set<VoiceSignalHandlers>();
  private lobbyEmoteHandlers = new Set<(data: { uid: string; emoteId: string }) => void>();
  private connectionListeners = new Set<(connectedCount: number, totalPeers: number) => void>();

  // Host/mesh synced world state registries for the current match (replayed when DataChannels open)
  private hostBots = new Map<string, HostBotRecord>();
  private hostVehicles = new Map<string, SyncedVehicleState>();
  private hostPlayerPositions = new Map<string, { x: number; y: number; z: number; alive: boolean; hp: number }>();
  private syncedSandboxVehicles = new Map<string, SyncedSandboxVehicle>();
  private syncedBuilds = new Map<string, SyncedBuildPiece>();
  private syncedSandboxBuildings = new Map<string, SyncedSandboxBuilding>();
  private syncedSandboxRamps = new Map<string, SyncedSandboxRamp>();
  private syncedSandboxBarrelBatches: SyncedSandboxBarrelItem[][] = [];

  // Victim tracking for accurate PvP elimination attribution (accounts for armor + downed state)
  private myLastHp = 200;
  private myLastPvpAttacker: {
    uid: string;
    name: string;
    weaponName: string;
    isHeadshot: boolean;
    at: number;
  } | null = null;
  private eliminationSentForLife = false;
  private matchPlayersOrder: string[] = [];

  public onPeerConnectionChange(cb: (connectedCount: number, totalPeers: number) => void): () => void {
    this.connectionListeners.add(cb);
    cb(this.getConnectedPeerCount(), Math.max(0, this.roomPlayers.size - 1));
    return () => this.connectionListeners.delete(cb);
  }

  public onLobbyEmote(cb: (data: { uid: string; emoteId: string }) => void): () => void {
    this.lobbyEmoteHandlers.add(cb);
    return () => this.lobbyEmoteHandlers.delete(cb);
  }

  public getConnectedPeerCount(): number {
    let count = 0;
    for (const p of this.peers.values()) {
      if (p.eventsDc?.readyState === 'open' || p.connected) count++;
    }
    return count;
  }

  private notifyConnectionListeners() {
    const connected = this.getConnectedPeerCount();
    const total = Array.from(this.roomPlayers.keys()).filter((u) => u !== this.myUid).length;
    for (const cb of this.connectionListeners) {
      cb(connected, total);
    }
  }

  public isConnected(): boolean {
    return Boolean(this.roomId && this.myUid);
  }

  public setRoomContext(params: {
    roomId: string;
    myUid: string;
    myName: string;
    hostUid: string | null;
    players: Array<{ uid: string; name: string }>;
  }) {
    const { roomId, myUid, myName, hostUid, players } = params;
    if (!roomId || !myUid) {
      this.disconnect();
      return;
    }

    const contextChanged = this.roomId !== roomId || this.myUid !== myUid;
    if (contextChanged) {
      this.disconnect();
      this.roomId = roomId;
      this.myUid = myUid;
      this.myName = myName || 'Jogador';
      this.hostUid = hostUid;
      this.unsubSignals = subscribeFirebaseRtcSignals(roomId, myUid, (sig) => {
        void this.handleIncomingSignal(sig);
      });
      this.watchdogTimer = window.setInterval(() => this.checkPeersWatchdog(), 4500);
    } else {
      this.myName = myName || this.myName;
      this.hostUid = hostUid;
    }

    this.roomPlayers.clear();
    for (const p of players) {
      if (p.uid) this.roomPlayers.set(p.uid, { uid: p.uid, name: p.name || 'Jogador' });
    }
    if (!this.roomPlayers.has(myUid)) {
      this.roomPlayers.set(myUid, { uid: myUid, name: this.myName });
    }

    // Remove peers who left the room
    for (const uid of Array.from(this.peers.keys())) {
      if (!this.roomPlayers.has(uid) || uid === myUid) {
        this.removePeer(uid);
      }
    }

    // Ensure connections to active room peers
    for (const p of this.roomPlayers.values()) {
      if (p.uid === myUid) continue;
      const existing = this.peers.get(p.uid);
      if (existing) {
        existing.name = p.name;
      } else {
        this.ensurePeer(p.uid, p.name);
        if (this.shouldInitiate(p.uid)) {
          void this.initiateOffer(p.uid);
        }
      }
    }

    // Host migration during active match if previous botHostUid left
    if (this.botHostUid && !this.roomPlayers.has(this.botHostUid)) {
      const nextHost = this.pickBotHostUid(Array.from(this.roomPlayers.keys()));
      if (nextHost && nextHost !== this.botHostUid) {
        this.botHostUid = nextHost;
        for (const h of this.matchHandlers) {
          h.onBotHostChanged(nextHost);
        }
      }
    }

    this.notifyConnectionListeners();
    this.emitVoicePeersList();
  }

  public disconnect() {
    if (this.watchdogTimer !== null) {
      window.clearInterval(this.watchdogTimer);
      this.watchdogTimer = null;
    }
    if (this.unsubSignals) {
      this.unsubSignals();
      this.unsubSignals = null;
    }
    for (const uid of Array.from(this.peers.keys())) {
      this.removePeer(uid);
    }
    this.roomPlayers.clear();
    this.hostBots.clear();
    this.hostVehicles.clear();
    this.hostPlayerPositions.clear();
    this.syncedSandboxVehicles.clear();
    this.syncedBuilds.clear();
    this.syncedSandboxBuildings.clear();
    this.syncedSandboxRamps.clear();
    this.syncedSandboxBarrelBatches = [];
    this.roomId = '';
    this.myUid = '';
    this.hostUid = null;
    this.botHostUid = null;
    this.notifyConnectionListeners();
  }

  private shouldInitiate(peerUid: string): boolean {
    return this.myUid.localeCompare(peerUid) < 0;
  }

  private pickBotHostUid(uids: string[]): string | null {
    if (this.hostUid && uids.includes(this.hostUid)) return this.hostUid;
    const sorted = [...uids].sort();
    return sorted[0] || this.myUid || null;
  }

  private ensurePeer(uid: string, name: string): P2PPeer {
    const existing = this.peers.get(uid);
    if (existing) {
      if (name) existing.name = name;
      return existing;
    }

    const pc = new RTCPeerConnection(RTC_CONFIG);
    const peer: P2PPeer = {
      uid,
      name: name || 'Jogador',
      pc,
      eventsDc: null,
      syncDc: null,
      pendingIce: [],
      makingOffer: false,
      connected: false,
      createdAt: Date.now(),
      lastOfferAt: 0,
    };

    const bindDataChannel = (dc: RTCDataChannel) => {
      if (dc.label === 'sync') {
        peer.syncDc = dc;
      } else {
        peer.eventsDc = dc;
      }
      dc.onopen = () => {
        peer.connected = true;
        this.notifyConnectionListeners();
        this.emitVoicePeersList();
        if (dc.label === 'events') {
          this.replayWorldToPeer(peer.uid);
        }
      };
      dc.onclose = () => {
        if (peer.eventsDc?.readyState !== 'open' && peer.syncDc?.readyState !== 'open') {
          peer.connected = false;
          this.notifyConnectionListeners();
        }
      };
      dc.onmessage = (ev) => {
        if (typeof ev.data !== 'string') return;
        this.handleDataMessage(peer.uid, peer.name, ev.data);
      };
    };

    if (this.shouldInitiate(uid)) {
      const eventsDc = pc.createDataChannel('events', { ordered: true });
      const syncDc = pc.createDataChannel('sync', { ordered: false, maxRetransmits: 0 });
      bindDataChannel(eventsDc);
      bindDataChannel(syncDc);
    } else {
      pc.ondatachannel = (ev) => {
        bindDataChannel(ev.channel);
      };
    }

    pc.onicecandidate = (ev) => {
      if (ev.candidate && this.roomId) {
        void sendFirebaseRtcSignal(this.roomId, this.myName, uid, 'ice', ev.candidate.toJSON());
      }
    };

    pc.oniceconnectionstatechange = () => {
      if (pc.iceConnectionState === 'failed' && typeof pc.restartIce === 'function') {
        try {
          pc.restartIce();
        } catch {
          // watchdog will recreate the peer if restart fails
        }
      }
    };

    pc.onconnectionstatechange = () => {
      const state = pc.connectionState;
      const connected = state === 'connected' || peer.eventsDc?.readyState === 'open';
      if (peer.connected !== connected) {
        peer.connected = connected;
        this.notifyConnectionListeners();
      }
    };

    this.peers.set(uid, peer);
    return peer;
  }

  private removePeer(uid: string) {
    const peer = this.peers.get(uid);
    if (!peer) return;
    this.peers.delete(uid);
    try {
      peer.eventsDc?.close();
    } catch {}
    try {
      peer.syncDc?.close();
    } catch {}
    try {
      peer.pc.close();
    } catch {}
    for (const h of this.matchHandlers) {
      h.onRemoteLeave(uid);
    }
    for (const vh of this.voiceHandlers) {
      vh.onPeerLeave(uid);
    }
    this.notifyConnectionListeners();
  }

  private async initiateOffer(uid: string) {
    const peer = this.peers.get(uid);
    if (!peer || !this.roomId) return;
    if (peer.makingOffer || peer.pc.signalingState !== 'stable') return;
    try {
      peer.makingOffer = true;
      peer.lastOfferAt = Date.now();
      const offer = await peer.pc.createOffer();
      await peer.pc.setLocalDescription(offer);
      await sendFirebaseRtcSignal(this.roomId, this.myName, uid, 'offer', offer);
    } catch {
      // ignore transient negotiation errors
    } finally {
      peer.makingOffer = false;
    }
  }

  private async handleIncomingSignal(sig: FirebaseRtcSignalMessage) {
    if (!this.roomId || sig.fromUid === this.myUid) return;
    const peer = this.ensurePeer(sig.fromUid, sig.fromName);
    try {
      if (sig.kind === 'offer') {
        const sdp = sig.payload as RTCSessionDescriptionInit;
        if (!sdp || typeof sdp.sdp !== 'string') return;
        const polite = !this.shouldInitiate(sig.fromUid);
        const offerCollision = peer.makingOffer || peer.pc.signalingState !== 'stable';
        if (offerCollision && !polite) {
          return;
        }
        if (offerCollision && polite) {
          await peer.pc.setLocalDescription({ type: 'rollback' } as RTCSessionDescriptionInit).catch(() => {});
        }
        await peer.pc.setRemoteDescription(new RTCSessionDescription(sdp));
        const answer = await peer.pc.createAnswer();
        await peer.pc.setLocalDescription(answer);
        await sendFirebaseRtcSignal(this.roomId, this.myName, sig.fromUid, 'answer', answer);
        for (const cand of peer.pendingIce.splice(0)) {
          await peer.pc.addIceCandidate(new RTCIceCandidate(cand)).catch(() => {});
        }
      } else if (sig.kind === 'answer') {
        const sdp = sig.payload as RTCSessionDescriptionInit;
        if (!sdp || typeof sdp.sdp !== 'string') return;
        if (peer.pc.signalingState === 'have-local-offer') {
          await peer.pc.setRemoteDescription(new RTCSessionDescription(sdp));
          for (const cand of peer.pendingIce.splice(0)) {
            await peer.pc.addIceCandidate(new RTCIceCandidate(cand)).catch(() => {});
          }
        }
      } else if (sig.kind === 'ice') {
        const candidate = sig.payload as RTCIceCandidateInit;
        if (!candidate) return;
        if (peer.pc.remoteDescription) {
          await peer.pc.addIceCandidate(new RTCIceCandidate(candidate)).catch(() => {});
        } else if (peer.pendingIce.length < 40) {
          peer.pendingIce.push(candidate);
        }
      }
    } catch {
      // ignore malformed or stale WebRTC signaling payloads
    }
  }

  private checkPeersWatchdog() {
    if (!this.roomId || !this.myUid) return;
    const now = Date.now();
    for (const p of this.roomPlayers.values()) {
      if (p.uid === this.myUid) continue;
      const peer = this.peers.get(p.uid);
      if (!peer) {
        this.ensurePeer(p.uid, p.name);
        if (this.shouldInitiate(p.uid)) {
          void this.initiateOffer(p.uid);
        }
        continue;
      }
      const dcOpen = peer.eventsDc?.readyState === 'open';
      const failed = peer.pc.connectionState === 'failed' || peer.pc.connectionState === 'closed';
      if (failed) {
        this.removePeer(p.uid);
        this.ensurePeer(p.uid, p.name);
        if (this.shouldInitiate(p.uid)) {
          void this.initiateOffer(p.uid);
        }
      } else if (!dcOpen && this.shouldInitiate(p.uid) && now - peer.lastOfferAt > 7000) {
        void this.initiateOffer(p.uid);
      }
    }
  }

  private sendToPeer(targetUid: string, payload: Record<string, unknown>, preferUnordered = false) {
    const peer = this.peers.get(targetUid);
    if (!peer) return;
    const dc =
      preferUnordered && peer.syncDc?.readyState === 'open'
        ? peer.syncDc
        : peer.eventsDc?.readyState === 'open'
        ? peer.eventsDc
        : peer.syncDc?.readyState === 'open'
        ? peer.syncDc
        : null;
    if (!dc) return;
    try {
      dc.send(JSON.stringify(payload));
    } catch {
      // ignore transient channel send failure
    }
  }

  private broadcast(payload: Record<string, unknown>, preferUnordered = false, excludeUid?: string) {
    const encoded = JSON.stringify(payload);
    for (const peer of this.peers.values()) {
      if (excludeUid && peer.uid === excludeUid) continue;
      const dc =
        preferUnordered && peer.syncDc?.readyState === 'open'
          ? peer.syncDc
          : peer.eventsDc?.readyState === 'open'
          ? peer.eventsDc
          : peer.syncDc?.readyState === 'open'
          ? peer.syncDc
          : null;
      if (!dc) continue;
      try {
        dc.send(encoded);
      } catch {
        // ignore transient send errors
      }
    }
  }

  private isHost(): boolean {
    return !this.botHostUid || this.botHostUid === this.myUid;
  }

  private areAllies(uidA: string, uidB: string): boolean {
    if (uidA === uidB) return true;
    if (this.teamSize === 'solo' || this.matchMode === 'treinamento') return false;
    const groupSize = this.teamSize === 'duo' ? 2 : 4;
    const idxA = this.matchPlayersOrder.indexOf(uidA);
    const idxB = this.matchPlayersOrder.indexOf(uidB);
    if (idxA < 0 || idxB < 0) return false;
    return Math.floor(idxA / groupSize) === Math.floor(idxB / groupSize);
  }

  private canShareVoiceWith(otherUid: string): boolean {
    if (!otherUid || otherUid === this.myUid) return false;
    // Always allow voice in Sandbox/Training/Solo custom rooms; in team modes keep strict team chat
    if (this.matchMode === 'treinamento' || this.teamSize === 'solo') return true;
    return this.areAllies(this.myUid, otherUid);
  }

  private replayWorldToPeer(targetUid: string) {
    if (this.matchHandlers.size === 0) return;
    for (const v of this.syncedSandboxVehicles.values()) {
      this.sendToPeer(targetUid, { type: 'sandbox_vehicle_spawn', vehicle: v });
    }
    if (this.isHost()) {
      for (const veh of this.hostVehicles.values()) {
        this.sendToPeer(targetUid, { type: 'vehicle_sync', vehicle: veh });
      }
    }
    for (const piece of this.syncedBuilds.values()) {
      this.sendToPeer(targetUid, { type: 'build_place', piece });
    }
    for (const bldg of this.syncedSandboxBuildings.values()) {
      this.sendToPeer(targetUid, { type: 'sandbox_building_spawn', building: bldg });
    }
    for (const ramp of this.syncedSandboxRamps.values()) {
      this.sendToPeer(targetUid, { type: 'sandbox_ramp_spawn', ramp });
    }
    for (const items of this.syncedSandboxBarrelBatches) {
      this.sendToPeer(targetUid, { type: 'sandbox_barrels_spawn', items });
    }
  }

  private handleDataMessage(fromUid: string, fromName: string, raw: string) {
    let msg: Record<string, unknown>;
    try {
      msg = JSON.parse(raw) as Record<string, unknown>;
    } catch {
      return;
    }
    const type = typeof msg.type === 'string' ? msg.type : '';
    if (!type) return;

    if (type === 'lobby_emote') {
      const emoteId = typeof msg.emoteId === 'string' ? msg.emoteId : '';
      if (emoteId) {
        for (const h of this.lobbyEmoteHandlers) {
          h({ uid: fromUid, emoteId });
        }
      }
      return;
    }

    // Voice signaling relayed directly over open WebRTC DataChannel mesh
    if (type === 'voice_offer') {
      for (const vh of this.voiceHandlers) {
        vh.onOffer({
          fromUid,
          fromName: typeof msg.fromName === 'string' ? msg.fromName : fromName,
          sdp: msg.sdp as RTCSessionDescriptionInit,
        });
      }
      return;
    }
    if (type === 'voice_answer') {
      for (const vh of this.voiceHandlers) {
        vh.onAnswer({ fromUid, sdp: msg.sdp as RTCSessionDescriptionInit });
      }
      return;
    }
    if (type === 'voice_ice') {
      for (const vh of this.voiceHandlers) {
        vh.onIce({ fromUid, candidate: msg.candidate as RTCIceCandidateInit });
      }
      return;
    }
    if (type === 'voice_state') {
      for (const vh of this.voiceHandlers) {
        vh.onVoiceState({
          uid: fromUid,
          muted: Boolean(msg.muted),
          speaking: Boolean(msg.speaking),
        });
      }
      return;
    }

    if (type === 'remote_state') {
      const st = msg.state as RemotePlayerState;
      if (!st || typeof st !== 'object') return;
      st.uid = fromUid;
      st.name = fromName || st.name || 'Jogador';
      if (!this.roomPlayers.has(fromUid)) {
        this.roomPlayers.set(fromUid, { uid: fromUid, name: st.name });
        this.emitVoicePeersList();
      }
      this.hostPlayerPositions.set(fromUid, {
        x: Number(st.x) || 0,
        y: Number(st.y) || 0,
        z: Number(st.z) || 0,
        alive: Boolean(st.alive),
        hp: Number(st.hp) || 0,
      });
      for (const h of this.matchHandlers) h.onRemoteState(st);
      return;
    }

    if (type === 'remote_fire') {
      for (const h of this.matchHandlers) {
        h.onRemoteFire({
          uid: fromUid,
          weaponId: (msg.weaponId as WeaponId) || 'm4a1',
          sx: Number(msg.sx) || 0,
          sy: Number(msg.sy) || 0,
          sz: Number(msg.sz) || 0,
          ex: Number(msg.ex) || 0,
          ey: Number(msg.ey) || 0,
          ez: Number(msg.ez) || 0,
        });
      }
      return;
    }

    if (type === 'pvp_hit') {
      if (this.areAllies(fromUid, this.myUid)) return;
      const damage = Math.max(1, Math.min(260, Math.round(Number(msg.damage) || 0)));
      const isHeadshot = Boolean(msg.isHeadshot);
      const weaponName = typeof msg.weaponName === 'string' ? msg.weaponName.slice(0, 24) : 'Arma';
      this.myLastPvpAttacker = {
        uid: fromUid,
        name: fromName,
        weaponName,
        isHeadshot,
        at: Date.now(),
      };
      for (const h of this.matchHandlers) {
        h.onYouWereHit({ damage, attackerName: fromName, isHeadshot });
      }
      return;
    }

    if (type === 'pvp_eliminated') {
      const ev = {
        killerUid: String(msg.killerUid || ''),
        killerName: String(msg.killerName || 'Jogador'),
        victimUid: String(msg.victimUid || fromUid),
        victimName: String(msg.victimName || fromName),
        weaponName: String(msg.weaponName || 'Arma'),
        isHeadshot: Boolean(msg.isHeadshot),
      };
      this.vacatePlayerFromHostVehicles(ev.victimUid);
      for (const h of this.matchHandlers) h.onPvpEliminated(ev);
      return;
    }

    if (type === 'gloo_deploy') {
      for (const h of this.matchHandlers) {
        h.onRemoteGloo({
          id: String(msg.id || ''),
          x: Number(msg.x) || 0,
          y: Number(msg.y) || 0,
          z: Number(msg.z) || 0,
          yaw: Number(msg.yaw) || 0,
          skinId: msg.skinId as GlooSkinId | undefined,
        });
      }
      return;
    }

    if (type === 'gloo_destroy') {
      for (const h of this.matchHandlers) h.onRemoteGlooDestroy(String(msg.id || ''));
      return;
    }

    if (type === 'build_place') {
      const piece = msg.piece as SyncedBuildPiece | undefined;
      if (!piece || !piece.id || !piece.key) return;
      this.syncedBuilds.set(piece.key, piece);
      for (const h of this.matchHandlers) h.onRemoteBuildPlace?.(piece);
      return;
    }

    if (type === 'build_damage') {
      const id = String(msg.id || '');
      const key = typeof msg.key === 'string' ? msg.key : undefined;
      const damage = Number(msg.damage) || 0;
      for (const h of this.matchHandlers) {
        h.onRemoteBuildDamage?.({
          id,
          key,
          damage,
          x: typeof msg.x === 'number' ? msg.x : undefined,
          y: typeof msg.y === 'number' ? msg.y : undefined,
          z: typeof msg.z === 'number' ? msg.z : undefined,
        });
      }
      return;
    }

    if (type === 'build_explosion') {
      for (const h of this.matchHandlers) {
        h.onRemoteBuildExplosion?.({
          x: Number(msg.x) || 0,
          y: Number(msg.y) || 0,
          z: Number(msg.z) || 0,
          radius: Number(msg.radius) || 6,
          maxDmg: Number(msg.maxDmg) || 150,
          isC4: Boolean(msg.isC4),
        });
      }
      return;
    }

    if (type === 'sandbox_vehicle_spawn') {
      const vehicle = msg.vehicle as SyncedSandboxVehicle | undefined;
      if (!vehicle || !vehicle.id) return;
      this.syncedSandboxVehicles.set(vehicle.id, vehicle);
      if (!this.hostVehicles.has(vehicle.id)) {
        this.hostVehicles.set(vehicle.id, {
          id: vehicle.id,
          kind: vehicle.kind,
          carId: vehicle.carId,
          skinId: vehicle.skinId,
          x: vehicle.x,
          y: vehicle.y,
          z: vehicle.z,
          yaw: vehicle.yaw,
          speed: 0,
          wheeliePitch: 0,
          hp: vehicle.hp,
          maxHp: vehicle.maxHp,
          maxSeats: vehicle.kind === 'motorcycle' ? 2 : vehicle.kind === 'surfboard' ? 1 : 4,
          seats: [null, null, null, null],
        });
      }
      for (const h of this.matchHandlers) h.onRemoteSandboxVehicleSpawn?.(vehicle);
      return;
    }

    if (type === 'sandbox_building_spawn') {
      const building = msg.building as SyncedSandboxBuilding | undefined;
      if (!building || !building.id) return;
      this.syncedSandboxBuildings.set(building.id, building);
      for (const h of this.matchHandlers) h.onRemoteSandboxBuildingSpawn?.(building);
      return;
    }

    if (type === 'sandbox_ramp_spawn') {
      const ramp = msg.ramp as SyncedSandboxRamp | undefined;
      if (!ramp || !ramp.id) return;
      this.syncedSandboxRamps.set(ramp.id, ramp);
      for (const h of this.matchHandlers) h.onRemoteSandboxRampSpawn?.(ramp);
      return;
    }

    if (type === 'sandbox_barrels_spawn') {
      const items = Array.isArray(msg.items) ? (msg.items as SyncedSandboxBarrelItem[]) : [];
      if (items.length === 0) return;
      if (this.syncedSandboxBarrelBatches.length < 40) {
        this.syncedSandboxBarrelBatches.push(items);
      }
      for (const h of this.matchHandlers) h.onRemoteSandboxBarrelsSpawn?.(items);
      return;
    }

    if (type === 'loot_pickup') {
      for (const h of this.matchHandlers) h.onRemoteLootPickup(String(msg.lootId || ''));
      return;
    }

    if (type === 'bots_sync') {
      const list = Array.isArray(msg.bots) ? (msg.bots as SyncedBotState[]) : [];
      for (const h of this.matchHandlers) h.onBotsSync(list);
      return;
    }

    if (type === 'bot_fire') {
      for (const h of this.matchHandlers) {
        h.onBotFire({
          botId: String(msg.botId || ''),
          weaponId: (msg.weaponId as WeaponId) || 'm4a1',
          sx: Number(msg.sx) || 0,
          sy: Number(msg.sy) || 0,
          sz: Number(msg.sz) || 0,
          ex: Number(msg.ex) || 0,
          ey: Number(msg.ey) || 0,
          ez: Number(msg.ez) || 0,
        });
      }
      return;
    }

    if (type === 'bot_hit_player') {
      const damage = Math.max(1, Math.min(180, Math.round(Number(msg.damage) || 0)));
      const botName = typeof msg.botName === 'string' ? msg.botName.slice(0, 24) : 'Bot';
      for (const h of this.matchHandlers) {
        h.onYouWereHit({
          damage,
          attackerName: botName,
          isHeadshot: Boolean(msg.isHeadshot),
        });
      }
      return;
    }

    if (type === 'bot_hit') {
      if (!this.isHost()) return;
      this.applyBotHitOnHost(fromUid, fromName, {
        botId: String(msg.botId || ''),
        botName: String(msg.botName || 'Bot'),
        damage: Number(msg.damage) || 0,
        maxHp: Number(msg.maxHp) || 180,
        isHeadshot: Boolean(msg.isHeadshot),
        weaponName: String(msg.weaponName || 'Arma'),
        x: Number(msg.x) || 0,
        y: Number(msg.y) || 0,
        z: Number(msg.z) || 0,
      });
      return;
    }

    if (type === 'bot_damaged') {
      for (const h of this.matchHandlers) {
        h.onBotDamaged({
          botId: String(msg.botId || ''),
          hp: Number(msg.hp) || 0,
          downed: Boolean(msg.downed),
          attackerUid: typeof msg.attackerUid === 'string' ? msg.attackerUid : undefined,
          isHeadshot: Boolean(msg.isHeadshot),
          botName: typeof msg.botName === 'string' ? msg.botName : undefined,
          weaponName: typeof msg.weaponName === 'string' ? msg.weaponName : undefined,
        });
      }
      return;
    }

    if (type === 'bot_killed') {
      for (const h of this.matchHandlers) {
        h.onBotKilled({
          botId: String(msg.botId || ''),
          killerUid: String(msg.killerUid || ''),
          killerName: String(msg.killerName || 'Jogador'),
          botName: String(msg.botName || 'Bot'),
          weaponName: String(msg.weaponName || 'Arma'),
          isHeadshot: Boolean(msg.isHeadshot),
          x: Number(msg.x) || 0,
          y: Number(msg.y) || 0,
          z: Number(msg.z) || 0,
        });
      }
      return;
    }

    if (type === 'bot_respawn') {
      for (const h of this.matchHandlers) {
        h.onBotRespawn({
          botId: String(msg.botId || ''),
          hp: Number(msg.hp) || 180,
          maxHp: Number(msg.maxHp) || 180,
          x: Number(msg.x) || 0,
          y: Number(msg.y) || 0,
          z: Number(msg.z) || 0,
        });
      }
      return;
    }

    if (type === 'vehicle_enter') {
      if (this.isHost()) {
        this.applyVehicleEnterOnHost(fromUid, msg);
      }
      return;
    }

    if (type === 'vehicle_switch_seat') {
      if (this.isHost()) {
        this.applyVehicleSwitchSeatOnHost(
          fromUid,
          String(msg.vehicleId || ''),
          typeof msg.targetSeat === 'number' ? msg.targetSeat : undefined
        );
      }
      return;
    }

    if (type === 'vehicle_exit') {
      if (this.isHost()) {
        this.applyVehicleExitOnHost(fromUid, String(msg.vehicleId || ''));
      }
      return;
    }

    if (type === 'vehicle_update') {
      const vehicleId = String(msg.vehicleId || '');
      if (!vehicleId) return;
      let veh = this.hostVehicles.get(vehicleId);
      if (!veh) {
        const spawned = this.syncedSandboxVehicles.get(vehicleId);
        veh = {
          id: vehicleId,
          kind: spawned?.kind,
          carId: spawned?.carId,
          skinId: spawned?.skinId,
          x: Number(msg.x) || 0,
          y: Number(msg.y) || 0,
          z: Number(msg.z) || 0,
          yaw: Number(msg.yaw) || 0,
          speed: Number(msg.speed) || 0,
          wheeliePitch: Number(msg.wheeliePitch) || 0,
          hp: Number(msg.hp) || spawned?.hp || 300,
          maxHp: spawned?.maxHp || 300,
          maxSeats: spawned?.kind === 'motorcycle' ? 2 : spawned?.kind === 'surfboard' ? 1 : 4,
          seats: [fromUid, null, null, null],
        };
        this.hostVehicles.set(vehicleId, veh);
      } else {
        veh.x = Number(msg.x) || veh.x;
        veh.y = Number(msg.y) || veh.y;
        veh.z = Number(msg.z) || veh.z;
        veh.yaw = Number(msg.yaw) || veh.yaw;
        veh.speed = Number(msg.speed) || 0;
        veh.wheeliePitch = Number(msg.wheeliePitch) || 0;
        veh.hp = Number(msg.hp) || veh.hp;
      }
      for (const h of this.matchHandlers) h.onVehicleSync(veh);
      return;
    }

    if (type === 'vehicle_sync') {
      const veh = msg.vehicle as SyncedVehicleState;
      if (!veh || !veh.id) return;
      this.hostVehicles.set(veh.id, veh);
      for (const h of this.matchHandlers) h.onVehicleSync(veh);
      return;
    }

    if (type === 'vehicle_rejected') {
      for (const h of this.matchHandlers) h.onVehicleRejected(String(msg.reason || 'Veículo indisponível.'));
      return;
    }

    if (type === 'airdrop_spawn') {
      for (const h of this.matchHandlers) {
        h.onAirdropSpawn({ id: String(msg.id || ''), x: Number(msg.x) || 0, z: Number(msg.z) || 0 });
      }
      return;
    }

    if (type === 'airdrop_loot') {
      for (const h of this.matchHandlers) h.onAirdropLooted(String(msg.id || ''));
      return;
    }

    if (type === 'barrel_explode') {
      for (const h of this.matchHandlers) h.onBarrelExploded(String(msg.id || ''));
      return;
    }

    if (type === 'grenade_throw') {
      for (const h of this.matchHandlers) {
        h.onRemoteGrenade({
          x: Number(msg.x) || 0,
          y: Number(msg.y) || 0,
          z: Number(msg.z) || 0,
          vx: Number(msg.vx) || 0,
          vy: Number(msg.vy) || 0,
          vz: Number(msg.vz) || 0,
          fuse: Number(msg.fuse) || 2.5,
        });
      }
      return;
    }
  }

  private applyBotHitOnHost(
    attackerUid: string,
    attackerName: string,
    payload: {
      botId: string;
      botName: string;
      damage: number;
      maxHp: number;
      isHeadshot: boolean;
      weaponName: string;
      x: number;
      y: number;
      z: number;
    }
  ) {
    const botId = payload.botId.slice(0, 24);
    if (!botId) return;
    const dmg = Math.max(1, Math.min(280, Math.round(payload.damage)));
    let bot = this.hostBots.get(botId);
    if (!bot) {
      const maxHp = Math.max(1, Math.min(250, Math.round(payload.maxHp || 180)));
      bot = {
        i: botId,
        name: payload.botName.slice(0, 24) || botId,
        x: payload.x,
        y: payload.y,
        z: payload.z,
        yw: 0,
        hp: maxHp,
        maxHp,
        al: true,
        c: false,
        p: false,
        ip: false,
        a: false,
        d: false,
      };
      this.hostBots.set(botId, bot);
    }
    if (!bot.al) return;
    bot.hp = Math.max(0, bot.hp - dmg);
    bot.name = payload.botName.slice(0, 24) || bot.name;

    const isBattleRoyale = this.matchMode === 'classic' || this.matchMode === 'blitz';
    const hasOtherStanding = Array.from(this.hostBots.values()).some((b) => b.al && !b.d && b.i !== botId);
    const canDownHere =
      bot.hp <= 0 && isBattleRoyale && !bot.d && (hasOtherStanding || this.roomPlayers.size > 1);
    const shouldDown = canDownHere && (!payload.isHeadshot || Math.random() < 0.65);
    if (shouldDown) {
      bot.d = true;
      bot.hp = 80;
      const ev = {
        botId,
        hp: bot.hp,
        downed: true,
        attackerUid,
        isHeadshot: payload.isHeadshot,
        botName: bot.name,
        weaponName: payload.weaponName.slice(0, 24) || 'Arma',
      };
      this.broadcast({ type: 'bot_damaged', ...ev });
      for (const h of this.matchHandlers) h.onBotDamaged(ev);
    } else if (bot.hp <= 0) {
      bot.al = false;
      bot.d = false;
      bot.killedAt = Date.now();
      const ev = {
        botId,
        killerUid: attackerUid,
        killerName: attackerName,
        botName: bot.name,
        weaponName: payload.weaponName.slice(0, 24) || 'Arma',
        isHeadshot: payload.isHeadshot,
        x: payload.x || bot.x,
        y: payload.y || bot.y,
        z: payload.z || bot.z,
      };
      this.broadcast({ type: 'bot_killed', ...ev });
      for (const h of this.matchHandlers) h.onBotKilled(ev);
    } else {
      const ev = {
        botId,
        hp: bot.hp,
        downed: Boolean(bot.d),
        attackerUid,
        isHeadshot: payload.isHeadshot,
        botName: bot.name,
        weaponName: payload.weaponName.slice(0, 24) || 'Arma',
      };
      this.broadcast({ type: 'bot_damaged', ...ev });
      for (const h of this.matchHandlers) h.onBotDamaged(ev);
    }
  }

  private vacatePlayerFromHostVehicles(uid: string) {
    for (const veh of this.hostVehicles.values()) {
      let changed = false;
      for (let i = 0; i < veh.seats.length; i++) {
        if (veh.seats[i] === uid) {
          veh.seats[i] = null;
          changed = true;
        }
      }
      if (changed) {
        this.broadcast({ type: 'vehicle_sync', vehicle: veh });
        for (const h of this.matchHandlers) h.onVehicleSync(veh);
      }
    }
  }

  private applyVehicleEnterOnHost(uid: string, msg: Record<string, unknown>) {
    const vehicleId = String(msg.vehicleId || '').slice(0, 32);
    if (!vehicleId) return;
    const role = msg.role === 'driver' ? 'driver' : msg.role === 'passenger' ? 'passenger' : 'auto';
    let veh = this.hostVehicles.get(vehicleId);
    if (!veh) {
      const spawned = this.syncedSandboxVehicles.get(vehicleId);
      const requestedMax = Math.max(
        1,
        Math.min(4, Math.floor(Number(msg.maxSeats) || (vehicleId.startsWith('moto_') || vehicleId.startsWith('sb_moto_') ? 2 : vehicleId.startsWith('surf') ? 1 : 4)))
      );
      veh = {
        id: vehicleId,
        kind: (typeof msg.kind === 'string' ? msg.kind : spawned?.kind) as SyncedVehicleState['kind'],
        carId: (typeof msg.carId === 'string' ? msg.carId : spawned?.carId) as CarModelId | undefined,
        skinId: (typeof msg.skinId === 'string' ? msg.skinId : spawned?.skinId) as CarSkinId | undefined,
        x: Number(msg.x) || 0,
        y: Number(msg.y) || 0,
        z: Number(msg.z) || 0,
        yaw: Number(msg.yaw) || 0,
        speed: 0,
        wheeliePitch: 0,
        hp: Math.max(1, Math.min(600, Number(msg.hp) || 450)),
        maxHp: Math.max(1, Math.min(600, Number(msg.maxHp) || 450)),
        maxSeats: requestedMax,
        seats: [null, null, null, null],
      };
      this.hostVehicles.set(vehicleId, veh);
    }
    if (veh.hp <= 0) return;
    const maxSeats = veh.maxSeats || 4;
    if (veh.seats.includes(uid)) {
      if (uid === this.myUid) {
        for (const h of this.matchHandlers) h.onVehicleSync(veh);
      } else {
        this.sendToPeer(uid, { type: 'vehicle_sync', vehicle: veh });
      }
      return;
    }

    const occupants = veh.seats.slice(0, maxSeats).filter((s) => s !== null).length;
    if (occupants >= maxSeats) {
      const reason = `Veículo lotado! Máximo de ${maxSeats} pessoas.`;
      if (uid === this.myUid) {
        for (const h of this.matchHandlers) h.onVehicleRejected(reason);
      } else {
        this.sendToPeer(uid, { type: 'vehicle_rejected', reason });
      }
      return;
    }

    let assignedSeat = -1;
    if (role === 'driver') {
      if (veh.seats[0] === null) assignedSeat = 0;
      else {
        const reason = 'Banco do motorista ocupado! Entre como passageiro.';
        if (uid === this.myUid) {
          for (const h of this.matchHandlers) h.onVehicleRejected(reason);
        } else {
          this.sendToPeer(uid, { type: 'vehicle_rejected', reason });
        }
        return;
      }
    } else if (role === 'passenger') {
      for (let s = 1; s < maxSeats; s++) {
        if (veh.seats[s] === null) {
          assignedSeat = s;
          break;
        }
      }
      if (assignedSeat < 0) {
        const reason = 'Sem vagas de passageiro neste veículo!';
        if (uid === this.myUid) {
          for (const h of this.matchHandlers) h.onVehicleRejected(reason);
        } else {
          this.sendToPeer(uid, { type: 'vehicle_rejected', reason });
        }
        return;
      }
    } else {
      for (let s = 0; s < maxSeats; s++) {
        if (veh.seats[s] === null) {
          assignedSeat = s;
          break;
        }
      }
    }
    if (assignedSeat < 0) return;

    this.vacatePlayerFromHostVehicles(uid);
    veh.seats[assignedSeat] = uid;
    this.broadcast({ type: 'vehicle_sync', vehicle: veh });
    for (const h of this.matchHandlers) h.onVehicleSync(veh);
  }

  private applyVehicleSwitchSeatOnHost(uid: string, vehicleId: string, targetSeat?: number) {
    const veh = this.hostVehicles.get(vehicleId);
    if (!veh) return;
    const curIdx = veh.seats.indexOf(uid);
    if (curIdx < 0) return;
    const maxSeats = veh.maxSeats || 4;
    let nextIdx = -1;
    if (typeof targetSeat === 'number' && targetSeat >= 0 && targetSeat < maxSeats) {
      if (veh.seats[targetSeat] === null) nextIdx = targetSeat;
    } else {
      for (let step = 1; step < maxSeats; step++) {
        const candidate = (curIdx + step) % maxSeats;
        if (veh.seats[candidate] === null) {
          nextIdx = candidate;
          break;
        }
      }
    }
    if (nextIdx < 0) {
      const reason = 'Nenhum outro assento livre no veículo!';
      if (uid === this.myUid) {
        for (const h of this.matchHandlers) h.onVehicleRejected(reason);
      } else {
        this.sendToPeer(uid, { type: 'vehicle_rejected', reason });
      }
      return;
    }
    veh.seats[curIdx] = null;
    veh.seats[nextIdx] = uid;
    this.broadcast({ type: 'vehicle_sync', vehicle: veh });
    for (const h of this.matchHandlers) h.onVehicleSync(veh);
  }

  private applyVehicleExitOnHost(uid: string, vehicleId: string) {
    const veh = this.hostVehicles.get(vehicleId);
    if (!veh) return;
    const idx = veh.seats.indexOf(uid);
    if (idx < 0) return;
    veh.seats[idx] = null;
    this.broadcast({ type: 'vehicle_sync', vehicle: veh });
    for (const h of this.matchHandlers) h.onVehicleSync(veh);
  }

  public sendLobbyEmote(emoteId: EmoteId) {
    this.broadcast({ type: 'lobby_emote', emoteId });
  }

  // --- Voice transport interface (compatible with TeamVoiceChat) ---
  public subscribeVoice(handlers: VoiceSignalHandlers): () => void {
    this.voiceHandlers.add(handlers);
    this.emitVoicePeersList();
    return () => {
      this.voiceHandlers.delete(handlers);
    };
  }

  private emitVoicePeersList() {
    if (this.voiceHandlers.size === 0) return;
    const list: Array<{ uid: string; name: string }> = [];
    for (const p of this.roomPlayers.values()) {
      if (p.uid !== this.myUid && this.canShareVoiceWith(p.uid)) {
        list.push({ uid: p.uid, name: p.name });
      }
    }
    for (const vh of this.voiceHandlers) {
      vh.onPeersList(list);
    }
  }

  public requestVoicePeers() {
    this.emitVoicePeersList();
  }

  public sendVoiceState(muted: boolean, speaking: boolean) {
    this.broadcast({ type: 'voice_state', muted, speaking });
  }

  public sendRtcOffer(toUid: string, sdp: RTCSessionDescriptionInit) {
    this.sendToPeer(toUid, { type: 'voice_offer', fromName: this.myName, sdp });
  }

  public sendRtcAnswer(toUid: string, sdp: RTCSessionDescriptionInit) {
    this.sendToPeer(toUid, { type: 'voice_answer', sdp });
  }

  public sendRtcIce(toUid: string, candidate: RTCIceCandidateInit) {
    this.sendToPeer(toUid, { type: 'voice_ice', candidate });
  }

  // --- OnlineMatchBridge factory ---
  public createMatchBridge(payload: MatchStartPayload): OnlineMatchBridge | null {
    if (!this.myUid) return null;

    this.matchMode = payload.mode;
    this.teamSize = payload.teamSize;
    this.matchPlayersOrder = payload.players.map((p) => p.uid);
    this.hostUid = payload.hostUid || this.hostUid || payload.players[0]?.uid || this.myUid;
    this.botHostUid = payload.botHostUid || this.pickBotHostUid(this.matchPlayersOrder);
    this.hostBots.clear();
    this.hostVehicles.clear();
    this.hostPlayerPositions.clear();
    this.syncedSandboxVehicles.clear();
    this.syncedBuilds.clear();
    this.syncedSandboxBuildings.clear();
    this.syncedSandboxRamps.clear();
    this.syncedSandboxBarrelBatches = [];
    this.myLastHp = 200;
    this.myLastPvpAttacker = null;
    this.eliminationSentForLife = false;
    for (const p of payload.players) {
      if (!p.uid) continue;
      if (!this.roomPlayers.has(p.uid)) {
        this.roomPlayers.set(p.uid, { uid: p.uid, name: p.name || 'Jogador' });
      }
      if (p.uid !== this.myUid && !this.peers.has(p.uid)) {
        this.ensurePeer(p.uid, p.name || 'Jogador');
        if (this.shouldInitiate(p.uid)) {
          void this.initiateOffer(p.uid);
        }
      }
    }
    this.emitVoicePeersList();

    const myEntry = payload.players.find((p) => p.uid === this.myUid);

    return {
      myUid: this.myUid,
      myName: myEntry?.name || this.myName,
      hostUid: this.hostUid,
      botHostUid: this.botHostUid,
      planeAngle: payload.planeAngle,
      zoneSeed: payload.zoneSeed,
      initialPlayers: payload.players,

      sendState: (state) => {
        const hp = typeof state.hp === 'number' ? state.hp : this.myLastHp;
        if (
          hp <= 0 &&
          this.myLastHp > 0 &&
          !this.eliminationSentForLife &&
          this.myLastPvpAttacker &&
          Date.now() - this.myLastPvpAttacker.at < 20000
        ) {
          this.eliminationSentForLife = true;
          const ev = {
            killerUid: this.myLastPvpAttacker.uid,
            killerName: this.myLastPvpAttacker.name,
            victimUid: this.myUid,
            victimName: myEntry?.name || this.myName,
            weaponName: this.myLastPvpAttacker.weaponName,
            isHeadshot: this.myLastPvpAttacker.isHeadshot,
          };
          this.broadcast({ type: 'pvp_eliminated', ...ev });
          for (const h of this.matchHandlers) h.onPvpEliminated(ev);
        }
        this.myLastHp = hp;

        this.broadcast(
          {
            type: 'remote_state',
            state: {
              uid: this.myUid,
              name: myEntry?.name || this.myName,
              characterId: (myEntry?.characterId || 'kael') as CharacterId,
              alive: hp > 0,
              hp,
              ...state,
            },
          },
          true
        );
      },

      sendFire: (fire) => {
        this.broadcast({ type: 'remote_fire', ...fire });
      },

      sendPvpHit: (hit) => {
        if (!hit.targetId || this.areAllies(this.myUid, hit.targetId)) return;
        this.sendToPeer(hit.targetId, {
          type: 'pvp_hit',
          damage: Math.max(1, Math.min(260, Math.round(hit.damage))),
          isHeadshot: Boolean(hit.isHeadshot),
          weaponName: String(hit.weaponName || 'Arma').slice(0, 24),
        });
      },

      sendGlooDeploy: (gloo) => {
        this.broadcast({ type: 'gloo_deploy', ...gloo });
      },

      sendGlooDestroy: (id) => {
        this.broadcast({ type: 'gloo_destroy', id });
      },

      sendBuildPlace: (piece) => {
        this.syncedBuilds.set(piece.key, piece);
        this.broadcast({ type: 'build_place', piece });
      },

      sendBuildDamage: (ev) => {
        this.broadcast({ type: 'build_damage', ...ev });
      },

      sendBuildExplosion: (ev) => {
        this.broadcast({ type: 'build_explosion', ...ev });
      },

      sendLootPickup: (lootId) => {
        this.broadcast({ type: 'loot_pickup', lootId });
      },

      sendBotsSync: (bots) => {
        if (!this.isHost()) return;
        const sanitized: SyncedBotState[] = [];
        for (const b of bots.slice(0, 80)) {
          const prev = this.hostBots.get(b.i);
          this.hostBots.set(b.i, {
            ...b,
            name: prev?.name || b.n || b.i,
            maxHp: prev?.maxHp || 180,
          });
          sanitized.push(b);
        }
        if (sanitized.length > 0) {
          this.broadcast({ type: 'bots_sync', bots: sanitized }, true);
        }
      },

      sendBotFire: (fire) => {
        if (!this.isHost()) return;
        this.broadcast({ type: 'bot_fire', ...fire });
      },

      sendBotHitPlayer: (hit) => {
        if (!this.isHost() || !hit.targetUid) return;
        this.sendToPeer(hit.targetUid, {
          type: 'bot_hit_player',
          damage: Math.max(1, Math.min(180, Math.round(hit.damage))),
          botName: hit.botName,
          isHeadshot: Boolean(hit.isHeadshot),
        });
      },

      sendBotHit: (hit) => {
        if (this.isHost()) {
          this.applyBotHitOnHost(this.myUid, myEntry?.name || this.myName, hit);
          return true;
        }
        if (!this.botHostUid) return false;
        this.sendToPeer(this.botHostUid, { type: 'bot_hit', ...hit });
        return true;
      },

      sendBotEnvDeath: (ev) => {
        if (!this.isHost()) return;
        const bot = this.hostBots.get(ev.botId);
        if (bot) {
          bot.al = false;
          bot.d = false;
          bot.hp = 0;
          bot.killedAt = Date.now();
        }
        const killed = {
          botId: ev.botId,
          killerUid: '',
          killerName: ev.killerName,
          botName: ev.botName,
          weaponName: ev.weaponName,
          isHeadshot: ev.isHeadshot,
          x: ev.x,
          y: ev.y,
          z: ev.z,
        };
        this.broadcast({ type: 'bot_killed', ...killed });
      },

      sendBotRespawn: (ev) => {
        if (!this.isHost()) return;
        const bot = this.hostBots.get(ev.botId);
        if (bot) {
          bot.al = true;
          bot.d = false;
          bot.hp = ev.hp;
          bot.maxHp = ev.maxHp;
          bot.x = ev.x;
          bot.y = ev.y;
          bot.z = ev.z;
        }
        this.broadcast({ type: 'bot_respawn', ...ev });
      },

      sendBotsRoundReset: () => {
        if (!this.isHost()) return;
        for (const bot of this.hostBots.values()) {
          bot.al = true;
          bot.d = false;
          bot.hp = 200;
          bot.maxHp = 200;
          bot.killedAt = undefined;
        }
      },

      sendVehicleEnter: (veh) => {
        if (this.isHost()) {
          this.applyVehicleEnterOnHost(this.myUid, veh);
        } else if (this.botHostUid) {
          this.sendToPeer(this.botHostUid, { type: 'vehicle_enter', ...veh });
        }
      },

      sendVehicleSwitchSeat: (vehicleId, targetSeat) => {
        if (this.isHost()) {
          this.applyVehicleSwitchSeatOnHost(this.myUid, vehicleId, targetSeat);
        } else if (this.botHostUid) {
          this.sendToPeer(this.botHostUid, { type: 'vehicle_switch_seat', vehicleId, targetSeat });
        }
      },

      sendVehicleExit: (vehicleId) => {
        if (this.isHost()) {
          this.applyVehicleExitOnHost(this.myUid, vehicleId);
        } else if (this.botHostUid) {
          this.sendToPeer(this.botHostUid, { type: 'vehicle_exit', vehicleId });
        }
      },

      sendVehicleUpdate: (veh) => {
        const existing = this.hostVehicles.get(veh.vehicleId);
        if (existing) {
          existing.x = veh.x;
          existing.y = veh.y;
          existing.z = veh.z;
          existing.yaw = veh.yaw;
          existing.speed = veh.speed;
          existing.wheeliePitch = veh.wheeliePitch;
          existing.hp = veh.hp;
        }
        this.broadcast({ type: 'vehicle_update', ...veh }, true);
      },

      sendSandboxVehicleSpawn: (vehicle) => {
        this.syncedSandboxVehicles.set(vehicle.id, vehicle);
        if (!this.hostVehicles.has(vehicle.id)) {
          this.hostVehicles.set(vehicle.id, {
            id: vehicle.id,
            kind: vehicle.kind,
            carId: vehicle.carId,
            skinId: vehicle.skinId,
            x: vehicle.x,
            y: vehicle.y,
            z: vehicle.z,
            yaw: vehicle.yaw,
            speed: 0,
            wheeliePitch: 0,
            hp: vehicle.hp,
            maxHp: vehicle.maxHp,
            maxSeats: vehicle.kind === 'motorcycle' ? 2 : vehicle.kind === 'surfboard' ? 1 : 4,
            seats: [null, null, null, null],
          });
        }
        this.broadcast({ type: 'sandbox_vehicle_spawn', vehicle });
      },

      sendSandboxBuildingSpawn: (building) => {
        this.syncedSandboxBuildings.set(building.id, building);
        this.broadcast({ type: 'sandbox_building_spawn', building });
      },

      sendSandboxRampSpawn: (ramp) => {
        this.syncedSandboxRamps.set(ramp.id, ramp);
        this.broadcast({ type: 'sandbox_ramp_spawn', ramp });
      },

      sendSandboxBarrelsSpawn: (items) => {
        if (this.syncedSandboxBarrelBatches.length < 40) {
          this.syncedSandboxBarrelBatches.push(items);
        }
        this.broadcast({ type: 'sandbox_barrels_spawn', items });
      },

      sendAirdropSpawn: (drop) => {
        this.broadcast({ type: 'airdrop_spawn', ...drop });
      },

      sendAirdropLoot: (id) => {
        this.broadcast({ type: 'airdrop_loot', id });
      },

      sendBarrelExplode: (id) => {
        this.broadcast({ type: 'barrel_explode', id });
      },

      sendGrenadeThrow: (gr) => {
        this.broadcast({ type: 'grenade_throw', ...gr });
      },

      sendMatchEnded: () => {
        if (
          !this.eliminationSentForLife &&
          this.myLastPvpAttacker &&
          Date.now() - this.myLastPvpAttacker.at < 20000
        ) {
          this.eliminationSentForLife = true;
          const ev = {
            killerUid: this.myLastPvpAttacker.uid,
            killerName: this.myLastPvpAttacker.name,
            victimUid: this.myUid,
            victimName: myEntry?.name || this.myName,
            weaponName: this.myLastPvpAttacker.weaponName,
            isHeadshot: this.myLastPvpAttacker.isHeadshot,
          };
          this.broadcast({ type: 'pvp_eliminated', ...ev });
          for (const h of this.matchHandlers) h.onPvpEliminated(ev);
        }
        this.vacatePlayerFromHostVehicles(this.myUid);
      },

      subscribe: (handlers) => {
        this.matchHandlers.add(handlers);
        return () => {
          this.matchHandlers.delete(handlers);
        };
      },
    };
  }
}

export const firebaseP2P = new FirebaseP2PMatchManager();
