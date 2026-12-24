package com.example.ui.components

import androidx.compose.animation.core.FastOutSlowInEasing
import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.tween
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.Image
import androidx.compose.foundation.gestures.detectDragGestures
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import com.example.R
import kotlin.math.PI
import kotlin.math.abs
import kotlin.math.sin

/**
 * Interactive 3D-tilting AI Avatar using the user's exact sculpted blue bust image
 * (transparent RGBA). Drag to tilt in 3D perspective; reacts cleanly to speaking,
 * listening, and thinking states with an ambient studio glow and lower voice wave.
 */
@Composable
fun Ai3DAvatar(
    isSpeaking: Boolean,
    isListening: Boolean,
    isThinking: Boolean = false,
    audioLevel: Float = 0f,
    height: Dp = 220.dp,
    showBadge: Boolean = true,
    modifier: Modifier = Modifier
) {
    val primary = MaterialTheme.colorScheme.primary
    val secondary = MaterialTheme.colorScheme.secondary
    val tertiary = MaterialTheme.colorScheme.tertiary
    val surfaceColor = MaterialTheme.colorScheme.surfaceContainerLow

    var tiltYaw by remember { mutableFloatStateOf(0f) }
    var tiltPitch by remember { mutableFloatStateOf(0f) }

    val transition = rememberInfiniteTransition(label = "ai_bust")
    val breath by transition.animateFloat(
        initialValue = -1f,
        targetValue = 1f,
        animationSpec = infiniteRepeatable(
            animation = tween(durationMillis = 3600, easing = FastOutSlowInEasing),
            repeatMode = RepeatMode.Reverse
        ),
        label = "breath"
    )
    val talkPulse by transition.animateFloat(
        initialValue = 0f,
        targetValue = (2f * PI).toFloat(),
        animationSpec = infiniteRepeatable(
            animation = tween(durationMillis = 540, easing = LinearEasing),
            repeatMode = RepeatMode.Restart
        ),
        label = "talkPulse"
    )

    val statusLabel = when {
        isSpeaking -> "SPEAKING · LIVE"
        isListening -> "LISTENING LIVE"
        isThinking -> "THINKING…"
        else -> "DRAG TO TILT"
    }

    val accent = when {
        isSpeaking -> primary
        isListening -> tertiary
        isThinking -> secondary
        else -> Color(0xFF38BDF8)
    }

    val energy = when {
        isSpeaking -> (0.45f + 0.55f * abs(sin(talkPulse * 1.9f)) + audioLevel * 0.25f).coerceIn(0.25f, 1.0f)
        isListening -> (0.20f + audioLevel * 0.90f).coerceIn(0.15f, 1.0f)
        isThinking -> 0.28f + 0.14f * abs(sin(talkPulse * 0.8f))
        else -> 0.08f
    }

    Box(
        contentAlignment = Alignment.Center,
        modifier = modifier
            .fillMaxWidth()
            .height(height)
            .pointerInput(Unit) {
                detectDragGestures(
                    onDrag = { change, dragAmount ->
                        change.consume()
                        tiltYaw = (tiltYaw + dragAmount.x * 0.14f).coerceIn(-22f, 22f)
                        tiltPitch = (tiltPitch - dragAmount.y * 0.10f).coerceIn(-16f, 16f)
                    },
                    onDragEnd = {
                        tiltYaw *= 0.65f
                        tiltPitch *= 0.65f
                    }
                )
            }
    ) {
        // Ambient studio halo & reactive lower voice pulse (keeps the user's exact bust untouched)
        Canvas(modifier = Modifier.fillMaxSize()) {
            val w = size.width
            val h = size.height
            val cx = w / 2f
            val cy = h * 0.46f
            val r = minOf(w, h) * 0.44f

            drawCircle(
                brush = Brush.radialGradient(
                    colors = listOf(
                        accent.copy(alpha = 0.20f + energy * 0.24f),
                        Color(0xFF1D74B8).copy(alpha = 0.10f),
                        Color.Transparent
                    ),
                    center = Offset(cx, cy),
                    radius = r * (1.55f + energy * 0.30f)
                ),
                center = Offset(cx, cy),
                radius = r * 1.95f
            )

            // Crisp audio-reactive equalizer bar strip cleanly below the bust
            val barCount = 13
            val totalW = minOf(w * 0.56f, 200f)
            val gap = totalW / (barCount - 1)
            val baseY = h * (if (showBadge) 0.78f else 0.88f)
            for (i in 0 until barCount) {
                val norm = (i - (barCount - 1) / 2f) / ((barCount - 1) / 2f)
                val weight = 1f - norm * norm * 0.72f
                val wave = abs(sin(talkPulse * 2.2f + i * 0.65f))
                val barH = if (isSpeaking || isListening || isThinking) {
                    3f + (18f * energy * weight * (0.35f + 0.65f * wave))
                } else {
                    2.5f + 1.5f * weight
                }
                val bx = cx + (i - (barCount - 1) / 2f) * gap
                drawRoundRect(
                    color = accent.copy(alpha = 0.35f + energy * 0.6f),
                    topLeft = Offset(bx - 2.5f, baseY - barH / 2f),
                    size = Size(5f, barH),
                    cornerRadius = CornerRadius(4f, 4f)
                )
            }
        }

        // Exact user-provided transparent sculpted blue bust image with smooth 3D perspective tilt
        Image(
            painter = painterResource(id = R.drawable.avatar_blue_bust),
            contentDescription = "Blue sculpted 3D avatar",
            contentScale = ContentScale.Fit,
            modifier = Modifier
                .fillMaxSize()
                .padding(horizontal = 12.dp, vertical = 10.dp)
                .padding(bottom = if (showBadge) 20.dp else 4.dp)
                .graphicsLayer {
                    cameraDistance = 12f * density
                    rotationY = tiltYaw + breath * 3.5f
                    rotationX = tiltPitch + breath * 1.2f
                    translationY = breath * 4f - energy * 3f
                    val s = 1f + energy * 0.035f
                    scaleX = s
                    scaleY = s
                }
        )

        if (showBadge) {
            Surface(
                shape = MaterialTheme.shapes.small,
                color = surfaceColor.copy(alpha = 0.84f),
                modifier = Modifier
                    .align(Alignment.BottomCenter)
                    .padding(bottom = 6.dp)
            ) {
                Column(modifier = Modifier.padding(horizontal = 10.dp, vertical = 4.dp)) {
                    Text(
                        text = statusLabel,
                        style = MaterialTheme.typography.labelSmall,
                        color = accent
                    )
                }
            }
        }
    }
}
