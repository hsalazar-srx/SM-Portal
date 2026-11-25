using System.IO.Compression;
using Microsoft.AspNetCore.ResponseCompression;

namespace MovexPortal.Middleware;

/// <summary>
/// Compresses the Supply Chain read answers (GET /supply-chain/*). The Workbench loads each list whole and filters it
/// in the browser; measured 2026-11-25 on real data, a manager's MSP lines in division D are 9,164 rows at about 590
/// bytes each (some 5 MB of JSON), planned buys about 790 bytes a row, open PO lines about 600. JSON with repeated
/// property names compresses about tenfold, which matters on VPN.
///
/// Scoped to these reads on purpose: edits, M3 and report endpoints are untouched. The answers hold no secret or token
/// next to text a caller chose, so compressing them over HTTPS does not open a BREACH-style leak. Fastest level: the
/// time saved on the wire is far larger than the extra compression a slower level would win. IIS does not compress
/// an answer that already says how it is encoded, so this does not stack with IIS dynamic compression.
/// </summary>
public static class SupplyChainCompression
{
    /// <summary>Whether a request's answer is compressed: Supply Chain reads only.</summary>
    public static bool Applies(HttpRequest request) =>
        HttpMethods.IsGet(request.Method) && request.Path.StartsWithSegments("/supply-chain");

    public static IServiceCollection AddSupplyChainCompression(this IServiceCollection services)
    {
        services.AddResponseCompression(options =>
        {
            options.EnableForHttps = true;
            options.MimeTypes = ["application/json"];
            options.Providers.Add<BrotliCompressionProvider>();
            options.Providers.Add<GzipCompressionProvider>();
        });
        services.Configure<BrotliCompressionProviderOptions>(o => o.Level = CompressionLevel.Fastest);
        services.Configure<GzipCompressionProviderOptions>(o => o.Level = CompressionLevel.Fastest);
        return services;
    }

    /// <summary>Compression for the Supply Chain reads only; every other request passes straight on.</summary>
    public static IApplicationBuilder UseSupplyChainCompression(this IApplicationBuilder app) =>
        app.UseWhen(context => Applies(context.Request), branch => branch.UseResponseCompression());
}
