using System;
using System.Collections.Generic;
using System.Linq;
using System.Net;
using System.Net.Http;
using System.Net.Http.Json;
using System.Security.Claims;
using System.Text;
using System.Text.Encodings.Web;
using System.Text.Json;
using System.Threading;
using System.Threading.Tasks;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.TestHost;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;
using MovexPortal.Controllers;
using MovexPortal.Models;
using MovexPortal.Services;
using Xunit;
using static MovexPortal.Tests.TestUsersTests;

namespace MovexPortal.Tests;

/// <summary>
/// The sign-in pipeline, end to end on an in-memory server.
///
/// Test users off: Windows sign-in exactly as before, and the new endpoints do not exist.
/// Test users on: a portal cookie carries the session. People sign in with Windows (/auth/windows) or with a test account
/// (/auth/login). Nothing on page load asks the browser for Windows credentials, because on a PC outside SRXGLOBAL that
/// opens a login dialog no Melbourne tester can answer.
///
/// The Windows scheme is a stand-in here (the real one needs IIS or Kestrel's connection features).
/// </summary>
public class PortalAuthenticationTests
{
    private const string FakeWindows = "FakeWindows";
    private const string FakeWindowsHeader = "X-Fake-Windows";
    private const string GroupSid = "S-1-5-21-100-200-300-1001";
    private const string UserSid = "S-1-5-21-100-200-300-5000";
    private const string DenySid = "S-1-5-32-544";

    /// <summary>Signs in whoever the request names in a header; challenges like Windows does.</summary>
    private sealed class FakeWindowsHandler(
        IOptionsMonitor<AuthenticationSchemeOptions> options, ILoggerFactory logger, UrlEncoder encoder)
        : AuthenticationHandler<AuthenticationSchemeOptions>(options, logger, encoder)
    {
        protected override Task<AuthenticateResult> HandleAuthenticateAsync()
        {
            var name = Request.Headers[FakeWindowsHeader].ToString();
            if (string.IsNullOrEmpty(name)) return Task.FromResult(AuthenticateResult.NoResult());

            var identity = new ClaimsIdentity(
            [
                new Claim(ClaimTypes.Name, name),
                new Claim(ClaimTypes.PrimarySid, UserSid),
                new Claim(ClaimTypes.GroupSid, GroupSid),
                new Claim(ClaimTypes.DenyOnlySid, DenySid),
                new Claim("http://schemas.microsoft.com/ws/2008/06/identity/claims/windowsdeviceclaim", "noise"),
            ], Scheme.Name);
            return Task.FromResult(AuthenticateResult.Success(new AuthenticationTicket(new ClaimsPrincipal(identity), Scheme.Name)));
        }

        protected override Task HandleChallengeAsync(AuthenticationProperties properties)
        {
            Response.StatusCode = 401;
            Response.Headers.WWWAuthenticate = "Negotiate";
            return Task.CompletedTask;
        }
    }

    private sealed class RecordingAudit : IAuditService
    {
        public List<AuditEvent> Events { get; } = [];

        public Task<string> LogAsync(AuditEvent auditEvent, CancellationToken cancellationToken = default)
        {
            lock (Events) Events.Add(auditEvent);
            return Task.FromResult("audit-1");
        }
    }

    private sealed class Portal(WebApplication app, HttpClient client, RecordingAudit audit, FixedClock clock) : IAsyncDisposable
    {
        public WebApplication App { get; } = app;
        public RecordingAudit Audit { get; } = audit;
        public FixedClock Clock { get; } = clock;
        private string? _cookie;

        public async Task<HttpResponseMessage> SendAsync(HttpMethod method, string path, object? json = null,
            string? windowsUser = null, bool keepCookie = true)
        {
            var request = new HttpRequestMessage(method, path);
            if (json is not null) request.Content = JsonContent.Create(json);
            if (windowsUser is not null) request.Headers.Add(FakeWindowsHeader, windowsUser);
            if (_cookie is not null) request.Headers.Add("Cookie", _cookie);

            var response = await client.SendAsync(request);
            if (keepCookie && response.Headers.TryGetValues("Set-Cookie", out var setCookies))
            {
                // A chunked cookie arrives as several Set-Cookie headers; send them all back.
                var live = setCookies.Where(c => !c.Contains("expires=Thu, 01 Jan 1970", StringComparison.OrdinalIgnoreCase)).ToList();
                _cookie = live.Count == 0 ? null : string.Join("; ", live.Select(c => c.Split(';')[0]));
            }
            return response;
        }

        public Task<HttpResponseMessage> GetAsync(string path, string? windowsUser = null) => SendAsync(HttpMethod.Get, path, windowsUser: windowsUser);
        public Task<HttpResponseMessage> PostAsync(string path, object? json = null) => SendAsync(HttpMethod.Post, path, json);
        public Task<HttpResponseMessage> LoginAsync(string name, string password) => PostAsync("/auth/login", new { name, password });

        public async ValueTask DisposeAsync()
        {
            client.Dispose();
            await App.DisposeAsync();
        }
    }

    private static async Task<Portal> Start(TestUsersOptions options)
    {
        var clock = new FixedClock(Today);
        var audit = new RecordingAudit();

        var builder = WebApplication.CreateBuilder();
        builder.WebHost.UseTestServer();
        builder.Logging.ClearProviders();
        builder.Services.AddControllers().AddApplicationPart(typeof(AuthController).Assembly);
        builder.Services.AddSingleton<IAuditService>(audit);
        builder.Services.AddPortalAuthentication(options, FakeWindows,
            auth => auth.AddScheme<AuthenticationSchemeOptions, FakeWindowsHandler>(FakeWindows, null), clock);

        var app = builder.Build();
        app.UseAuthentication();
        app.UseAuthorization();
        app.MapControllers();
        app.MapGet("/protected", () => "inside");   // no [Authorize]: with test users on, the fallback policy covers it

        await app.StartAsync();
        return new Portal(app, app.GetTestClient(), audit, clock);
    }

    private static Task<Portal> StartWithTestUsers() =>
        Start(Options(users: [Entry("kmei", "pw-1", SupplyChainAccess.BuyerRole)]));

    private static async Task<JsonElement> Json(HttpResponseMessage response) =>
        JsonDocument.Parse(await response.Content.ReadAsStringAsync()).RootElement.Clone();

    private static bool ChallengesForWindows(HttpResponseMessage response) =>
        response.Headers.WwwAuthenticate.Any(h => h.Scheme.Equals("Negotiate", StringComparison.OrdinalIgnoreCase));

    // ── Test users off: as before ─────────────────────────────────────────────────

    [Fact]
    public async Task Off_WindowsIsTheOnlyScheme_AndTheModeSaysSo()
    {
        await using var portal = await Start(Options(enabled: false));

        var schemes = portal.App.Services.GetRequiredService<IAuthenticationSchemeProvider>();
        Assert.Equal(FakeWindows, (await schemes.GetDefaultAuthenticateSchemeAsync())!.Name);
        Assert.Null(await schemes.GetSchemeAsync(PortalSignIn.CookieScheme));

        var mode = await Json(await portal.GetAsync("/auth/mode"));
        Assert.False(mode.GetProperty("testUsers").GetBoolean());
    }

    [Fact]
    public async Task Off_TheTestUserEndpointsDoNotExist()
    {
        await using var portal = await Start(Options(enabled: false));

        Assert.Equal(HttpStatusCode.NotFound, (await portal.LoginAsync("kmei", "pw-1")).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await portal.GetAsync("/auth/windows", windowsUser: @"SRXGLOBAL\someone")).StatusCode);
    }

    [Fact]
    public async Task Off_AuthTest_SignsInWithWindowsAsBefore()
    {
        await using var portal = await Start(Options(enabled: false));

        var anonymous = await portal.GetAsync("/auth/test");
        Assert.Equal(HttpStatusCode.Unauthorized, anonymous.StatusCode);
        Assert.True(ChallengesForWindows(anonymous));

        var signedIn = await Json(await portal.GetAsync("/auth/test", windowsUser: @"SRXGLOBAL\someone"));
        Assert.Equal(@"SRXGLOBAL\someone", signedIn.GetProperty("identity").GetString());
    }

    // ── Test users on: nothing asks for Windows credentials by itself ─────────────

    [Fact]
    public async Task On_PageLoadChecks_AnswerWithoutAWindowsChallenge()
    {
        await using var portal = await StartWithTestUsers();

        var mode = await portal.GetAsync("/auth/mode");
        var me = await portal.GetAsync("/auth/me");

        Assert.True((await Json(mode)).GetProperty("testUsers").GetBoolean());
        Assert.Equal(HttpStatusCode.OK, me.StatusCode);
        Assert.False((await Json(me)).GetProperty("authenticated").GetBoolean());
        Assert.False(ChallengesForWindows(me));
    }

    [Theory]
    [InlineData("/protected")]
    [InlineData("/auth/test")]
    public async Task On_EverythingElse_NeedsASession_AndSays401WithoutAWindowsChallenge(string path)
    {
        await using var portal = await StartWithTestUsers();

        var response = await portal.GetAsync(path);

        Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode);
        Assert.False(ChallengesForWindows(response));
        Assert.Null(response.Headers.Location);   // an API answers; it never redirects to a login page
    }

    // ── Test account sign-in ──────────────────────────────────────────────────────

    [Fact]
    public async Task On_RightPassword_OpensASession_InTheTestersOwnName()
    {
        await using var portal = await StartWithTestUsers();

        var login = await portal.LoginAsync("kmei", "pw-1");

        Assert.Equal(HttpStatusCode.OK, login.StatusCode);
        Assert.Equal(@"UAT\kmei", (await Json(login)).GetProperty("identity").GetString());
        var cookie = Assert.Single(login.Headers.GetValues("Set-Cookie"));
        Assert.Contains("httponly", cookie, StringComparison.OrdinalIgnoreCase);
        Assert.Contains("samesite=strict", cookie, StringComparison.OrdinalIgnoreCase);

        var me = await Json(await portal.GetAsync("/auth/me"));
        Assert.True(me.GetProperty("authenticated").GetBoolean());
        Assert.Equal(@"UAT\kmei", me.GetProperty("identity").GetString());
        Assert.Equal("inside", await (await portal.GetAsync("/protected")).Content.ReadAsStringAsync());
    }

    [Theory]
    [InlineData("kmei", "wrong")]
    [InlineData("nobody", "pw-1")]
    public async Task On_WrongPasswordOrUnknownName_GetTheSameAnswer_AndNoSession(string name, string password)
    {
        await using var portal = await StartWithTestUsers();

        var login = await portal.LoginAsync(name, password);

        // 400, not 401: under IIS a 401 gets a Windows challenge added, which would open a login dialog.
        Assert.Equal(HttpStatusCode.BadRequest, login.StatusCode);
        Assert.Equal("INVALID_CREDENTIALS", (await Json(login)).GetProperty("code").GetString());
        Assert.False(login.Headers.Contains("Set-Cookie"));
        Assert.Equal(HttpStatusCode.Unauthorized, (await portal.GetAsync("/protected")).StatusCode);
    }

    [Fact]
    public async Task On_EveryAttemptIsAudited_WithTheNameTried_NeverThePassword()
    {
        await using var portal = await StartWithTestUsers();

        await portal.LoginAsync("kmei", "wrong-password-typed");
        await portal.LoginAsync("kmei", "pw-1");

        Assert.Equal(["test-user-sign-in-refused", "test-user-sign-in"], portal.Audit.Events.Select(e => e.EventType));
        Assert.All(portal.Audit.Events, e => Assert.Equal("kmei", e.UserId));
        var logged = JsonSerializer.Serialize(portal.Audit.Events);
        Assert.DoesNotContain("wrong-password-typed", logged);
        Assert.DoesNotContain("pw-1", logged);
    }

    [Fact]
    public async Task On_ALoginPostedAsAForm_IsRefused()
    {
        // Only JSON is accepted, so another site cannot post a login form into the portal.
        await using var portal = await StartWithTestUsers();

        var request = new HttpRequestMessage(HttpMethod.Post, "/auth/login")
        {
            Content = new FormUrlEncodedContent(new Dictionary<string, string> { ["name"] = "kmei", ["password"] = "pw-1" }),
        };
        var response = await portal.App.GetTestClient().SendAsync(request);

        Assert.Equal(HttpStatusCode.UnsupportedMediaType, response.StatusCode);
    }

    [Fact]
    public async Task On_SignOut_RemovesTheCookie()
    {
        await using var portal = await StartWithTestUsers();
        await portal.LoginAsync("kmei", "pw-1");

        var logout = await portal.PostAsync("/auth/logout");

        Assert.Equal(HttpStatusCode.NoContent, logout.StatusCode);
        Assert.Contains(logout.Headers.GetValues("Set-Cookie"), c => c.Contains("expires=Thu, 01 Jan 1970", StringComparison.OrdinalIgnoreCase));
        Assert.False((await Json(await portal.GetAsync("/auth/me"))).GetProperty("authenticated").GetBoolean());
    }

    [Fact]
    public async Task On_AnOpenTestSession_EndsWhenTheListExpires()
    {
        await using var portal = await StartWithTestUsers();
        await portal.LoginAsync("kmei", "pw-1");

        portal.Clock.Now = Today.AddYears(1);

        Assert.False((await Json(await portal.GetAsync("/auth/me"))).GetProperty("authenticated").GetBoolean());
        Assert.Equal(HttpStatusCode.Unauthorized, (await portal.GetAsync("/protected")).StatusCode);
    }

    // ── Windows sign-in alongside ─────────────────────────────────────────────────

    [Fact]
    public async Task On_WindowsSignIn_AsksForWindowsOnlyWhenClicked()
    {
        await using var portal = await StartWithTestUsers();

        var response = await portal.GetAsync("/auth/windows");

        Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode);
        Assert.True(ChallengesForWindows(response));
    }

    [Fact]
    public async Task On_WindowsSignIn_OpensASession_KeepingOnlyTheNameAndSidsRolesUse()
    {
        await using var portal = await StartWithTestUsers();

        var signIn = await portal.GetAsync("/auth/windows", windowsUser: @"SRXGLOBAL\someone");
        Assert.Equal(HttpStatusCode.OK, signIn.StatusCode);

        // Later requests carry only the cookie: no Windows header.
        var me = await Json(await portal.GetAsync("/auth/me"));
        Assert.Equal(@"SRXGLOBAL\someone", me.GetProperty("identity").GetString());

        var claims = me.GetProperty("claims").EnumerateArray()
            .Select(c => (Type: c.GetProperty("type").GetString(), Value: c.GetProperty("value").GetString())).ToList();
        Assert.Contains((ClaimTypes.PrimarySid, UserSid), claims);
        Assert.Contains((ClaimTypes.GroupSid, GroupSid), claims);
        Assert.DoesNotContain(claims, c => c.Type == ClaimTypes.DenyOnlySid);
        Assert.DoesNotContain(claims, c => c.Type == TestUsers.RoleClaim);
        Assert.DoesNotContain(claims, c => c.Value == "noise");
    }

    [Fact]
    public async Task On_AWindowsSession_IsNotEndedByTheTestUserListExpiring()
    {
        await using var portal = await StartWithTestUsers();
        await portal.GetAsync("/auth/windows", windowsUser: @"SRXGLOBAL\someone");

        portal.Clock.Now = Today.AddYears(1);

        Assert.True((await Json(await portal.GetAsync("/auth/me"))).GetProperty("authenticated").GetBoolean());
    }
}
