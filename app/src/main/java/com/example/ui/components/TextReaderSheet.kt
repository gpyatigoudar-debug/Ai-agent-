package com.example.ui.components

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.PlayArrow
import androidx.compose.material.icons.rounded.SkipNext
import androidx.compose.material.icons.rounded.SkipPrevious
import androidx.compose.material.icons.rounded.Stop
import androidx.compose.material.icons.rounded.VolumeUp
import androidx.compose.material3.Button
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Slider
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.example.data.audio.ReaderState

/**
 * Full-length unlimited Live Text Reader paired with the animated 3D talking AI avatar.
 * Splits arbitrarily long text into sentence chunks and reads them continuously with live highlighting.
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun TextReaderSheet(
    initialTitle: String,
    initialText: String,
    readerState: ReaderState,
    voiceRate: Float,
    voicePitch: Float,
    audioLevel: Float,
    onVoiceParamsChange: (Float, Float) -> Unit,
    onStartReading: (String, Int) -> Unit,
    onStopReading: () -> Unit,
    onJumpToSentence: (Int) -> Unit,
    onDismiss: () -> Unit
) {
    val sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true)
    var editableText by remember(initialText) { mutableStateOf(initialText) }
    val listState = rememberLazyListState()

    val previewSentences = remember(editableText, readerState.sentences) {
        if (readerState.isReading && readerState.sentences.isNotEmpty()) {
            readerState.sentences
        } else {
            editableText
                .split(Regex("(?<=[.!?\\n])\\s+"))
                .map { it.trim() }
                .filter { it.isNotEmpty() }
        }
    }

    LaunchedEffect(readerState.currentIndex, readerState.isReading) {
        if (readerState.isReading && readerState.currentIndex in previewSentences.indices) {
            listState.animateScrollToItem(readerState.currentIndex)
        }
    }

    ModalBottomSheet(
        onDismissRequest = {
            onStopReading()
            onDismiss()
        },
        sheetState = sheetState,
        containerColor = MaterialTheme.colorScheme.surfaceContainerLow
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 20.dp)
                .padding(bottom = 28.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp)
        ) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically
            ) {
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(8.dp)
                ) {
                    Icon(
                        imageVector = Icons.Rounded.VolumeUp,
                        contentDescription = null,
                        tint = MaterialTheme.colorScheme.primary
                    )
                    Text(
                        text = initialTitle.ifBlank { "Live Text Reader" },
                        style = MaterialTheme.typography.titleLarge,
                        maxLines = 1
                    )
                }
                Text(
                    text = if (previewSentences.isEmpty()) "0 lines" else "${readerState.currentIndex + 1} / ${previewSentences.size}",
                    style = MaterialTheme.typography.labelMedium,
                    color = MaterialTheme.colorScheme.primary
                )
            }

            // 3D Talking AI companion reacting to the text reader
            Surface(
                shape = RoundedCornerShape(18.dp),
                color = MaterialTheme.colorScheme.background,
                border = BorderStroke(1.dp, MaterialTheme.colorScheme.outlineVariant)
            ) {
                Ai3DAvatar(
                    isSpeaking = readerState.isReading,
                    isListening = false,
                    audioLevel = audioLevel,
                    height = 170.dp
                )
            }

            if (readerState.isReading && previewSentences.isNotEmpty()) {
                val progress = ((readerState.currentIndex + 1).toFloat() / previewSentences.size.toFloat()).coerceIn(0f, 1f)
                LinearProgressIndicator(
                    progress = { progress },
                    modifier = Modifier
                        .fillMaxWidth()
                        .height(5.dp)
                        .clip(RoundedCornerShape(3.dp))
                )
            }

            if (!readerState.isReading) {
                OutlinedTextField(
                    value = editableText,
                    onValueChange = { editableText = it },
                    label = { Text("Text to read aloud (no length limit)") },
                    minLines = 3,
                    maxLines = 6,
                    shape = RoundedCornerShape(14.dp),
                    modifier = Modifier
                        .fillMaxWidth()
                        .testTag("text_reader_input")
                )
            } else {
                LazyColumn(
                    state = listState,
                    modifier = Modifier
                        .fillMaxWidth()
                        .heightIn(min = 120.dp, max = 210.dp),
                    verticalArrangement = Arrangement.spacedBy(6.dp)
                ) {
                    itemsIndexed(previewSentences) { index, sentence ->
                        val active = index == readerState.currentIndex
                        Surface(
                            shape = RoundedCornerShape(12.dp),
                            color = if (active) {
                                MaterialTheme.colorScheme.primaryContainer
                            } else {
                                MaterialTheme.colorScheme.surfaceContainer
                            },
                            border = BorderStroke(
                                1.dp,
                                if (active) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.outlineVariant
                            ),
                            modifier = Modifier
                                .fillMaxWidth()
                                .clickable { onJumpToSentence(index) }
                        ) {
                            Text(
                                text = sentence,
                                style = MaterialTheme.typography.bodyMedium,
                                fontWeight = if (active) FontWeight.SemiBold else FontWeight.Normal,
                                color = if (active) {
                                    MaterialTheme.colorScheme.onPrimaryContainer
                                } else {
                                    MaterialTheme.colorScheme.onSurfaceVariant
                                },
                                modifier = Modifier.padding(12.dp)
                            )
                        }
                    }
                }
            }

            // Speed & Pitch controls
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(12.dp)
            ) {
                Column(modifier = Modifier.weight(1f)) {
                    Text(
                        "Speed ${String.format("%.2f", voiceRate)}x",
                        style = MaterialTheme.typography.labelSmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant
                    )
                    Slider(
                        value = voiceRate,
                        onValueChange = { onVoiceParamsChange(it, voicePitch) },
                        valueRange = 0.6f..2.0f
                    )
                }
                Column(modifier = Modifier.weight(1f)) {
                    Text(
                        "Pitch ${String.format("%.2f", voicePitch)}",
                        style = MaterialTheme.typography.labelSmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant
                    )
                    Slider(
                        value = voicePitch.coerceIn(0.55f, 1.80f),
                        onValueChange = { onVoiceParamsChange(voiceRate, it) },
                        valueRange = 0.55f..1.80f
                    )
                }
            }

            // Playback controls
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .background(MaterialTheme.colorScheme.surfaceContainer, RoundedCornerShape(16.dp))
                    .padding(horizontal = 8.dp, vertical = 6.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.SpaceEvenly
            ) {
                IconButton(
                    onClick = { onJumpToSentence((readerState.currentIndex - 1).coerceAtLeast(0)) },
                    enabled = previewSentences.isNotEmpty()
                ) {
                    Icon(Icons.Rounded.SkipPrevious, contentDescription = "Previous sentence")
                }

                Button(
                    onClick = {
                        if (readerState.isReading) {
                            onStopReading()
                        } else {
                            onStartReading(editableText, 0)
                        }
                    },
                    enabled = readerState.isReading || editableText.isNotBlank(),
                    modifier = Modifier.testTag("reader_play_pause_button")
                ) {
                    Icon(
                        imageVector = if (readerState.isReading) Icons.Rounded.Stop else Icons.Rounded.PlayArrow,
                        contentDescription = null,
                        modifier = Modifier.size(20.dp)
                    )
                    Spacer(Modifier.width(6.dp))
                    Text(if (readerState.isReading) "Stop Reader" else "Read Aloud")
                }

                IconButton(
                    onClick = {
                        val next = (readerState.currentIndex + 1).coerceAtMost((previewSentences.size - 1).coerceAtLeast(0))
                        onJumpToSentence(next)
                    },
                    enabled = previewSentences.isNotEmpty()
                ) {
                    Icon(Icons.Rounded.SkipNext, contentDescription = "Next sentence")
                }
            }
        }
    }
}
