"""Loopback transport benchmark for the NOXA public map (Python 3.11+, websockets 16).
Run: python test_map_loopback.py
Uses synthetic moving drivers, eight peer subscriptions and a five-second
send interval. A small in-process relay stands in for Supabase Realtime.
"""
import asyncio
import json
import math
import time
from contextlib import AsyncExitStack
from datetime import datetime, timezone
from uuid import UUID

from websockets.asyncio.client import connect
from websockets.asyncio.server import serve

PEERS = 8
INTERVAL = 5
ROUNDS = 12


async def run_stage(users):
    sockets = {}
    identities = [str(UUID(int=i + 1, version=4)) for i in range(users)]
    ready = asyncio.Event()
    latencies = []
    sent_at = {}

    async def relay(ws):
        sender = int(await ws.recv())
        if sender in sockets or not 0 <= sender < users:
            raise ValueError("unexpected synthetic sender")
        sockets[sender] = ws
        if len(sockets) == users:
            ready.set()
        async for message in ws:
            for offset in range(1, PEERS + 1):
                await sockets[(sender + offset) % users].send(message)

    async def produce(ws, sender, start):
        for sequence in range(ROUNDS):
            due = start + INTERVAL * (sequence + sender / users)
            await asyncio.sleep(max(0, due - time.monotonic()))
            position = dict(user_id=identities[sender], latitude=40 + sender / 10000,
                            longitude=22 + sequence / 10000,
                            updated_at=datetime.now(timezone.utc).isoformat())
            packet = json.dumps(dict(sequence=sequence, position=position))
            sent_at[sender, sequence] = time.monotonic()
            await ws.send(packet)

    async def consume(ws, viewer):
        expected = {identities[(viewer - n) % users]: (viewer - n) % users
                    for n in range(1, PEERS + 1)}
        next_sequence = dict.fromkeys(expected, 0)
        for _ in range(PEERS * ROUNDS):
            packet = json.loads(await ws.recv())
            identity = packet["position"]["user_id"]
            sequence = packet["sequence"]
            if identity not in expected or sequence != next_sequence[identity]:
                raise ValueError("unexpected sender, reordering or duplicate")
            next_sequence[identity] += 1
            latencies.append((time.monotonic() - sent_at[expected[identity], sequence]) * 1000)
        if any(value != ROUNDS for value in next_sequence.values()):
            raise ValueError("missing deliveries")

    async with serve(relay, "127.0.0.1", 0) as server, AsyncExitStack() as stack:
        address = f"ws://127.0.0.1:{server.sockets[0].getsockname()[1]}"
        clients = []
        for i in range(users):
            ws = await stack.enter_async_context(connect(address, proxy=None))
            clients.append(ws)
            await ws.send(str(i))
        await asyncio.wait_for(ready.wait(), timeout=10)
        start = time.monotonic()
        async with asyncio.timeout(INTERVAL * ROUNDS + 15), asyncio.TaskGroup() as tasks:
            for i, ws in enumerate(clients):
                tasks.create_task(consume(ws, i))
                tasks.create_task(produce(ws, i, start))
    latencies.sort()
    print(json.dumps(dict(users=users, sent=len(sent_at), delivered=len(latencies),
                          expected=users * PEERS * ROUNDS,
                          p95_ms=round(latencies[math.ceil(0.95 * len(latencies)) - 1], 2))),
          flush=True)


async def main():
    for users in (50, 100, 200):
        await run_stage(users)


if __name__ == "__main__":
    asyncio.run(main())
