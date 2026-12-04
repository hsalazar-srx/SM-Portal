using System.Net;
using System.Text.Json;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using MovexPortal.Models;
using MovexPortal.Services;
using Polly.CircuitBreaker;

namespace MovexPortal.Controllers;

// Uses skill: architecture/dotnet-api-design v1.0
// Uses skill: architecture/audit-logging-framework v1.0

/// <summary>
/// Supply Chain Workbench proxy: a thin pass-through to Reporting-Service's Workbench API
/// (api/v1/supplychain/workbench) through <see cref="SupplyChainApiClient"/>.
///
/// Authentication: Windows AD ([Authorize]). Authorization: the person's role (buyer, planner or manager) comes
/// from their AD groups via <see cref="SupplyChainAccess"/> and config/rbac-config.json; no role, no access.
/// The role and the user's name sent to Reporting-Service are taken from the sign-in. Anything the browser
/// sends for them is ignored, because Reporting-Service trusts these two headers completely.
/// Reporting-Service decides what each role may see and change; the portal does not repeat those rules.
///
/// Routes: GET   /supply-chain/access      → { allowed, role }
///         GET   /supply-chain/rows        → a page of Workbench lines
///         GET   /supply-chain/summary     → card counts and backlog per buyer
///         GET   /supply-chain/trend       → daily figures
///         GET   /supply-chain/categories  → the Category menu
///         GET   /supply-chain/planned-buys → PPW planned buys (live from MOVEX)
///         GET   /supply-chain/po-actions  → open PO lines with the supplier action report's action (live from MOVEX)
///         PATCH /supply-chain/entry       → change a row's Category, Details or Planners Notes (audited); the row is
///                                           an MSP line, a planned buy (PPW|…) or an open PO line (PO|…)
///         GET   /supply-chain/feedback    → feedback and bugs, newest first (status, mine)
///         POST  /supply-chain/feedback    → raise an item (audited: kind and id, never the text or context)
///         PATCH /supply-chain/feedback/{id} → set its status or answer it; managers only, decided by Reporting-Service
///                                           (audited: id and status, never the answer)
///
/// Reporting-Service's own explanations (400, 403, 404, 409 with who changed a field, 429 too many requests and
/// 503 busy, both with Retry-After) pass through, because they are written for the person. Faults (a wrong key, a 500, no connection) become a
/// sanitised 502 or 504 with a correlation id.
/// </summary>
[ApiController]
[Route("supply-chain")]
[Authorize(Policy = PortalPolicies.SignedIn)]   // open to test accounts and Supply-Chain-only people; see PortalPolicies
public class SupplyChainController(
    SupplyChainApiClient client,
    SupplyChainAccess access,
    IAuditService audit,
    ILogger<SupplyChainController> logger) : ControllerBase
{
    private const string EntryResource = "supplychain/entry";
    private const string FeedbackResource = "supplychain/feedback";

    /// <summary>The query parameters forwarded to each read resource. Everything else is dropped.</summary>
    private static readonly IReadOnlyDictionary<string, string[]> ForwardedQuery = new Dictionary<string, string[]>
    {
        // "all": the whole list as one page, which the Workbench filters and sorts in the browser like a spreadsheet.
        // "includePoOnly": open PO lines on no MSP line, since the Open PO actions tab was folded into MSP lines.
        ["rows"] =
        [
            "division", "buyer", "type", "category", "search", "okNg", "card", "sort", "descending", "includeGone",
            "refresh", "page", "pageSize", "all", "includePoOnly",
        ],
        ["summary"] = ["division", "refresh"],
        ["trend"] = ["division", "weeks"],
        ["categories"] = [],
        ["planned-buys"] =
        [
            "division", "buyer", "search", "category", "withinWindowOnly", "sort", "descending", "refresh", "page",
            "pageSize", "all",
        ],
        ["po-actions"] =
        [
            "division", "buyer", "search", "category", "actions", "sort", "descending", "refresh", "page", "pageSize",
            "all",
        ],
        // "mine" is resolved by Reporting-Service from the signed-in user; nobody can ask for someone else's items.
        ["feedback"] = ["status", "mine"],
    };

    /// <summary>The entry fields whose names are recorded in the audit log (their values never are).</summary>
    private static readonly string[] EntryFields = ["category", "details", "plannersNotes"];

    /// <summary>Whether the person may use the Workbench, and in which role. Drives the welcome-page tile and the tabs.</summary>
    [HttpGet("access")]
    public IActionResult GetAccess()
    {
        var role = access.RoleOf(User);
        return Ok(new { allowed = role is not null, role });
    }

    [HttpGet("rows")]
    public Task<IActionResult> Rows(CancellationToken cancellationToken = default) => ReadAsync("rows", cancellationToken);

    [HttpGet("summary")]
    public Task<IActionResult> Summary(CancellationToken cancellationToken = default) => ReadAsync("summary", cancellationToken);

    [HttpGet("trend")]
    public Task<IActionResult> Trend(CancellationToken cancellationToken = default) => ReadAsync("trend", cancellationToken);

    [HttpGet("categories")]
    public Task<IActionResult> Categories(CancellationToken cancellationToken = default) => ReadAsync("categories", cancellationToken);

    [HttpGet("planned-buys")]
    public Task<IActionResult> PlannedBuys(CancellationToken cancellationToken = default) => ReadAsync("planned-buys", cancellationToken);

    [HttpGet("po-actions")]
    public Task<IActionResult> PoActions(CancellationToken cancellationToken = default) => ReadAsync("po-actions", cancellationToken);

    [HttpGet("feedback")]
    public Task<IActionResult> Feedback(CancellationToken cancellationToken = default) => ReadAsync("feedback", cancellationToken);

    [HttpPatch("entry")]
    public Task<IActionResult> PatchEntry([FromBody] JsonElement body, CancellationToken cancellationToken = default) =>
        WriteAsync(body, new Write(EntryResource, "/supply-chain/entry", "PATCH",
            (who, cid) => client.PatchEntryAsync(body.GetRawText(), who, cid, cancellationToken),
            (data, _) =>
            {
                if (Text(body, "division") is { } division) data["division"] = division;
                if (Text(body, "lineKey") is { } lineKey) data["lineKey"] = lineKey;
                var fields = EntryFields.Where(f => TouchedField(body, f)).ToList();
                if (fields.Count > 0) data["fields"] = string.Join(",", fields);
            }), cancellationToken);

    /// <summary>Raises an item of feedback. Any Workbench role, test accounts included.</summary>
    [HttpPost("feedback")]
    public Task<IActionResult> CreateFeedback([FromBody] JsonElement body, CancellationToken cancellationToken = default) =>
        WriteAsync(body, new Write(FeedbackResource, "/supply-chain/feedback", "POST",
            (who, cid) => client.PostFeedbackAsync(body.GetRawText(), who, cid, cancellationToken),
            (data, saved) =>
            {
                data["action"] = "submit";
                if (Text(body, "kind") is { } kind) data["kind"] = kind;
                if (SavedFeedbackId(saved) is { } id) data["id"] = id;
            }), cancellationToken);

    /// <summary>Changes an item's status or answer. Reporting-Service allows managers only.</summary>
    [HttpPatch("feedback/{id:long}")]
    public Task<IActionResult> UpdateFeedback(long id, [FromBody] JsonElement body, CancellationToken cancellationToken = default) =>
        WriteAsync(body, new Write(FeedbackResource, $"/supply-chain/feedback/{id}", "PATCH",
            (who, cid) => client.PatchFeedbackAsync(id, body.GetRawText(), who, cid, cancellationToken),
            (data, _) =>
            {
                data["action"] = "status";
                data["id"] = id;
                if (Text(body, "status") is { } status) data["status"] = status;
            }), cancellationToken);

    // ── Writing ───────────────────────────────────────────────────────────────────

    /// <summary>
    /// A write the browser may make: where it goes, how it is sent, and what of it is audited.
    /// <see cref="Details"/> adds the audit fields; its second argument is Reporting-Service's body when the write
    /// was saved, otherwise null. It must never copy text the person typed.
    /// </summary>
    private sealed record Write(
        string Resource,
        string Path,
        string Method,
        Func<SupplyChainIdentity, string, Task<SupplyChainResponse>> Send,
        Action<Dictionary<string, object>, string?> Details);

    private async Task<IActionResult> WriteAsync(JsonElement body, Write write, CancellationToken cancellationToken)
    {
        var correlationId = HttpContext.TraceIdentifier;
        var user = User.Identity?.Name ?? "unknown";
        var role = access.RoleOf(User);

        if (role is null)
        {
            logger.LogWarning("[SupplyChainController] Denied User={User} {Method} {Path} correlationId={CorrelationId}",
                user, write.Method, write.Path, correlationId);
            await AuditWriteAsync("denied", user, null, body, write, 403, null, correlationId, cancellationToken);
            return Forbidden(correlationId);
        }

        if (body.ValueKind != JsonValueKind.Object)
            return BadRequest(new { error = "The request body must be a JSON object.", correlationId });

        int statusCode;
        IActionResult result;
        string? saved = null;
        try
        {
            var upstream = await write.Send(new SupplyChainIdentity(user, role), correlationId);
            statusCode = ResultStatus(upstream);
            if (statusCode < 400) saved = upstream.Body;
            result = Map(upstream, correlationId);
        }
        catch (Exception ex) when (IsFault(ex, cancellationToken))
        {
            (statusCode, result) = Fault(ex, correlationId);
        }

        await AuditWriteAsync(statusCode < 400 ? "execute" : "error", user, role, body, write, statusCode, saved, correlationId,
            cancellationToken);
        return result;
    }

    /// <summary>The id of the item Reporting-Service saved ({ "item": { "id": n } }), or null.</summary>
    private static long? SavedFeedbackId(string? saved)
    {
        if (string.IsNullOrEmpty(saved)) return null;
        try
        {
            using var document = JsonDocument.Parse(saved);
            return document.RootElement.ValueKind == JsonValueKind.Object
                   && document.RootElement.TryGetProperty("item", out var item)
                   && item.ValueKind == JsonValueKind.Object
                   && item.TryGetProperty("id", out var id)
                   && id.TryGetInt64(out var value)
                ? value
                : null;
        }
        catch (JsonException)
        {
            return null;
        }
    }

    // ── Reading ───────────────────────────────────────────────────────────────────

    private async Task<IActionResult> ReadAsync(string resource, CancellationToken cancellationToken)
    {
        var correlationId = HttpContext.TraceIdentifier;
        var user = User.Identity?.Name ?? "unknown";
        var role = access.RoleOf(User);

        if (role is null)
        {
            logger.LogWarning("[SupplyChainController] Denied User={User} {Resource} correlationId={CorrelationId}",
                user, resource, correlationId);
            return Forbidden(correlationId);
        }

        var query = ForwardedQuery[resource]
            .SelectMany(key => Request.Query[key].Select(value => new KeyValuePair<string, string?>(key, value)))
            .ToList();

        try
        {
            var upstream = await client.GetAsync(resource, query, new SupplyChainIdentity(user, role), correlationId, cancellationToken);
            return Map(upstream, correlationId);
        }
        catch (Exception ex) when (IsFault(ex, cancellationToken))
        {
            return Fault(ex, correlationId).Result;
        }
    }

    // ── Mapping Reporting-Service's answer ────────────────────────────────────────

    /// <summary>The status the browser will be given for this upstream answer.</summary>
    private static int ResultStatus(SupplyChainResponse upstream) => PassesThrough(upstream.Status) ? (int)upstream.Status : 502;

    /// <summary>
    /// Answers Reporting-Service wrote for the person pass through; anything else (a wrong key, a server fault) is the
    /// portal's configuration or Reporting-Service's problem, not something to show.
    /// </summary>
    private static bool PassesThrough(HttpStatusCode status) =>
        (int)status is >= 200 and < 300 or 400 or 403 or 404 or 409 or 429 or 503;

    private IActionResult Map(SupplyChainResponse upstream, string correlationId)
    {
        if (!PassesThrough(upstream.Status))
        {
            logger.LogError("[SupplyChainController] Reporting-Service answered {Status} correlationId={CorrelationId}",
                (int)upstream.Status, correlationId);
            return StatusCode(502, new
            {
                error = (int)upstream.Status == 401
                    ? "The Workbench is not configured correctly. Contact support."
                    : "The Workbench is temporarily unavailable. Please try again shortly.",
                correlationId,
            });
        }

        // "Busy" (503) and "too many requests" (429) both come with how long to wait; the browser needs it to retry.
        if (upstream.Status is HttpStatusCode.ServiceUnavailable or HttpStatusCode.TooManyRequests && upstream.RetryAfter is not null)
            Response.Headers["Retry-After"] = upstream.RetryAfter;

        return new ContentResult
        {
            StatusCode = (int)upstream.Status,
            Content = upstream.Body,
            ContentType = "application/json",
        };
    }

    private static bool IsFault(Exception ex, CancellationToken cancellationToken) =>
        ex is HttpRequestException or BrokenCircuitException
        || (ex is TaskCanceledException && !cancellationToken.IsCancellationRequested);

    private (int Status, IActionResult Result) Fault(Exception ex, string correlationId)
    {
        if (ex is TaskCanceledException)
        {
            logger.LogError(ex, "[SupplyChainController] Reporting-Service timed out correlationId={CorrelationId}", correlationId);
            return (504, StatusCode(504, new
            {
                error = "The Workbench took too long to answer. Please try again; narrowing the filters can help.",
                correlationId,
            }));
        }

        logger.LogError(ex, "[SupplyChainController] Reporting-Service unavailable correlationId={CorrelationId}", correlationId);
        return (502, StatusCode(502, new
        {
            error = "The Workbench is temporarily unavailable. Please try again shortly.",
            correlationId,
        }));
    }

    private IActionResult Forbidden(string correlationId) =>
        StatusCode(403, new
        {
            error = "You do not have access to the Supply Chain Workbench. Contact IT if you need it.",
            correlationId,
        });

    // ── Audit ─────────────────────────────────────────────────────────────────────

    /// <summary>
    /// Records a write attempt: who, what it touched (the write's <see cref="Write.Details"/>), the role and the
    /// outcome. The text typed is never logged: Reporting-Service holds the values (an entry's change history, the
    /// feedback item itself). A failing audit store is logged but does not change the answer: the write has already
    /// happened and the person must not be told it failed.
    /// </summary>
    private async Task AuditWriteAsync(
        string eventType, string user, string? role, JsonElement body, Write write, int statusCode, string? saved,
        string correlationId, CancellationToken ct)
    {
        try
        {
            var data = new Dictionary<string, object>
            {
                ["path"] = write.Path,
                ["method"] = write.Method,
                ["statusCode"] = statusCode,
                ["correlationId"] = correlationId,
                ["role"] = role ?? "none",
            };

            if (body.ValueKind == JsonValueKind.Object) write.Details(data, saved);

            await audit.LogAsync(
                new AuditEvent(eventType, user, write.Resource, RiskLevel.Medium, DateTimeOffset.UtcNow, data), ct);
        }
        catch (Exception ex) when (ex is not OperationCanceledException)
        {
            logger.LogError(ex, "[SupplyChainController] Audit of a write failed correlationId={CorrelationId}", correlationId);
        }
    }

    private static bool TouchedField(JsonElement body, string name) =>
        body.TryGetProperty(name, out var value) && value.ValueKind != JsonValueKind.Null && value.ValueKind != JsonValueKind.Undefined;

    /// <summary>A short string property, or null. Capped so a hostile value cannot flood the audit log.</summary>
    private static string? Text(JsonElement body, string name)
    {
        if (!body.TryGetProperty(name, out var value) || value.ValueKind != JsonValueKind.String) return null;
        var text = value.GetString();
        return text is null ? null : text.Length <= 200 ? text : text[..200];
    }
}
