import assert from 'node:assert/strict';
import { existsSync, mkdtempSync } from 'node:fs';
import { createServer, get } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { after, test } from 'node:test';
import { closeBrowser, launch } from '../src/browser.ts';
import { start } from '../src/stub.ts';
import { sheet } from '../src/suites/audit.ts';
import { mask } from '../src/suites/crawl.ts';
import { clickMap, type Click } from '../src/suites/usability.ts';

const tmp = mkdtempSync(`${tmpdir()}/tapcheck-untrusted-`);

test('untrusted: an app label drawn on a consistency sheet or a click map is text, never markup or script', async () => {
    const hits: string[] = [];
    const server = createServer((req, res) => { hits.push(req.url!); res.end(); }).listen(0);
    after(async () => { await closeBrowser(); server.close(); });
    const spy = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    const page = await (await launch()).newPage({ viewport: { width: 200, height: 100 } });
    const shot = `${tmp}/shot.png`;
    await page.setContent('<button style="font-size:30px">Save</button>');
    await page.screenshot({ path: shot });

    const label = `rgb("><img src=${spy}/sheet>) <img src=${spy}/text>`;
    assert.ok(await sheet(`${tmp}/sheet.png`, 'looks', [{ file: shot, text: `2 looks: ${label} rgb(1, 2, 3)` }]));
    const click: Click = { step: 1, label: `<img src=${spy}/map><script>fetch('${spy}/script')</script>`, place: 'in the main area', x: 50, y: 50,
        from: '/', to: '/', ms: 10, dead: false, hesitation: 0, shot, requests: [] };
    await clickMap(page, [click], `${tmp}/map.png`);
    assert.ok(existsSync(`${tmp}/map.png`));
    await new Promise((done) => setTimeout(done, 300));
    assert.deepEqual(hits, []);
});

test('untrusted: network.json keeps no token, password, session or JWT', () => {
    const jwt = 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIn0.c2ln';
    assert.equal(mask(`{"email":"a@b.test","apiToken":"APITOKEN_abc","password":"p\\"w","session_id":"s1","api_key":"k","access":"${jwt}","keyword":"fern"}`),
        '{"email":"a@b.test","apiToken":"…","password":"…","session_id":"…","api_key":"…","access":"…","keyword":"fern"}');
    assert.equal(mask('{"items":[{"name":"fern","authorName":"Ann"}]}'), '{"items":[{"name":"fern","authorName":"…"}]}'); // ponytail: auth* over-masks; harmless in an excerpt
});

test('untrusted: an outside URL whose path is // is answered by the stub, not a crash', async () => {
    const stub = await start({ port: 0, rules: [] }, tmp, tmp);
    after(() => stub.stop());
    const status = (path: string) => new Promise<number>((done, fail) => get(stub.url + '/', { path }, (res) => { res.resume(); done(res.statusCode!); }).on('error', fail));
    assert.equal(await status('//'), 200);
    assert.equal(await status('//cdn.example.com//x'), 200);
    assert.equal(await status('/still/up'), 200);
});
