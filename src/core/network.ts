/**
 * 4-Node asynchronous PoS/BFT network simulation for Timechain.
 * Mirrors the exact protocol in the downloadable Python asyncio script (timechain_net.py):
 * - Ed25519-signed transactions, block proposals, and votes
 * - Deterministic stake-weighted PoS proposer selection
 * - 10-second slots (scalable speed 1x / 2x / 5x)
 * - Finalization strictly above 2/3 of active stake
 * - Double-spend protection via strict per-account nonces & balance checks
 * - Cryptographic equivocation (double-vote) detection & slashing
 * - TCP link partitioning, node offline/online toggles, and SYNC_REQ/SYNC_RESP catch-up
 */

import {
  computeMerkleRoot,
  deterministicSeed,
  ed25519PublicKeyFromSeed,
  ed25519Sign,
  ed25519Verify,
  sha256Hex,
} from './crypto';

export type NodeId = 'A' | 'B' | 'C' | 'D';

export const NODE_IDS: NodeId[] = ['A', 'B', 'C', 'D'];

export interface ValidatorConfig {
  id: NodeId;
  name: string;
  host: string;
  port: number;
  seedHex: string;
  pubKey: string;
  initialBalance: number;
  initialStake: number;
  x: number; // SVG coordinates on 640x420 viewBox
  y: number;
}

export interface Transaction {
  id: string;
  from: NodeId;
  to: NodeId;
  amount: number;
  fee: number;
  nonce: number;
  timestamp: number;
  signature: string;
  pubKey: string;
}

export interface Vote {
  slot: number;
  height: number;
  blockHash: string;
  voter: NodeId;
  pubKey: string;
  signature: string;
}

export interface SlashEvidence {
  id: string;
  offender: NodeId;
  slot: number;
  height: number;
  vote1: Vote;
  vote2: Vote;
  penalty: number;
}

export interface Block {
  height: number;
  slot: number;
  prevHash: string;
  merkleRoot: string;
  timestamp: number;
  proposer: NodeId;
  proposerPubKey: string;
  proposerSig: string;
  txs: Transaction[];
  evidence: SlashEvidence[];
  votes: Vote[];
  stakeVoted: number;
  totalStakeAtSlot: number;
  hash: string;
}

export interface NodeState {
  id: NodeId;
  online: boolean;
  chain: Block[];
  mempool: Transaction[];
  balances: Record<NodeId, number>;
  stakes: Record<NodeId, number>;
  nonces: Record<NodeId, number>;
  slashedCount: Record<NodeId, number>;
  jailed: Record<NodeId, boolean>;
  votesCastBySlot: Record<number, Vote>;
  pendingProposal: Block | null;
  pendingVotes: Record<string, Partial<Record<NodeId, Vote>>>; // blockHash -> voter -> Vote
  pendingEvidence: SlashEvidence[];
  lastAction: string;
}

export type PacketKind = 'TX' | 'PROPOSE' | 'VOTE' | 'SYNC_REQ' | 'SYNC_RESP' | 'SLASH';

export interface PacketInFlight {
  id: string;
  from: NodeId;
  to: NodeId;
  kind: PacketKind;
  summary: string;
  startedAt: number;
  durationMs: number;
  dropped: boolean;
}

export interface NetworkLogEntry {
  id: string;
  time: string;
  kind: PacketKind | 'FINALIZE' | 'REJECT' | 'SYSTEM';
  from?: NodeId;
  to?: NodeId | 'ALL';
  summary: string;
  detail?: string;
}

export interface VerificationCheck {
  name: string;
  passed: boolean;
  detail: string;
}

export interface VerificationReport {
  passed: boolean;
  blocksChecked: number;
  txsChecked: number;
  votesChecked: number;
  elapsedMs: number;
  checks: VerificationCheck[];
}

export interface NetworkConfig {
  latencyMs: number;
  dropRatePct: number;
  slotDurationSec: number; // default 10s
  speedMultiplier: 1 | 2 | 5;
}

export interface NetworkSnapshot {
  validators: Record<NodeId, ValidatorConfig>;
  nodes: Record<NodeId, NodeState>;
  links: Record<string, boolean>; // key "A-B" -> connected
  currentSlot: number;
  slotElapsedMs: number;
  slotDurationMs: number;
  currentProposer: NodeId;
  running: boolean;
  config: NetworkConfig;
  packets: PacketInFlight[];
  logs: NetworkLogEntry[];
  stats: {
    deliveredPackets: number;
    droppedPackets: number;
    finalizedBlocks: number;
    rejectedTxs: number;
    slashingEvents: number;
  };
}

// ============================================================================
// Pure Protocol Helpers (reused by verifier & engine)
// ============================================================================

export function linkKey(a: NodeId, b: NodeId): string {
  return a < b ? `${a}-${b}` : `${b}-${a}`;
}

export function allLinkKeys(): string[] {
  const keys: string[] = [];
  for (let i = 0; i < NODE_IDS.length; i++) {
    for (let j = i + 1; j < NODE_IDS.length; j++) {
      keys.push(linkKey(NODE_IDS[i], NODE_IDS[j]));
    }
  }
  return keys;
}

export function createValidators(): Record<NodeId, ValidatorConfig> {
  const defs: Array<{
    id: NodeId;
    name: string;
    port: number;
    initialBalance: number;
    initialStake: number;
    x: number;
    y: number;
  }> = [
    { id: 'A', name: 'Узел A', port: 9001, initialBalance: 120, initialStake: 35, x: 165, y: 105 },
    { id: 'B', name: 'Узел B', port: 9002, initialBalance: 100, initialStake: 30, x: 475, y: 105 },
    { id: 'C', name: 'Узел C', port: 9003, initialBalance: 90, initialStake: 20, x: 475, y: 315 },
    { id: 'D', name: 'Узел D', port: 9004, initialBalance: 80, initialStake: 15, x: 165, y: 315 },
  ];

  const map = {} as Record<NodeId, ValidatorConfig>;
  for (const d of defs) {
    const seedHex = deterministicSeed(`validator-${d.id}-${d.port}`);
    map[d.id] = {
      id: d.id,
      name: d.name,
      host: '127.0.0.1',
      port: d.port,
      seedHex,
      pubKey: ed25519PublicKeyFromSeed(seedHex),
      initialBalance: d.initialBalance,
      initialStake: d.initialStake,
      x: d.x,
      y: d.y,
    };
  }
  return map;
}

export function txPayload(tx: Pick<Transaction, 'from' | 'to' | 'amount' | 'fee' | 'nonce' | 'timestamp'>): string {
  return `TX|${tx.from}|${tx.to}|${tx.amount}|${tx.fee}|${tx.nonce}|${tx.timestamp}`;
}

export function txId(tx: Pick<Transaction, 'from' | 'to' | 'amount' | 'fee' | 'nonce' | 'timestamp'>): string {
  return sha256Hex(txPayload(tx));
}

export function signTransaction(
  validator: ValidatorConfig,
  to: NodeId,
  amount: number,
  nonce: number,
  fee = 1,
  timestamp = Math.floor(Date.now() / 1000),
): Transaction {
  const base = { from: validator.id, to, amount, fee, nonce, timestamp };
  const payload = txPayload(base);
  const signature = ed25519Sign(validator.seedHex, payload);
  return {
    ...base,
    id: sha256Hex(payload),
    signature,
    pubKey: validator.pubKey,
  };
}

export function blockHeaderPayload(
  block: Pick<Block, 'height' | 'slot' | 'prevHash' | 'merkleRoot' | 'timestamp' | 'proposer'>,
  evidenceCount: number,
): string {
  return `BLK|${block.height}|${block.slot}|${block.prevHash}|${block.merkleRoot}|${block.timestamp}|${block.proposer}|${evidenceCount}`;
}

export function votePayload(slot: number, height: number, blockHash: string): string {
  return `VOTE|${slot}|${height}|${blockHash}`;
}

export function totalActiveStake(stakes: Record<NodeId, number>): number {
  return NODE_IDS.reduce((acc, id) => acc + Math.max(0, stakes[id] ?? 0), 0);
}

export function quorumThreshold(totalStake: number): number {
  return Math.floor((totalStake * 2) / 3) + 1;
}

/**
 * Deterministic stake-weighted Proof-of-Stake proposer selection.
 * Uses SHA-256(prevHash|slot) mapped uniformly into [0, totalStake).
 */
export function selectProposer(
  prevHash: string,
  slot: number,
  stakes: Record<NodeId, number>,
): NodeId {
  const total = totalActiveStake(stakes);
  if (total <= 0) return 'A';
  const digest = sha256Hex(`POS|${prevHash}|${slot}`);
  const val = parseInt(digest.slice(0, 8), 16) % total;
  let cumulative = 0;
  for (const id of NODE_IDS) {
    const s = Math.max(0, stakes[id] ?? 0);
    cumulative += s;
    if (val < cumulative) return id;
  }
  return 'A';
}

export function createGenesisBlock(validators: Record<NodeId, ValidatorConfig>): Block {
  const genesisMerkle = computeMerkleRoot([]);
  const header = {
    height: 0,
    slot: 0,
    prevHash: '0'.repeat(64),
    merkleRoot: genesisMerkle,
    timestamp: 1766620800,
    proposer: 'A' as NodeId,
  };
  const payload = blockHeaderPayload(header, 0);
  const hash = sha256Hex(payload);
  const proposerSig = ed25519Sign(validators.A.seedHex, payload);
  const totalStake = NODE_IDS.reduce((acc, id) => acc + validators[id].initialStake, 0);
  const votes: Vote[] = NODE_IDS.map((id) => ({
    slot: 0,
    height: 0,
    blockHash: hash,
    voter: id,
    pubKey: validators[id].pubKey,
    signature: ed25519Sign(validators[id].seedHex, votePayload(0, 0, hash)),
  }));
  return {
    ...header,
    proposerPubKey: validators.A.pubKey,
    proposerSig,
    txs: [],
    evidence: [],
    votes,
    stakeVoted: totalStake,
    totalStakeAtSlot: totalStake,
    hash,
  };
}

export function verifyEvidence(
  ev: SlashEvidence,
  validators: Record<NodeId, ValidatorConfig>,
): boolean {
  const v = validators[ev.offender];
  if (!v) return false;
  if (ev.vote1.voter !== ev.offender || ev.vote2.voter !== ev.offender) return false;
  if (ev.vote1.slot !== ev.vote2.slot || ev.vote1.height !== ev.vote2.height) return false;
  if (ev.vote1.blockHash === ev.vote2.blockHash) return false;
  const ok1 = ed25519Verify(
    v.pubKey,
    votePayload(ev.vote1.slot, ev.vote1.height, ev.vote1.blockHash),
    ev.vote1.signature,
  );
  const ok2 = ed25519Verify(
    v.pubKey,
    votePayload(ev.vote2.slot, ev.vote2.height, ev.vote2.blockHash),
    ev.vote2.signature,
  );
  return ok1 && ok2;
}

export function verifyFullChain(
  chain: Block[],
  validators: Record<NodeId, ValidatorConfig>,
): VerificationReport {
  const t0 = performance.now();
  const checks: VerificationCheck[] = [];

  if (chain.length === 0) {
    return {
      passed: false,
      blocksChecked: 0,
      txsChecked: 0,
      votesChecked: 0,
      elapsedMs: 0,
      checks: [{ name: 'Генезис-блок', passed: false, detail: 'Цепь пуста' }],
    };
  }

  const balances = {} as Record<NodeId, number>;
  const stakes = {} as Record<NodeId, number>;
  const nonces = {} as Record<NodeId, number>;
  for (const id of NODE_IDS) {
    balances[id] = validators[id].initialBalance;
    stakes[id] = validators[id].initialStake;
    nonces[id] = 0;
  }

  let linkOk = true;
  let merkleOk = true;
  let proposerOk = true;
  let txSigOk = true;
  let quorumOk = true;
  let slashOk = true;
  let txsChecked = 0;
  let votesChecked = 0;
  let errorDetail = '';

  const genesis = chain[0];
  if (genesis.height !== 0 || genesis.prevHash !== '0'.repeat(64)) {
    linkOk = false;
    errorDetail = 'Неверный генезис-блок';
  }

  for (let i = 1; i < chain.length; i++) {
    const blk = chain[i];
    const prev = chain[i - 1];

    // 1. Links & header hash
    const expectedPayload = blockHeaderPayload(blk, blk.evidence.length);
    const expectedHash = sha256Hex(expectedPayload);
    if (blk.height !== prev.height + 1 || blk.prevHash !== prev.hash || blk.hash !== expectedHash) {
      linkOk = false;
      errorDetail = `Нарушена связность на блоке #${blk.height}`;
    }

    // 2. Merkle root
    const computedMerkle = computeMerkleRoot(blk.txs.map((t) => t.id));
    if (computedMerkle !== blk.merkleRoot) {
      merkleOk = false;
      errorDetail = `Несовпадение корня Меркла на блоке #${blk.height}`;
    }

    // 3. PoS proposer & Ed25519 signature
    const expectedProposer = selectProposer(prev.hash, blk.slot, stakes);
    const propCfg = validators[blk.proposer];
    const propSigValid =
      propCfg &&
      blk.proposer === expectedProposer &&
      ed25519Verify(propCfg.pubKey, expectedPayload, blk.proposerSig);
    if (!propSigValid) {
      proposerOk = false;
      errorDetail = `Неверный автор или подпись на блоке #${blk.height}`;
    }

    // 4. Transactions: Ed25519 signature, nonce, double-spend protection
    for (const tx of blk.txs) {
      txsChecked++;
      const sender = validators[tx.from];
      const payload = txPayload(tx);
      if (
        !sender ||
        tx.id !== sha256Hex(payload) ||
        !ed25519Verify(sender.pubKey, payload, tx.signature)
      ) {
        txSigOk = false;
        errorDetail = `Недействительная подпись транзакции в блоке #${blk.height}`;
        break;
      }
      if (tx.nonce !== nonces[tx.from]) {
        txSigOk = false;
        errorDetail = `Нарушение nonce (попытка двойной траты) у ${tx.from} в блоке #${blk.height}`;
        break;
      }
      if (balances[tx.from] < tx.amount + tx.fee) {
        txSigOk = false;
        errorDetail = `Недостаточно средств у ${tx.from} в блоке #${blk.height}`;
        break;
      }
      balances[tx.from] -= tx.amount + tx.fee;
      balances[tx.to] += tx.amount;
      balances[blk.proposer] += tx.fee;
      nonces[tx.from]++;
    }

    // 5. Quorum votes (>2/3 of active stake before evidence slash takes effect)
    const activeTotal = totalActiveStake(stakes);
    const needed = quorumThreshold(activeTotal);
    const seenVoters = new Set<NodeId>();
    let votedStake = 0;
    for (const vote of blk.votes) {
      votesChecked++;
      if (seenVoters.has(vote.voter)) continue;
      seenVoters.add(vote.voter);
      const vc = validators[vote.voter];
      if (!vc) {
        quorumOk = false;
        break;
      }
      const ok = ed25519Verify(
        vc.pubKey,
        votePayload(vote.slot, vote.height, vote.blockHash),
        vote.signature,
      );
      if (!ok || vote.blockHash !== blk.hash) {
        quorumOk = false;
        errorDetail = `Неверная подпись голоса ${vote.voter} в блоке #${blk.height}`;
        break;
      }
      votedStake += stakes[vote.voter] ?? 0;
    }
    if (votedStake < needed) {
      quorumOk = false;
      errorDetail = `Недостаточный кворум на блоке #${blk.height}: ${votedStake} из ${needed}`;
    }

    // 6. Slashing evidence (applied after quorum tally for this block)
    for (const ev of blk.evidence) {
      if (!verifyEvidence(ev, validators)) {
        slashOk = false;
        errorDetail = `Недопустимое доказательство штрафа на блоке #${blk.height}`;
      } else {
        stakes[ev.offender] = Math.max(0, stakes[ev.offender] - ev.penalty);
      }
    }
  }

  checks.push({
    name: 'Связность цепи и хеши заголовков',
    passed: linkOk,
    detail: linkOk ? `Проверено ${chain.length} блоков от генезиса` : errorDetail,
  });
  checks.push({
    name: 'Деревья Меркла',
    passed: merkleOk,
    detail: merkleOk ? 'Все корни Меркла пересчитаны и совпали' : errorDetail,
  });
  checks.push({
    name: 'Выбор автора блока (PoS) и подпись',
    passed: proposerOk,
    detail: proposerOk ? 'Порядок авторов соответствует долям залога' : errorDetail,
  });
  checks.push({
    name: 'Подписи Ed25519 и защита от двойной траты',
    passed: txSigOk,
    detail: txSigOk ? `Проверено ${txsChecked} транзакций и nonces` : errorDetail,
  });
  checks.push({
    name: 'Кворум голосования (> ⅔ залога)',
    passed: quorumOk,
    detail: quorumOk ? `Проверено ${votesChecked} подписей голосов` : errorDetail,
  });
  checks.push({
    name: 'Доказательства штрафа за двойное голосование',
    passed: slashOk,
    detail: slashOk ? 'Все штрафы криптографически подтверждены' : errorDetail,
  });

  const passed = checks.every((c) => c.passed);
  const elapsedMs = Math.round((performance.now() - t0) * 10) / 10;

  return {
    passed,
    blocksChecked: chain.length,
    txsChecked,
    votesChecked,
    elapsedMs,
    checks,
  };
}

// ============================================================================
// Asynchronous 4-Node Network Engine
// ============================================================================

function formatClock(): string {
  const d = new Date();
  return d.toTimeString().slice(0, 8);
}

let seqCounter = 1;
function uid(prefix: string): string {
  return `${prefix}-${seqCounter++}`;
}

export class TimechainNetworkEngine {
  private validators: Record<NodeId, ValidatorConfig>;
  private nodes: Record<NodeId, NodeState>;
  private links: Record<string, boolean>;
  private currentSlot = 1;
  private slotElapsedMs = 0;
  private running = true;
  private config: NetworkConfig = {
    latencyMs: 260,
    dropRatePct: 0,
    slotDurationSec: 10,
    speedMultiplier: 2,
  };
  private packets: PacketInFlight[] = [];
  private logs: NetworkLogEntry[] = [];
  private stats = {
    deliveredPackets: 0,
    droppedPackets: 0,
    finalizedBlocks: 0,
    rejectedTxs: 0,
    slashingEvents: 0,
  };
  private timers: Set<number> = new Set();
  private tickHandle: number | null = null;
  private lastTickAt = 0;
  private listeners: Set<(snap: NetworkSnapshot) => void> = new Set();
  private slotProposed = false;
  private lastEmitAt = 0;

  constructor() {
    this.validators = createValidators();
    this.links = {};
    this.nodes = {} as Record<NodeId, NodeState>;
    this.initNetworkState();
  }

  private initNetworkState(): void {
    this.clearTimers();
    this.packets = [];
    this.logs = [];
    this.currentSlot = 1;
    this.slotElapsedMs = 0;
    this.slotProposed = false;
    this.stats = {
      deliveredPackets: 0,
      droppedPackets: 0,
      finalizedBlocks: 0,
      rejectedTxs: 0,
      slashingEvents: 0,
    };

    for (const k of allLinkKeys()) {
      this.links[k] = true;
    }

    const genesis = createGenesisBlock(this.validators);
    const balances = {} as Record<NodeId, number>;
    const stakes = {} as Record<NodeId, number>;
    const nonces = {} as Record<NodeId, number>;
    const slashedCount = {} as Record<NodeId, number>;
    const jailed = {} as Record<NodeId, boolean>;
    for (const id of NODE_IDS) {
      balances[id] = this.validators[id].initialBalance;
      stakes[id] = this.validators[id].initialStake;
      nonces[id] = 0;
      slashedCount[id] = 0;
      jailed[id] = false;
    }

    for (const id of NODE_IDS) {
      this.nodes[id] = {
        id,
        online: true,
        chain: [structuredClone(genesis)],
        mempool: [],
        balances: { ...balances },
        stakes: { ...stakes },
        nonces: { ...nonces },
        slashedCount: { ...slashedCount },
        jailed: { ...jailed },
        votesCastBySlot: {},
        pendingProposal: null,
        pendingVotes: {},
        pendingEvidence: [],
        lastAction: 'Генезис-блок #0 подтверждён',
      };
    }

    this.addLog(
      'SYSTEM',
      'Сеть запущена: 4 узла (порты 9001–9004), генезис-блок #0 создан',
      `Общий залог: 100 TC · Кворум: 67 TC (> ⅔)`,
    );

    // Seed 2 real Ed25519-signed demo transactions into slot 1 so block #1 isn't empty
    const tx1 = signTransaction(this.validators.A, 'B', 12, 0, 1);
    const tx2 = signTransaction(this.validators.B, 'C', 8, 0, 1);
    for (const id of NODE_IDS) {
      this.nodes[id].mempool.push(tx1, tx2);
    }
    this.addLog('TX', 'Начальный мемпул: A → B (12 TC) и B → C (8 TC)', 'Подписаны Ed25519', 'A', 'ALL');
  }

  private clearTimers(): void {
    for (const t of this.timers) {
      window.clearTimeout(t);
    }
    this.timers.clear();
  }

  start(): void {
    if (this.tickHandle !== null) return;
    this.lastTickAt = performance.now();
    this.tickHandle = window.setInterval(() => this.onTick(), 100);
    // Propose quickly in slot 1 so the network feels alive immediately
    const initialDelay = window.setTimeout(() => {
      this.timers.delete(initialDelay);
      if (this.running && !this.slotProposed) {
        this.slotProposed = true;
        this.proposeCurrentSlot();
      }
    }, 650);
    this.timers.add(initialDelay);
    this.emit(true);
  }

  destroy(): void {
    if (this.tickHandle !== null) {
      window.clearInterval(this.tickHandle);
      this.tickHandle = null;
    }
    this.clearTimers();
  }

  subscribe(listener: (snap: NetworkSnapshot) => void): () => void {
    this.listeners.add(listener);
    listener(this.getSnapshot());
    return () => {
      this.listeners.delete(listener);
    };
  }

  private emit(force = false): void {
    const now = performance.now();
    if (!force && now - this.lastEmitAt < 80) return;
    this.lastEmitAt = now;
    const snap = this.getSnapshot();
    for (const listener of this.listeners) listener(snap);
  }

  private getSlotDurationMs(): number {
    return (this.config.slotDurationSec * 1000) / this.config.speedMultiplier;
  }

  private getCurrentProposer(): NodeId {
    // Pick proposer based on the highest finalized chain tip visible among online nodes
    const tip = this.getReferenceChain();
    const last = tip[tip.length - 1];
    // Use majority/consensus stakes from node A or first online node
    const refNode = this.getReferenceNode();
    return selectProposer(last.hash, this.currentSlot, refNode.stakes);
  }

  private getReferenceNode(): NodeState {
    let best = this.nodes.A;
    for (const id of NODE_IDS) {
      if (this.nodes[id].online && this.nodes[id].chain.length >= best.chain.length) {
        best = this.nodes[id];
      }
    }
    return best;
  }

  private getReferenceChain(): Block[] {
    return this.getReferenceNode().chain;
  }

  getSnapshot(): NetworkSnapshot {
    const now = performance.now();
    const activePackets = this.packets.filter((p) => now - p.startedAt < p.durationMs + 120);
    this.packets = activePackets;

    return {
      validators: this.validators,
      nodes: {
        A: { ...this.nodes.A, chain: [...this.nodes.A.chain], mempool: [...this.nodes.A.mempool] },
        B: { ...this.nodes.B, chain: [...this.nodes.B.chain], mempool: [...this.nodes.B.mempool] },
        C: { ...this.nodes.C, chain: [...this.nodes.C.chain], mempool: [...this.nodes.C.mempool] },
        D: { ...this.nodes.D, chain: [...this.nodes.D.chain], mempool: [...this.nodes.D.mempool] },
      },
      links: { ...this.links },
      currentSlot: this.currentSlot,
      slotElapsedMs: this.slotElapsedMs,
      slotDurationMs: this.getSlotDurationMs(),
      currentProposer: this.getCurrentProposer(),
      running: this.running,
      config: { ...this.config },
      packets: [...activePackets],
      logs: [...this.logs],
      stats: { ...this.stats },
    };
  }

  private addLog(
    kind: NetworkLogEntry['kind'],
    summary: string,
    detail?: string,
    from?: NodeId,
    to?: NodeId | 'ALL',
  ): void {
    this.logs.unshift({
      id: uid('log'),
      time: formatClock(),
      kind,
      from,
      to,
      summary,
      detail,
    });
    if (this.logs.length > 90) {
      this.logs = this.logs.slice(0, 90);
    }
  }

  private onTick(): void {
    const now = performance.now();
    const dt = now - this.lastTickAt;
    this.lastTickAt = now;

    if (!this.running) {
      return;
    }

    const duration = this.getSlotDurationMs();
    this.slotElapsedMs += dt;

    // Trigger block proposal near the start of each slot (12% into the slot)
    if (!this.slotProposed && this.slotElapsedMs >= duration * 0.12) {
      this.slotProposed = true;
      this.proposeCurrentSlot();
    }

    if (this.slotElapsedMs >= duration) {
      this.advanceSlot();
    }

    this.emit(false);
  }

  private advanceSlot(): void {
    this.currentSlot += 1;
    this.slotElapsedMs = 0;
    this.slotProposed = false;
    // Periodically trigger sync checks for lagging online nodes
    for (const id of NODE_IDS) {
      if (this.nodes[id].online) {
        this.requestSyncFromPeers(id);
      }
    }
    this.emit(true);
  }

  // ============================================================================
  // Asynchronous message transport (asyncio TCP JSON-lines simulation)
  // ============================================================================

  private sendAsync(
    from: NodeId,
    to: NodeId,
    kind: PacketKind,
    summary: string,
    onDeliver: () => void,
  ): void {
    if (from === to) {
      onDeliver();
      return;
    }
    const connected =
      this.nodes[from].online &&
      this.nodes[to].online &&
      this.links[linkKey(from, to)] === true;
    const randomDrop = Math.random() * 100 < this.config.dropRatePct;
    const dropped = !connected || randomDrop;

    const jitter = Math.random() * 110;
    const visualDuration = Math.max(240, Math.min(950, this.config.latencyMs + jitter));

    const packet: PacketInFlight = {
      id: uid('pkt'),
      from,
      to,
      kind,
      summary,
      startedAt: performance.now(),
      durationMs: visualDuration,
      dropped,
    };
    this.packets.push(packet);

    if (dropped) {
      this.stats.droppedPackets += 1;
      if (randomDrop && connected) {
        this.addLog(
          'REJECT',
          `Потерян пакет ${kind}: ${from} → ${to}`,
          'Симуляция потери пакетов',
          from,
          to,
        );
      }
      this.emit(false);
      return;
    }

    const handle = window.setTimeout(() => {
      this.timers.delete(handle);
      if (!this.nodes[to].online || this.links[linkKey(from, to)] !== true) {
        this.stats.droppedPackets += 1;
        return;
      }
      this.stats.deliveredPackets += 1;
      onDeliver();
      this.emit(true);
    }, visualDuration);
    this.timers.add(handle);
  }

  private broadcast(
    from: NodeId,
    kind: PacketKind,
    summary: string,
    onDeliver: (target: NodeId) => void,
  ): void {
    for (const target of NODE_IDS) {
      if (target === from) continue;
      this.sendAsync(from, target, kind, summary, () => onDeliver(target));
    }
  }

  // ============================================================================
  // PoS/BFT Consensus Handlers
  // ============================================================================

  private proposeCurrentSlot(): void {
    const proposerId = this.getCurrentProposer();
    const node = this.nodes[proposerId];
    if (!node.online) {
      this.addLog(
        'SYSTEM',
        `Слот #${this.currentSlot}: автор ${proposerId} не в сети — слот пропущен`,
        'Ожидается следующий слот',
      );
      this.emit(true);
      return;
    }

    const prev = node.chain[node.chain.length - 1];
    const height = prev.height + 1;
    const validTxs = this.selectValidMempoolTxs(node);
    const evidence = [...node.pendingEvidence];

    const header = {
      height,
      slot: this.currentSlot,
      prevHash: prev.hash,
      merkleRoot: computeMerkleRoot(validTxs.map((t) => t.id)),
      timestamp: Math.floor(Date.now() / 1000),
      proposer: proposerId,
    };
    const payload = blockHeaderPayload(header, evidence.length);
    const hash = sha256Hex(payload);
    const proposerSig = ed25519Sign(this.validators[proposerId].seedHex, payload);

    const block: Block = {
      ...header,
      proposerPubKey: this.validators[proposerId].pubKey,
      proposerSig,
      txs: validTxs,
      evidence,
      votes: [],
      stakeVoted: 0,
      totalStakeAtSlot: totalActiveStake(node.stakes),
      hash,
    };

    node.lastAction = `Предложил блок #${height} (слот #${this.currentSlot})`;
    this.addLog(
      'PROPOSE',
      `Узел ${proposerId} предложил блок #${height}`,
      `Слот #${this.currentSlot} · ${validTxs.length} tx · ${evidence.length} штраф.`,
      proposerId,
      'ALL',
    );

    // Local delivery + async broadcast
    this.handleProposal(proposerId, structuredClone(block));
    this.broadcast(proposerId, 'PROPOSE', `BLK #${height}`, (target) => {
      this.handleProposal(target, structuredClone(block));
    });
  }

  private selectValidMempoolTxs(node: NodeState): Transaction[] {
    const tempBalances = { ...node.balances };
    const tempNonces = { ...node.nonces };
    const picked: Transaction[] = [];
    const sorted = [...node.mempool].sort((a, b) => a.nonce - b.nonce || b.fee - a.fee);
    for (const tx of sorted) {
      if (picked.length >= 6) break;
      const sender = this.validators[tx.from];
      if (!sender) continue;
      if (!ed25519Verify(sender.pubKey, txPayload(tx), tx.signature)) continue;
      if (tx.nonce !== tempNonces[tx.from]) continue;
      if (tempBalances[tx.from] < tx.amount + tx.fee) continue;
      tempBalances[tx.from] -= tx.amount + tx.fee;
      tempBalances[tx.to] += tx.amount;
      tempNonces[tx.from] += 1;
      picked.push(tx);
    }
    return picked;
  }

  private handleProposal(nodeId: NodeId, block: Block): void {
    const node = this.nodes[nodeId];
    if (!node.online) return;

    const prev = node.chain[node.chain.length - 1];
    if (block.height !== prev.height + 1 || block.prevHash !== prev.hash) {
      if (block.height > prev.height + 1) {
        this.requestSyncFromPeers(nodeId);
      }
      return;
    }

    const expectedProposer = selectProposer(prev.hash, block.slot, node.stakes);
    const propCfg = this.validators[block.proposer];
    const headerPayload = blockHeaderPayload(block, block.evidence.length);
    if (
      block.proposer !== expectedProposer ||
      !propCfg ||
      !ed25519Verify(propCfg.pubKey, headerPayload, block.proposerSig)
    ) {
      this.addLog('REJECT', `Узел ${nodeId} отклонил блок #${block.height}: неверный автор`, undefined, nodeId);
      return;
    }

    if (computeMerkleRoot(block.txs.map((t) => t.id)) !== block.merkleRoot) {
      this.addLog('REJECT', `Узел ${nodeId} отклонил блок #${block.height}: неверный Merkle root`, undefined, nodeId);
      return;
    }

    if (node.votesCastBySlot[block.slot]) {
      return; // Already voted honestly in this slot
    }

    node.pendingProposal = block;
    node.pendingVotes[block.hash] = node.pendingVotes[block.hash] ?? {};

    // Sign and cast Ed25519 vote
    const vote: Vote = {
      slot: block.slot,
      height: block.height,
      blockHash: block.hash,
      voter: nodeId,
      pubKey: this.validators[nodeId].pubKey,
      signature: ed25519Sign(
        this.validators[nodeId].seedHex,
        votePayload(block.slot, block.height, block.hash),
      ),
    };

    node.votesCastBySlot[block.slot] = vote;
    node.lastAction = `Проголосовал за блок #${block.height}`;
    this.handleVote(nodeId, vote);
    this.broadcast(nodeId, 'VOTE', `VOTE #${block.height}`, (target) => {
      this.handleVote(target, vote);
    });
  }

  private handleVote(nodeId: NodeId, vote: Vote): void {
    const node = this.nodes[nodeId];
    if (!node.online) return;

    const voterCfg = this.validators[vote.voter];
    if (
      !voterCfg ||
      !ed25519Verify(
        voterCfg.pubKey,
        votePayload(vote.slot, vote.height, vote.blockHash),
        vote.signature,
      )
    ) {
      this.addLog('REJECT', `Узел ${nodeId} отклонил поддельный голос от ${vote.voter}`, undefined, nodeId);
      return;
    }

    // Check for equivocation (double voting) against any previously seen vote for the same slot
    for (const votersMap of Object.values(node.pendingVotes)) {
      const prior = votersMap[vote.voter];
      if (prior && prior.slot === vote.slot && prior.blockHash !== vote.blockHash) {
        const evidenceId = sha256Hex(`SLASH|${vote.voter}|${vote.slot}|${prior.blockHash}|${vote.blockHash}`);
        if (!node.pendingEvidence.some((e) => e.id === evidenceId)) {
          const penalty = Math.max(5, Math.ceil((node.stakes[vote.voter] ?? 0) * 0.5));
          const ev: SlashEvidence = {
            id: evidenceId,
            offender: vote.voter,
            slot: vote.slot,
            height: vote.height,
            vote1: prior,
            vote2: vote,
            penalty,
          };
          if (verifyEvidence(ev, this.validators)) {
            node.pendingEvidence.push(ev);
            node.lastAction = `Зафиксировано двойное голосование ${vote.voter}`;
            this.stats.slashingEvents += 1;
            this.addLog(
              'SLASH',
              `Узел ${nodeId} выявил двойное голосование ${vote.voter}!`,
              `Слот #${vote.slot} · штраф -${penalty} TC включён в следующий блок`,
              nodeId,
            );
          }
        }
      }
    }

    if (!node.pendingVotes[vote.blockHash]) {
      node.pendingVotes[vote.blockHash] = {};
    }
    node.pendingVotes[vote.blockHash][vote.voter] = vote;

    const proposal = node.pendingProposal;
    if (!proposal || proposal.hash !== vote.blockHash) return;
    if (node.chain.some((b) => b.hash === proposal.hash)) return;

    const total = totalActiveStake(node.stakes);
    const needed = quorumThreshold(total);
    const collectedVotes = Object.values(node.pendingVotes[proposal.hash] ?? {}).filter(
      (v): v is Vote => v !== undefined,
    );
    const stakeVoted = collectedVotes.reduce((sum, v) => sum + (node.stakes[v.voter] ?? 0), 0);

    if (stakeVoted >= needed) {
      const finalized: Block = {
        ...structuredClone(proposal),
        votes: collectedVotes,
        stakeVoted,
        totalStakeAtSlot: total,
      };
      this.applyBlockToNode(node, finalized);
      if (node.id === this.getReferenceNode().id) {
        const alreadyLogged = this.logs.some(
          (l) => l.kind === 'FINALIZE' && l.summary.includes(`#${finalized.height} `),
        );
        if (!alreadyLogged) {
          this.stats.finalizedBlocks = Math.max(this.stats.finalizedBlocks, finalized.height);
          this.addLog(
            'FINALIZE',
            `Блок #${finalized.height} финализирован (${stakeVoted}/${total} TC)`,
            `Порог > ⅔: ${needed} TC · ${finalized.txs.length} tx · автор ${finalized.proposer}`,
          );
        }
      }
    }
  }

  private applyBlockToNode(node: NodeState, block: Block): void {
    const prev = node.chain[node.chain.length - 1];
    if (block.height !== prev.height + 1 || block.prevHash !== prev.hash) return;

    const committedIds = new Set(block.txs.map((t) => t.id));
    for (const tx of block.txs) {
      node.balances[tx.from] -= tx.amount + tx.fee;
      node.balances[tx.to] += tx.amount;
      node.balances[block.proposer] += tx.fee;
      node.nonces[tx.from] += 1;
    }

    for (const ev of block.evidence) {
      if (verifyEvidence(ev, this.validators)) {
        node.stakes[ev.offender] = Math.max(0, node.stakes[ev.offender] - ev.penalty);
        node.slashedCount[ev.offender] += 1;
        if (node.stakes[ev.offender] === 0) {
          node.jailed[ev.offender] = true;
        }
      }
    }

    node.chain.push(block);
    node.mempool = node.mempool.filter((t) => !committedIds.has(t.id));
    node.pendingEvidence = node.pendingEvidence.filter(
      (e) => !block.evidence.some((be) => be.id === e.id),
    );
    node.pendingProposal = null;
    node.lastAction = `Принят блок #${block.height} (${block.stakeVoted}/${block.totalStakeAtSlot} TC)`;
  }

  private requestSyncFromPeers(nodeId: NodeId): void {
    const node = this.nodes[nodeId];
    if (!node.online) return;
    const myHeight = node.chain.length - 1;
    this.broadcast(nodeId, 'SYNC_REQ', `H=${myHeight}`, (peerId) => {
      const peer = this.nodes[peerId];
      if (!peer.online) return;
      const peerHeight = peer.chain.length - 1;
      if (peerHeight > myHeight) {
        const snapshotChain = structuredClone(peer.chain);
        this.sendAsync(peerId, nodeId, 'SYNC_RESP', `H=${peerHeight}`, () => {
          this.handleSyncResponse(nodeId, snapshotChain);
        });
      }
    });
  }

  private handleSyncResponse(nodeId: NodeId, incomingChain: Block[]): void {
    const node = this.nodes[nodeId];
    if (!node.online) return;
    if (incomingChain.length <= node.chain.length) return;

    const report = verifyFullChain(incomingChain, this.validators);
    if (!report.passed) {
      this.addLog(
        'REJECT',
        `Узел ${nodeId} отклонил SYNC: проверка истории не пройдена`,
        undefined,
        nodeId,
      );
      return;
    }

    // Rebuild node state from verified chain
    const balances = {} as Record<NodeId, number>;
    const stakes = {} as Record<NodeId, number>;
    const nonces = {} as Record<NodeId, number>;
    const slashedCount = {} as Record<NodeId, number>;
    const jailed = {} as Record<NodeId, boolean>;
    for (const id of NODE_IDS) {
      balances[id] = this.validators[id].initialBalance;
      stakes[id] = this.validators[id].initialStake;
      nonces[id] = 0;
      slashedCount[id] = 0;
      jailed[id] = false;
    }
    for (let i = 1; i < incomingChain.length; i++) {
      const b = incomingChain[i];
      for (const tx of b.txs) {
        balances[tx.from] -= tx.amount + tx.fee;
        balances[tx.to] += tx.amount;
        balances[b.proposer] += tx.fee;
        nonces[tx.from] += 1;
      }
      for (const ev of b.evidence) {
        stakes[ev.offender] = Math.max(0, stakes[ev.offender] - ev.penalty);
        slashedCount[ev.offender] += 1;
        if (stakes[ev.offender] === 0) jailed[ev.offender] = true;
      }
    }

    const committed = new Set(incomingChain.flatMap((b) => b.txs.map((t) => t.id)));
    node.chain = incomingChain;
    node.balances = balances;
    node.stakes = stakes;
    node.nonces = nonces;
    node.slashedCount = slashedCount;
    node.jailed = jailed;
    node.mempool = node.mempool.filter((t) => !committed.has(t.id));
    node.pendingProposal = null;
    node.lastAction = `Синхронизирован до блока #${incomingChain.length - 1}`;

    this.addLog(
      'SYNC_RESP',
      `Узел ${nodeId} догнал цепь до блока #${incomingChain.length - 1}`,
      `Повторная проверка ${incomingChain.length} блоков пройдена`,
      undefined,
      nodeId,
    );
  }

  // ============================================================================
  // Public Interactive Controls
  // ============================================================================

  setRunning(running: boolean): void {
    this.running = running;
    this.lastTickAt = performance.now();
    this.addLog('SYSTEM', running ? 'Консенсус запущен' : 'Консенсус на паузе');
    this.emit(true);
  }

  stepSlotNow(): void {
    if (!this.slotProposed) {
      this.slotProposed = true;
      this.proposeCurrentSlot();
    } else {
      this.advanceSlot();
      this.slotProposed = true;
      this.proposeCurrentSlot();
    }
    this.emit(true);
  }

  updateConfig(partial: Partial<NetworkConfig>): void {
    this.config = { ...this.config, ...partial };
    this.emit(true);
  }

  toggleLink(a: NodeId, b: NodeId): void {
    const key = linkKey(a, b);
    const next = !this.links[key];
    this.links[key] = next;
    this.addLog(
      'SYSTEM',
      next ? `Связь ${a} ↔ ${b} восстановлена` : `Связь ${a} ↔ ${b} разорвана`,
      `TCP ${this.validators[a].port} ↔ ${this.validators[b].port}`,
    );
    if (next) {
      this.requestSyncFromPeers(a);
      this.requestSyncFromPeers(b);
    }
    this.emit(true);
  }

  toggleNodeOnline(id: NodeId): void {
    const node = this.nodes[id];
    node.online = !node.online;
    node.lastAction = node.online ? 'Вернулся в сеть, запрос синхронизации' : 'Отключён вручную';
    this.addLog(
      'SYSTEM',
      node.online ? `Узел ${id} (:${this.validators[id].port}) снова в сети` : `Узел ${id} (:${this.validators[id].port}) отключён`,
    );
    if (node.online) {
      this.requestSyncFromPeers(id);
    }
    this.emit(true);
  }

  applyScenarioSplit2v2(): void {
    for (const k of allLinkKeys()) this.links[k] = true;
    for (const id of NODE_IDS) this.nodes[id].online = true;
    // Cut links between {A, B} and {C, D}
    this.links[linkKey('A', 'C')] = false;
    this.links[linkKey('A', 'D')] = false;
    this.links[linkKey('B', 'C')] = false;
    this.links[linkKey('B', 'D')] = false;
    this.addLog(
      'SYSTEM',
      'Разделение сети 2+2: [A, B] vs [C, D]',
      'Обе стороны имеют < 67 TC залога — финализация безопасно останавливается',
    );
    this.emit(true);
  }

  applyScenarioIsolateD(): void {
    for (const k of allLinkKeys()) this.links[k] = true;
    for (const id of NODE_IDS) this.nodes[id].online = true;
    this.links[linkKey('A', 'D')] = false;
    this.links[linkKey('B', 'D')] = false;
    this.links[linkKey('C', 'D')] = false;
    this.addLog(
      'SYSTEM',
      'Узел D изолирован от сети',
      'У [A, B, C] остаётся 85 TC (> 66 TC) — цепь продолжает расти',
    );
    this.emit(true);
  }

  healNetwork(): void {
    for (const k of allLinkKeys()) this.links[k] = true;
    for (const id of NODE_IDS) this.nodes[id].online = true;
    this.addLog('SYSTEM', 'Сеть полностью восстановлена (все 6 TCP-связей активны)');
    for (const id of NODE_IDS) this.requestSyncFromPeers(id);
    this.emit(true);
  }

  submitTransaction(from: NodeId, to: NodeId, amount: number, fee = 1): { ok: boolean; message: string; tx?: Transaction } {
    const senderNode = this.nodes[from];
    if (!senderNode.online) {
      return { ok: false, message: `Узел ${from} сейчас не в сети` };
    }
    if (from === to) {
      return { ok: false, message: 'Отправитель и получатель совпадают' };
    }
    if (!Number.isFinite(amount) || amount <= 0) {
      return { ok: false, message: 'Сумма должна быть больше нуля' };
    }
    const pendingFromCount = senderNode.mempool.filter((t) => t.from === from).length;
    const nonce = senderNode.nonces[from] + pendingFromCount;
    const tx = signTransaction(this.validators[from], to, Math.floor(amount), nonce, fee);

    if (senderNode.balances[from] < tx.amount + tx.fee) {
      this.stats.rejectedTxs += 1;
      this.addLog('REJECT', `Недостаточно средств для ${from} → ${to} (${amount} TC)`, `Баланс: ${senderNode.balances[from]} TC`, from);
      this.emit(true);
      return { ok: false, message: `Недостаточно средств у ${from}` };
    }

    this.receiveTx(from, tx);
    this.broadcast(from, 'TX', `${from}→${to} ${tx.amount}`, (target) => {
      this.receiveTx(target, tx);
    });
    this.addLog(
      'TX',
      `Транзакция ${from} → ${to}: ${tx.amount} TC (nonce ${nonce})`,
      `Комиссия ${fee} TC · Ed25519: ${tx.signature.slice(0, 12)}…`,
      from,
      'ALL',
    );
    this.emit(true);
    return { ok: true, message: `Транзакция ${tx.id.slice(0, 8)}… отправлена в сеть`, tx };
  }

  private receiveTx(nodeId: NodeId, tx: Transaction): void {
    const node = this.nodes[nodeId];
    if (!node.online) return;
    if (node.mempool.some((t) => t.id === tx.id)) return;

    const senderCfg = this.validators[tx.from];
    if (!senderCfg || !ed25519Verify(senderCfg.pubKey, txPayload(tx), tx.signature)) {
      this.stats.rejectedTxs += 1;
      this.addLog('REJECT', `Узел ${nodeId} отклонил tx с неверной подписью Ed25519`, undefined, nodeId);
      return;
    }

    // Double-spend protection: reject conflicting transaction with identical (from, nonce)
    const conflict = node.mempool.find((t) => t.from === tx.from && t.nonce === tx.nonce && t.id !== tx.id);
    if (conflict) {
      this.stats.rejectedTxs += 1;
      node.lastAction = `Отклонена двойная трата ${tx.from} (nonce ${tx.nonce})`;
      this.addLog(
        'REJECT',
        `Узел ${nodeId} заблокировал двойную трату ${tx.from}`,
        `Конфликт nonce ${tx.nonce}: уже принята ${conflict.from}→${conflict.to} (${conflict.amount} TC)`,
        nodeId,
      );
      return;
    }

    if (tx.nonce < node.nonces[tx.from]) {
      this.stats.rejectedTxs += 1;
      return;
    }

    node.mempool.push(tx);
  }

  /**
   * Demonstrates double-spend protection: crafts two conflicting Ed25519-signed
   * transactions from the same sender with the exact same nonce and broadcasts both.
   */
  triggerDoubleSpendDemo(attacker: NodeId = 'A'): void {
    const node = this.nodes[attacker];
    const nonce = node.nonces[attacker];
    const other1: NodeId = attacker === 'B' ? 'C' : 'B';
    const other2: NodeId = attacker === 'D' ? 'C' : 'D';
    const nowSec = Math.floor(Date.now() / 1000);
    const txA = signTransaction(this.validators[attacker], other1, 15, nonce, 1, nowSec);
    const txB = signTransaction(this.validators[attacker], other2, 15, nonce, 1, nowSec);

    this.addLog(
      'SYSTEM',
      `Атака двойной траты от ${attacker} (nonce ${nonce})`,
      `Два конфликтующих перевода: ${attacker}→${other1} (15 TC) и ${attacker}→${other2} (15 TC)`,
      attacker,
      'ALL',
    );

    this.receiveTx(attacker, txA);
    this.broadcast(attacker, 'TX', `TX1 n=${nonce}`, (t) => this.receiveTx(t, txA));
    const h = window.setTimeout(() => {
      this.timers.delete(h);
      this.receiveTx(attacker, txB);
      this.broadcast(attacker, 'TX', `DUP n=${nonce}`, (t) => this.receiveTx(t, txB));
      this.emit(true);
    }, 180);
    this.timers.add(h);
    this.emit(true);
  }

  /**
   * Demonstrates equivocation detection & slashing: forces a validator to sign
   * two conflicting Ed25519 votes for the same slot & height and broadcasts the evil vote.
   */
  triggerDoubleVoteDemo(offender: NodeId): void {
    const offenderCfg = this.validators[offender];
    const refChain = this.getReferenceChain();
    const height = refChain.length;
    const slot = this.currentSlot;

    const realHash =
      this.nodes[offender].pendingProposal?.hash ??
      sha256Hex(`REAL|${slot}|${height}|${refChain[refChain.length - 1].hash}`);
    const forkHash = sha256Hex(`FORK_EVIL|${slot}|${height}|${Date.now()}`);

    const vote1: Vote = {
      slot,
      height,
      blockHash: realHash,
      voter: offender,
      pubKey: offenderCfg.pubKey,
      signature: ed25519Sign(offenderCfg.seedHex, votePayload(slot, height, realHash)),
    };
    const vote2: Vote = {
      slot,
      height,
      blockHash: forkHash,
      voter: offender,
      pubKey: offenderCfg.pubKey,
      signature: ed25519Sign(offenderCfg.seedHex, votePayload(slot, height, forkHash)),
    };

    this.addLog(
      'SLASH',
      `Симуляция двойного голосования узлом ${offender}`,
      `Две разные подписи Ed25519 за слот #${slot} (высота #${height})`,
      offender,
      'ALL',
    );

    this.broadcast(offender, 'VOTE', `V1 #${height}`, (target) => {
      this.handleVote(target, vote1);
    });
    const h = window.setTimeout(() => {
      this.timers.delete(h);
      this.broadcast(offender, 'SLASH', `V2 #${height}`, (target) => {
        this.handleVote(target, vote2);
      });
      this.emit(true);
    }, 220);
    this.timers.add(h);
    this.emit(true);
  }

  verifyNodeChain(nodeId: NodeId): VerificationReport {
    return verifyFullChain(this.nodes[nodeId].chain, this.validators);
  }

  exportLedgerJson(nodeId: NodeId): string {
    return JSON.stringify(
      {
        network: 'timechain-4node-pos-bft',
        exportedAt: new Date().toISOString(),
        nodeId,
        validators: NODE_IDS.map((id) => ({
          id,
          port: this.validators[id].port,
          pubKey: this.validators[id].pubKey,
          initialBalance: this.validators[id].initialBalance,
          initialStake: this.validators[id].initialStake,
        })),
        chain: this.nodes[nodeId].chain,
      },
      null,
      2,
    );
  }

  reset(): void {
    this.initNetworkState();
    this.emit(true);
  }
}
