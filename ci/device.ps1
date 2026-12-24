#requires -Version 5.1
# Run with a committed zhichi-184 checkout. Only GitHub Actions compiles and signs.
[CmdletBinding()]
param(
    [string]$Worktree = (Get-Location).Path,
    [switch]$NoInstall,
    [switch]$KeepApk,
    [ValidateRange(0,180)][int]$ArtifactWaitSeconds = 180,
    [ValidateRange(1,90)][int]$TimeoutMinutes = 45
)
Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'
if (![Environment]::Is64BitProcess) { throw 'Use 64-bit PowerShell.' }
$repo = 'Morandi-official/Zhichi'
$base = 'a12dae3b8e0d27c0cc6bbfce77223558563c6370'
$package = 'cn.twoplay.arcade.unity'
$signer = '75b2690694cebc674c7cbc0e91b6f383db32b98d8d1836b0a95c6a4772954483'
$worktree = (Resolve-Path -LiteralPath $Worktree).ProviderPath
$request = [Guid]::NewGuid().ToString('N')
$branch = "sand/$request"
$ref = "refs/heads/$branch"
$root = Join-Path ([IO.Path]::GetTempPath()) "zhichi-sand/$request"
$api = "repos/$repo"

function Invoke-DeviceTool([string]$Name,[string[]]$Arguments) {
    $exe = (Get-Command $Name -CommandType Application | Select-Object -First 1).Source
    $result = & $exe @Arguments
    if ($LASTEXITCODE -ne 0) { throw "$Name failed with exit code $LASTEXITCODE" }
    return $result
}
function Invoke-SourceGit {
    Invoke-DeviceTool 'git' (@('-C',$worktree) + $args)
}
function Read-ActionInfo([string]$Path,[string]$Query) {
    $text = Invoke-DeviceTool gh @('api','--hostname','github.com',"$api/$Path",'--jq',$Query)
    return (($text -join "`n") | ConvertFrom-Json)
}
function Assert-SourceText([string]$Text) {
    if ($Text -match '[\x00]|-----BEGIN [^-]*(PRIVATE KEY|CERTIFICATE)-----|github_pat_|gh[pousr]_[A-Za-z0-9]{30,}|LTAI[A-Za-z0-9]{14,}|AKIA[A-Z0-9]{16}|(?i)(password|secret|token|api[_-]?key)\s*[:=]\s*["''][^"'']{20,}["'']') {
        throw 'Possible secret or binary in proposed public history. No push.'
    }
}
function Test-PublicChanges([string]$Sha) {
    # Inspect every new commit, including files subsequently removed or replaced.
    Invoke-SourceGit merge-base --is-ancestor $base $Sha
    $range = "$base..$Sha"
    if ((Invoke-SourceGit rev-list --count --merges $range) -ne '0') { throw 'Use a linear source branch.' }
    $paths = '^(android/src/.+\.java|android/res/.+\.xml|android/AndroidManifest\.xml|tools/native-sand/.+\.(java|py|c|h)|web/.+\.(js|css|html)|tests/.+\.(java|py|mjs|js|c|json)|tools/(bt-shell\.sh|(bt|xt)/package\.py))$'
    Assert-SourceText ((Invoke-SourceGit log --format=%B $range) -join "`n")
    foreach ($line in (Invoke-SourceGit log --no-abbrev --raw --format= --no-renames $range)) {
        if (!$line) { continue }
        if ($line -cnotmatch '^:[0-7]{6} 100(?:644|755) [0-9a-f]{40} ([0-9a-f]{40}) [AM]\t([a-zA-Z0-9_./-]+)$') {
            throw 'Only regular source additions and edits are permitted.'
        }
        $object = $Matches[1]
        $path = $Matches[2]
        if ($path -cnotmatch $paths -or $path -match '(^|/)\.|(^|/)(private|secrets|credentials|keystore)(/|\.)') {
            throw "Path not permitted for a public test build: $path"
        }
        if ([long](Invoke-SourceGit cat-file -s $object) -gt 1MB) { throw "Oversized change: $path" }
        Assert-SourceText ((Invoke-SourceGit cat-file blob $object) -join "`n")
    }
}
function Read-InstalledBuild {
    $dump = (Invoke-DeviceTool adb @('shell','dumpsys','package',$package)) -join "`n"
    if ($dump -notmatch '(?m)^\s*versionCode=(\d+)\b') {
        throw 'Existing Unity package unavailable. Refusing a fresh install.'
    }
    return [long]$Matches[1]
}

function Receive-ActionZip([long]$Id,[long]$Size,[string]$Path) {
    # Native byte streams also work on Windows PowerShell 5.1. Never pass
    # stderr (which can contain signed redirect URLs) to the console or log.
    $client = [Diagnostics.Process]::new()
    $info = $client.StartInfo
    $info.FileName = (Get-Command gh -CommandType Application | Select-Object -First 1).Source
    $info.Arguments = "api --hostname github.com $api/actions/artifacts/$Id/zip"
    $info.UseShellExecute = $false
    $info.CreateNoWindow = $true
    $info.RedirectStandardOutput = $true
    $info.RedirectStandardError = $true
    $info.EnvironmentVariables['GH_PROMPT_DISABLED'] = '1'
    $part = "$Path.part"
    $dest = [IO.File]::Open($part,'CreateNew','Write','None')
    $started = $false
    try {
        $started = $client.Start()
        $errDrain = $client.StandardError.BaseStream.CopyToAsync([IO.Stream]::Null)
        $copy = $client.StandardOutput.BaseStream.CopyToAsync($dest)
        $timer = [Diagnostics.Stopwatch]::StartNew()
        while (!$client.WaitForExit(250)) {
            if ($copy.IsFaulted -or $dest.Position -gt $Size -or $timer.Elapsed.TotalMinutes -gt 10) { return }
        }
        $copy.Wait()
        $errDrain.Wait()
        if ($client.ExitCode -eq 0 -and $dest.Length -eq $Size) {
            $dest.Dispose()
            [IO.File]::Move($part,$Path)
        }
    } finally {
        if ($started -and !$client.HasExited) { $client.Kill() }
        $client.Dispose()
        $dest.Dispose()
        if ([IO.File]::Exists($part)) { [IO.File]::Delete($part) }
    }
}
function Expand-ActionZip([IO.Stream]$Source,[string]$Digest,[string]$Directory) {
    # Use one open handle for both operations. Do not extract archive paths.
    $hash = (Get-FileHash -InputStream $Source -Algorithm SHA256).Hash.ToLowerInvariant()
    if ("sha256:$hash" -cne $Digest) { throw 'Artifact ZIP SHA256 mismatch.' }
    $Source.Position = 0
    Add-Type -AssemblyName System.IO.Compression
    $zip = [IO.Compression.ZipArchive]::new($Source,[IO.Compression.ZipArchiveMode]::Read)
    try {
        if ($zip.Entries.Count -ne 3) { throw 'Expected exactly three files.' }
        $seen = @{}
        foreach ($entry in $zip.Entries) {
            $name = $entry.FullName
            if ($name -ceq 'build.json') { $kind = 'metadata'; $limit = 16KB }
            elseif ($name -ceq 'SHA256SUMS') { $kind = 'checksum'; $limit = 1KB }
            elseif ($name -cmatch '\AZhichi-sand-[1-9][0-9]{1,3}-[a-f0-9]{10}\.apk\.p7m\z') {
                $kind = 'envelope'; $limit = 801MB
            } else { throw 'Unrecognized ZIP entry.' }
            if ($seen[$kind] -or $entry.Length -le 0 -or $entry.Length -gt $limit) { throw 'Invalid ZIP layout or size.' }
            $seen[$kind] = $true
        }
        New-Item -Path $Directory -ItemType Directory | Out-Null
        $buffer = [byte[]]::new(131072)
        foreach ($entry in $zip.Entries) {
            $target = [IO.File]::Open((Join-Path $Directory $entry.FullName),'CreateNew','Write','None')
            try {
                $src = $entry.Open()
                try {
                    while (($n = $src.Read($buffer,0,$buffer.Length)) -gt 0) {
                        if ($target.Position + $n -gt $entry.Length) { throw 'ZIP entry exceeds declared size.' }
                        $target.Write($buffer,0,$n)
                    }
                    if ($target.Length -ne $entry.Length) { throw 'Truncated ZIP entry.' }
                } finally { $src.Dispose() }
            } finally { $target.Dispose() }
        }
    } finally { $zip.Dispose() }
}

# No package, logs or key material are copied into the checkout.
if (Invoke-SourceGit status --porcelain --untracked-files=all) { throw 'Commit source changes first.' }
$remotes = @(Invoke-SourceGit remote get-url --push --all origin)
if ($remotes.Count -ne 1 -or $remotes[0] -notmatch '^(https://github\.com/|git@github\.com:|ssh://git@github\.com/)Morandi-official/Zhichi(\.git)?$') {
    throw 'Unexpected push URL. Only the Zhichi repository is supported.'
}
$sha = Invoke-SourceGit rev-parse --verify 'HEAD^{commit}'
if ($sha -cnotmatch '^[a-f0-9]{40}$') { throw 'Invalid source commit.' }
Test-PublicChanges $sha
$main = Read-ActionInfo 'commits/main' '{sha}'
$workflow = Read-ActionInfo 'actions/workflows/android.yml' '{path,state}'
if ($workflow.path -cne '.github/workflows/android.yml' -or $workflow.state -ne 'active') { throw 'Workflow not active.' }

# RSA and the private part of the self-signed certificate live only in this process.
if ($PSVersionTable.PSEdition -eq 'Desktop') { Add-Type -AssemblyName System.Security }
else { Add-Type -AssemblyName System.Security.Cryptography.Pkcs }
if ([Environment]::OSVersion.Platform -eq [PlatformID]::Win32NT) {
    $key = [System.Security.Cryptography.RSACng]::new(3072)
} else {
    $key = [System.Security.Cryptography.RSA]::Create(3072)
}
$cert = $null
$pushed = $false
try {
    $csr = [System.Security.Cryptography.X509Certificates.CertificateRequest]::new(
        "CN=sand-$request",$key,[System.Security.Cryptography.HashAlgorithmName]::SHA256,
        [System.Security.Cryptography.RSASignaturePadding]::Pkcs1)
    $now = [DateTimeOffset]::UtcNow
    $cert = $csr.CreateSelfSigned($now.AddMinutes(-5),$now.AddHours(2))
    $recipient = [Convert]::ToBase64String($cert.RawData)
    $output = Join-Path $root 'artifact'
    New-Item -Path $root -ItemType Directory | Out-Null
    $record = Join-Path $root 'request.txt'
    "Source $sha`nWorkflow $($main.sha)`nRequest $request" | Set-Content -LiteralPath $record -Encoding ASCII
    Write-Host "Request $request. Keep this process running. Local files: $root"
    Invoke-SourceGit push --no-follow-tags --recurse-submodules=no "--force-with-lease=${ref}:" origin "${sha}:$ref" | Out-Null
    $pushed = $true
    Invoke-DeviceTool gh @('workflow','run','android.yml','--repo',"github.com/$repo",'--ref','main',
        '-f',"source_sha=$sha",'-f',"source_branch=$branch",'-f',"request_id=$request",'-f',"recipient=$recipient") | Out-Null

    $deadline = [DateTime]::UtcNow.AddMinutes($TimeoutMinutes)
    $runId = $null
    $lastStatus = ''
    while ($true) {
        if ([DateTime]::UtcNow -ge $deadline) { throw "Timed out. See $record" }
        if (!$runId) {
            $runs = Read-ActionInfo 'actions/workflows/android.yml/runs?branch=main&event=workflow_dispatch&per_page=100' '[.workflow_runs[]|{id,display_title}]'
            $match = @($runs | Where-Object { $_ -and $_.display_title -ceq "sand-$request" })
            if ($match.Count -eq 0) { Start-Sleep -Seconds 5; continue }
            if ($match.Count -ne 1) { throw 'Ambiguous workflow run.' }
            $runId = [long]$match[0].id
            Write-Host "Run https://github.com/$repo/actions/runs/$runId"
            "Run $runId" | Add-Content -LiteralPath $record -Encoding ASCII
        }
        $run = Read-ActionInfo "actions/runs/$runId" '{display_title,head_sha,head_branch,path,event,status,conclusion}'
        if ($run.display_title -cne "sand-$request" -or $run.head_sha -cne $main.sha -or
            $run.head_branch -cne 'main' -or $run.path -cne $workflow.path -or $run.event -cne 'workflow_dispatch') {
            throw 'Workflow provenance changed. Retry with the current main.'
        }
        if ($lastStatus -ne $run.status) { $lastStatus = $run.status; Write-Host "Build $lastStatus" }
        if ($run.status -eq 'completed') {
            if ($run.conclusion -ne 'success') { throw "Workflow ended: $($run.conclusion)" }
            break
        }
        Start-Sleep -Seconds 10
    }

    $items = @(Read-ActionInfo "actions/runs/$runId/artifacts?name=signed-apk" '[.artifacts[]|{id,name,expired,size_in_bytes,digest}]')
    if ($items.Count -ne 1 -or !$items[0] -or $items[0].name -cne 'signed-apk' -or $items[0].expired -or
        $items[0].digest -cnotmatch '\Asha256:[a-f0-9]{64}\z' -or [long]$items[0].id -lt 1 -or
        [long]$items[0].size_in_bytes -lt 1 -or [long]$items[0].size_in_bytes -gt 802MB) {
        throw 'Missing, ambiguous or invalid signed-apk artifact.'
    }
    $artifact = $items[0]
    $archive = Join-Path $root 'signed-apk.zip'
    for ($attempt = 1; $attempt -le 3; $attempt++) {
        if ([IO.File]::Exists($archive)) { break }
        Receive-ActionZip $artifact.id $artifact.size_in_bytes $archive
        if ([IO.File]::Exists($archive)) { break }
        Write-Warning "Artifact download attempt $attempt of 3 failed."
        if ($attempt -lt 3) { Start-Sleep -Seconds $attempt }
    }
    if (![IO.File]::Exists($archive)) {
        Write-Host "Keep PowerShell open. Place the original GitHub ZIP (artifact $($artifact.id)) here within $ArtifactWaitSeconds seconds: $archive"
    }
    $wait = [Diagnostics.Stopwatch]::StartNew()
    $stream = $null
    while (!$stream) {
        if ([IO.File]::Exists($archive)) {
            foreach ($item in @($root,$archive)) {
                if ((Get-Item -LiteralPath $item -Force).Attributes -band [IO.FileAttributes]::ReparsePoint) { throw 'Temporary path changed.' }
            }
            $length = (Get-Item -LiteralPath $archive).Length
            if ($length -gt $artifact.size_in_bytes) { throw 'Oversized artifact ZIP.' }
            if ($length -eq $artifact.size_in_bytes) {
                try { $stream = [IO.File]::Open($archive,'Open','Read','Read') } catch [IO.IOException] {}
                if ($stream) { break }
            }
        }
        if ($wait.Elapsed.TotalSeconds -ge $ArtifactWaitSeconds) { throw 'Original artifact ZIP unavailable. Start a fresh request.' }
        Start-Sleep -Milliseconds 500
    }
    try { Expand-ActionZip $stream $artifact.digest $output } finally { $stream.Dispose() }
    $meta = Get-Content -LiteralPath (Join-Path $output 'build.json') -Raw -Encoding UTF8 | ConvertFrom-Json
    if ($meta.sha -cne $sha -or $meta.request_id -cne $request -or $meta.certificate_sha256 -cne $signer -or
        $meta.apk -cnotmatch '^[A-Za-z0-9][A-Za-z0-9._-]*\.apk$' -or $meta.apk_sha256 -cnotmatch '^[a-f0-9]{64}$' -or
        "$($meta.version_code)" -cnotmatch '^[1-9][0-9]{1,3}$' -or [long]$meta.version_code -lt 47 -or
        $meta.apk -cne "Zhichi-sand-$($meta.version_code)-$($sha.Substring(0,10)).apk") {
        throw 'Unexpected source, signer or build metadata.'
    }
    $apk = Join-Path $output $meta.apk
    $sealed = "$apk.p7m"
    $files = @(Get-ChildItem -LiteralPath $output -Force)
    if ($files.Count -ne 3 -or !(Test-Path -LiteralPath $sealed -PathType Leaf) -or
        ($files | Where-Object { $_.PSIsContainer -or ($_.Attributes -band [IO.FileAttributes]::ReparsePoint) })) {
        throw 'Unexpected artifact contents.'
    }
    $sums = (Get-Content -LiteralPath (Join-Path $output 'SHA256SUMS') -Raw -Encoding UTF8).TrimEnd()
    if ($sums -cne "$($meta.apk_sha256)  $($meta.apk)") { throw 'Checksum manifest mismatch.' }
    $cms = [System.Security.Cryptography.Pkcs.EnvelopedCms]::new()
    $cms.Decode([IO.File]::ReadAllBytes($sealed))
    if ($cms.RecipientInfos.Count -ne 1 -or $cms.ContentEncryptionAlgorithm.Oid.Value -ne '2.16.840.1.101.3.4.1.42') {
        throw 'Unexpected CMS envelope.'
    }
    $recipients = [System.Security.Cryptography.X509Certificates.X509Certificate2Collection]::new($cert)
    $cms.Decrypt($recipients)
    [IO.File]::WriteAllBytes($apk,$cms.ContentInfo.Content)
    if ((Get-FileHash -LiteralPath $apk -Algorithm SHA256).Hash.ToLowerInvariant() -cne $meta.apk_sha256) {
        throw 'Decrypted APK checksum mismatch. No install.'
    }
    Write-Host "Verified build $($meta.version_code) SHA256 $($meta.apk_sha256)"
    if (!$NoInstall) {
        $before = Read-InstalledBuild
        if ($before -gt [long]$meta.version_code) { throw 'Refusing to downgrade.' }
        $response = Invoke-DeviceTool adb @('install','-r',$apk)
        if (($response -join "`n") -notmatch '(?m)^Success\s*$' -or (Read-InstalledBuild) -ne [long]$meta.version_code) {
            throw 'Android update failed or the installed version does not match.'
        }
        Write-Host "Installed $package build $($meta.version_code). Continue the device checks."
    }
    # Only these exact files belong to this invocation. Retain diagnostic
    # metadata, all failure evidence and all files from other requests.
    $discard = @($sealed,$archive)
    if (!$NoInstall -and !$KeepApk) { $discard += $apk }
    foreach ($file in $discard) {
        try {
            foreach ($item in @($root,$output,$file)) {
                if ((Get-Item -LiteralPath $item -Force).Attributes -band [IO.FileAttributes]::ReparsePoint) {
                    throw 'Temporary path changed.'
                }
            }
            [IO.File]::Delete($file)
        } catch { Write-Warning "Could not safely remove temporary file: $file" }
    }
    if ($NoInstall -or $KeepApk) { Write-Output $apk }
} finally {
    if ($cert) { $cert.Dispose() }
    $key.Dispose()
    if ($pushed) {
        try {
            $current = @(Invoke-SourceGit remote get-url --push --all origin)
            if ($current.Count -ne 1 -or $current[0] -cne $remotes[0]) { throw 'Remote changed.' }
            Invoke-SourceGit push --no-follow-tags --recurse-submodules=no "--force-with-lease=${ref}:$sha" origin ":$ref" | Out-Null
        } catch { Write-Warning "Branch $branch not removed. Only this exact commit may be cleaned up." }
    }
}
