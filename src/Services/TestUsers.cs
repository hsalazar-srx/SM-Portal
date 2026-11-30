using System.Security.Claims;
using System.Security.Cryptography;
using System.Text.RegularExpressions;

namespace MovexPortal.Services;

/// <summary>Configuration section <c>TestUsers</c>, kept in the server secrets file so deployments never touch it.</summary>
public sealed class TestUsersOptions
{
    public const string Section = "TestUsers";

    /// <summary>Off by default. When on, the sign-in page also offers test accounts next to Windows sign-in.</summary>
    public bool Enabled { get; set; }

    /// <summary>Last day the test accounts work (inclusive). Required when enabled, at most 90 days ahead.</summary>
    public DateOnly? ExpiresOn { get; set; }

    public List<TestUserEntry> Users { get; set; } = [];
}

public sealed class TestUserEntry
{
    /// <summary>The person's usual account name (or MOVEX buyer code), without a domain. They sign in as <c>UAT\Name</c>.</summary>
    public string Name { get; set; } = string.Empty;

    /// <summary><c>pbkdf2-sha256$iterations$salt$hash</c>, made with <see cref="TestUsers.HashPassword"/> or the runbook's script.</summary>
    public string PasswordHash { get; set; } = string.Empty;

    /// <summary>Role names from config/rbac-config.json, e.g. SupplyChain_Buyer, Reporting_SupplyChain.</summary>
    public List<string> Roles { get; set; } = [];
}

/// <summary>
/// UAT accounts for testers who cannot use Windows sign-in (for example Melbourne, whose domain SRXGLOBAL does not trust).
///
/// Each tester has their own account named after them: Reporting-Service strips the domain from <c>UAT\name</c> and maps the
/// name to MOVEX buyer codes, and the edit history shows who did what. A test user holds the roles listed for them as
/// <see cref="RoleClaim"/> claims, which <see cref="ReportAccess"/> honours in place of AD group SIDs. Only the portal's own
/// sign-in issues these claims; a Windows token never carries them.
///
/// The list stops working the day after <see cref="TestUsersOptions.ExpiresOn"/>, ending open sessions too, so a forgotten
/// switch fails closed.
/// </summary>
public sealed class TestUsers(TestUsersOptions options, TimeProvider clock)
{
    public const string RoleClaim = "urn:smportal:test-user-role";
    public const string MarkerClaim = "urn:smportal:test-user";
    public const string Domain = "UAT";
    public const string AuthenticationType = "TestUser";

    public const int DefaultIterations = 600_000;
    private const int MinimumIterations = 100_000;
    private const int MaximumDaysAhead = 90;
    private const string Algorithm = "pbkdf2-sha256";
    private const int SaltBytes = 16;
    private const int HashBytes = 32;

    private static readonly Regex PlainName = new("^[A-Za-z0-9._-]{1,64}$", RegexOptions.CultureInvariant);

    // Checked against when the name is unknown, so a wrong name takes as long as a wrong password.
    private static readonly Lazy<string> DummyHash = new(() => HashPassword(Guid.NewGuid().ToString(), DefaultIterations));

    private readonly Dictionary<string, TestUserEntry> _users = options.Users
        .Where(u => !string.IsNullOrWhiteSpace(u.Name))
        .GroupBy(u => u.Name.Trim(), StringComparer.OrdinalIgnoreCase)
        .ToDictionary(g => g.Key, g => g.First(), StringComparer.OrdinalIgnoreCase);

    public bool Enabled => options.Enabled;

    public DateOnly? ExpiresOn => options.ExpiresOn;

    private DateOnly Today => DateOnly.FromDateTime(clock.GetLocalNow().DateTime);

    /// <summary>True while test accounts may sign in: switched on and not past the expiry date.</summary>
    public bool Active => options.Enabled && options.ExpiresOn is { } last && Today <= last;

    /// <summary>The signed-in tester, or null for a wrong password, an unknown name, or a list that is off or expired.</summary>
    public ClaimsPrincipal? SignIn(string? name, string? password)
    {
        if (!Active || string.IsNullOrWhiteSpace(name) || string.IsNullOrEmpty(password)) return null;

        if (!_users.TryGetValue(name.Trim(), out var user))
        {
            VerifyPassword(password, DummyHash.Value);
            return null;
        }

        if (!VerifyPassword(password, user.PasswordHash)) return null;

        var account = $@"{Domain}\{user.Name.Trim()}";
        var claims = new List<Claim>
        {
            new(ClaimTypes.Name, account),
            new(MarkerClaim, user.Name.Trim()),
        };
        claims.AddRange(user.Roles.Where(r => !string.IsNullOrWhiteSpace(r)).Select(r => new Claim(RoleClaim, r.Trim())));
        return new ClaimsPrincipal(new ClaimsIdentity(claims, AuthenticationType, ClaimTypes.Name, RoleClaim));
    }

    public static bool IsTestUser(ClaimsPrincipal principal) => principal.HasClaim(c => c.Type == MarkerClaim);

    /// <summary>
    /// Whether an open session may continue. Windows sessions are not this list's business. A test session ends when the
    /// list is switched off or expires, or the person is taken off it.
    /// </summary>
    public bool StillValid(ClaimsPrincipal principal)
    {
        if (!IsTestUser(principal)) return true;
        var name = principal.FindFirst(MarkerClaim)?.Value;
        return Active && name is not null && _users.ContainsKey(name);
    }

    /// <summary>Problems that stop the portal starting. Never quotes a hash.</summary>
    public static IReadOnlyList<string> Validate(TestUsersOptions options, IEnumerable<string> knownRoles, TimeProvider clock)
    {
        if (!options.Enabled) return [];

        var problems = new List<string>();
        var today = DateOnly.FromDateTime(clock.GetLocalNow().DateTime);
        var roles = new HashSet<string>(knownRoles, StringComparer.OrdinalIgnoreCase);

        if (options.ExpiresOn is not { } last)
            problems.Add("TestUsers:ExpiresOn is required when test users are enabled.");
        else if (last < today || last > today.AddDays(MaximumDaysAhead))
            problems.Add($"TestUsers:ExpiresOn must be between today and {MaximumDaysAhead} days ahead; it is {last:yyyy-MM-dd}.");

        if (options.Users.Count == 0)
            problems.Add("TestUsers:Users is empty; list at least one tester or switch test users off.");

        var seen = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        for (var i = 0; i < options.Users.Count; i++)
        {
            var user = options.Users[i];
            var name = user.Name?.Trim() ?? string.Empty;
            var label = PlainName.IsMatch(name) ? name : $"#{i + 1}";

            if (!PlainName.IsMatch(name))
                problems.Add($"TestUsers:Users {label}: Name must be a plain account name (letters, digits, '.', '_', '-'), with no domain.");
            else if (!seen.Add(name))
                problems.Add($"TestUsers:Users {label}: the same name appears more than once.");

            if (!TryParseHash(user.PasswordHash, out var iterations, out _, out _) || iterations < MinimumIterations)
                problems.Add($"TestUsers:Users {label}: PasswordHash must be a {Algorithm} hash with at least {MinimumIterations:N0} iterations (see the runbook).");

            if (user.Roles.Count == 0)
                problems.Add($"TestUsers:Users {label}: list at least one role.");
            foreach (var role in user.Roles.Where(r => !roles.Contains(r?.Trim() ?? string.Empty)))
                problems.Add($"TestUsers:Users {label}: role '{role}' is not in rbac-config.json.");
        }

        return problems;
    }

    public static string HashPassword(string password, int iterations = DefaultIterations)
    {
        var salt = RandomNumberGenerator.GetBytes(SaltBytes);
        var hash = Rfc2898DeriveBytes.Pbkdf2(password, salt, iterations, HashAlgorithmName.SHA256, HashBytes);
        return $"{Algorithm}${iterations}${Convert.ToBase64String(salt)}${Convert.ToBase64String(hash)}";
    }

    public static bool VerifyPassword(string password, string stored)
    {
        if (!TryParseHash(stored, out var iterations, out var salt, out var expected)) return false;
        var actual = Rfc2898DeriveBytes.Pbkdf2(password, salt, iterations, HashAlgorithmName.SHA256, expected.Length);
        return CryptographicOperations.FixedTimeEquals(actual, expected);
    }

    private static bool TryParseHash(string? stored, out int iterations, out byte[] salt, out byte[] hash)
    {
        iterations = 0;
        salt = hash = [];
        var parts = (stored ?? string.Empty).Split('$');
        if (parts.Length != 4 || parts[0] != Algorithm || !int.TryParse(parts[1], out iterations) || iterations < 1)
            return false;
        try
        {
            salt = Convert.FromBase64String(parts[2]);
            hash = Convert.FromBase64String(parts[3]);
        }
        catch (FormatException)
        {
            return false;
        }
        return salt.Length > 0 && hash.Length > 0;
    }
}
