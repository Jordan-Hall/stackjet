# PowerShell helper wrapper for StackJet CLI calls (Zed integration prototype)
param(
  [Parameter(Mandatory=$true)][string]$Command,
  [string[]]$Args
)

$aivc = "aivc"
$psi = @($Command) + ($Args | ForEach-Object { $_ })
& $aivc @psi
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
