#nullable enable

using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using MovexPortal.Models;
using MovexPortal.Services;
using System;
using System.Collections.Generic;
using System.Linq;
using System.Security.Claims;
using System.Threading.Tasks;

namespace MovexPortal.Controllers;

/// <summary>
/// Sign-in. With test users off the portal uses Windows sign-in only and the SPA calls <c>/auth/test</c>, as before.
/// With test users on (UAT) the SPA reads <c>/auth/mode</c> and <c>/auth/me</c>, then signs in with Windows
/// (<c>/auth/windows</c>) or a test account (<c>/auth/login</c>); see <see cref="PortalSignIn"/>.
/// </summary>
[ApiController]
[Route("auth")]
public class AuthController(
    PortalSignIn signIn,
    SupplyChainAccess supplyChain,
    IAuditService audit,
    ILogger<AuthController> logger) : ControllerBase
{
    public sealed record LoginRequest(string? Name, string? Password);

    /// <summary>
    /// Test AD authentication and return user identity with claims.
    /// Requires [Authorize] attribute to trigger Windows Auth challenge.
    /// </summary>
    [HttpGet("test")]
    [Authorize(Policy = PortalPolicies.SignedIn)]   // everyone signs in here, Supply-Chain-only people included
    public IActionResult Test()
    {
        var user = HttpContext.User;
        var identity = user.Identity?.Name ?? "UNKNOWN";
        var isAuthenticated = user.Identity?.IsAuthenticated ?? false;
        var authType = user.Identity?.AuthenticationType ?? "UNKNOWN";

        var claims = user.Claims
            .Select(c => new { Type = c.Type, Value = c.Value })
            .ToList();

        // Log authentication success
        Console.WriteLine($"\n[AUTH] ===== AD AUTHENTICATION SUCCESS =====");
        Console.WriteLine($"[AUTH] User: {identity}");
        Console.WriteLine($"[AUTH] Auth Type: {authType}");
        Console.WriteLine($"[AUTH] Is Authenticated: {isAuthenticated}");
        Console.WriteLine($"[AUTH] Claims Count: {claims.Count}");
        foreach (var claim in claims)
        {
            Console.WriteLine($"[AUTH] Claim: {claim.Type} = {claim.Value}");
        }
        Console.WriteLine($"[AUTH] ===== AUTH SUCCESS END =====");

        return Ok(Describe(user));
    }

    /// <summary>Whether the sign-in page offers test accounts. Anonymous: the page needs it before anyone signs in.</summary>
    [HttpGet("mode")]
    [AllowAnonymous]
    public IActionResult Mode() => Ok(new { testUsers = signIn.TestUsersOn });

    /// <summary>
    /// Who is signed in, or <c>authenticated: false</c>. Never challenges: on a PC outside SRXGLOBAL a Windows challenge
    /// opens a login dialog nobody there can answer, so page load must not cause one.
    /// </summary>
    [HttpGet("me")]
    [AllowAnonymous]
    public IActionResult Me() =>
        User.Identity?.IsAuthenticated == true ? Ok(Describe(User)) : Ok(new { authenticated = false });

    /// <summary>Signs in with Windows, then keeps the person in the portal cookie. Only with test users on.</summary>
    [HttpGet("windows")]
    [AllowAnonymous]
    public async Task<IActionResult> Windows()
    {
        if (!signIn.TestUsersOn) return NotFound();

        var result = await HttpContext.AuthenticateAsync(signIn.WindowsScheme);
        if (!result.Succeeded || result.Principal?.Identity?.IsAuthenticated != true)
            return Challenge(signIn.WindowsScheme);

        var principal = PortalSignIn.FromWindows(result.Principal);
        await HttpContext.SignInAsync(PortalSignIn.CookieScheme, principal);
        logger.LogInformation("[Auth] Windows sign-in {User}", principal.Identity?.Name);
        return Ok(Describe(principal));
    }

    /// <summary>
    /// Signs in with a test account. JSON only, so another site cannot post a form here. A wrong password and an unknown
    /// name get the same 400; not 401, because under IIS a 401 gets a Windows challenge added and opens a login dialog.
    /// </summary>
    [HttpPost("login")]
    [AllowAnonymous]
    public async Task<IActionResult> Login([FromBody] LoginRequest request)
    {
        if (!signIn.TestUsersOn) return NotFound();

        var name = (request.Name ?? string.Empty).Trim();
        var principal = signIn.TestUsers.SignIn(name, request.Password);

        await Audit(principal is null ? "test-user-sign-in-refused" : "test-user-sign-in", name);

        if (principal is null)
            return BadRequest(new { error = "The user name or password is wrong, or test accounts have expired.", code = "INVALID_CREDENTIALS" });

        await HttpContext.SignInAsync(PortalSignIn.CookieScheme, principal);
        return Ok(Describe(principal));
    }

    /// <summary>Ends the portal session. Only with test users on; Windows-only sign-in has no session to end.</summary>
    [HttpPost("logout")]
    [AllowAnonymous]
    public async Task<IActionResult> Logout()
    {
        if (!signIn.TestUsersOn) return NotFound();

        await HttpContext.SignOutAsync(PortalSignIn.CookieScheme);
        return NoContent();
    }

    /// <summary>
    /// Diagnostic endpoint to check authentication schemes and current user state.
    /// Does NOT require authentication.
    /// </summary>
    [HttpGet("diagnostic")]
    [AllowAnonymous]
    public IActionResult Diagnostic()
    {
        var user = HttpContext.User;
        var identity = user.Identity;

        Console.WriteLine($"\n[AUTH-DIAGNOSTIC] User identity type: {identity?.GetType().Name}");
        Console.WriteLine($"[AUTH-DIAGNOSTIC] User identity name: {identity?.Name}");
        Console.WriteLine($"[AUTH-DIAGNOSTIC] Is authenticated: {identity?.IsAuthenticated}");
        Console.WriteLine($"[AUTH-DIAGNOSTIC] Auth type: {identity?.AuthenticationType}");
        Console.WriteLine($"[AUTH-DIAGNOSTIC] Claims count: {user.Claims.Count()}");

        return Ok(new
        {
            identityType = identity?.GetType().Name,
            identityName = identity?.Name,
            isAuthenticated = identity?.IsAuthenticated,
            authType = identity?.AuthenticationType,
            claimCount = user.Claims.Count(),
            message = "Check console output for diagnostic info"
        });
    }

    // The shape the SPA's authService.parseUserContext reads. supplyChainOnly tells the home page which modules to offer;
    // the server enforces it anyway (PortalPolicies).
    private object Describe(ClaimsPrincipal user) => new
    {
        authenticated = user.Identity?.IsAuthenticated ?? false,
        identity = user.Identity?.Name ?? "UNKNOWN",
        claims = user.Claims.Select(c => new { type = c.Type, value = c.Value }).ToList(),
        authType = user.Identity?.AuthenticationType ?? "UNKNOWN",
        supplyChainOnly = supplyChain.SupplyChainOnly(user),
    };

    // Who tried and whether it worked; never the password. A failing audit store does not block sign-in.
    private async Task Audit(string eventType, string name)
    {
        try
        {
            await audit.LogAsync(new AuditEvent(
                eventType,
                name.Length > 64 ? name[..64] : name,
                "auth/login",
                RiskLevel.Medium,
                DateTimeOffset.UtcNow,
                new Dictionary<string, object> { ["remoteIp"] = HttpContext.Connection.RemoteIpAddress?.ToString() ?? "unknown" }),
                HttpContext.RequestAborted);
        }
        catch (Exception ex) when (ex is not OperationCanceledException)
        {
            logger.LogError(ex, "[Auth] Audit of a test-user sign-in failed");
        }
    }
}
