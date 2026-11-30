using System.Security.Claims;

namespace MovexPortal.Services;

/// <summary>
/// Which Supply Chain Workbench role a signed-in person acts in. The three roles and their AD groups are in
/// config/rbac-config.json (same file and same SID matching as <see cref="ReportAccess"/>); this only chooses
/// among them.
///
/// Reporting-Service takes one role per request, so a person in several groups acts in the most powerful:
/// manager over planner over buyer (plan, 2026-11-06). A person in none has no role, so no access.
/// Reporting-Service then decides what the role may see and change; the portal only says which role it is.
/// </summary>
public sealed class SupplyChainAccess(ReportAccess access)
{
    public const string BuyerRole = "SupplyChain_Buyer";
    public const string PlannerRole = "SupplyChain_Planner";
    public const string ManagerRole = "SupplyChain_Manager";

    private static readonly HashSet<string> WorkbenchRoles = new([BuyerRole, PlannerRole, ManagerRole], StringComparer.OrdinalIgnoreCase);

    // The Workbench roles plus the Supply Chain report roles: the roles a Supply Chain person normally holds.
    private static readonly HashSet<string> ModuleRoles =
        new([.. WorkbenchRoles, "Reporting_SupplyChain", "Reporting_SupplyChain_Management"], StringComparer.OrdinalIgnoreCase);

    /// <summary>
    /// Whether the portal limits this person to the Supply Chain module and Reports (decision 007). True for a UAT test
    /// account, and for someone who holds a Workbench role and no roles besides the Supply Chain ones. Anyone who
    /// holds any other portal role keeps every module, and so does someone with no Workbench role.
    /// </summary>
    public bool SupplyChainOnly(ClaimsPrincipal user)
    {
        if (TestUsers.IsTestUser(user)) return true;
        var held = access.RolesHeldBy(user);
        return held.Overlaps(WorkbenchRoles) && held.IsSubsetOf(ModuleRoles);
    }

    /// <summary>"manager", "planner" or "buyer" (the values Reporting-Service's X-SC-Role takes), or null for no access.</summary>
    public string? RoleOf(ClaimsPrincipal user)
    {
        if (access.CanRun(user, ManagerRole)) return "manager";
        if (access.CanRun(user, PlannerRole)) return "planner";
        if (access.CanRun(user, BuyerRole)) return "buyer";
        return null;
    }
}
