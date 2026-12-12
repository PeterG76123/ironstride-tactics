# Re-encodes the game music to a lower AAC bitrate for the APK, using the
# Windows Media Foundation AAC encoder (no downloads). The web build keeps the
# originals; build-apk.sh swaps these smaller copies into the APK.
# usage: powershell -File android/tools/shrink-music.ps1 <srcDir> <outDir> [kbps]
param([string]$Src, [string]$Out, [int]$Kbps = 64)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Runtime.WindowsRuntime
$null = [Windows.Storage.StorageFile, Windows.Storage, ContentType = WindowsRuntime]
$null = [Windows.Storage.StorageFolder, Windows.Storage, ContentType = WindowsRuntime]
$null = [Windows.Media.Transcoding.MediaTranscoder, Windows.Media.Transcoding, ContentType = WindowsRuntime]
$null = [Windows.Media.MediaProperties.MediaEncodingProfile, Windows.Media.MediaProperties, ContentType = WindowsRuntime]

$asTaskOp = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {
  $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1' })[0]
$asTaskAct = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {
  $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncActionWithProgress`1' })[0]
function Wait-Op($op, [Type]$t) { $task = $asTaskOp.MakeGenericMethod($t).Invoke($null, @($op)); $task.Wait(-1) | Out-Null; $task.Result }
function Wait-Act($act) { $task = $asTaskAct.MakeGenericMethod([double]).Invoke($null, @($act)); $task.Wait(-1) | Out-Null }

New-Item -ItemType Directory -Force $Out | Out-Null
$outFolder = Wait-Op ([Windows.Storage.StorageFolder]::GetFolderFromPathAsync((Resolve-Path $Out).Path)) ([Windows.Storage.StorageFolder])
$tc = New-Object Windows.Media.Transcoding.MediaTranscoder
foreach ($f in Get-ChildItem $Src -Filter *.m4a) {
  $in = Wait-Op ([Windows.Storage.StorageFile]::GetFileFromPathAsync($f.FullName)) ([Windows.Storage.StorageFile])
  $dst = Wait-Op ($outFolder.CreateFileAsync($f.Name, [Windows.Storage.CreationCollisionOption]::ReplaceExisting)) ([Windows.Storage.StorageFile])
  $prof = [Windows.Media.MediaProperties.MediaEncodingProfile]::CreateM4a([Windows.Media.MediaProperties.AudioEncodingQuality]::Low)
  $prof.Audio.Bitrate = [uint32]($Kbps * 1000)
  $prof.Audio.SampleRate = 44100
  $prof.Audio.ChannelCount = 2
  $prep = Wait-Op ($tc.PrepareFileTranscodeAsync($in, $dst, $prof)) ([Windows.Media.Transcoding.PrepareTranscodeResult])
  if (-not $prep.CanTranscode) { throw "cannot transcode $($f.Name): $($prep.FailureReason)" }
  Wait-Act ($prep.TranscodeAsync())
  "{0}: {1:N1} MB -> {2:N1} MB" -f $f.Name, ($f.Length / 1MB), ((Get-Item (Join-Path $Out $f.Name)).Length / 1MB)
}
