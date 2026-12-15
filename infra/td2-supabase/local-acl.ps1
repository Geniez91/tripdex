param(
  [ValidateSet('Check', 'Secure')]
  [string]$Mode = 'Check',
  [switch]$Apply,
  [switch]$RequireSecret,
  [switch]$RequireReceipt
)

$ErrorActionPreference = 'Stop'
$systemSid = [Security.Principal.SecurityIdentifier]::new('S-1-5-18')
$principalType = [Security.Principal.SecurityIdentifier]
$full = [Security.AccessControl.FileSystemRights]::FullControl
$inherit = [Security.AccessControl.InheritanceFlags]'ContainerInherit, ObjectInherit'

function Assert-PrivateAcl {
  param($Acl, [Security.Principal.SecurityIdentifier]$Owner, [bool]$Directory)
  if ($Acl.GetOwner($principalType).Value -cne $Owner.Value) { throw 'ACL_OWNER_MISMATCH' }
  if ($Directory -and -not $Acl.AreAccessRulesProtected) { throw 'ACL_DIRECTORY_INHERITS' }
  $approved = @($Owner.Value, $systemSid.Value)
  $granted = @{}
  foreach ($ace in $Acl.GetAccessRules($true, $true, $principalType)) {
    $sid = $ace.IdentityReference.Value
    if ($sid -cnotin $approved -or $ace.AccessControlType -ne 'Allow') { throw 'ACL_UNAPPROVED_ENTRY' }
    if ($ace.PropagationFlags -eq 'None' -and ($ace.FileSystemRights -band $full) -eq $full -and
      (-not $Directory -or ($ace.InheritanceFlags -band $inherit) -eq $inherit)) {
      $granted[$sid] = $true
    }
  }
  if (@($approved | Where-Object { -not $granted.ContainsKey($_) }).Count -ne 0) { throw 'ACL_REQUIRED_ENTRY_MISSING' }
}

function Get-SafeItem {
  param([string]$Path, [bool]$Directory)
  $item = Get-Item -LiteralPath $Path -Force
  if ($item.PSIsContainer -ne $Directory -or ($item.Attributes -band [IO.FileAttributes]::ReparsePoint)) {
    throw 'ACL_UNSAFE_PATH'
  }
  $item
}

function Invoke-LocalAcl {
  $local = Join-Path $PSScriptRoot '.local'
  $directory = Get-SafeItem $local $true
  $owner = [Security.Principal.WindowsIdentity]::GetCurrent().User
  $acl = Get-Acl -LiteralPath $directory.FullName
  if ($acl.GetOwner($principalType).Value -cne $owner.Value) { throw 'ACL_OWNER_MISMATCH' }

  $files = @()
  foreach ($name in @('compose.env', 'receipt.json')) {
    $path = Join-Path $local $name
    if (Test-Path -LiteralPath $path) {
      $file = Get-SafeItem $path $false
      if ((Get-Acl -LiteralPath $file.FullName).GetOwner($principalType).Value -cne $owner.Value) {
        throw 'ACL_OWNER_MISMATCH'
      }
      $files += $file
    } elseif (($name -eq 'compose.env' -and $RequireSecret) -or ($name -eq 'receipt.json' -and $RequireReceipt)) {
      throw 'ACL_REQUIRED_FILE_MISSING'
    }
  }

  if ($Mode -eq 'Secure') {
    if (-not $Apply) { throw 'ACL_EXPLICIT_APPROVAL_REQUIRED' }
    $before = @{}
    foreach ($file in $files) { $before[$file.Name] = (Get-FileHash -LiteralPath $file.FullName -Algorithm SHA256).Hash }
    foreach ($item in (@($directory) + $files)) {
      $fresh = if ($item.PSIsContainer) { [Security.AccessControl.DirectorySecurity]::new() }
               else { [Security.AccessControl.FileSecurity]::new() }
      $flags = if ($item.PSIsContainer) { $inherit } else { [Security.AccessControl.InheritanceFlags]::None }
      $fresh.SetAccessRuleProtection($true, $false)
      foreach ($sid in @($owner, $systemSid)) {
        $fresh.AddAccessRule([Security.AccessControl.FileSystemAccessRule]::new(
          $sid, $full, $flags, [Security.AccessControl.PropagationFlags]::None, [Security.AccessControl.AccessControlType]::Allow))
      }
      Set-Acl -LiteralPath $item.FullName -AclObject $fresh
    }
    foreach ($file in $files) {
      if ((Get-FileHash -LiteralPath $file.FullName -Algorithm SHA256).Hash -cne $before[$file.Name]) {
        throw 'ACL_FILE_CHANGED'
      }
    }
  }
  Assert-PrivateAcl (Get-Acl -LiteralPath $directory.FullName) $owner $true
  foreach ($file in $files) {
    Assert-PrivateAcl (Get-Acl -LiteralPath $file.FullName) $owner $false
  }
  if ($Mode -eq 'Secure') { 'ACL_SECURED_CONTENT_UNCHANGED' } else { 'ACL_PASS' }
}

if ($MyInvocation.InvocationName -ne '.') {
  try { Invoke-LocalAcl }
  catch {
    $code = $_.Exception.Message
    if ($code -notmatch '^ACL_[A-Z_]+$') { $code = 'ACL_CHECK_OR_REPAIR_FAILED' }
    [Console]::Error.WriteLine($code)
    exit 1
  }
}
