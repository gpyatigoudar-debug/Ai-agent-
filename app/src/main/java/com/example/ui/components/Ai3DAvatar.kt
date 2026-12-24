package com.example.ui.components

import androidx.compose.animation.core.FastOutSlowInEasing
import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.tween
import androidx.compose.foundation.Canvas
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
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.drawscope.clipPath
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.res.imageResource
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.IntSize
import androidx.compose.ui.unit.dp
import com.example.R
import kotlin.math.PI
import kotlin.math.abs
import kotlin.math.cos
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt
import kotlin.math.sin

/**
 * Interactive 3D-tilting AI Avatar using the user's exact sculpted blue bust image
 * (transparent RGBA, 744x598).
 *
 * When speaking with lip-sync enabled, the bust's own painted lower lip and chin
 * hinge smoothly downward along measured facial landmarks over a shaded cobalt-blue
 * oral cavity—paired with subtle natural blinking, breathing, and speaking head nods.
 */
@Composable
fun Ai3DAvatar(
    isSpeaking: Boolean,
    isListening: Boolean,
    isThinking: Boolean = false,
    audioLevel: Float = 0f,
    lipSyncEnabled: Boolean = true,
    wordPulse: Float = 0f,
    height: Dp = 220.dp,
    showBadge: Boolean = true,
    modifier: Modifier = Modifier
) {
    val primary = MaterialTheme.colorScheme.primary
    val secondary = MaterialTheme.colorScheme.secondary
    val tertiary = MaterialTheme.colorScheme.tertiary
    val surfaceColor = MaterialTheme.colorScheme.surfaceContainerLow

    val bustBitmap = ImageBitmap.imageResource(id = R.drawable.avatar_blue_bust)

    var tiltYaw by remember { mutableFloatStateOf(0f) }
    var tiltPitch by remember { mutableFloatStateOf(0f) }

    val transition = rememberInfiniteTransition(label = "ai_bust_anim")
    val breath by transition.animateFloat(
        initialValue = -1f,
        targetValue = 1f,
        animationSpec = infiniteRepeatable(
            animation = tween(durationMillis = 3600, easing = FastOutSlowInEasing),
            repeatMode = RepeatMode.Reverse
        ),
        label = "breath"
    )
    // Smooth continuous clock (0..1 over 12s) for natural blinking and organic syllable rhythm
    val clock by transition.animateFloat(
        initialValue = 0f,
        targetValue = 12f,
        animationSpec = infiniteRepeatable(
            animation = tween(durationMillis = 12000, easing = LinearEasing),
            repeatMode = RepeatMode.Restart
        ),
        label = "clock"
    )

    val statusLabel = when {
        isSpeaking && lipSyncEnabled -> "SPEAKING · LIP-SYNC"
        isSpeaking -> "SPEAKING · CALM"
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

    // Organic mouth-open envelope (combines multi-harmonic syllable cadence + word boundary pulse)
    val syllableWave = (
        0.52f * abs(sin(clock * 11.4f)) +
            0.33f * abs(sin(clock * 18.7f + 1.1f)) +
            0.15f * max(0f, sin(clock * 5.2f))
        ).coerceIn(0f, 1f)
    val speechGate = if (sin(clock * 3.1f + 0.4f) > -0.78f) 1f else 0.18f
    val mouthOpen = when {
        isSpeaking && lipSyncEnabled -> {
            val base = (0.18f + syllableWave * 0.82f) * speechGate
            val boosted = if (wordPulse > 0.1f) base * 0.72f + wordPulse * 0.28f else base
            boosted.coerceIn(0.05f, 1.0f)
        }
        isSpeaking -> 0f
        isListening && lipSyncEnabled -> (audioLevel * 0.22f).coerceIn(0f, 0.22f)
        else -> 0f
    }

    // Natural periodic eye blink (~160ms closed every ~4.0 seconds)
    val blinkCycle = clock % 4.0f
    val blinkAmount = when {
        blinkCycle in 3.68f..3.76f -> ((blinkCycle - 3.68f) / 0.08f).coerceIn(0f, 1f)
        blinkCycle in 3.76f..3.85f -> (1f - (blinkCycle - 3.76f) / 0.09f).coerceIn(0f, 1f)
        else -> 0f
    }

    val energy = when {
        isSpeaking -> (0.42f + 0.58f * max(syllableWave, wordPulse) + audioLevel * 0.15f).coerceIn(0.25f, 1.0f)
        isListening -> (0.20f + audioLevel * 0.90f).coerceIn(0.15f, 1.0f)
        isThinking -> 0.26f + 0.14f * abs(sin(clock * 2.8f))
        else -> 0.08f
    }

    // Subtle speaking head nod & micro-sway
    val talkNodX = if (isSpeaking && lipSyncEnabled) sin(clock * 6.4f) * 2.4f + mouthOpen * 1.8f else 0f
    val talkNodY = if (isSpeaking && lipSyncEnabled) cos(clock * 4.1f) * 2.6f else 0f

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
        // Ambient studio halo & reactive equalizer bar strip behind the bust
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

            val barCount = 13
            val totalW = minOf(w * 0.56f, 200f)
            val gap = totalW / (barCount - 1)
            val baseY = h * (if (showBadge) 0.78f else 0.88f)
            for (i in 0 until barCount) {
                val norm = (i - (barCount - 1) / 2f) / ((barCount - 1) / 2f)
                val weight = 1f - norm * norm * 0.72f
                val wave = abs(sin(clock * 12.2f + i * 0.65f))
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

        // Exact user blue bust drawn with realistic jaw/lip displacement & periodic eye blinks
        Canvas(
            modifier = Modifier
                .fillMaxSize()
                .padding(horizontal = 12.dp, vertical = 10.dp)
                .padding(bottom = if (showBadge) 20.dp else 4.dp)
                .graphicsLayer {
                    cameraDistance = 12f * density
                    rotationY = tiltYaw + breath * 3.2f + talkNodY
                    rotationX = tiltPitch + breath * 1.1f + talkNodX
                    translationY = breath * 3.8f - energy * 2.5f
                    val s = 1f + energy * 0.03f
                    scaleX = s
                    scaleY = s
                }
        ) {
            val imgW = bustBitmap.width.toFloat()
            val imgH = bustBitmap.height.toFloat()
            val aspect = imgW / imgH

            var dstH = size.height
            var dstW = dstH * aspect
            if (dstW > size.width) {
                dstW = size.width
                dstH = dstW / aspect
            }
            val dstLeft = (size.width - dstW) / 2f
            val dstTop = (size.height - dstH) / 2f

            // 1. Base intact sculpted bust image
            drawImage(
                image = bustBitmap,
                srcOffset = IntOffset.Zero,
                srcSize = IntSize(bustBitmap.width, bustBitmap.height),
                dstOffset = IntOffset(dstLeft.roundToInt(), dstTop.roundToInt()),
                dstSize = IntSize(dstW.roundToInt(), dstH.roundToInt())
            )

            // 2. Real lip-sync jaw hinge (uses the bust's own painted lower lip & chin pixels!)
            if (mouthOpen > 0.015f) {
                val maxDrop = dstH * 0.029f * mouthOpen
                // Measured mouth seam in 744x598: x=[366..445] (0.492..0.598), y=329 (0.550)
                val mouthCx = dstLeft + dstW * 0.546f
                val mouthCy = dstTop + dstH * 0.550f
                val mouthHalfW = dstW * 0.052f
                val cavityHalfH = max(1.5f, maxDrop * 0.62f)

                val cavityPath = Path().apply {
                    moveTo(mouthCx - mouthHalfW, mouthCy + 1f)
                    cubicTo(
                        mouthCx - mouthHalfW * 0.5f, mouthCy - maxDrop * 0.12f,
                        mouthCx + mouthHalfW * 0.5f, mouthCy - maxDrop * 0.12f,
                        mouthCx + mouthHalfW, mouthCy + 0.5f
                    )
                    cubicTo(
                        mouthCx + mouthHalfW * 0.55f, mouthCy + cavityHalfH * 1.45f,
                        mouthCx - mouthHalfW * 0.55f, mouthCy + cavityHalfH * 1.45f,
                        mouthCx - mouthHalfW, mouthCy + 1f
                    )
                    close()
                }
                drawPath(
                    path = cavityPath,
                    brush = Brush.verticalGradient(
                        colors = listOf(
                            Color(0xFF040D18),
                            Color(0xFF081B2E),
                            Color(0xFF0E2B44)
                        ),
                        startY = mouthCy - 2f,
                        endY = mouthCy + cavityHalfH * 1.5f
                    )
                )

                // Soft sculpted inner glint right below upper lip edge (adds believable depth)
                drawLine(
                    brush = Brush.horizontalGradient(
                        colors = listOf(
                            Color.Transparent,
                            Color(0xFF88C2E6).copy(alpha = 0.28f * mouthOpen),
                            Color.Transparent
                        ),
                        startX = mouthCx - mouthHalfW * 0.6f,
                        endX = mouthCx + mouthHalfW * 0.6f
                    ),
                    start = Offset(mouthCx - mouthHalfW * 0.55f, mouthCy + cavityHalfH * 0.26f),
                    end = Offset(mouthCx + mouthHalfW * 0.55f, mouthCy + cavityHalfH * 0.22f),
                    strokeWidth = max(1.2f, cavityHalfH * 0.28f)
                )

                // Displace the actual painted lower lip + chin pixels downward cleanly in 12 strips
                val jawClip = Path().apply {
                    addOval(
                        Rect(
                            left = dstLeft + dstW * 0.456f,
                            top = dstTop + dstH * 0.549f,
                            right = dstLeft + dstW * 0.642f,
                            bottom = dstTop + dstH * 0.695f + maxDrop
                        )
                    )
                }
                clipPath(jawClip) {
                    val strips = 12
                    val startNormY = 0.551f
                    val endNormY = 0.680f
                    val bandNormH = (endNormY - startNormY) / strips
                    val sx = (imgW * 0.454f).roundToInt()
                    val sw = (imgW * 0.194f).roundToInt()
                    val dx = (dstLeft + dstW * 0.454f).roundToInt()
                    val dw = (dstW * 0.194f).roundToInt()

                    for (i in 0 until strips) {
                        val t0 = i.toFloat() / strips
                        val t1 = (i + 1).toFloat() / strips
                        val falloff = (1f - t0) * (1f - t0 * 0.35f)
                        val syNorm = startNormY + bandNormH * i
                        val sy = (imgH * syNorm).roundToInt()
                        val sh = max(1, (imgH * bandNormH).roundToInt() + 1)
                        val dropY = maxDrop * falloff
                        val dy = (dstTop + dstH * syNorm + dropY).roundToInt()
                        val dh = max(1, (dstH * (t1 - t0) * (endNormY - startNormY) + 1.5f).roundToInt())

                        drawImage(
                            image = bustBitmap,
                            srcOffset = IntOffset(sx, sy),
                            srcSize = IntSize(sw, sh),
                            dstOffset = IntOffset(dx, dy),
                            dstSize = IntSize(dw, dh)
                        )
                    }
                }

                // Subtle soft shadow along the parting corners to blend jaw seamlessly into cheeks
                drawCircle(
                    brush = Brush.radialGradient(
                        colors = listOf(Color(0xFF0A1E33).copy(alpha = 0.38f * mouthOpen), Color.Transparent),
                        center = Offset(mouthCx - mouthHalfW * 0.96f, mouthCy + 2f),
                        radius = max(4f, dstW * 0.015f)
                    ),
                    center = Offset(mouthCx - mouthHalfW * 0.96f, mouthCy + 2f),
                    radius = max(4f, dstW * 0.015f)
                )
                drawCircle(
                    brush = Brush.radialGradient(
                        colors = listOf(Color(0xFF0A1E33).copy(alpha = 0.38f * mouthOpen), Color.Transparent),
                        center = Offset(mouthCx + mouthHalfW * 0.96f, mouthCy + 1.5f),
                        radius = max(4f, dstW * 0.013f)
                    ),
                    center = Offset(mouthCx + mouthHalfW * 0.96f, mouthCy + 1.5f),
                    radius = max(4f, dstW * 0.013f)
                )
            }

            // 3. Natural sculpted eyelid blinks matched to the bust's exact blue tones
            if (blinkAmount > 0.02f) {
                val eyeSpecs = listOf(
                    // Left eye (closer in 3/4 view): (0.485, 0.351)
                    Triple(0.485f, 0.351f, Color(0xFF1D3953)) to Pair(0.041f, 0.017f),
                    // Right eye (slightly foreshortened): (0.602, 0.350)
                    Triple(0.602f, 0.350f, Color(0xFF214869)) to Pair(0.023f, 0.015f)
                )
                eyeSpecs.forEach { (centerAndCol, radii) ->
                    val (nx, ny, lidColor) = centerAndCol
                    val (rxN, ryN) = radii
                    val ecx = dstLeft + dstW * nx
                    val ecy = dstTop + dstH * ny
                    val rx = dstW * rxN
                    val ry = dstH * ryN
                    val lidH = ry * 2f * blinkAmount

                    drawOval(
                        color = lidColor.copy(alpha = 0.92f * blinkAmount),
                        topLeft = Offset(ecx - rx, ecy - ry),
                        size = Size(rx * 2f, max(2f, lidH))
                    )
                    if (blinkAmount > 0.5f) {
                        drawLine(
                            color = Color(0xFF0A1D2F).copy(alpha = 0.72f * blinkAmount),
                            start = Offset(ecx - rx * 0.85f, ecy - ry + lidH * 0.92f),
                            end = Offset(ecx + rx * 0.85f, ecy - ry + lidH * 0.92f),
                            strokeWidth = max(1.2f, ry * 0.16f)
                        )
                    }
                }
            }
        }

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
