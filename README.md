# Quote Stream Lab

**How long would you wait for a better quote?** Start five requests at once and watch the offers arrive in an ASP.NET Core SignalR stream. The last provider has the best price. A shorter deadline finishes sooner and misses that offer.

All providers, prices and response times are fictional. The simulation runs locally and makes no calls to actual providers.

## Run it

Install the .NET 10 SDK and Node.js 24 with npm. From the folder containing `QuoteStreamLab.csproj`, run

```sh
npm ci --ignore-scripts
npm start
```

Open [http://127.0.0.1:5148](http://127.0.0.1:5148) and click **Start comparison**. The browser uses a local copy of the official SignalR client. The build copies it from the pinned npm dependency.

## Two experiments

| Deadline per provider | First quote | Outcome | Lowest available price |
| --- | --- | --- | --- |
| 6.5 seconds | Orchid, about 0.38 s | Four quotes, Juniper fails | Iris, SAR 715 |
| 3 seconds | Orchid, about 0.38 s | Three quotes, Juniper fails, Iris times out | Cedar, SAR 768 |

1. Start with 6.5 seconds. Cedar takes the lead, Juniper fails and Marigold still arrives. Iris replaces Cedar after about 4.2 seconds. The **Order** column preserves arrival sequence even as the prices move.
2. Select 3 seconds and run again. The best available price is now SAR 53 higher. Stop a run halfway and restart to see each comparison begin from a clean state.

The displayed times are elapsed server time from the start of the stream. They exclude browser rendering and network transit.

## Design decisions

- [QuoteComparison.cs](QuoteComparison.cs) starts all requests before the first await. A single loop awaits each completion with `Task.WhenAny`, removes the task and assigns the next sequence number. Each source has its own cancellation deadline.
- An expected provider error yields a `failed` result. An expired provider deadline yields `timeout`. Neither result carries a price. Cancelling the whole comparison stops pending work. Unexpected programming errors propagate.
- [QuoteHub.cs](QuoteHub.cs) returns an `IAsyncEnumerable<QuoteUpdate>` for the calling client. Each run owns its pending tasks and timer. No shared quote cache or broadcast is needed.
- [app.js](wwwroot/app.js) tracks the active subscription and discards late callbacks from a stopped run. [ranking.js](wwwroot/ranking.js) ranks only real prices and keeps the first successful response time separate from the cheapest one.

The demo deliberately limits the comparison to five in-process providers. A production service would need authenticated users, provider-specific concurrency limits and an explicit policy for quote expiry and reconnects. This demo starts a fresh run after a connection loss.

## Verify

After installing dependencies, run

```sh
dotnet build -c Release
npm test
```

The tests launch Kestrel on an ephemeral loopback port and connect with the official SignalR client over WebSockets. They check asset delivery, two simultaneous callers with different deadlines, failure isolation, cancellation and rerunning. Separate ranking tests cover late price changes, absent prices and zero.

[GitHub Actions](.github/workflows/ci.yml) runs the same checks on pushes and pull requests.
