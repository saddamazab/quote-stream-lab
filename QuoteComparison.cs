using System.Diagnostics;
using System.Runtime.CompilerServices;

namespace QuoteStreamLab;

public sealed record QuoteUpdate(
    int Sequence, string Provider, string Status, decimal? Price, long ElapsedMs);

public sealed class QuoteComparison
{
    // All names, prices and response times are fictional. The last provider to
    // respond has the lowest price, so waiting can change the ranking.
    private static readonly SimulatedProvider[] Sources =
    [
        new("Orchid",   380,  834m),
        new("Cedar",    960,  768m),
        new("Juniper", 1520,  null),
        new("Marigold",2070,  792m),
        new("Iris",    4200,  715m)
    ];

    public IEnumerable<string> Providers => Sources.Select(source => source.Name);

    public async IAsyncEnumerable<QuoteUpdate> RunAsync(bool shortDeadline,
        [EnumeratorCancellation] CancellationToken cancellation = default)
    {
        using var run = CancellationTokenSource.CreateLinkedTokenSource(cancellation);
        var budget = TimeSpan.FromMilliseconds(shortDeadline ? 3000 : 6500);
        var clock = Stopwatch.StartNew();
        // Materialize immediately so all five requests start before the first await.
        var pending = Sources.Select(source => FetchAsync(source, budget, clock, run.Token)).ToList();
        int sequence = 0;
        try
        {
            while (pending.Count > 0)
            {
                var finished = await Task.WhenAny(pending);
                pending.Remove(finished);
                var result = await finished;
                cancellation.ThrowIfCancellationRequested();
                yield return new QuoteUpdate(++sequence, result.Provider, result.Status,
                    result.Price, result.ElapsedMs);
            }
        }
        finally
        {
            // Disposing the async iterator also stops outstanding requests.
            await run.CancelAsync();
        }
    }

    private static async Task<Outcome> FetchAsync(SimulatedProvider source,
        TimeSpan budget, Stopwatch clock, CancellationToken cancellation)
    {
        using var deadline = CancellationTokenSource.CreateLinkedTokenSource(cancellation);
        deadline.CancelAfter(budget);
        try
        {
            decimal price = await source.RequestAsync(deadline.Token);
            return new(source.Name, "quoted", price, clock.ElapsedMilliseconds);
        }
        catch (OperationCanceledException) when (deadline.IsCancellationRequested && !cancellation.IsCancellationRequested)
        {
            // Only a provider deadline becomes a timeout result. A cancelled
            // SignalR request must stop the stream rather than report a failure.
            return new(source.Name, "timeout", null, clock.ElapsedMilliseconds);
        }
        catch (HttpRequestException)
        {
            return new(source.Name, "failed", null, clock.ElapsedMilliseconds);
        }
    }

    private sealed record Outcome(string Provider, string Status, decimal? Price, long ElapsedMs);

    private sealed record SimulatedProvider(string Name, int DelayMs, decimal? Price)
    {
        public async Task<decimal> RequestAsync(CancellationToken cancellation)
        {
            await Task.Delay(DelayMs, cancellation);
            return Price ?? throw new HttpRequestException("Simulated provider unavailable.");
        }
    }
}
