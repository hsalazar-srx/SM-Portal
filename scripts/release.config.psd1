# What scripts/Release.ps1 needs to know about SM-Portal. The script is the same in Reporting-Service; only this file
# differs. Procedure: docs/runbooks/RELEASE_VERSIONING.md.
@{
    Name           = 'SM-Portal'
    Runbook        = 'docs/runbooks/IIS_DEPLOYMENT_RUNBOOK.md'

    # The page: its package.json carries the same number as Directory.Build.props; its build writes dist/version.json.
    Frontend       = 'frontend'

    # The backend that publish builds, and the file whose stamp it checks.
    PublishProject = 'src/MovexPortal.csproj'
    Assembly       = 'MovexPortal.API.dll'

    # Changes under these need a changelog line (Markdown and tests excepted), and untracked files here stop a build.
    CodePaths      = @('src/', 'frontend/', 'config/', 'Directory.Build.props')

    # prepare runs these before the release commit.
    Tests          = @(
        @{ Path = '.'; Command = 'dotnet'; Arguments = @('test', 'tests/MovexPortal.Tests.csproj') }
        @{ Path = 'frontend'; Command = 'npm'; Arguments = @('test') }
    )

    # The other repo this one needs. prepare asks for its oldest release (the changelog's Requires line); confirm
    # checks the one UAT runs against it.
    Requires       = 'Reporting-Service'

    # Where confirm tells you to read the deployed versions.
    DeployedHint   = 'the page footer, "v0.3.0 (3e4ed9e)", or "portal" in GET /api/version'
    RequiresHint   = '"reporting" in GET /api/version'
}
