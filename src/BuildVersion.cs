using System.Reflection;

namespace MovexPortal;

/// <summary>
/// The build this portal runs: the version and the commit it was built from ("1.0.0+4af23a7"), read from the
/// informational version the .NET SDK stamps on the assembly. Reporting-Service has the same class; GET /version
/// returns both, so feedback says what it was seen on and builds from different commits can be spotted.
/// </summary>
public static class BuildVersion
{
    private const int CommitLength = 7;

    public static string Current { get; } = Short(
        typeof(BuildVersion).Assembly.GetCustomAttribute<AssemblyInformationalVersionAttribute>()?.InformationalVersion);

    /// <summary>"1.0.0+&lt;full commit&gt;" as "1.0.0+&lt;7 characters&gt;"; "unknown" when nothing was stamped.</summary>
    public static string Short(string? informational)
    {
        var text = informational?.Trim();
        if (string.IsNullOrEmpty(text)) return "unknown";
        var plus = text.IndexOf('+');
        if (plus < 0 || text.Length - plus - 1 <= CommitLength) return text;
        return text[..(plus + 1 + CommitLength)];
    }
}
