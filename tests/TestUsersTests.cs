using System;
using System.Collections.Generic;
using System.Linq;
using System.Security.Claims;
using Microsoft.Extensions.Configuration;
using MovexPortal.Services;
using Xunit;

namespace MovexPortal.Tests;

/// <summary>
/// Test users: UAT accounts for testers who cannot use Windows sign-in (for example Melbourne, a domain SRXGLOBAL does not
/// trust). Each tester has their own account named after them, so Reporting-Service maps them to their buyer codes and the
/// history shows who did what. The list lives in the server secrets file and stops working on its expiry date.
/// </summary>
public class TestUsersTests
{
    // Few iterations keep the tests fast; production hashes use TestUsers.DefaultIterations.
    private const int FastIterations = 1_000;

    internal sealed class FixedClock(DateTimeOffset now) : TimeProvider
    {
        public DateTimeOffset Now { get; set; } = now;
        public override DateTimeOffset GetUtcNow() => Now;
        public override TimeZoneInfo LocalTimeZone => TimeZoneInfo.Utc;
    }

    internal static readonly DateTimeOffset Today = new(2026, 12, 1, 9, 0, 0, TimeSpan.Zero);

    internal static TestUsersOptions Options(bool enabled = true, DateOnly? expiresOn = null, TestUserEntry[]? users = null) => new()
    {
        Enabled = enabled,
        ExpiresOn = expiresOn ?? new DateOnly(2026, 12, 31),
        Users = (users ?? []).ToList(),
    };

    internal static TestUsersOptions Options(TestUserEntry users, bool enabled = true, DateOnly? expiresOn = null) =>
        Options(enabled, expiresOn, [users]);

    internal static TestUserEntry Entry(string name, string password, params string[] roles) => new()
    {
        Name = name,
        PasswordHash = TestUsers.HashPassword(password, FastIterations),
        Roles = roles.ToList(),
    };

    private static TestUsers Users(TestUsersOptions options, FixedClock? clock = null) =>
        new(options, clock ?? new FixedClock(Today));

    private static readonly string[] KnownRoles =
        [SupplyChainAccess.BuyerRole, SupplyChainAccess.PlannerRole, SupplyChainAccess.ManagerRole, "Reporting_SupplyChain"];

    // A well-formed production hash; Validate only reads its shape, it never derives it.
    private const string ProductionHash = "pbkdf2-sha256$600000$AAAAAAAAAAAAAAAAAAAAAA==$AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=";

    private static TestUserEntry Valid(string name = "kmei", params string[] roles) => new()
    {
        Name = name,
        PasswordHash = ProductionHash,
        Roles = roles.Length == 0 ? [SupplyChainAccess.BuyerRole] : roles.ToList(),
    };

    private static IReadOnlyList<string> Validate(TestUsersOptions options) =>
        TestUsers.Validate(options, KnownRoles, new FixedClock(Today));

    // ── Signing in ────────────────────────────────────────────────────────────────

    [Fact]
    public void RightPassword_SignsInAsUatName_WithThatPersonsRoles()
    {
        var users = Users(Options(users: Entry("kmei", "correct horse", SupplyChainAccess.BuyerRole, "Reporting_SupplyChain")));

        var principal = users.SignIn("kmei", "correct horse");

        Assert.NotNull(principal);
        Assert.Equal(@"UAT\kmei", principal!.Identity!.Name);
        Assert.True(principal.Identity.IsAuthenticated);
        Assert.Equal(
            new[] { "Reporting_SupplyChain", SupplyChainAccess.BuyerRole }.OrderBy(r => r),
            principal.FindAll(TestUsers.RoleClaim).Select(c => c.Value).OrderBy(r => r));
        Assert.True(TestUsers.IsTestUser(principal));
    }

    [Fact]
    public void NameIsMatchedIgnoringCase_AndTheConfiguredSpellingIsUsed()
    {
        var users = Users(Options(users: Entry("KMei", "pw-1", SupplyChainAccess.BuyerRole)));

        Assert.Equal(@"UAT\KMei", users.SignIn(" kmei ", "pw-1")!.Identity!.Name);
    }

    [Theory]
    [InlineData("kmei", "wrong")]
    [InlineData("nobody", "pw-1")]
    [InlineData("kmei", "")]
    [InlineData("", "pw-1")]
    [InlineData(null, "pw-1")]
    [InlineData("kmei", null)]
    public void WrongPasswordOrUnknownName_IsRefused(string? name, string? password)
    {
        var users = Users(Options(users: Entry("kmei", "pw-1", SupplyChainAccess.BuyerRole)));

        Assert.Null(users.SignIn(name, password));
    }

    [Fact]
    public void SwitchedOff_NobodySignsIn()
    {
        var users = Users(Options(enabled: false, users: Entry("kmei", "pw-1", SupplyChainAccess.BuyerRole)));

        Assert.False(users.Active);
        Assert.Null(users.SignIn("kmei", "pw-1"));
    }

    [Fact]
    public void OnTheExpiryDate_StillWorks_TheDayAfter_NobodySignsIn()
    {
        var clock = new FixedClock(new DateTimeOffset(2026, 12, 31, 23, 0, 0, TimeSpan.Zero));
        var users = Users(Options(expiresOn: new DateOnly(2026, 12, 31), users: Entry("kmei", "pw-1", SupplyChainAccess.BuyerRole)), clock);

        Assert.NotNull(users.SignIn("kmei", "pw-1"));

        clock.Now = new DateTimeOffset(2027, 1, 1, 0, 30, 0, TimeSpan.Zero);
        Assert.False(users.Active);
        Assert.Null(users.SignIn("kmei", "pw-1"));
    }

    // ── A session already open ────────────────────────────────────────────────────

    [Fact]
    public void OpenSession_EndsWhenTheListExpires_OrThePersonIsRemoved()
    {
        var clock = new FixedClock(Today);
        var before = Users(Options(users: Entry("kmei", "pw-1", SupplyChainAccess.BuyerRole)), clock);
        var session = before.SignIn("kmei", "pw-1")!;

        Assert.True(before.StillValid(session));

        var removed = Users(Options(users: Entry("other", "pw-2", SupplyChainAccess.BuyerRole)), clock);
        Assert.False(removed.StillValid(session));

        clock.Now = Today.AddYears(1);
        Assert.False(before.StillValid(session));
    }

    [Fact]
    public void WindowsSessions_AreNotAffectedByTheTestUserList()
    {
        var users = Users(Options(enabled: false));
        var windows = new ClaimsPrincipal(new ClaimsIdentity([new Claim(ClaimTypes.Name, @"SRXGLOBAL\someone")], "Negotiate"));

        Assert.False(TestUsers.IsTestUser(windows));
        Assert.True(users.StillValid(windows));
    }

    // ── Password hashes ───────────────────────────────────────────────────────────

    [Fact]
    public void Hash_IsSaltedPbkdf2_AndVerifies()
    {
        var first = TestUsers.HashPassword("pw-1", FastIterations);
        var second = TestUsers.HashPassword("pw-1", FastIterations);

        Assert.StartsWith($"pbkdf2-sha256${FastIterations}$", first);
        Assert.NotEqual(first, second);                       // a fresh salt each time
        Assert.True(TestUsers.VerifyPassword("pw-1", first));
        Assert.False(TestUsers.VerifyPassword("pw-2", first));
    }

    [Theory]
    [InlineData("")]
    [InlineData("plain-text-password")]
    [InlineData("pbkdf2-sha256$abc$AAAA$AAAA")]
    [InlineData("pbkdf2-sha256$1000$not base64$AAAA")]
    [InlineData("sha1$1000$AAAAAAAAAAAAAAAAAAAAAA==$AAAA")]
    public void MalformedHash_NeverVerifies(string stored) =>
        Assert.False(TestUsers.VerifyPassword("anything", stored));

    // ── Startup validation ────────────────────────────────────────────────────────

    [Fact]
    public void TheSecretsFileBlock_BindsAsTheRunbookShowsIt()
    {
        var json = """
            { "TestUsers": { "Enabled": true, "ExpiresOn": "2026-12-31",
                "Users": [ { "Name": "kmei", "PasswordHash": "pbkdf2-sha256$600000$AAAA$AAAA", "Roles": [ "SupplyChain_Buyer", "Reporting_SupplyChain" ] } ] } }
            """;
        var configuration = new ConfigurationBuilder()
            .AddJsonStream(new System.IO.MemoryStream(System.Text.Encoding.UTF8.GetBytes(json)))
            .Build();

        var options = configuration.GetSection(TestUsersOptions.Section).Get<TestUsersOptions>()!;

        Assert.True(options.Enabled);
        Assert.Equal(new DateOnly(2026, 12, 31), options.ExpiresOn);
        var user = Assert.Single(options.Users);
        Assert.Equal("kmei", user.Name);
        Assert.Equal(["SupplyChain_Buyer", "Reporting_SupplyChain"], user.Roles);
    }

    [Fact]
    public void SwitchedOff_NeedsNothing() =>
        Assert.Empty(Validate(new TestUsersOptions { Enabled = false, ExpiresOn = null }));

    [Fact]
    public void AValidList_HasNoProblems() =>
        Assert.Empty(Validate(Options(users: [Valid("kmei"), Valid("j.smith", SupplyChainAccess.ManagerRole, "Reporting_SupplyChain")])));

    [Fact]
    public void SwitchedOn_WithoutAnExpiryDate_IsRefused() =>
        Assert.Contains(Validate(new TestUsersOptions { Enabled = true, ExpiresOn = null, Users = [Valid()] }),
            p => p.Contains("ExpiresOn"));

    [Fact]
    public void ExpiryInThePast_OrMoreThan90DaysAhead_IsRefused()
    {
        Assert.Contains(Validate(Options(expiresOn: new DateOnly(2026, 11, 30), users: Valid())), p => p.Contains("ExpiresOn"));
        Assert.Contains(Validate(Options(expiresOn: new DateOnly(2027, 3, 2), users: Valid())), p => p.Contains("ExpiresOn"));
        Assert.Empty(Validate(Options(expiresOn: new DateOnly(2027, 3, 1), users: Valid())));
    }

    [Fact]
    public void SwitchedOn_WithNoUsers_IsRefused() =>
        Assert.NotEmpty(Validate(Options()));

    [Theory]
    [InlineData("")]
    [InlineData(@"SRXGLOBAL\kmei")]
    [InlineData("k mei")]
    [InlineData("kmei@srxglobal.com")]
    public void NamesMustBePlainAccountNames(string name) =>
        Assert.Contains(Validate(Options(users: Valid(name))), p => p.Contains("Name"));

    [Fact]
    public void TheSameNameTwice_IsRefused_IgnoringCase() =>
        Assert.Contains(Validate(Options(users: [Valid("kmei"), Valid("KMEI")])), p => p.Contains("more than once"));

    [Fact]
    public void AUserWithNoRole_OrARoleNotInRbacConfig_IsRefused()
    {
        Assert.NotEmpty(Validate(Options(users: new TestUserEntry { Name = "kmei", PasswordHash = ProductionHash, Roles = [] })));
        Assert.Contains(Validate(Options(users: Valid("kmei", "SupplyChain_Typo"))), p => p.Contains("SupplyChain_Typo"));
    }

    [Theory]
    [InlineData("plain-text-password")]
    [InlineData("pbkdf2-sha256$1000$AAAAAAAAAAAAAAAAAAAAAA==$AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=")]
    public void PlainPasswordsAndWeakHashes_AreRefused(string hash) =>
        Assert.Contains(Validate(Options(users: new TestUserEntry { Name = "kmei", PasswordHash = hash, Roles = [SupplyChainAccess.BuyerRole] })),
            p => p.Contains("PasswordHash"));

    [Fact]
    public void Problems_NeverQuoteTheHash()
    {
        var problems = Validate(Options(users: new TestUserEntry { Name = "kmei", PasswordHash = "secret-looking-value", Roles = [] }));

        Assert.DoesNotContain(problems, p => p.Contains("secret-looking-value"));
    }
}
