using System.IO.Compression;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.ResponseCompression;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Options;
using MovexPortal.Middleware;
using Xunit;

namespace MovexPortal.Tests;

/// <summary>
/// The Workbench lists are loaded whole (a manager's MSP lines in D are about 9,000 rows, some 5 MB of JSON), so the
/// portal compresses its Supply Chain read answers. Only those: edits, the M3 and report endpoints are left as they
/// were. The answers carry no secrets or tokens next to text a caller types, so compressing them over HTTPS is safe.
/// </summary>
public class SupplyChainCompressionTests
{
    private static HttpRequest Request(string method, string path)
    {
        var context = new DefaultHttpContext();
        context.Request.Method = method;
        context.Request.Path = path;
        return context.Request;
    }

    [Theory]
    [InlineData("GET", "/supply-chain/rows", true)]
    [InlineData("GET", "/supply-chain/planned-buys", true)]
    [InlineData("GET", "/supply-chain/po-actions", true)]
    [InlineData("PATCH", "/supply-chain/entry", false)]
    [InlineData("GET", "/reports", false)]
    [InlineData("GET", "/supply-chainx/rows", false)]
    [InlineData("GET", "/invoices", false)]
    public void OnlyTheSupplyChainReads_AreCompressed(string method, string path, bool compressed)
    {
        Assert.Equal(compressed, SupplyChainCompression.Applies(Request(method, path)));
    }

    private static ServiceProvider Services() =>
        new ServiceCollection().AddLogging().AddSupplyChainCompression().BuildServiceProvider();

    [Fact]
    public void JsonIsCompressed_OverHttpsToo_AtTheFastestLevel()
    {
        using var provider = Services();

        var options = provider.GetRequiredService<IOptions<ResponseCompressionOptions>>().Value;
        Assert.True(options.EnableForHttps);
        Assert.Contains("application/json", options.MimeTypes);
        Assert.Equal(CompressionLevel.Fastest, provider.GetRequiredService<IOptions<BrotliCompressionProviderOptions>>().Value.Level);
        Assert.Equal(CompressionLevel.Fastest, provider.GetRequiredService<IOptions<GzipCompressionProviderOptions>>().Value.Level);
    }

    [Theory]
    [InlineData("gzip, deflate, br", typeof(BrotliCompressionProvider))]
    [InlineData("gzip", typeof(GzipCompressionProvider))]
    public void BrotliIsUsedWhenTheBrowserTakesIt_OtherwiseGzip(string acceptEncoding, System.Type expected)
    {
        using var provider = Services();
        var context = new DefaultHttpContext();
        context.Request.Headers.AcceptEncoding = acceptEncoding;

        var chosen = provider.GetRequiredService<IResponseCompressionProvider>().GetCompressionProvider(context);

        Assert.IsType(expected, chosen);
    }
}
