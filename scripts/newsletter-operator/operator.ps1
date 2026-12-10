param(
  [ValidateSet('setup','credential-status','configure-quota','status','preview','test','approve-gmail','prepare','audit','send','dispatch','report')]
  [string]$Action = 'credential-status',
  [int]$Edition,
  [string]$Date,
  [string]$Worktree,
  [string]$Approval,
  [string]$Variant = 'madrid',
  [string]$QuotaEvidence,
  [ValidateRange(2,100000)][int]$TeamRateLimit,
  [ValidateRange(0,11999)][int]$LegacyTestAllowance
)
$ErrorActionPreference = 'Stop'
$vault = Join-Path $env:USERPROFILE 'AppData\Local\EventoMotor\NewsletterOperator\credentials.json'
$policyFile = Join-Path (Split-Path -Parent $vault) 'quota-v31.dpapi'
$names = @('NEXT_PUBLIC_SUPABASE_URL','SUPABASE_SERVICE_ROLE_KEY','NEWSLETTER_RESEND_API_KEY')
function Get-Plain([string]$cipher) {
  $secure = $null
  $ptr = [IntPtr]::Zero
  try {
    $secure = ConvertTo-SecureString $cipher
    $ptr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)
    return [Runtime.InteropServices.Marshal]::PtrToStringBSTR($ptr)
  } catch {
    throw 'credential_decryption_failed'
  } finally {
    if ($ptr -ne [IntPtr]::Zero) { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($ptr) }
    if ($secure) { $secure.Dispose() }
  }
}
if ($Action -eq 'setup') {
  if (Test-Path -LiteralPath $vault) { throw 'credential_store_already_exists_no_overwrite' }
  $directory = Split-Path -Parent $vault
  New-Item -ItemType Directory -Path $directory -Force | Out-Null
  $sid = [Security.Principal.WindowsIdentity]::GetCurrent().User.Value
  & icacls.exe $directory /inheritance:r /grant:r "*$($sid):(OI)(CI)F" 'SYSTEM:(OI)(CI)F' | Out-Null
  if ($LASTEXITCODE -ne 0) { throw 'credential_acl_failed' }
  $entry = [ordered]@{}
  foreach ($name in $names) {
    $secure = Read-Host "Introduce $name (oculto)" -AsSecureString
    $entry[$name] = ConvertFrom-SecureString $secure
    $secure.Dispose()
  }
  $json = $entry | ConvertTo-Json -Compress
  [IO.File]::WriteAllText($vault, $json, [Text.UTF8Encoding]::new($false))
  Write-Output 'CREDENTIAL_STORE=CREATED_FOR_CURRENT_WINDOWS_USER'
  exit 0
}
if (-not (Test-Path -LiteralPath $vault)) {
  Write-Output 'CREDENTIAL_STORE=NOT_AVAILABLE_IN_THIS_SESSION'
  exit 2
}
function Get-VaultBinding($entry) {
  $material = "$($entry.NEXT_PUBLIC_SUPABASE_URL):$($entry.NEWSLETTER_RESEND_API_KEY)"
  return [Convert]::ToHexString([Security.Cryptography.SHA256]::HashData([Text.Encoding]::UTF8.GetBytes($material)))
}
if ($Action -eq 'configure-quota') {
  if ((Test-Path Env:CI) -or (Test-Path Env:VERCEL) -or (Test-Path Env:VERCEL_ENV) -or $env:NODE_ENV -eq 'production') {
    throw 'remote_runtime_blocked'
  }
  if ($Approval -cne 'ALLOW-UNVERIFIED-QUOTA:resend-pro:50000:12000:2:OVERAGE-OFF' -or
      -not $PSBoundParameters.ContainsKey('TeamRateLimit') -or -not $PSBoundParameters.ContainsKey('LegacyTestAllowance')) {
    throw 'admin_quota_authorization_missing'
  }
  $stored = Get-Content -LiteralPath $vault -Raw | ConvertFrom-Json
  if (-not $stored.NEXT_PUBLIC_SUPABASE_URL -or -not $stored.NEWSLETTER_RESEND_API_KEY) { throw 'credential_store_incomplete' }
  $config = @{
    schema = 'resend-v31-pro-guard-v1'; providerMonthlyIncluded = 50000; internalMonthlyMax = 12000
    sendsPerSecondMax = 2; overageDisabled = $true; teamRatePerSecond = $TeamRateLimit
    legacyTestAllowance = $LegacyTestAllowance; approvedAt = [DateTimeOffset]::UtcNow.ToString('o')
    vaultBinding = Get-VaultBinding $stored
  } | ConvertTo-Json -Compress
  $secure = ConvertTo-SecureString $config -AsPlainText -Force
  try { $cipher = ConvertFrom-SecureString $secure } finally { $secure.Dispose() }
  $stream = [IO.File]::Open($policyFile, [IO.FileMode]::CreateNew, [IO.FileAccess]::Write, [IO.FileShare]::None)
  try {
    $bytes = [Text.Encoding]::UTF8.GetBytes($cipher)
    $stream.Write($bytes, 0, $bytes.Length)
  } finally { $stream.Dispose() }
  Write-Output 'INTERNAL_QUOTA_POLICY=CONFIGURED; QUOTA_REAL=NOT_VERIFIED'
  exit 0
}
$lockStream = $null
$lockPath = $null
$operationSucceeded = $false
try {
  try {
    $stored = Get-Content -LiteralPath $vault -Raw | ConvertFrom-Json
  } catch {
    throw 'credential_store_unreadable'
  }
  $v3 = $Edition -ge 19
  $requiredNames = if ($Action -in @('test','send','dispatch','credential-status') -or ($v3 -and $Action -eq 'prepare')) { $names }
    else { @('NEXT_PUBLIC_SUPABASE_URL','SUPABASE_SERVICE_ROLE_KEY') }
  foreach ($name in $requiredNames) {
    if (-not ($stored.PSObject.Properties.Name -contains $name)) { throw 'credential_store_incomplete' }
    $value = Get-Plain $stored.$name
    if ([string]::IsNullOrWhiteSpace($value)) { throw 'credential_store_incomplete' }
    if ($Action -ne 'credential-status') { [Environment]::SetEnvironmentVariable($name, $value, 'Process') }
    $value = $null
  }
  if ($v3 -and $Action -in @('preview','approve-gmail')) {
    # Preview must still report the audience if the optional provider credential is absent.
    [Environment]::SetEnvironmentVariable('NEWSLETTER_RESEND_API_KEY', $null, 'Process')
    if ($stored.PSObject.Properties.Name -contains 'NEWSLETTER_RESEND_API_KEY') {
      try {
        $value = Get-Plain $stored.NEWSLETTER_RESEND_API_KEY
        if (-not [string]::IsNullOrWhiteSpace($value)) {
          [Environment]::SetEnvironmentVariable('NEWSLETTER_RESEND_API_KEY', $value, 'Process')
        }
      } catch {
        Write-Verbose 'resend_credential_unavailable_for_quota_diagnostic'
      } finally { $value = $null }
    }
  }
  if ($Action -eq 'credential-status') {
    Write-Output 'CREDENTIAL_STORE=DECRYPTABLE_FOR_CURRENT_WINDOWS_USER'
    exit 0
  }
  if (-not $Edition -or -not $Date) { throw 'edition_and_date_required' }
  [Environment]::SetEnvironmentVariable('NEWSLETTER_V31_POLICY', $null, 'Process')
  [Environment]::SetEnvironmentVariable('NEWSLETTER_V31_DISPATCH_LOCK', $null, 'Process')
  if ($Edition -ge 20 -and $Action -in @('preview','test','approve-gmail','prepare','send','dispatch') -and (Test-Path -LiteralPath $policyFile)) {
    try {
      $policy = (Get-Plain (Get-Content -LiteralPath $policyFile -Raw)) | ConvertFrom-Json
      if ($policy.vaultBinding -cne (Get-VaultBinding $stored)) { throw 'quota_policy_credential_binding_changed' }
      $policy.PSObject.Properties.Remove('vaultBinding')
      [Environment]::SetEnvironmentVariable('NEWSLETTER_V31_POLICY', ($policy | ConvertTo-Json -Compress), 'Process')
    } catch { throw 'quota_policy_unavailable_for_this_windows_user' }
  }
  if ($Action -in @('test','approve-gmail','prepare','send','dispatch')) {
    if ($Date -notmatch '^20\d{2}-\d{2}-\d{2}$') { throw 'edition_date_invalid' }
    $lockName = 'agenda_motor_' + $Date.Replace('-', '_') + '.lock'
    $lockPath = Join-Path (Split-Path -Parent $vault) $lockName
    try {
      $share = if ($Action -eq 'dispatch') { [IO.FileShare]::Read } else { [IO.FileShare]::None }
      $lockStream = [IO.File]::Open($lockPath, [IO.FileMode]::CreateNew, [IO.FileAccess]::ReadWrite, $share)
    } catch {
      throw 'newsletter_operation_lock_exists_stop_and_audit'
    }
    if ($Action -eq 'dispatch') {
      # The same exclusive creation and handle span both phases. The
      # child checks the witness; no second mutation lock is opened.
      $witness = [Guid]::NewGuid().ToString('N')
      $bytes = [Text.Encoding]::ASCII.GetBytes($witness)
      $lockStream.Write($bytes, 0, $bytes.Length)
      $lockStream.Flush()
      [Environment]::SetEnvironmentVariable('NEWSLETTER_V31_DISPATCH_LOCK', $witness, 'Process')
    }
  }
  $cli = Join-Path $PSScriptRoot 'cli.mjs'
  $arguments = @($cli, $Action, '--edition', [string]$Edition, '--date', $Date)
  if ($Worktree) { $arguments += @('--worktree', $Worktree) }
  if ($Approval) { $arguments += @('--approval', $Approval) }
  if ($Variant) { $arguments += @('--variant', $Variant) }
  if ($QuotaEvidence) { $arguments += @('--quota-evidence', $QuotaEvidence) }
  & node @arguments
  if ($LASTEXITCODE -ne 0) { throw 'newsletter_operator_stopped' }
  $operationSucceeded = $true
} finally {
  try {
    if ($lockStream) {
      $lockStream.Dispose()
      if ($operationSucceeded) {
        Remove-Item -LiteralPath $lockPath
      } else {
        Write-Output 'NEWSLETTER_OPERATOR_LOCK_RETAINED=YES; AUDIT_BEFORE_MANUAL_CLEAR=REQUIRED'
      }
    }
  } finally {
    foreach ($name in $names) { [Environment]::SetEnvironmentVariable($name, $null, 'Process') }
    [Environment]::SetEnvironmentVariable('NEWSLETTER_V31_POLICY', $null, 'Process')
    [Environment]::SetEnvironmentVariable('NEWSLETTER_V31_DISPATCH_LOCK', $null, 'Process')
  }
}
