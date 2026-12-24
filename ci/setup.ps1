#requires -Version 5.1
# One-time owner-only transfer to repository secrets. There are no plaintext keys here.
[CmdletBinding()]
param()
Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'
$repo = 'Morandi-official/Zhichi'
$api = "repos/$repo"
$names = @('ZHICHI_INPUT_KEY','ZHICHI_STORE_PASS','ZHICHI_KEYSTORE')
$sha = '0bf3a7ba17c50f00791bd30fc52ce3da020282a9eaad0d6da0c1db832f2e88d3'
$draftId = '495769946'
$assetId = '933034307'
$gh = (Get-Command gh -CommandType Application | Select-Object -First 1).Source
function Read-GitHub([string]$Path) {
    $data = & $gh api --hostname github.com $Path
    if ($LASTEXITCODE -ne 0) { throw "GitHub read refused for $Path" }
    return (($data -join "`n") | ConvertFrom-Json)
}
function Get-Existing {
    $set = Read-GitHub "$api/actions/secrets?per_page=100"
    if ($set.total_count -gt 100) { throw 'Check secret inventory manually.' }
    foreach ($item in $set.secrets) {
        if ($names -contains $item.name) { $item.name }
    }
}
function Assert-Draft {
    $draft = Read-GitHub "$api/releases/$draftId"
    if (!$draft.draft -or $draft.tag_name -cne 'init-sand-0bf3a7ba' -or
        @($draft.assets).Count -ne 1 -or [string]$draft.assets[0].id -cne $assetId -or
        $draft.assets[0].digest -cne "sha256:$sha" -or $draft.assets[0].name -cne 'zhichi-actions.json') {
        throw 'Unexpected bootstrap draft. Nothing removed.'
    }
}
$user = Read-GitHub 'user'
$project = Read-GitHub $api
if ($user.id -ne 204281968 -or $user.login -cne 'Morandi-official' -or $project.id -ne 1505056345 -or
    $project.full_name -cne $repo -or $project.owner.id -ne $user.id -or $project.default_branch -cne 'main') {
    throw 'Run as the Zhichi repository owner.'
}
$pub = Read-GitHub "$api/actions/secrets/public-key"
$existing = @(Get-Existing)
$marker = Join-Path ([IO.Path]::GetTempPath()) "zhichi-$sha.setup"
if ($existing.Count -eq 3 -and !(Test-Path -LiteralPath $marker)) {
    Write-Host 'All three names already exist. Nothing changed. Validate with a build.'
    return
}
if ($existing.Count -gt 0 -and (!(Test-Path -LiteralPath $marker) -or
    (Get-Content -LiteralPath $marker -Raw).Trim() -cne $sha)) {
    throw 'Partial existing configuration. Refusing to overwrite it.'
}
Assert-Draft
$raw = & $gh api --hostname github.com "$api/releases/assets/$assetId" -H 'Accept: application/octet-stream'
if ($LASTEXITCODE -ne 0) { throw 'Owner-only bootstrap unavailable.' }
$hash = [Security.Cryptography.SHA256]::Create()
try {
    $digest = ([BitConverter]::ToString($hash.ComputeHash([Text.Encoding]::ASCII.GetBytes(($raw -join "`n"))))).Replace('-','').ToLowerInvariant()
} finally { $hash.Dispose() }
if ($digest -cne $sha) { throw 'Bootstrap checksum mismatch.' }
$config = ($raw -join "`n") | ConvertFrom-Json
if ($config.repository -cne $repo -or $config.key_id -cne $pub.key_id -or $config.public_key -cne $pub.key) {
    throw 'Repository public key changed. Request a fresh sealed envelope. Nothing written.'
}
foreach ($name in $names) {
    $n = [Convert]::FromBase64String($config.values.$name).Length
    if ($n -lt 100 -or $n -gt 65536) { throw 'Invalid encrypted value.' }
}
if (!(Test-Path -LiteralPath $marker)) {
    [IO.File]::WriteAllText($marker,$sha,[Text.Encoding]::ASCII)
}
foreach ($name in $names) {
    if ($existing -contains $name) { continue }
    $body = @{key_id=[string]$pub.key_id;encrypted_value=$config.values.$name} | ConvertTo-Json -Compress
    $body | & $gh api --hostname github.com --method PUT "$api/actions/secrets/$name" --input - --silent
    if ($LASTEXITCODE -ne 0) { throw "Could not add $name. Retry from this PC after correcting GitHub permissions." }
    Write-Host "Registered $name."
}
if (@(Get-Existing).Count -ne 3) { throw 'Incomplete configuration. Keep the private draft and retry.' }
Assert-Draft
& $gh api --hostname github.com --method DELETE "$api/releases/$draftId" --silent
if ($LASTEXITCODE -ne 0) { throw 'Configuration complete. Remove only the bootstrap draft from GitHub.' }
[IO.File]::Delete($marker)
Write-Host 'GitHub Actions configured. One-time draft removed.'
