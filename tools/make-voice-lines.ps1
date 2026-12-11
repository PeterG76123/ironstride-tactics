# Generate raw voice lines with the Windows text-to-speech voice David (every line is male).
# Usage: powershell -File tools/make-voice-lines.ps1 <outdir>; then python tools/radio-voice.py to radio-process.
param([string]$out = "$env:TEMP\kcvoice")
Add-Type -AssemblyName System.Speech
$lines = @(
  @('kclimb_1', 'Microsoft David Desktop', "That's gotta hurt!", 0),
  @('kclimb_2', 'Microsoft David Desktop', "Yeah. That won't buff out.", 0),
  @('kclimb_3', 'Microsoft David Desktop', "There goes an arm!", 0),
  @('kclimb_4', 'Microsoft David Desktop', "Ouch. That's coming out of the repair budget.", 0),
  @('kclimb_5', 'Microsoft David Desktop', "Limb gone! Limb gone!", 0),
  @('kckill_1', 'Microsoft David Desktop', "And they're down!", 0),
  @('kckill_2', 'Microsoft David Desktop', "Scratch one mech.", 0),
  @('kckill_3', 'Microsoft David Desktop', "That one's not getting back up.", 0),
  @('kckill_4', 'Microsoft David Desktop', "Yeah, that won't buff out.", 0),
  @('kckill_5', 'Microsoft David Desktop', "Mech down! Mech down!", 0),
  @('kclimb_6', 'Microsoft David Desktop', "They'll probably be fine.", 0),
  @('kclimb_7', 'Microsoft David Desktop', "They probably didn't need that bit.", 0),
  @('kclimb_8', 'Microsoft David Desktop', "Hope you've got a spare.", 0),
  @('kckill_6', 'Microsoft David Desktop', "Eat my shorts!", 0),
  @('kckill_7', 'Microsoft David Desktop', "Sorry. My bad.", 0),
  @('select_4', 'Microsoft David Desktop', "Awaiting orders.", 1),
  @('move_5', 'Microsoft David Desktop', "Roger, moving.", 1),
  @('run_2', 'Microsoft David Desktop', "Pushing the reactor!", 2),
  @('jump_2', 'Microsoft David Desktop', "Going airborne!", 2),
  @('hold_2', 'Microsoft David Desktop', "Staying put.", 1),
  @('fire_4', 'Microsoft David Desktop', "Light 'em up!", 2),
  @('holdfire_2', 'Microsoft David Desktop', "Weapons hold.", 1),
  @('melee_2', 'Microsoft David Desktop', "Brace for impact!", 2),
  @('kill_2', 'Microsoft David Desktop', "Kill confirmed!", 2),
  @('lost_2', 'Microsoft David Desktop', "Mech lost! Punching out!", 3),
  @('damage_2', 'Microsoft David Desktop', "Armor breach!", 2),
  @('heat_1', 'Microsoft David Desktop', "Warning. Heat critical.", 0),
  @('shutdown_1', 'Microsoft David Desktop', "Reactor shutdown.", 0),
  @('initwin_1', 'Microsoft David Desktop', "Initiative won.", 0),
  @('initlose_1', 'Microsoft David Desktop', "Initiative lost.", 0),
  @('victory_1', 'Microsoft David Desktop', "Mission accomplished. Good work, lance.", 0),
  @('defeat_1', 'Microsoft David Desktop', "Mission failed. All units, withdraw.", 0),
  @('training_1', 'Microsoft David Desktop', "Simulator online. Welcome, cadet.", 0),
  @('enemydown_1', 'Microsoft David Desktop', "Hostile neutralized.", 0)
)
New-Item -ItemType Directory -Force $out | Out-Null
foreach ($l in $lines) {
  $s = New-Object System.Speech.Synthesis.SpeechSynthesizer
  $s.SelectVoice($l[1]); $s.Rate = $l[3]
  $fmt = New-Object System.Speech.AudioFormat.SpeechAudioFormatInfo(22050, [System.Speech.AudioFormat.AudioBitsPerSample]::Sixteen, [System.Speech.AudioFormat.AudioChannel]::Mono)
  $s.SetOutputToWaveFile((Join-Path $out ($l[0] + '.wav')), $fmt)
  $s.Speak($l[2]); $s.Dispose()
}
Get-ChildItem $out | Select-Object Name, Length
