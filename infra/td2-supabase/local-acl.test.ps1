$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'local-acl.ps1')
$owner = [Security.Principal.WindowsIdentity]::GetCurrent().User
$other = [Security.Principal.SecurityIdentifier]::new('S-1-5-11')

function Test-Descriptor {
  param([bool]$Protected = $true, [bool]$Foreign = $false, [bool]$Directory = $true)
  $acl = if ($Directory) { [Security.AccessControl.DirectorySecurity]::new() }
        else { [Security.AccessControl.FileSecurity]::new() }
  $acl.SetOwner($owner)
  $acl.SetAccessRuleProtection($Protected, $false)
  foreach ($id in @($owner,$systemSid)) {
    $flags = if ($Directory) { $inherit } else { [Security.AccessControl.InheritanceFlags]::None }
    $acl.AddAccessRule([Security.AccessControl.FileSystemAccessRule]::new(
      $id,$full,$flags,[Security.AccessControl.PropagationFlags]::None,[Security.AccessControl.AccessControlType]::Allow))
  }
  if ($Foreign) {
    $acl.AddAccessRule([Security.AccessControl.FileSystemAccessRule]::new(
      $other,[Security.AccessControl.FileSystemRights]::Read,[Security.AccessControl.AccessControlType]::Allow))
  }
  $acl
}

Assert-PrivateAcl (Test-Descriptor) $owner $true
Assert-PrivateAcl (Test-Descriptor -Directory $false) $owner $false
try {
  Assert-PrivateAcl (Test-Descriptor -Foreign $true) $owner $true
  throw 'Foreign ACL unexpectedly accepted'
} catch { if ($_.Exception.Message -cne 'ACL_UNAPPROVED_ENTRY') { throw } }
try {
  Assert-PrivateAcl (Test-Descriptor -Protected $false) $owner $true
  throw 'Inherited ACL unexpectedly accepted'
} catch { if ($_.Exception.Message -cne 'ACL_DIRECTORY_INHERITS') { throw } }
'PASS: ACL evaluated in memory only'
