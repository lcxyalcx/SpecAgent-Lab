# Run the pinned Windows/Vulkan comparison using already downloaded weights.
[CmdletBinding()]
param(
  [string]$ModelDir = (Join-Path ([IO.Path]::GetTempPath()) 'specagent-p0-live'),
  [ValidateSet('advisory','required')][string]$ToolPolicy = 'advisory',
  [string]$Tasks = 'travel-japan-family-rail,support-delay-refund-giftcard,prd-self-service-returns,analysis-conversion-drop-new-channel',
  [switch]$Reverse,
  [switch]$DifficultyRouting,
  [switch]$CompareRouting,
  [switch]$CompareCapability,
  [switch]$CoreSuite,
  # Collect Qwen3 1.7B as the smaller model, keeping 4B as the anchor.
  [switch]$Medium,
  [ValidateSet('en','zh')][string]$SuiteLocale = 'zh',
  [string]$SuiteOutput,
  [string]$ProbeIds,
  [string]$Holdout,
  [switch]$Persist,
  [switch]$WarmupOnly
)
$ErrorActionPreference = 'Stop'
if ($Holdout) {
  if (!$CompareCapability -or $PSBoundParameters.ContainsKey('Tasks')) { throw 'Use -Holdout with -CompareCapability, without -Tasks.' }
  $Holdout = (Resolve-Path -LiteralPath $Holdout).Path
}
$specs = @(
  @{ Name = 'Qwen3-0.6B-Q8_0'; Port = 18081; Context = 4096; Digest = '9465e63a22add5354d9bb4b99e90117043c7124007664907259bd16d043bb031' }
  @{ Name = 'Qwen3-4B-Instruct-2507-Q4_K_M'; Port = 18082; Context = 8192; Digest = '3605803b982cb64aead44f6c1b2ae36e3acdb41d8e46c8a94c6533bc4c67e597' }
  @{ Name = 'Qwen3-1.7B-Q8_0'; Port = 18083; Context = 10240; Digest = '061b54daade076b5d3362dac252678d17da8c68f07560be70818cace6590cb1a' }
)
if ($CoreSuite) {
  if ($CompareCapability -or $DifficultyRouting -or $CompareRouting -or $Holdout -or $Persist -or $Reverse -or $PSBoundParameters.ContainsKey('Tasks')) {
    throw 'Use -CoreSuite separately from the workflow runner.'
  }
  $specs = if ($Medium) { $specs[2,1] } else { $specs[0,1] }
} elseif ($Medium -or $SuiteOutput -or $ProbeIds -or $PSBoundParameters.ContainsKey('SuiteLocale')) {
  throw 'Use -CoreSuite for the benchmark suite.'
}
$root = (Resolve-Path -LiteralPath $ModelDir).Path
$server = Join-Path $root 'engine\llama-server.exe'
if ((Get-FileHash -LiteralPath $server -Algorithm SHA256).Hash -ne 'b714cd757417b45d1a1f000fdf5846e8a6db426705e8de958c96209d78ceb743') {
  throw 'Expected the llama.cpp b13494 Windows Vulkan x64 binary.'
}
$ports = @{}
foreach ($s in $specs) {
  if ((Get-FileHash -LiteralPath (Join-Path $root ($s.Name + '.gguf')) -Algorithm SHA256).Hash -ne $s.Digest) {
    throw "Unexpected model file for $($s.Name)"
  }
  $ports[$s.Name] = $s.Port
}
$workers = @()
$saved = @{}
foreach ($key in @('AI_PROVIDER','SPECAGENT_LOCAL_PORTS','SPECAGENT_LARGE','SPECAGENT_SMALL','SPECAGENT_JUDGE','SPECAGENT_PRICES_USD')) {
  $saved[$key] = [Environment]::GetEnvironmentVariable($key, 'Process')
}
Push-Location (Split-Path -Parent $PSScriptRoot)
try {
  foreach ($key in $saved.Keys) { [Environment]::SetEnvironmentVariable($key, $null, 'Process') }
  $env:AI_PROVIDER = 'local'
  $env:SPECAGENT_LOCAL_PORTS = $ports | ConvertTo-Json -Compress
  foreach ($s in $specs) {
    $name = $s.Name
    $port = $s.Port
    $flags = @(
      "-m $name.gguf -a $name --host 127.0.0.1 --port $port --no-webui",
      '--no-context-shift --no-cache-prompt --cache-ram 0 --temp 0 --seed 42',
      "--reasoning off --jinja --parallel 1 -ngl 99 -c $($s.Context) -ctk q8_0 -ctv q8_0 -fa on"
    )
    $log = Join-Path $root "llama-$PID-$port.log"
    $process = Start-Process -FilePath $server -WorkingDirectory $root -ArgumentList $flags -WindowStyle Hidden -PassThru -RedirectStandardError $log
    $workers += $process
    $url = "http://127.0.0.1:$port"
    $ready = $false
    $deadline = (Get-Date).AddMinutes(2)
    do {
      Start-Sleep -Milliseconds 500
      if ($process.HasExited) { throw "Server exited. See $log" }
      try {
        $health = Invoke-RestMethod -Uri "$url/health" -TimeoutSec 2 -MaximumRedirection 0
        $ready = $health.status -eq 'ok'
      } catch { $ready = $false }
    } until ($ready -or (Get-Date) -gt $deadline)
    if (!$ready -or $process.HasExited) { throw "Model not ready. See $log" }
    # Exercise multi-batch prompt processing before timing long conversations.
    foreach ($size in @(40, 320, 768, 1536)) {
      $request = @{ model = $name; messages = @(@{ role = 'user'; content = ('test ' * $size) }); max_tokens = 4 } | ConvertTo-Json -Depth 5
      $reply = Invoke-RestMethod -Uri "$url/v1/chat/completions" -Method Post -ContentType 'application/json' -Body $request -MaximumRedirection 0 -TimeoutSec 120
      if ($reply.model -ne $name -or !$reply.usage) { throw "Unexpected warm-up response for $name" }
    }
    Write-Output "Ready $name"
  }
  if ($CoreSuite -and !$WarmupOnly) {
    $options = @(
      '--locale', $SuiteLocale,
      '--small-model', $specs[0].Name, '--small-port', $specs[0].Port,
      '--large-model', $specs[1].Name, '--large-port', $specs[1].Port
    )
    if ($SuiteOutput) { $options += @('--output', $SuiteOutput) }
    if ($ProbeIds) { $options += @('--ids', $ProbeIds) }
    node --import tsx scripts/run-suite.ts @options
    if ($LASTEXITCODE -ne 0) { throw 'Core benchmark run failed. Check local endpoints and any saved runtime failures.' }
  } elseif (!$WarmupOnly) {
    $options = @('--gpu-power', '--tool-policy', $ToolPolicy)
    if ($Holdout) { $options += @('--holdout', $Holdout) } else { $options += @('--tasks', $Tasks) }
    if ($Reverse) { $options += '--reverse' }
    if ($DifficultyRouting) { $options += '--difficulty-routing' }
    if ($CompareRouting) { $options += '--compare-routing' }
    if ($CompareCapability) { $options += '--compare-capability' }
    if ($Persist) { $options += '--persist' }
    node --import tsx scripts/run-live-workflow.ts @options
    if ($LASTEXITCODE -ne 0) { throw 'Inspect the saved run for inference or grading errors.' }
  }
} finally {
  foreach ($process in $workers) {
    if (!$process.HasExited) { Stop-Process -InputObject $process -ErrorAction SilentlyContinue }
  }
  foreach ($key in $saved.Keys) { [Environment]::SetEnvironmentVariable($key, $saved[$key], 'Process') }
  Pop-Location
}
