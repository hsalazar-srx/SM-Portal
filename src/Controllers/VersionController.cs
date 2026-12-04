using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using MovexPortal.Services;

namespace MovexPortal.Controllers;

// Uses skill: architecture/dotnet-api-design v1.0

/// <summary>
/// GET /version: which builds are answering. `portal` is this portal's ("1.0.0+4af23a7"); `reporting` is
/// Reporting-Service's, from its health endpoint, or null when it cannot be read. The browser shows them beside its own
/// build and sends them with feedback. For signed-in people only: it is not secret, but there is no need to publish it.
/// </summary>
[ApiController]
[Route("version")]
[Authorize(Policy = PortalPolicies.SignedIn)]
public class VersionController(ReportApiClient reporting) : ControllerBase
{
    [HttpGet]
    public async Task<IActionResult> Get(CancellationToken cancellationToken = default) =>
        Ok(new
        {
            portal = BuildVersion.Current,
            reporting = await reporting.GetServiceVersionAsync(cancellationToken),
        });
}
