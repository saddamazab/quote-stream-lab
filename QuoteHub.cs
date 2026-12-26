using Microsoft.AspNetCore.SignalR;

namespace QuoteStreamLab;

// SignalR routes each stream only to its caller. No shared result list or broadcast.
public sealed class QuoteHub(QuoteComparison comparison) : Hub
{
    public IAsyncEnumerable<QuoteUpdate> Compare(bool shortDeadline, CancellationToken cancellation)
        => comparison.RunAsync(shortDeadline, cancellation);
}
