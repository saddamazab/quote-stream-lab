import { test, before, after } from 'node:test';
import { spawn } from 'node:child_process';
import assert from 'node:assert/strict';
import signalR from '@microsoft/signalr';

let server, url;

before(async () => {
  server = spawn('dotnet', ['bin/Release/net10.0/QuoteStreamLab.dll', '--urls', 'http://127.0.0.1:0'], {
    stdio: ['ignore', 'pipe', 'inherit'],
    env: { ...process.env, Logging__LogLevel__Default: 'Information' }
  });
  url = await new Promise((resolve, reject) => {
    server.on('error', reject);
    server.on('exit', code => reject(Error('Server exited with code ' + code)));
    let output = '';
    server.stdout.on('data', chunk => {
      output += chunk;
      const match = output.match(/Now listening on: (http:\/\/127\.0\.0\.1:\d+)/);
      if (match) resolve(match[1]);
    });
  });
}, { timeout: 30000 });

after(() => server?.kill());

async function connect(t) {
  const client = new signalR.HubConnectionBuilder()
    .withUrl(url + '/quotes', { transport: signalR.HttpTransportType.WebSockets })
    .configureLogging(signalR.LogLevel.None)
    .build();
  t.after(() => client.stop());
  await client.start();
  return client;
}

function collect(client, shortDeadline) {
  const updates = [];
  return new Promise((resolve, reject) => {
    client.stream('Compare', shortDeadline).subscribe({
      next: update => updates.push(update),
      complete: () => resolve(updates),
      error: reject
    });
  });
}

test('Kestrel serves the HTML, local client and provider list', async () => {
  for (const path of ['/', '/signalr.min.js', '/app.js', '/ranking.js', '/style.css']) {
    const response = await fetch(url + path);
    assert.equal(response.status, 200, path);
    assert.ok((await response.text()).length > 100);
  }
  const providers = await (await fetch(url + '/providers')).json();
  assert.equal(new Set(providers).size, 5);
});

test('parallel clients receive isolated streams with different provider deadlines', { timeout: 22000 }, async t => {
  const [patient, impatient] = await Promise.all([connect(t), connect(t)]);
  const [full, short] = await Promise.all([collect(patient, false), collect(impatient, true)]);
  for (const events of [full, short]) {
    assert.deepEqual(events.map(x => x.sequence), [1, 2, 3, 4, 5]);
    assert.equal(new Set(events.map(x => x.provider)).size, 5);
    assert.equal(events[0].status, 'quoted');
    assert.equal(events.find(x => x.provider === 'Juniper').status, 'failed');
    assert.ok(events.filter(x => x.status !== 'quoted').every(x => x.price === null));
    assert.ok(events.slice(1).some(x => x.status === 'quoted' && x.sequence > events.find(y => y.status === 'failed').sequence));
  }
  assert.equal(full.filter(q => q.status === 'quoted').length, 4);
  assert.equal(full.at(-1).provider, 'Iris');
  assert.equal(full.at(-1).price, 715);
  assert.equal(short.filter(q => q.status === 'quoted').length, 3);
  assert.equal(short.at(-1).status, 'timeout');
  assert.equal(short.at(-1).provider, 'Iris');
});

test('disposing after the first partial result allows a clean rerun', { timeout: 22000 }, async t => {
  const client = await connect(t);
  const firstRun = [];
  await new Promise((resolve, reject) => {
    const subscription = client.stream('Compare', false).subscribe({
      next(update) {
        firstRun.push(update);
        subscription.dispose();
        resolve();
      },
      error: reject,
      complete: () => reject(Error('Stream ended before a result arrived'))
    });
  });
  assert.equal(firstRun[0].sequence, 1);
  const secondRun = await collect(client, true);
  assert.equal(firstRun.length, 1);
  assert.deepEqual(secondRun.map(update => update.sequence), [1, 2, 3, 4, 5]);
});
