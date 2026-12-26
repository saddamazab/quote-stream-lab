import { summarize } from './ranking.js';

const $ = id => document.getElementById(id);
const run = $('run');
const cancel = $('cancel');
const deadline = $('deadline');
const progress = document.querySelector('progress');
const connection = new window.signalR.HubConnectionBuilder().withUrl('/quotes').build();
const labels = { ready: 'Ready', pending: 'Waiting', quoted: 'Quoted', failed: 'Failed', timeout: 'Timed out', stopped: 'Stopped' };
const seconds = ms => ms == null ? '—' : (ms / 1000).toFixed(2) + 's';
let providers = [];
let rows = new Map();
let active = null;

function render() {
  const { ordered, firstMs, lowest, finished } = summarize([...rows.values()]);
  $('count').textContent = finished + ' / ' + providers.length;
  progress.max = providers.length;
  progress.value = finished;
  $('first').textContent = seconds(firstMs);
  $('price').textContent = lowest == null ? '—' : 'SAR ' + lowest;
  $('results').replaceChildren(...ordered.map(row => {
    const tr = document.createElement('tr');
    tr.className = row.status;
    tr.insertCell().textContent = row.sequence ?? '—';
    tr.insertCell().textContent = row.provider;
    const badge = document.createElement('span');
    badge.textContent = labels[row.status];
    tr.insertCell().append(badge);
    tr.insertCell().textContent = seconds(row.elapsedMs);
    tr.insertCell().textContent = row.price ?? '—';
    return tr;
  }));
}

function reset(status) {
  rows = new Map(providers.map(provider => [provider, { provider, status }]));
  render();
}

function finish(message) {
  active = null;
  for (const row of rows.values()) {
    if (row.status === 'pending') row.status = 'stopped';
  }
  render();
  run.disabled = deadline.disabled = false;
  run.textContent = 'Run again';
  cancel.hidden = true;
  $('status').textContent = message;
}

async function connect() {
  if (!providers.length) {
    const response = await fetch('/providers');
    if (!response.ok) throw Error('Provider list unavailable');
    providers = await response.json();
    reset('ready');
  }
  if (connection.state === 'Disconnected') await connection.start();
}

connection.onclose(() => finish('Connection closed. Run again to reconnect.'));
cancel.onclick = () => {
  const previous = active;
  finish('Stopped. Completed quotes remain visible.');
  previous?.subscription?.dispose();
};

document.querySelector('form').onsubmit = async event => {
  event.preventDefault();
  if (run.disabled) return;
  run.disabled = deadline.disabled = true;
  try {
    await connect();
    reset('pending');
    const current = {};
    active = current;
    cancel.hidden = false;
    $('status').textContent = 'Waiting for the first price…';
    current.subscription = connection.stream('Compare', deadline.value === 'short').subscribe({
      next(update) {
        if (active !== current) return;
        rows.set(update.provider, update);
        render();
        $('status').textContent = update.provider + ' · ' + labels[update.status] + ' in ' + seconds(update.elapsedMs);
      },
      complete() {
        if (active !== current) return;
        const { available } = summarize([...rows.values()]);
        finish('Finished. ' + available + ' quotes available, ordered by price.');
      },
      error() {
        if (active === current) finish('Stream interrupted. Run again to retry.');
      }
    });
  } catch {
    finish('Unable to start. Check that the server is running and try again.');
  }
};

try {
  await connect();
  $('status').textContent = 'Connected. Start a comparison to stream prices.';
  run.disabled = false;
} catch {
  finish('Could not connect to the server. Run again to retry.');
}
