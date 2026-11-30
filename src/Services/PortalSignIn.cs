using System.Security.Claims;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Authentication.Cookies;
using Microsoft.AspNetCore.Authorization;

namespace MovexPortal.Services;

/// <summary>
/// How people sign in to the portal.
///
/// Test users off (the default, and production): Windows sign-in only, registered exactly as before.
///
/// Test users on (UAT, while AD access is being provisioned): a portal cookie carries every session. People sign in
/// either with Windows (<c>/auth/windows</c>, which copies their name and SIDs into the cookie, so role checks work as
/// before) or with a test account (<c>/auth/login</c>). Requires IIS Anonymous Authentication on for the /api application,
/// with Windows Authentication still on; every endpoint then needs a signed-in user unless it says otherwise.
/// </summary>
public sealed class PortalSignIn(TestUsers testUsers, string windowsScheme)
{
    public const string CookieScheme = "SmPortal";
    public const string CookieName = "SmPortal.Auth";

    public TestUsers TestUsers { get; } = testUsers;

    /// <summary>"Windows" under IIS, "Negotiate" on Kestrel.</summary>
    public string WindowsScheme { get; } = windowsScheme;

    /// <summary>Whether the portal runs with the cookie and the test-user sign-in, fixed at startup.</summary>
    public bool TestUsersOn => TestUsers.Enabled;

    // The claims role checks read (ReportAccess uses the primary SID and group SIDs). Everything else in a Windows token
    // — deny-only SIDs, device claims — stays out of the cookie, keeping it small.
    private static readonly HashSet<string> WindowsClaimsKept = [ClaimTypes.Name, ClaimTypes.PrimarySid, ClaimTypes.GroupSid];

    /// <summary>The cookie identity for someone Windows has just signed in.</summary>
    public static ClaimsPrincipal FromWindows(ClaimsPrincipal windows)
    {
        var claims = windows.Claims
            .Where(c => WindowsClaimsKept.Contains(c.Type))
            .Select(c => new Claim(c.Type, c.Value))
            .ToList();
        var type = windows.Identity?.AuthenticationType ?? "Windows";
        return new ClaimsPrincipal(new ClaimsIdentity(claims, type, ClaimTypes.Name, ClaimTypes.Role));
    }
}

public static class PortalAuthentication
{
    /// <summary>
    /// Registers sign-in. <paramref name="addWindowsScheme"/> registers the Windows scheme when the host needs it
    /// (Negotiate on Kestrel; IIS registers its own).
    /// </summary>
    public static IServiceCollection AddPortalAuthentication(
        this IServiceCollection services,
        TestUsersOptions options,
        string windowsScheme,
        Action<AuthenticationBuilder> addWindowsScheme,
        TimeProvider? clock = null)
    {
        var testUsers = new TestUsers(options, clock ?? TimeProvider.System);
        services.AddSingleton(testUsers);
        services.AddSingleton(new PortalSignIn(testUsers, windowsScheme));
        services.AddSingleton<IAuthorizationHandler, EveryModuleHandler>();

        if (!options.Enabled)
        {
            addWindowsScheme(services.AddAuthentication(windowsScheme));
            services.AddAuthorization(authorization => PortalPolicies.Add(authorization, asFallbackToo: false));
            return services;
        }

        var auth = services.AddAuthentication(PortalSignIn.CookieScheme)
            .AddCookie(PortalSignIn.CookieScheme, cookie =>
            {
                cookie.Cookie.Name = PortalSignIn.CookieName;
                cookie.Cookie.HttpOnly = true;
                cookie.Cookie.SameSite = SameSiteMode.Strict;
                cookie.Cookie.SecurePolicy = CookieSecurePolicy.SameAsRequest;   // UAT runs on HTTP
                cookie.ExpireTimeSpan = TimeSpan.FromHours(8);
                cookie.SlidingExpiration = true;
                cookie.Events = new CookieAuthenticationEvents
                {
                    // An API answers; it never redirects to a login page. The SPA shows its own sign-in page on 401.
                    OnRedirectToLogin = context =>
                    {
                        context.Response.StatusCode = StatusCodes.Status401Unauthorized;
                        return Task.CompletedTask;
                    },
                    OnRedirectToAccessDenied = context =>
                    {
                        context.Response.StatusCode = StatusCodes.Status403Forbidden;
                        return Task.CompletedTask;
                    },
                    OnValidatePrincipal = context =>
                    {
                        if (context.Principal is { } principal && !testUsers.StillValid(principal))
                            context.RejectPrincipal();
                        return Task.CompletedTask;
                    },
                };
            });
        addWindowsScheme(auth);

        // IIS lets anonymous requests through while test users are on, so the portal itself must refuse them: the
        // default policy also covers endpoints that carry no [Authorize] of their own.
        services.AddAuthorization(authorization => PortalPolicies.Add(authorization, asFallbackToo: true));

        return services;
    }
}
