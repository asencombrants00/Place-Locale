"""Local-only burst test. Run in pg_virtualenv using the disposable identity fixture."""
import asyncio as aio
from pathlib import Path
import json
from time import perf_counter as clock
import psycopg

N = 10000
HOST = '127.0.0.1'
POOL = 12
HTML = Path('index.html').read_bytes()
QUERY = """select public.pl_listing_handles(array(
 select seller_id from public.listings where status='published'
 order by created_at desc limit 20))"""


async def simulate():
    db = aio.Queue()
    for _ in range(POOL):
        conn = await psycopg.AsyncConnection.connect('', autocommit=True)
        await db.put(conn)
    expected = {'fixture'+str(i) for i in range(1,21)}
    clients = []
    accepted = 0
    ready = aio.Event()
    failures = []
    done = aio.Event()
    finished = 0

    async def serve(reader, writer):
        nonlocal accepted, finished
        accepted += 1
        if accepted == N:
            ready.set()
        try:
            for path in (b'/', b'/users'):
                request = await reader.readuntil(b'\r\n\r\n')
                assert request.split()[1] == path
                if path == b'/':
                    body = HTML
                else:
                    conn = await db.get()
                    try:
                        cursor = await conn.execute(QUERY)
                        body = json.dumps((await cursor.fetchone())[0]).encode()
                    finally:
                        db.put_nowait(conn)
                writer.write(b'HTTP/1.1 200 OK\r\nContent-Length: '+str(len(body)).encode()+b'\r\n\r\n'+body)
                await writer.drain()
        except Exception as exc:
            failures.append(type(exc).__name__+': '+str(exc)[:120])
        finally:
            writer.close()
            finished += 1
            if finished == N:
                done.set()

    async with await aio.start_server(serve, HOST, 0, backlog=1024) as server:
        port = server.sockets[0].getsockname()[1]
        for _ in range(N//250):
            clients.extend(await aio.gather(*(aio.open_connection(HOST, port) for _ in range(250))))
        await aio.wait_for(ready.wait(), 15)
        assert len(clients) == accepted == N and finished == 0
        print('PL_LOAD established', accepted, 'pool', POOL, 'html_bytes', len(HTML), flush=True)

        async def receive(reader, path, start):
            header = await reader.readuntil(b'\r\n\r\n')
            assert header.startswith(b'HTTP/1.1 200 OK')
            body = await reader.readexactly(int(header.split(b'Content-Length: ')[1].split()[0]))
            if path == '/':
                assert body == HTML
            else:
                result = json.loads(body)
                assert len(result) == 20 and set(result.values()) == expected
            return clock()-start

        for path in ('/', '/users'):
            request = f'GET {path} HTTP/1.1\r\nHost: localhost\r\n\r\n'.encode()
            start = clock()
            for _, writer in clients:
                writer.write(request)
            times = await aio.gather(*(receive(r, path, start) for r, _ in clients), return_exceptions=True)
            valid = sorted(x for x in times if isinstance(x, float))
            print('PL_LOAD', path, 'valid', len(valid), 'errors', N-len(valid), failures[:1], flush=True)
            assert len(valid) == N
            print('PL_LOAD', path, 'seconds p50 p95 p99 max',
                  *(round(valid[i-1],3) for i in (5000,9500,9900,N)),flush=True)
        await done.wait()
        for _, writer in clients:
            writer.close()
        while not db.empty():
            await db.get_nowait().close()
        assert not failures


async def main():
    await aio.wait_for(simulate(), timeout=120)


aio.run(main())
