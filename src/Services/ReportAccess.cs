using System.Collections.Concurrent;
using System.Security.Claims;
using System.Security.Principal;

namespace MovexPortal.Services;

/// <summary>
/// Decides whether a user holds the role a report requires. Roles and their AD groups come from
/// config/rbac-config.json (the same file as the M3 roles), e.g.
///
///   { "name": "Reporting_Read", "adGroups": [ "SRXGLOBAL\\PORTAL-REPORTS-FIN" ], ... }
///
/// The role names are the catalog's per-report "requiredRole". Windows authentication carries AD
/// groups only as SIDs (groupsid claims), so group names are resolved to SIDs once, at startup,
/// and matched against the token. Nested groups work — Windows puts them in the token.
/// An entry may also be a SID ("S-1-5-21-…"), used as-is when name lookup is unavailable.
///
/// Deny by default: a role with no groups, or a group that cannot be resolved, grants nothing.
/// An unresolvable group is logged and skipped rather than stopping the portal.
///
/// Shares only the config file with the M3 RBAC — none of RbacMiddleware's endpoint or
/// risk-level rules apply here.
/// </summary>
public sealed class ReportAccess
{
    private readonly IReadOnlyDictionary<string, IReadOnlyCollection<string>> _roleSids;

    public ReportAccess(IReadOnlyDictionary<string, IReadOnlyCollection<string>> roleSids)
    {
        _roleSids = new Dictionary<string, IReadOnlyCollection<string>>(roleSids, StringComparer.OrdinalIgnoreCase);
    }

    // Roles already reported as missing, so a role the catalog names but the config lacks is logged once,
    // not on every page load.
    private readonly ConcurrentDictionary<string, bool> _reportedUnconfigured = new(StringComparer.OrdinalIgnoreCase);

    /// <summary>The name used for a report that declares no role at all.</summary>
    public const string NoRole = "(none)";

    /// <summary>
    /// Roles that reports require but rbac-config.json does not define, each returned only the first time
    /// it is seen. <see cref="CanRun"/> denies both "role not configured" and "nobody is in the group", so a
    /// typo in the catalog — or a catalog deployed before the portal config — would hide a report from
    /// everyone without any error. A role that is configured but has no resolvable groups is not reported
    /// here: startup already logs that.
    /// </summary>
    public IReadOnlyList<string> NewlyUnconfiguredRoles(IEnumerable<string?> requiredRoles)
    {
        var found = new List<string>();
        foreach (var required in requiredRoles)
        {
            var role = string.IsNullOrWhiteSpace(required) ? NoRole : required.Trim();
            if (role != NoRole && _roleSids.ContainsKey(role)) continue;
            if (_reportedUnconfigured.TryAdd(role, true)) found.Add(role);
        }
        return found;
    }

    /// <summary>True when the user holds the role a report requires.</summary>
    public bool CanRun(ClaimsPrincipal user, string? requiredRole)
    {
        if (string.IsNullOrWhiteSpace(requiredRole) || !_roleSids.TryGetValue(requiredRole.Trim(), out var sids))
            return false;

        return UserSids(user).Overlaps(sids) || HoldsAsTestUser(user, requiredRole.Trim());
    }

    /// <summary>Every configured role the user holds, matched the same way as <see cref="CanRun"/>.</summary>
    public IReadOnlySet<string> RolesHeldBy(ClaimsPrincipal user)
    {
        var userSids = UserSids(user);
        return _roleSids
            .Where(role => userSids.Overlaps(role.Value) || HoldsAsTestUser(user, role.Key))
            .Select(role => role.Key)
            .ToHashSet(StringComparer.OrdinalIgnoreCase);
    }

    // A test user (UAT) has no SIDs: their roles come from the test-user list as claims only the portal's sign-in issues.
    // The role must still be one rbac-config.json defines (checked above).
    private static bool HoldsAsTestUser(ClaimsPrincipal user, string role) =>
        user.Claims.Any(c => c.Type == TestUsers.RoleClaim && string.Equals(c.Value, role, StringComparison.OrdinalIgnoreCase));

    // Group memberships plus the user's own SID (so a person can be mapped directly).
    // Deny-only SIDs are deliberately excluded.
    private static HashSet<string> UserSids(ClaimsPrincipal user) =>
        user.Claims
            .Where(c => c.Type == ClaimTypes.GroupSid || c.Type == ClaimTypes.PrimarySid)
            .Select(c => c.Value)
            .ToHashSet(StringComparer.OrdinalIgnoreCase);

    /// <summary>Builds the role → SID map, resolving each configured account name.</summary>
    public static ReportAccess FromConfiguration(
        Dictionary<string, string[]> roleGroups,
        Func<string, string?> resolveSid,
        ILogger logger)
    {
        var roleSids = new Dictionary<string, IReadOnlyCollection<string>>(StringComparer.OrdinalIgnoreCase);

        foreach (var (role, groups) in roleGroups)
        {
            var sids = new List<string>();
            foreach (var group in groups.Where(g => !string.IsNullOrWhiteSpace(g)))
            {
                // An entry that is already a SID is used as-is — the fallback when name lookup
                // is unavailable on the server.
                string? sid = null;
                if (group.Trim().StartsWith("S-1-", StringComparison.OrdinalIgnoreCase))
                    sid = group.Trim();
                else
                {
                    try { sid = resolveSid(group.Trim()); }
                    catch (Exception ex) { logger.LogError(ex, "[ReportAccess] Could not resolve AD group {Group}", group); }
                }

                if (sid is null)
                {
                    logger.LogError("[ReportAccess] AD group {Group} for role {Role} not found — it grants no access", group, role);
                    continue;
                }

                sids.Add(sid);
                logger.LogInformation("[ReportAccess] Role {Role} ← {Group}", role, group);
            }

            if (sids.Count == 0)
                logger.LogWarning("[ReportAccess] Role {Role} has no resolvable AD groups — nobody can run its reports", role);

            roleSids[role] = sids;
        }

        return new ReportAccess(roleSids);
    }

    /// <summary>Resolves "DOMAIN\Group" to its SID via the domain the server belongs to.</summary>
    public static string? ResolveWindowsAccount(string accountName) =>
        OperatingSystem.IsWindows()
            ? new NTAccount(accountName).Translate(typeof(SecurityIdentifier)).Value
            : null;
}
