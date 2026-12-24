package com.example.ui.screens

import android.Manifest
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.AutoAwesome
import androidx.compose.material.icons.rounded.CheckCircle
import androidx.compose.material.icons.rounded.Download
import androidx.compose.material.icons.rounded.GraphicEq
import androidx.compose.material.icons.rounded.MenuBook
import androidx.compose.material.icons.rounded.Mic
import androidx.compose.material.icons.rounded.PlayArrow
import androidx.compose.material.icons.rounded.Stop
import androidx.compose.material.icons.rounded.VolumeUp
import androidx.compose.material3.Button
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.SegmentedButton
import androidx.compose.material3.SegmentedButtonDefaults
import androidx.compose.material3.SingleChoiceSegmentedButtonRow
import androidx.compose.material3.Slider
import androidx.compose.material3.Surface
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.example.R
import com.example.core.ExportShareHelper
import com.example.data.VoiceProfile
import com.example.ui.components.Ai3DAvatar
import com.example.ui.components.StudioTopHeader
import com.example.ui.components.VoiceWaveformCanvas
import com.example.viewmodel.VoiceChatState
import com.example.viewmodel.WorkspaceViewModel

@Composable
fun VoiceScreen(
    viewModel: WorkspaceViewModel,
    onOpenSettings: () -> Unit,
    modifier: Modifier = Modifier
) {
    val context = LocalContext.current
    val settings by viewModel.settings.collectAsStateWithLifecycle()
    val isOnline by viewModel.isOnline.collectAsStateWithLifecycle()
    val isSpeaking by viewModel.isSpeaking.collectAsStateWithLifecycle()
    val speechWordPulse by viewModel.speechWordPulse.collectAsStateWithLifecycle()
    val isListening by viewModel.isListening.collectAsStateWithLifecycle()
    val liveTranscript by viewModel.liveTranscript.collectAsStateWithLifecycle()
    val voiceCheck by viewModel.voiceCheck.collectAsStateWithLifecycle()
    val voiceChatState by viewModel.voiceChatState.collectAsStateWithLifecycle()
    val voiceChatLog by viewModel.voiceChatLog.collectAsStateWithLifecycle()
    val lastWav by viewModel.lastExportedWav.collectAsStateWithLifecycle()
    val ttsReady by viewModel.ttsReady.collectAsStateWithLifecycle()
    val isGuest = viewModel.isGuest

    var selectedTab by remember { mutableIntStateOf(0) } // 0 = Synthesize, 1 = Voice Chat & Demo Check
    var scriptText by remember { mutableStateOf("") }
    var scriptTitle by remember { mutableStateOf("") }
    var polishWithAi by remember { mutableStateOf(true) }

    val micForChat = rememberLauncherForActivityResult(
        ActivityResultContracts.RequestPermission()
    ) { granted ->
        if (granted) viewModel.startVoiceChatTurn()
    }

    val micForCheck = rememberLauncherForActivityResult(
        ActivityResultContracts.RequestPermission()
    ) { granted ->
        if (granted) viewModel.startMicDemoCheck()
    }

    DisposableEffect(Unit) {
        onDispose {
            viewModel.stopMicDemoCheck()
        }
    }

    Column(modifier = modifier.fillMaxSize()) {
        StudioTopHeader(
            title = "Voice Studio",
            subtitle = if (settings.offlineDemoMode || !isOnline) {
                "Offline TTS & Demo Voice Check active"
            } else {
                "Speech synthesis, live voice chat & mic check"
            },
            isOnline = isOnline,
            onOpenSettings = onOpenSettings,
            trailingAction = {
                IconButton(
                    onClick = { viewModel.openTextReader("Live Text Reader", scriptText) },
                    modifier = Modifier.testTag("voice_open_reader_button")
                ) {
                    Icon(
                        imageVector = Icons.Rounded.MenuBook,
                        contentDescription = "Open Live Text Reader",
                        tint = MaterialTheme.colorScheme.primary
                    )
                }
            }
        )

        Column(
            modifier = Modifier
                .fillMaxSize()
                .verticalScroll(rememberScrollState())
                .padding(horizontal = 16.dp)
                .padding(bottom = 24.dp),
            verticalArrangement = Arrangement.spacedBy(14.dp)
        ) {
            // Interactive 3D Talking AI Model Stage
            Surface(
                shape = RoundedCornerShape(22.dp),
                color = MaterialTheme.colorScheme.background,
                border = BorderStroke(
                    1.dp,
                    if (isSpeaking || isListening) MaterialTheme.colorScheme.primary.copy(alpha = 0.6f)
                    else MaterialTheme.colorScheme.outlineVariant
                ),
                modifier = Modifier.fillMaxWidth()
            ) {
                Box(modifier = Modifier.fillMaxWidth()) {
                    Image(
                        painter = painterResource(id = R.drawable.img_voice_wave),
                        contentDescription = null,
                        contentScale = ContentScale.Crop,
                        alpha = 0.25f,
                        modifier = Modifier
                            .fillMaxWidth()
                            .height(224.dp)
                    )
                    Column(
                        modifier = Modifier.fillMaxWidth(),
                        verticalArrangement = Arrangement.spacedBy(2.dp)
                    ) {
                        Ai3DAvatar(
                            isSpeaking = isSpeaking,
                            isListening = isListening || voiceCheck.active,
                            isThinking = voiceChatState is VoiceChatState.Thinking,
                            audioLevel = voiceCheck.normalizedLevel,
                            lipSyncEnabled = settings.avatarLipSyncMode,
                            wordPulse = speechWordPulse,
                            height = 210.dp
                        )
                        VoiceWaveformCanvas(
                            active = isSpeaking || isListening || voiceCheck.active,
                            level = voiceCheck.normalizedLevel,
                            modifier = Modifier
                                .padding(horizontal = 16.dp)
                                .height(32.dp)
                        )
                        // Avatar motion mode toggle (Natural Lip-Sync vs Calm)
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .padding(horizontal = 14.dp, vertical = 8.dp),
                            horizontalArrangement = Arrangement.spacedBy(8.dp),
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            Text(
                                text = "Avatar Mode",
                                style = MaterialTheme.typography.labelSmall,
                                color = MaterialTheme.colorScheme.onSurfaceVariant
                            )
                            Spacer(Modifier.weight(1f))
                            Surface(
                                onClick = { viewModel.setAvatarLipSyncMode(true) },
                                shape = RoundedCornerShape(10.dp),
                                color = if (settings.avatarLipSyncMode) MaterialTheme.colorScheme.primaryContainer else MaterialTheme.colorScheme.surfaceContainer,
                                border = BorderStroke(
                                    1.dp,
                                    if (settings.avatarLipSyncMode) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.outlineVariant
                                ),
                                modifier = Modifier.testTag("avatar_mode_lipsync")
                            ) {
                                Text(
                                    text = "Mouth Sync",
                                    style = MaterialTheme.typography.labelSmall,
                                    color = if (settings.avatarLipSyncMode) MaterialTheme.colorScheme.onPrimaryContainer else MaterialTheme.colorScheme.onSurfaceVariant,
                                    modifier = Modifier.padding(horizontal = 10.dp, vertical = 6.dp)
                                )
                            }
                            Surface(
                                onClick = { viewModel.setAvatarLipSyncMode(false) },
                                shape = RoundedCornerShape(10.dp),
                                color = if (!settings.avatarLipSyncMode) MaterialTheme.colorScheme.primaryContainer else MaterialTheme.colorScheme.surfaceContainer,
                                border = BorderStroke(
                                    1.dp,
                                    if (!settings.avatarLipSyncMode) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.outlineVariant
                                ),
                                modifier = Modifier.testTag("avatar_mode_calm")
                            ) {
                                Text(
                                    text = "Calm",
                                    style = MaterialTheme.typography.labelSmall,
                                    color = if (!settings.avatarLipSyncMode) MaterialTheme.colorScheme.onPrimaryContainer else MaterialTheme.colorScheme.onSurfaceVariant,
                                    modifier = Modifier.padding(horizontal = 10.dp, vertical = 6.dp)
                                )
                            }
                        }
                    }
                }
            }

            // 4 Voice Profiles selector (Girl, Boy, Child, Elder)
            Surface(
                shape = RoundedCornerShape(20.dp),
                color = MaterialTheme.colorScheme.surfaceContainerLow,
                border = BorderStroke(1.dp, MaterialTheme.colorScheme.outlineVariant),
                modifier = Modifier.fillMaxWidth()
            ) {
                Column(
                    modifier = Modifier.padding(14.dp),
                    verticalArrangement = Arrangement.spacedBy(10.dp)
                ) {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Column {
                            Text("Choose Voice (4 Profiles)", style = MaterialTheme.typography.titleSmall)
                            Text(
                                "Tap any voice to switch & hear it with mouth sync",
                                style = MaterialTheme.typography.bodySmall,
                                color = MaterialTheme.colorScheme.onSurfaceVariant
                            )
                        }
                    }
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.spacedBy(8.dp)
                    ) {
                        VoiceProfile.entries.forEach { profile ->
                            val selected = settings.voiceProfile == profile
                            Surface(
                                onClick = { viewModel.setVoiceProfile(profile, previewSpeak = true) },
                                shape = RoundedCornerShape(14.dp),
                                color = if (selected) MaterialTheme.colorScheme.primaryContainer else MaterialTheme.colorScheme.surfaceContainer,
                                border = BorderStroke(
                                    1.dp,
                                    if (selected) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.outlineVariant
                                ),
                                modifier = Modifier
                                    .weight(1f)
                                    .testTag("voice_profile_${profile.id}")
                            ) {
                                Column(
                                    modifier = Modifier.padding(horizontal = 6.dp, vertical = 10.dp),
                                    horizontalAlignment = Alignment.CenterHorizontally,
                                    verticalArrangement = Arrangement.spacedBy(2.dp)
                                ) {
                                    Text(
                                        text = profile.label,
                                        style = MaterialTheme.typography.labelLarge,
                                        fontWeight = if (selected) FontWeight.SemiBold else FontWeight.Medium,
                                        color = if (selected) MaterialTheme.colorScheme.onPrimaryContainer else MaterialTheme.colorScheme.onSurface
                                    )
                                    Text(
                                        text = profile.shortDesc,
                                        style = MaterialTheme.typography.labelSmall,
                                        color = if (selected) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.onSurfaceVariant
                                    )
                                }
                            }
                        }
                    }
                }
            }

            SingleChoiceSegmentedButtonRow(modifier = Modifier.fillMaxWidth()) {
                SegmentedButton(
                    selected = selectedTab == 0,
                    onClick = { selectedTab = 0 },
                    shape = SegmentedButtonDefaults.itemShape(0, 2)
                ) {
                    Text("Synthesize")
                }
                SegmentedButton(
                    selected = selectedTab == 1,
                    onClick = { selectedTab = 1 },
                    shape = SegmentedButtonDefaults.itemShape(1, 2)
                ) {
                    Text("Chat & Check")
                }
            }

            if (selectedTab == 0) {
                Surface(
                    shape = RoundedCornerShape(20.dp),
                    color = MaterialTheme.colorScheme.surfaceContainerLow,
                    border = BorderStroke(1.dp, MaterialTheme.colorScheme.outlineVariant)
                ) {
                    Column(
                        modifier = Modifier.padding(16.dp),
                        verticalArrangement = Arrangement.spacedBy(12.dp)
                    ) {
                        OutlinedTextField(
                            value = scriptTitle,
                            onValueChange = { scriptTitle = it },
                            label = { Text("Clip Title (optional)") },
                            singleLine = true,
                            shape = RoundedCornerShape(14.dp),
                            modifier = Modifier.fillMaxWidth()
                        )
                        OutlinedTextField(
                            value = scriptText,
                            onValueChange = { scriptText = it },
                            label = { Text("Script to synthesize") },
                            placeholder = { Text("Welcome to Aether Studio — your offline-ready creative AI workspace.") },
                            minLines = 3,
                            maxLines = 6,
                            shape = RoundedCornerShape(14.dp),
                            modifier = Modifier
                                .fillMaxWidth()
                                .testTag("voice_script_input")
                        )

                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            Column(modifier = Modifier.weight(1f)) {
                                Text("Polish Script with AI", style = MaterialTheme.typography.titleSmall)
                                Text(
                                    "Removes markdown & adds natural rhythm (when online)",
                                    style = MaterialTheme.typography.bodySmall,
                                    color = MaterialTheme.colorScheme.onSurfaceVariant
                                )
                            }
                            Switch(checked = polishWithAi, onCheckedChange = { polishWithAi = it })
                        }

                        Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
                            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                                Text("Speed", style = MaterialTheme.typography.bodySmall)
                                Text("${String.format("%.2f", settings.voiceRate)}x", style = MaterialTheme.typography.labelMedium, color = MaterialTheme.colorScheme.primary)
                            }
                            Slider(
                                value = settings.voiceRate,
                                onValueChange = { viewModel.setVoiceParams(it, settings.voicePitch) },
                                valueRange = 0.6f..2.0f
                            )
                            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                                Text("Pitch", style = MaterialTheme.typography.bodySmall)
                                Text(String.format("%.2f", settings.voicePitch), style = MaterialTheme.typography.labelMedium, color = MaterialTheme.colorScheme.primary)
                            }
                            Slider(
                                value = settings.voicePitch.coerceIn(0.55f, 1.80f),
                                onValueChange = { viewModel.setVoiceParams(settings.voiceRate, it) },
                                valueRange = 0.55f..1.80f
                            )
                        }

                        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            Button(
                                onClick = {
                                    if (isSpeaking) {
                                        viewModel.voiceEngine.stopSpeaking()
                                    } else {
                                        viewModel.synthesizeAndSaveVoice(scriptText, scriptTitle, polishWithAi)
                                    }
                                },
                                enabled = isSpeaking || scriptText.isNotBlank(),
                                modifier = Modifier
                                    .weight(1f)
                                    .height(50.dp)
                                    .testTag("synthesize_voice_button")
                            ) {
                                Icon(
                                    imageVector = if (isSpeaking) Icons.Rounded.Stop else Icons.Rounded.PlayArrow,
                                    contentDescription = null
                                )
                                Spacer(Modifier.width(6.dp))
                                Text(
                                    when {
                                        isSpeaking -> "Stop"
                                        isGuest -> "Speak (No Save)"
                                        else -> "Speak & Save WAV"
                                    }
                                )
                            }
                            if (!isGuest && lastWav != null && lastWav!!.exists()) {
                                OutlinedButton(
                                    onClick = {
                                        ExportShareHelper.shareExistingFile(
                                            context, lastWav!!, "audio/wav", "Aether Voice Clip"
                                        )
                                    },
                                    modifier = Modifier.height(50.dp)
                                ) {
                                    Icon(Icons.Rounded.Download, contentDescription = "Export WAV")
                                }
                            }
                        }
                    }
                }
            } else {
                // Voice Chat card
                Surface(
                    shape = RoundedCornerShape(20.dp),
                    color = MaterialTheme.colorScheme.surfaceContainerLow,
                    border = BorderStroke(1.dp, MaterialTheme.colorScheme.outlineVariant)
                ) {
                    Column(
                        modifier = Modifier.padding(16.dp),
                        verticalArrangement = Arrangement.spacedBy(12.dp)
                    ) {
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            Column(modifier = Modifier.weight(1f)) {
                                Text("Voice Chat & Echo Mode", style = MaterialTheme.typography.titleMedium)
                                Text(
                                    if (settings.offlineDemoMode || !isOnline) {
                                        "Demo Mode: echoes locally offline"
                                    } else {
                                        "Live AI: speaks fast Gemini replies"
                                    },
                                    style = MaterialTheme.typography.bodySmall,
                                    color = MaterialTheme.colorScheme.onSurfaceVariant
                                )
                            }
                            Switch(
                                checked = settings.offlineDemoMode,
                                onCheckedChange = { viewModel.setOfflineDemoMode(it) }
                            )
                        }

                        if (liveTranscript.isNotBlank()) {
                            Text(
                                text = "\"$liveTranscript\"",
                                style = MaterialTheme.typography.bodyMedium,
                                color = MaterialTheme.colorScheme.primary
                            )
                        }

                        Row(horizontalArrangement = Arrangement.spacedBy(10.dp), verticalAlignment = Alignment.CenterVertically) {
                            Button(
                                onClick = {
                                    if (isListening || isSpeaking) {
                                        viewModel.stopVoiceChatTurn()
                                    } else {
                                        micForChat.launch(Manifest.permission.RECORD_AUDIO)
                                    }
                                },
                                modifier = Modifier
                                    .weight(1f)
                                    .height(52.dp)
                                    .testTag("voice_chat_toggle_button")
                            ) {
                                Icon(
                                    if (isListening || isSpeaking) Icons.Rounded.Stop else Icons.Rounded.Mic,
                                    contentDescription = null
                                )
                                Spacer(Modifier.width(8.dp))
                                Text(
                                    when {
                                        isListening -> "Stop Listening"
                                        voiceChatState is VoiceChatState.Thinking -> "Thinking…"
                                        isSpeaking -> "Stop Speaking"
                                        else -> "Tap to Talk"
                                    }
                                )
                            }
                        }

                        if (voiceChatState is VoiceChatState.Error) {
                            Text(
                                (voiceChatState as VoiceChatState.Error).message,
                                style = MaterialTheme.typography.bodySmall,
                                color = MaterialTheme.colorScheme.error
                            )
                        }

                        voiceChatLog.forEach { (speaker, line) ->
                            Surface(
                                shape = RoundedCornerShape(12.dp),
                                color = MaterialTheme.colorScheme.surfaceContainer,
                                modifier = Modifier.fillMaxWidth()
                            ) {
                                Column(Modifier.padding(10.dp)) {
                                    Text(speaker, style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.primary)
                                    Text(line, style = MaterialTheme.typography.bodySmall)
                                }
                            }
                        }
                    }
                }

                // Demo Mode Voice Check card
                Surface(
                    shape = RoundedCornerShape(20.dp),
                    color = MaterialTheme.colorScheme.surfaceContainer,
                    border = BorderStroke(
                        1.dp,
                        if (voiceCheck.micHealthy) MaterialTheme.colorScheme.primary.copy(alpha = 0.6f)
                        else MaterialTheme.colorScheme.outlineVariant
                    )
                ) {
                    Column(
                        modifier = Modifier.padding(16.dp),
                        verticalArrangement = Arrangement.spacedBy(12.dp)
                    ) {
                        Row(
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(8.dp)
                        ) {
                            Icon(
                                if (voiceCheck.micHealthy) Icons.Rounded.CheckCircle else Icons.Rounded.GraphicEq,
                                contentDescription = null,
                                tint = MaterialTheme.colorScheme.primary
                            )
                            Text("Demo Mode · Voice Check", style = MaterialTheme.typography.titleMedium)
                        }
                        Text(
                            voiceCheck.statusText,
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant
                        )

                        // Live dB meter bar
                        Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
                            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                                Text("Mic Level", style = MaterialTheme.typography.labelSmall)
                                Text(
                                    "${voiceCheck.levelDb.toInt()} dB · Peak ${(voiceCheck.peakLevel * 100).toInt()}%",
                                    style = MaterialTheme.typography.labelSmall,
                                    color = MaterialTheme.colorScheme.primary
                                )
                            }
                            Box(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .height(10.dp)
                                    .clip(RoundedCornerShape(5.dp))
                                    .background(MaterialTheme.colorScheme.outlineVariant)
                            ) {
                                Box(
                                    modifier = Modifier
                                        .fillMaxWidth(voiceCheck.normalizedLevel.coerceIn(0.02f, 1f))
                                        .height(10.dp)
                                        .clip(RoundedCornerShape(5.dp))
                                        .background(MaterialTheme.colorScheme.primary)
                                )
                            }
                        }

                        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            Button(
                                onClick = {
                                    if (voiceCheck.active) viewModel.stopMicDemoCheck()
                                    else micForCheck.launch(Manifest.permission.RECORD_AUDIO)
                                },
                                modifier = Modifier
                                    .weight(1f)
                                    .testTag("run_mic_check_button")
                            ) {
                                Icon(if (voiceCheck.active) Icons.Rounded.Stop else Icons.Rounded.Mic, contentDescription = null, modifier = Modifier.size(18.dp))
                                Spacer(Modifier.width(6.dp))
                                Text(if (voiceCheck.active) "Stop Check" else "Check Mic")
                            }
                            OutlinedButton(
                                onClick = { viewModel.testSampleVoicePlayback() },
                                modifier = Modifier
                                    .weight(1f)
                                    .testTag("test_sample_voice_button")
                            ) {
                                Icon(Icons.Rounded.VolumeUp, contentDescription = null, modifier = Modifier.size(18.dp))
                                Spacer(Modifier.width(6.dp))
                                Text("Test Speaker")
                            }
                        }
                    }
                }
            }
        }
    }
}
