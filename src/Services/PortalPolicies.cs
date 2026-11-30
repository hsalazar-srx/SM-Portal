using Microsoft.AspNetCore.Authorization;

namespace MovexPortal.Services;

/// <summary>
/// Which modules a signed-in person reaches (decisions 006 and 007).
///
/// | Person                                              | Supply Chain | Reports | Everything else |
/// |-----------------------------------------------------|--------------|---------|-----------------|
/// | UAT test account                                    | yes          | no      | no              |
/// | Supply Chain only (<see cref="SupplyChainAccess.SupplyChainOnly"/>) | yes | yes | no         |
/// | Everyone else                                       | yes          | yes     | yes             |
///
/// "Yes" means past this gate only: each module still checks its own roles (the Workbench role, report roles, M3 RBAC).
///
/// A plain <c>[Authorize]</c> uses the default policy, which refuses the first two rows. So does the fallback policy
/// while test users are on. A module opens itself to them only by naming <see cref="SignedIn"/> or <see cref="Reports"/>,
/// and a test lists every controller that does.
/// </summary>
public static class PortalPolicies
{
    /// <summary>Anyone signed in: the Supply Chain module, and the Windows sign-in check.</summary>
    public const string SignedIn = "SignedIn";

    /// <summary>Anyone signed in except a UAT test account: Reports.</summary>
    public const string Reports = "Reports";

    internal static void Add(AuthorizationOptions options, bool asFallbackToo)
    {
        var everyModule = new AuthorizationPolicyBuilder()
            .RequireAuthenticatedUser()
            .AddRequirements(new EveryModuleRequirement())
            .Build();

        options.DefaultPolicy = everyModule;
        if (asFallbackToo) options.FallbackPolicy = everyModule;
        options.AddPolicy(SignedIn, policy => policy.RequireAuthenticatedUser());
        options.AddPolicy(Reports, policy => policy
            .RequireAuthenticatedUser()
            .RequireAssertion(context => !TestUsers.IsTestUser(context.User)));
    }
}

/// <summary>Met by anyone who is not limited to the Supply Chain module.</summary>
public sealed class EveryModuleRequirement : IAuthorizationRequirement;

public sealed class EveryModuleHandler(SupplyChainAccess access) : AuthorizationHandler<EveryModuleRequirement>
{
    protected override Task HandleRequirementAsync(AuthorizationHandlerContext context, EveryModuleRequirement requirement)
    {
        if (!access.SupplyChainOnly(context.User)) context.Succeed(requirement);
        return Task.CompletedTask;
    }
}
