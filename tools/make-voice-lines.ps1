# Generate raw pilot voice lines with the Windows text-to-speech voices.
# Usage: powershell -File tools/make-voice-lines.ps1 <outdir>; then python tools/radio-voice.py to radio-process.
param([string]$out = "$env:TEMP\kcvoice")
Add-Type -AssemblyName System.Speech
$lines = @(
  @('kclimb_1', 'Microsoft David Desktop', "That's gotta hurt!"),
  @('kclimb_2', 'Microsoft Hazel Desktop', "Yeah. That won't buff out."),
  @('kclimb_3', 'Microsoft Zira Desktop', "There goes an arm!"),
  @('kclimb_4', 'Microsoft David Desktop', "Ouch. That's coming out of the repair budget."),
  @('kclimb_5', 'Microsoft Hazel Desktop', "Limb gone! Limb gone!"),
  @('kckill_1', 'Microsoft David Desktop', "And they're down!"),
  @('kckill_2', 'Microsoft Zira Desktop', "Scratch one mech."),
  @('kckill_3', 'Microsoft Hazel Desktop', "That one's not getting back up."),
  @('kckill_4', 'Microsoft David Desktop', "Yeah, that won't buff out."),
  @('kckill_5', 'Microsoft Zira Desktop', "Mech down! Mech down!"),
  @('kclimb_6', 'Microsoft Hazel Desktop', "They'll probably be fine."),
  @('kclimb_7', 'Microsoft David Desktop', "They probably didn't need that bit."),
  @('kclimb_8', 'Microsoft Zira Desktop', "Hope you've got a spare."),
  @('kckill_6', 'Microsoft David Desktop', "Eat my shorts!"),
  @('kckill_7', 'Microsoft Hazel Desktop', "Sorry. My bad.")
)
New-Item -ItemType Directory -Force $out | Out-Null
foreach ($l in $lines) {
  $s = New-Object System.Speech.Synthesis.SpeechSynthesizer
  $s.SelectVoice($l[1]); $s.Rate = 1
  $fmt = New-Object System.Speech.AudioFormat.SpeechAudioFormatInfo(22050, [System.Speech.AudioFormat.AudioBitsPerSample]::Sixteen, [System.Speech.AudioFormat.AudioChannel]::Mono)
  $s.SetOutputToWaveFile((Join-Path $out ($l[0] + '.wav')), $fmt)
  $s.Speak($l[2]); $s.Dispose()
}
Get-ChildItem $out | Select-Object Name, Length
