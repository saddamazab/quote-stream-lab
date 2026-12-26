using QuoteStreamLab;

var builder = WebApplication.CreateBuilder(args);
builder.Services.AddSignalR();
builder.Services.AddSingleton<QuoteComparison>();

var app = builder.Build();
app.UseDefaultFiles();
app.UseStaticFiles();

app.MapGet("/signalr.min.js", () => Results.File(
    Path.Combine(AppContext.BaseDirectory, "client", "signalr.min.js"),
    "text/javascript"));
app.MapGet("/providers", (QuoteComparison comparison) => comparison.Providers);
app.MapHub<QuoteHub>("/quotes");

app.Run();
