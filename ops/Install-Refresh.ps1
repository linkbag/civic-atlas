[CmdletBinding()]
param([int]$Day = 8, [string]$At = '09:00')
$ErrorActionPreference = 'Stop'
if ($Day -lt 1 -or $Day -gt 28) { throw 'Choose a day between 1 and 28.' }
[void][DateTime]::ParseExact($At, 'HH:mm', [Globalization.CultureInfo]::InvariantCulture)
$projectDir = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$launcher = (Get-Command py.exe -ErrorAction Stop).Source
& $launcher -3 -c "import openpyxl"
if ($LASTEXITCODE -ne 0) { throw 'Install the Python requirements before enabling refreshes.' }
$taskName = 'Civic Atlas - Monthly Data Refresh'
function XmlText([string]$value) { [Security.SecurityElement]::Escape($value) }
$currentUser = [Security.Principal.WindowsIdentity]::GetCurrent().User.Value
$start = (Get-Date -Format 'yyyy-MM-dd') + 'T' + $At + ':00'
$arguments = '-3 "' + (Join-Path $projectDir 'pipeline\release.py') + '"'
$xml = @"
<Task version="1.4" xmlns="http://schemas.microsoft.com/windows/2004/02/mit/task">
<Triggers><CalendarTrigger><StartBoundary>$start</StartBoundary><Enabled>true</Enabled><ScheduleByMonth><DaysOfMonth><Day>$Day</Day></DaysOfMonth><Months><January/><February/><March/><April/><May/><June/><July/><August/><September/><October/><November/><December/></Months></ScheduleByMonth></CalendarTrigger></Triggers>
<Principals><Principal id="Author"><UserId>$currentUser</UserId><LogonType>InteractiveToken</LogonType><RunLevel>LeastPrivilege</RunLevel></Principal></Principals>
<Settings><MultipleInstancesPolicy>IgnoreNew</MultipleInstancesPolicy><DisallowStartIfOnBatteries>false</DisallowStartIfOnBatteries><StopIfGoingOnBatteries>false</StopIfGoingOnBatteries><StartWhenAvailable>true</StartWhenAvailable><ExecutionTimeLimit>PT2H</ExecutionTimeLimit><RestartOnFailure><Interval>PT15M</Interval><Count>2</Count></RestartOnFailure></Settings>
<Actions Context="Author"><Exec><Command>$(XmlText $launcher)</Command><Arguments>$(XmlText $arguments)</Arguments><WorkingDirectory>$(XmlText $projectDir)</WorkingDirectory></Exec></Actions>
</Task>
"@
Register-ScheduledTask -TaskName $taskName -Xml $xml -Force -ErrorAction Stop | Select-Object TaskName,State
Get-ScheduledTaskInfo -TaskName $taskName | Select-Object NextRunTime

