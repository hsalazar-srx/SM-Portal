using System;
using System.Net;
using System.Net.Http;
using System.Reflection;
using System.Text.Json;
using System.Threading.Tasks;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Extensions.Logging.Abstractions;
using MovexPortal;
using MovexPortal.Controllers;
using MovexPortal.Services;
using Xunit;
using static MovexPortal.Tests.ReportApiClientTests;

namespace MovexPortal.Tests;

/// <summary>
/// Which builds are answering: this portal's, and Reporting-Service's as its health reports it. Shown with feedback so
/// a report says what it was seen on, and so a portal and a service deployed from different commits can be spotted.
/// </summary>
public class VersionTests
{
    [Theory]
    [InlineData("1.0.0+d75b8cb24725281badaa669d06583e28ed308ffc", "1.0.0+d75b8cb")]
    [InlineData("1.2.3+abc", "1.2.3+abc")]
    [InlineData("1.0.0", "1.0.0")]
    [InlineData(null, "unknown")]
    [InlineData("  ", "unknown")]
    public void Short_KeepsTheVersion_AndSevenCharactersOfTheCommit(string? informational, string expected) =>
        Assert.Equal(expected, BuildVersion.Short(informational));

    [Fact]
    public void Current_IsThisBuildsStampedVersion_Shortened()
    {
        var stamped = typeof(BuildVersion).Assembly
            .GetCustomAttribute<AssemblyInformationalVersionAttribute>()?.InformationalVersion;

        Assert.Equal(BuildVersion.Short(stamped), BuildVersion.Current);
        Assert.NotEqual("unknown", BuildVersion.Current);
    }

    /// <summary>
    /// The release number is set twice, Directory.Build.props for the backend and frontend/package.json for the page,
    /// because each tool reads its own file. They must say the same, or the footer and /version disagree about which
    /// release this is (docs/runbooks/RELEASE_VERSIONING.md).
    /// </summary>
    [Fact]
    public void TheBackendAndTheFrontend_CarryTheSameReleaseNumber()
    {
        var dir = new System.IO.DirectoryInfo(AppContext.BaseDirectory);
        while (dir is not null && !System.IO.File.Exists(System.IO.Path.Combine(dir.FullName, "frontend", "package.json")))
            dir = dir.Parent;
        Assert.NotNull(dir);

        using var package = JsonDocument.Parse(System.IO.File.ReadAllText(System.IO.Path.Combine(dir!.FullName, "frontend", "package.json")));
        var frontend = package.RootElement.GetProperty("version").GetString();
        var backend = BuildVersion.Current.Split('+')[0];

        Assert.Equal(frontend, backend);
    }

    private static ReportApiClient Client(FakeHandler handler) =>
        new(new HttpClient(handler) { BaseAddress = new Uri("http://reporting.test/") }, NullLogger<ReportApiClient>.Instance);

    [Fact]
    public async Task ServiceVersion_IsReadFromReportingServicesHealth()
    {
        var handler = new FakeHandler(_ => Json(HttpStatusCode.OK, """{"status":"Healthy","version":"1.0.0+d7bfb3d"}"""));

        var version = await Client(handler).GetServiceVersionAsync();

        Assert.Equal("1.0.0+d7bfb3d", version);
        Assert.Equal(HttpMethod.Get, handler.LastRequest!.Method);
        Assert.Equal("/api/v1/health", handler.LastRequest.RequestUri!.AbsolutePath);
    }

    [Theory]
    [InlineData("""{"status":"Healthy"}""")]          // a Reporting-Service older than the field
    [InlineData("""{"version":42}""")]
    [InlineData("not json")]
    public async Task ServiceVersion_AnAnswerWithoutAVersion_IsNull(string body)
    {
        var handler = new FakeHandler(_ => Json(HttpStatusCode.OK, body));

        Assert.Null(await Client(handler).GetServiceVersionAsync());
    }

    [Fact]
    public async Task ServiceVersion_WhenReportingServiceIsDownOrFailing_IsNull()
    {
        Assert.Null(await Client(new FakeHandler(_ => throw new HttpRequestException("down"))).GetServiceVersionAsync());
        Assert.Null(await Client(new FakeHandler(_ => Json(HttpStatusCode.InternalServerError, "{}"))).GetServiceVersionAsync());
    }

    [Fact]
    public async Task VersionEndpoint_ReturnsThePortalsVersion_AndReportingServices()
    {
        var handler = new FakeHandler(_ => Json(HttpStatusCode.OK, """{"version":"1.0.0+d7bfb3d"}"""));
        var controller = new VersionController(Client(handler))
        {
            ControllerContext = new ControllerContext { HttpContext = new DefaultHttpContext() },
        };

        var result = Assert.IsType<OkObjectResult>(await controller.Get());

        using var body = JsonDocument.Parse(JsonSerializer.Serialize(result.Value));
        Assert.Equal(BuildVersion.Current, body.RootElement.GetProperty("portal").GetString());
        Assert.Equal("1.0.0+d7bfb3d", body.RootElement.GetProperty("reporting").GetString());
    }

    [Fact]
    public async Task VersionEndpoint_WithReportingServiceDown_StillAnswers_WithNoReportingVersion()
    {
        var controller = new VersionController(Client(new FakeHandler(_ => throw new HttpRequestException("down"))))
        {
            ControllerContext = new ControllerContext { HttpContext = new DefaultHttpContext() },
        };

        var result = Assert.IsType<OkObjectResult>(await controller.Get());

        using var body = JsonDocument.Parse(JsonSerializer.Serialize(result.Value));
        Assert.Equal(JsonValueKind.Null, body.RootElement.GetProperty("reporting").ValueKind);
    }
}
