/**
 * Ready-to-run pure-Python 3 (zero external dependencies) 4-node asyncio TCP network.
 * Users can copy or download timechain_net.py directly from the app.
 */

export const PYTHON_FILENAME = 'timechain_net.py';

export const PYTHON_SOURCE = `#!/usr/bin/env python3
"""
timechain_net.py — 4 узла Timechain, соединённые по TCP через asyncio.
Без сторонних библиотек: только стандартная библиотека Python 3.9+.

Запуск всех 4 узлов в одном окне терминала:
  python3 timechain_net.py --cluster

Отдельный запуск по разным окнам / устройствам:
  python3 timechain_net.py --node A --host 127.0.0.1 --port 9001
  python3 timechain_net.py --node B --host 127.0.0.1 --port 9002
  python3 timechain_net.py --node C --host 127.0.0.1 --port 9003
  python3 timechain_net.py --node D --host 127.0.0.1 --port 9004

Самопроверка Ed25519 по вектору RFC 8032:
  python3 timechain_net.py --selftest
"""

from __future__ import annotations

import argparse
import asyncio
import hashlib
import json
import time
from dataclasses import asdict, dataclass, field
from pathlib import Path
from typing import Dict, List, Optional, Tuple


# =============================================================================
# 1. Чистый Ed25519 (RFC 8032) + SHA-256 + дерево Меркла
# =============================================================================

P = 2**255 - 19
L = 2**252 + 27742317777372353535851937790883648493
D = (-121665 * pow(121666, P - 2, P)) % P
I = pow(2, (P - 1) // 4, P)


def _recover_x(y: int, sign: int) -> Optional[int]:
    if y >= P:
        return None
    y2 = (y * y) % P
    x2 = ((y2 - 1) * pow((D * y2 + 1) % P, P - 2, P)) % P
    if x2 == 0:
        return 0 if sign == 0 else None
    x = pow(x2, (P + 3) // 8, P)
    if (x * x - x2) % P != 0:
        x = (x * I) % P
    if (x * x - x2) % P != 0:
        return None
    if (x & 1) != sign:
        x = P - x
    return x


GY = (4 * pow(5, P - 2, P)) % P
GX = _recover_x(GY, 0)
assert GX is not None
G = (GX, GY, 1, (GX * GY) % P)
NEUTRAL = (0, 1, 1, 0)


def _point_add(p: Tuple[int, ...], q: Tuple[int, ...]) -> Tuple[int, ...]:
    x1, y1, z1, t1 = p
    x2, y2, z2, t2 = q
    a = ((y1 - x1) * (y2 - x2)) % P
    b = ((y1 + x1) * (y2 + x2)) % P
    c = (t1 * 2 * D * t2) % P
    d = (z1 * 2 * z2) % P
    e = (b - a) % P
    f = (d - c) % P
    g = (d + c) % P
    h = (b + a) % P
    return ((e * f) % P, (g * h) % P, (f * g) % P, (e * h) % P)


def _point_mul(s: int, p: Tuple[int, ...]) -> Tuple[int, ...]:
    q = NEUTRAL
    while s > 0:
        if s & 1:
            q = _point_add(q, p)
        p = _point_add(p, p)
        s >>= 1
    return q


def _point_eq(p: Tuple[int, ...], q: Tuple[int, ...]) -> bool:
    return (p[0] * q[2] - q[0] * p[2]) % P == 0 and (p[1] * q[2] - q[1] * p[2]) % P == 0


def _encode_point(p: Tuple[int, ...]) -> bytes:
    z_inv = pow(p[2], P - 2, P)
    x = (p[0] * z_inv) % P
    y = (p[1] * z_inv) % P
    out = bytearray(y.to_bytes(32, "little"))
    if x & 1:
        out[31] |= 0x80
    return bytes(out)


def _decode_point(raw: bytes) -> Optional[Tuple[int, ...]]:
    if len(raw) != 32:
        return None
    y = int.from_bytes(raw, "little") & ((1 << 255) - 1)
    sign = raw[31] >> 7
    x = _recover_x(y, sign)
    if x is None:
        return None
    return (x, y, 1, (x * y) % P)


def _secret_expand(seed: bytes) -> Tuple[int, bytes]:
    h = bytearray(hashlib.sha512(seed).digest())
    h[0] &= 248
    h[31] &= 127
    h[31] |= 64
    return int.from_bytes(h[:32], "little"), bytes(h[32:])


def ed25519_pubkey(seed_hex: str) -> str:
    scalar, _ = _secret_expand(bytes.fromhex(seed_hex))
    return _encode_point(_point_mul(scalar, G)).hex()


def ed25519_sign(seed_hex: str, message: bytes) -> str:
    scalar, prefix = _secret_expand(bytes.fromhex(seed_hex))
    pub = _encode_point(_point_mul(scalar, G))
    r = int.from_bytes(hashlib.sha512(prefix + message).digest(), "little") % L
    R = _encode_point(_point_mul(r, G))
    k = int.from_bytes(hashlib.sha512(R + pub + message).digest(), "little") % L
    s = (r + k * scalar) % L
    return (R + s.to_bytes(32, "little")).hex()


def ed25519_verify(pub_hex: str, message: bytes, sig_hex: str) -> bool:
    try:
        pub = bytes.fromhex(pub_hex)
        sig = bytes.fromhex(sig_hex)
        if len(pub) != 32 or len(sig) != 64:
            return False
        A = _decode_point(pub)
        R = _decode_point(sig[:32])
        if A is None or R is None:
            return False
        s = int.from_bytes(sig[32:], "little")
        if s >= L:
            return False
        k = int.from_bytes(hashlib.sha512(sig[:32] + pub + message).digest(), "little") % L
        return _point_eq(_point_mul(s, G), _point_add(R, _point_mul(k, A)))
    except Exception:
        return False


def sha256_hex(data: str) -> str:
    return hashlib.sha256(data.encode("utf-8")).hexdigest()


def merkle_root(tx_ids: List[str]) -> str:
    if not tx_ids:
        return sha256_hex("EMPTY_MERKLE")
    level = [sha256_hex(f"L:{t}") for t in tx_ids]
    while len(level) > 1:
        nxt = []
        for i in range(0, len(level), 2):
            left = level[i]
            right = level[i + 1] if i + 1 < len(level) else left
            nxt.append(sha256_hex(f"N:{left}:{right}"))
        level = nxt
    return level[0]


def run_rfc8032_selftest() -> bool:
    seed = "9d61b19deffd5a60ba844af492ec2cc44449c5697b326919703bac031cae7f60"
    exp_pub = "d75a980182b10ab7d54bfed3c964073a0ee172f3daa62325af021a68f707511a"
    exp_sig = (
        "e5564300c360ac729086e2cc806e828a84877f1eb8e5d974d873e06522490155"
        "5fb8821590a33bacc61e39701cf9b46bd25bf5f0595bbe24655141438e7a100b"
    )
    pub = ed25519_pubkey(seed)
    sig = ed25519_sign(seed, b"")
    ok = (
        pub == exp_pub
        and sig == exp_sig
        and ed25519_verify(pub, b"", sig)
        and not ed25519_verify(pub, b"x", sig)
    )
    print(f"RFC 8032 Test Vector #1: {'PASS' if ok else 'FAIL'}")
    return ok


# =============================================================================
# 2. Конфигурация 4 валидаторов и структуры протокола
# =============================================================================

DEFAULT_PEERS = {
    "A": ("127.0.0.1", 9001, 120, 35),
    "B": ("127.0.0.1", 9002, 100, 30),
    "C": ("127.0.0.1", 9003, 90, 20),
    "D": ("127.0.0.1", 9004, 80, 15),
}

SLOT_SECONDS = 10


def validator_seed(node_id: str, port: int) -> str:
    return sha256_hex(f"timechain-seed-v1:validator-{node_id}-{port}")


VALIDATORS = {
    nid: {
        "id": nid,
        "host": host,
        "port": port,
        "seed": validator_seed(nid, port),
        "pub": ed25519_pubkey(validator_seed(nid, port)),
        "balance": bal,
        "stake": stake,
    }
    for nid, (host, port, bal, stake) in DEFAULT_PEERS.items()
}


def select_proposer(prev_hash: str, slot: int, stakes: Dict[str, int]) -> str:
    total = sum(max(0, v) for v in stakes.values())
    if total <= 0:
        return "A"
    val = int(sha256_hex(f"POS|{prev_hash}|{slot}")[:8], 16) % total
    acc = 0
    for nid in ("A", "B", "C", "D"):
        acc += max(0, stakes.get(nid, 0))
        if val < acc:
            return nid
    return "A"


def quorum_needed(stakes: Dict[str, int]) -> int:
    total = sum(max(0, v) for v in stakes.values())
    return (total * 2) // 3 + 1


def block_header_payload(height: int, slot: int, prev_hash: str, mroot: str, ts: int, proposer: str, ev_count: int) -> str:
    return f"BLK|{height}|{slot}|{prev_hash}|{mroot}|{ts}|{proposer}|{ev_count}"


def tx_payload(tx: dict) -> str:
    return f"TX|{tx['from']}|{tx['to']}|{tx['amount']}|{tx['fee']}|{tx['nonce']}|{tx['timestamp']}"


def vote_payload(slot: int, height: int, block_hash: str) -> str:
    return f"VOTE|{slot}|{height}|{block_hash}"


def make_genesis() -> dict:
    mroot = merkle_root([])
    payload = block_header_payload(0, 0, "0" * 64, mroot, 1766620800, "A", 0)
    bhash = sha256_hex(payload)
    votes = [
        {
            "slot": 0,
            "height": 0,
            "blockHash": bhash,
            "voter": nid,
            "signature": ed25519_sign(VALIDATORS[nid]["seed"], vote_payload(0, 0, bhash).encode()),
        }
        for nid in ("A", "B", "C", "D")
    ]
    return {
        "height": 0,
        "slot": 0,
        "prevHash": "0" * 64,
        "merkleRoot": mroot,
        "timestamp": 1766620800,
        "proposer": "A",
        "proposerSig": ed25519_sign(VALIDATORS["A"]["seed"], payload.encode()),
        "txs": [],
        "evidence": [],
        "votes": votes,
        "hash": bhash,
    }


def verify_chain(chain: List[dict]) -> bool:
    if not chain or chain[0]["height"] != 0:
        return False
    balances = {nid: VALIDATORS[nid]["balance"] for nid in VALIDATORS}
    stakes = {nid: VALIDATORS[nid]["stake"] for nid in VALIDATORS}
    nonces = {nid: 0 for nid in VALIDATORS}
    for i in range(1, len(chain)):
        blk = chain[i]
        prev = chain[i - 1]
        payload = block_header_payload(
            blk["height"], blk["slot"], blk["prevHash"], blk["merkleRoot"],
            blk["timestamp"], blk["proposer"], len(blk["evidence"]),
        )
        if blk["height"] != prev["height"] + 1 or blk["prevHash"] != prev["hash"]:
            return False
        if blk["hash"] != sha256_hex(payload):
            return False
        if merkle_root([t["id"] for t in blk["txs"]]) != blk["merkleRoot"]:
            return False
        if blk["proposer"] != select_proposer(prev["hash"], blk["slot"], stakes):
            return False
        if not ed25519_verify(VALIDATORS[blk["proposer"]]["pub"], payload.encode(), blk["proposerSig"]):
            return False
        for tx in blk["txs"]:
            tp = tx_payload(tx)
            if not ed25519_verify(VALIDATORS[tx["from"]]["pub"], tp.encode(), tx["signature"]):
                return False
            if tx["nonce"] != nonces[tx["from"]] or balances[tx["from"]] < tx["amount"] + tx["fee"]:
                return False
            balances[tx["from"]] -= tx["amount"] + tx["fee"]
            balances[tx["to"]] += tx["amount"]
            balances[blk["proposer"]] += tx["fee"]
            nonces[tx["from"]] += 1
        seen = set()
        voted_stake = 0
        for v in blk["votes"]:
            if v["voter"] in seen:
                continue
            seen.add(v["voter"])
            vp = vote_payload(v["slot"], v["height"], v["blockHash"])
            if v["blockHash"] != blk["hash"] or not ed25519_verify(VALIDATORS[v["voter"]]["pub"], vp.encode(), v["signature"]):
                return False
            voted_stake += stakes[v["voter"]]
        if voted_stake < quorum_needed(stakes):
            return False
        for ev in blk["evidence"]:
            offender = ev["offender"]
            v1, v2 = ev["vote1"], ev["vote2"]
            if v1["blockHash"] == v2["blockHash"] or v1["slot"] != v2["slot"]:
                return False
            if not ed25519_verify(VALIDATORS[offender]["pub"], vote_payload(v1["slot"], v1["height"], v1["blockHash"]).encode(), v1["signature"]):
                return False
            if not ed25519_verify(VALIDATORS[offender]["pub"], vote_payload(v2["slot"], v2["height"], v2["blockHash"]).encode(), v2["signature"]):
                return False
            stakes[offender] = max(0, stakes[offender] - ev["penalty"])
    return True


# =============================================================================
# 3. Асинхронный TCP-узел (JSON Lines поверх asyncio)
# =============================================================================

@dataclass
class TimechainNode:
    node_id: str
    host: str
    port: int
    data_dir: Path = Path("./chain_data")
    chain: List[dict] = field(default_factory=list)
    mempool: List[dict] = field(default_factory=list)
    pending_votes: Dict[str, Dict[str, dict]] = field(default_factory=dict)
    pending_proposal: Optional[dict] = None
    pending_evidence: List[dict] = field(default_factory=list)
    voted_slots: Dict[int, dict] = field(default_factory=dict)
    balances: Dict[str, int] = field(default_factory=dict)
    stakes: Dict[str, int] = field(default_factory=dict)
    nonces: Dict[str, int] = field(default_factory=dict)
    slot: int = 1
    server: Optional[asyncio.AbstractServer] = None

    def __post_init__(self) -> None:
        self.data_dir.mkdir(parents=True, exist_ok=True)
        self.ledger_path = self.data_dir / f"node_{self.node_id}.json"
        self.reset_state_from_chain(self._load_or_init_chain())

    def _load_or_init_chain(self) -> List[dict]:
        if self.ledger_path.exists():
            loaded = json.loads(self.ledger_path.read_text("utf-8"))
            if verify_chain(loaded):
                print(f"[{self.node_id}] Загружена и проверена история: {len(loaded)} блоков")
                return loaded
        genesis = make_genesis()
        self.ledger_path.write_text(json.dumps([genesis], indent=2), "utf-8")
        return [genesis]

    def reset_state_from_chain(self, chain: List[dict]) -> None:
        self.chain = chain
        self.balances = {nid: VALIDATORS[nid]["balance"] for nid in VALIDATORS}
        self.stakes = {nid: VALIDATORS[nid]["stake"] for nid in VALIDATORS}
        self.nonces = {nid: 0 for nid in VALIDATORS}
        for blk in chain[1:]:
            for tx in blk["txs"]:
                self.balances[tx["from"]] -= tx["amount"] + tx["fee"]
                self.balances[tx["to"]] += tx["amount"]
                self.balances[blk["proposer"]] += tx["fee"]
                self.nonces[tx["from"]] += 1
            for ev in blk["evidence"]:
                self.stakes[ev["offender"]] = max(0, self.stakes[ev["offender"]] - ev["penalty"])

    def save(self) -> None:
        self.ledger_path.write_text(json.dumps(self.chain, indent=2), "utf-8")

    async def send_msg(self, peer_id: str, msg: dict) -> None:
        peer = VALIDATORS[peer_id]
        try:
            reader, writer = await asyncio.wait_for(
                asyncio.open_connection(peer["host"], peer["port"]), timeout=1.5
            )
            writer.write((json.dumps(msg) + "\\n").encode("utf-8"))
            await writer.drain()
            writer.close()
            await writer.wait_closed()
        except Exception:
            pass  # Узел временно недоступен — догонит позже по SYNC_REQ

    async def broadcast(self, msg: dict) -> None:
        tasks = [self.send_msg(pid, msg) for pid in VALIDATORS if pid != self.node_id]
        await asyncio.gather(*tasks, return_exceptions=True)

    async def handle_client(self, reader: asyncio.StreamReader, writer: asyncio.StreamWriter) -> None:
        try:
            line = await asyncio.wait_for(reader.readline(), timeout=3.0)
            if not line:
                return
            msg = json.loads(line.decode("utf-8"))
            await self.handle_message(msg)
        except Exception as exc:
            print(f"[{self.node_id}] Ошибка входящего пакета: {exc}")
        finally:
            writer.close()
            await writer.wait_closed()

    async def handle_message(self, msg: dict) -> None:
        kind = msg.get("type")
        if kind == "TX":
            self.on_tx(msg["tx"])
        elif kind == "PROPOSE":
            await self.on_proposal(msg["block"])
        elif kind == "VOTE":
            self.on_vote(msg["vote"])
        elif kind == "SYNC_REQ":
            sender = msg["from"]
            if len(self.chain) - 1 > msg["height"]:
                await self.send_msg(sender, {"type": "SYNC_RESP", "chain": self.chain})
        elif kind == "SYNC_RESP":
            incoming = msg["chain"]
            if len(incoming) > len(self.chain) and verify_chain(incoming):
                self.reset_state_from_chain(incoming)
                self.save()
                print(f"[{self.node_id}] Синхронизирован до блока #{len(self.chain) - 1}")

    def on_tx(self, tx: dict) -> None:
        if any(t["id"] == tx["id"] for t in self.mempool):
            return
        if not ed25519_verify(VALIDATORS[tx["from"]]["pub"], tx_payload(tx).encode(), tx["signature"]):
            return
        if any(t["from"] == tx["from"] and t["nonce"] == tx["nonce"] for t in self.mempool):
            print(f"[{self.node_id}] Отклонена двойная трата от {tx['from']} (nonce {tx['nonce']})")
            return
        self.mempool.append(tx)

    async def on_proposal(self, blk: dict) -> None:
        prev = self.chain[-1]
        if blk["height"] > prev["height"] + 1:
            await self.broadcast({"type": "SYNC_REQ", "from": self.node_id, "height": prev["height"]})
            return
        if blk["height"] != prev["height"] + 1 or blk["prevHash"] != prev["hash"]:
            return
        expected = select_proposer(prev["hash"], blk["slot"], self.stakes)
        payload = block_header_payload(
            blk["height"], blk["slot"], blk["prevHash"], blk["merkleRoot"],
            blk["timestamp"], blk["proposer"], len(blk["evidence"]),
        )
        if blk["proposer"] != expected or not ed25519_verify(VALIDATORS[blk["proposer"]]["pub"], payload.encode(), blk["proposerSig"]):
            return
        if merkle_root([t["id"] for t in blk["txs"]]) != blk["merkleRoot"]:
            return
        if blk["slot"] in self.voted_slots:
            return
        self.pending_proposal = blk
        vote = {
            "slot": blk["slot"],
            "height": blk["height"],
            "blockHash": blk["hash"],
            "voter": self.node_id,
            "signature": ed25519_sign(
                VALIDATORS[self.node_id]["seed"],
                vote_payload(blk["slot"], blk["height"], blk["hash"]).encode(),
            ),
        }
        self.voted_slots[blk["slot"]] = vote
        self.on_vote(vote)
        await self.broadcast({"type": "VOTE", "vote": vote})

    def on_vote(self, vote: dict) -> None:
        voter = vote["voter"]
        if not ed25519_verify(
            VALIDATORS[voter]["pub"],
            vote_payload(vote["slot"], vote["height"], vote["blockHash"]).encode(),
            vote["signature"],
        ):
            return
        # Обнаружение двойного голосования (equivocation)
        for bh, voters in self.pending_votes.items():
            prev_vote = voters.get(voter)
            if prev_vote and prev_vote["slot"] == vote["slot"] and prev_vote["blockHash"] != vote["blockHash"]:
                penalty = max(5, (self.stakes[voter] + 1) // 2)
                self.pending_evidence.append({
                    "offender": voter,
                    "slot": vote["slot"],
                    "height": vote["height"],
                    "vote1": prev_vote,
                    "vote2": vote,
                    "penalty": penalty,
                })
                print(f"[{self.node_id}] ШТРАФ: {voter} проголосовал дважды в слоте #{vote['slot']} (-{penalty})")

        self.pending_votes.setdefault(vote["blockHash"], {})[voter] = vote
        prop = self.pending_proposal
        if not prop or prop["hash"] != vote["blockHash"]:
            return
        votes = list(self.pending_votes[prop["hash"]].values())
        voted_stake = sum(self.stakes[v["voter"]] for v in votes)
        if voted_stake >= quorum_needed(self.stakes):
            finalized = dict(prop)
            finalized["votes"] = votes
            self.chain.append(finalized)
            self.reset_state_from_chain(self.chain)
            self.save()
            committed = {t["id"] for t in finalized["txs"]}
            self.mempool = [t for t in self.mempool if t["id"] not in committed]
            self.pending_evidence.clear()
            self.pending_proposal = None
            print(f"[{self.node_id}] Финализирован блок #{finalized['height']} ({voted_stake}/{sum(self.stakes.values())})")

    async def slot_loop(self) -> None:
        while True:
            prev = self.chain[-1]
            proposer = select_proposer(prev["hash"], self.slot, self.stakes)
            if proposer == self.node_id:
                height = prev["height"] + 1
                txs = list(self.mempool[:6])
                ev = list(self.pending_evidence)
                ts = int(time.time())
                mroot = merkle_root([t["id"] for t in txs])
                payload = block_header_payload(height, self.slot, prev["hash"], mroot, ts, self.node_id, len(ev))
                blk = {
                    "height": height,
                    "slot": self.slot,
                    "prevHash": prev["hash"],
                    "merkleRoot": mroot,
                    "timestamp": ts,
                    "proposer": self.node_id,
                    "proposerSig": ed25519_sign(VALIDATORS[self.node_id]["seed"], payload.encode()),
                    "txs": txs,
                    "evidence": ev,
                    "votes": [],
                    "hash": sha256_hex(payload),
                }
                print(f"[{self.node_id}] Слот #{self.slot}: предлагаю блок #{height}")
                await self.on_proposal(blk)
                await self.broadcast({"type": "PROPOSE", "block": blk})
            await asyncio.sleep(SLOT_SECONDS)
            self.slot += 1

    async def run(self) -> None:
        self.server = await asyncio.start_server(self.handle_client, self.host, self.port)
        print(f"[{self.node_id}] Слушаю TCP {self.host}:{self.port} (залог {self.stakes[self.node_id]})")
        async with self.server:
            await self.slot_loop()


async def run_cluster() -> None:
    nodes = [
        TimechainNode(nid, host, port)
        for nid, (host, port, _, _) in DEFAULT_PEERS.items()
    ]
    await asyncio.gather(*(n.run() for n in nodes))


def main() -> None:
    parser = argparse.ArgumentParser(description="Timechain 4-node asyncio TCP network")
    parser.add_argument("--selftest", action="store_true", help="Проверить Ed25519 по RFC 8032")
    parser.add_argument("--cluster", action="store_true", help="Запустить все 4 узла локально")
    parser.add_argument("--node", choices=["A", "B", "C", "D"], help="Имя отдельного узла")
    parser.add_argument("--host", default="127.0.0.1")
    parser.add_argument("--port", type=int)
    args = parser.parse_args()

    if args.selftest:
        raise SystemExit(0 if run_rfc8032_selftest() else 1)

    if args.cluster:
        print("Запуск 4 узлов Timechain (порты 9001–9004). Ctrl+C для остановки.")
        asyncio.run(run_cluster())
        return

    if args.node:
        default_host, default_port, _, _ = DEFAULT_PEERS[args.node]
        node = TimechainNode(args.node, args.host or default_host, args.port or default_port)
        asyncio.run(node.run())
        return

    parser.print_help()


if __name__ == "__main__":
    main()
`;
