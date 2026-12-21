package com.example.ui.components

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
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import kotlin.math.PI
import kotlin.math.abs
import kotlin.math.cos
import kotlin.math.sin

private data class Vec3(val x: Float, val y: Float, val z: Float)

private fun rotateY(v: Vec3, angle: Float): Vec3 {
    val c = cos(angle)
    val s = sin(angle)
    return Vec3(v.x * c + v.z * s, v.y, -v.x * s + v.z * c)
}

private fun rotateX(v: Vec3, angle: Float): Vec3 {
    val c = cos(angle)
    val s = sin(angle)
    return Vec3(v.x, v.y * c - v.z * s, v.y * s + v.z * c)
}

private fun project(v: Vec3, cx: Float, cy: Float, scale: Float, fov: Float = 3.2f): Pair<Offset, Float> {
    val depth = (fov + v.z).coerceAtLeast(0.6f)
    val factor = scale * (fov / depth)
    return Offset(cx + v.x * factor, cy - v.y * factor) to depth
}

/**
 * Interactive 3D perspective-projected AI companion model rendered natively on Compose Canvas.
 * Drag horizontally/vertically to orbit 360°; reacts dynamically to speaking, listening, and thinking states.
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

    var userYaw by remember { mutableFloatStateOf(0f) }
    var userPitch by remember { mutableFloatStateOf(0.12f) }

    val transition = rememberInfiniteTransition(label = "ai3d")
    val orbitAngle by transition.animateFloat(
        initialValue = 0f,
        targetValue = (2f * PI).toFloat(),
        animationSpec = infiniteRepeatable(
            animation = tween(durationMillis = if (isThinking) 3600 else 9000, easing = LinearEasing),
            repeatMode = RepeatMode.Restart
        ),
        label = "orbit"
    )
    val talkPulse by transition.animateFloat(
        initialValue = 0f,
        targetValue = (2f * PI).toFloat(),
        animationSpec = infiniteRepeatable(
            animation = tween(durationMillis = 480, easing = LinearEasing),
            repeatMode = RepeatMode.Restart
        ),
        label = "talkPulse"
    )
    val blinkPhase by transition.animateFloat(
        initialValue = 0f,
        targetValue = 1f,
        animationSpec = infiniteRepeatable(
            animation = tween(durationMillis = 4200, easing = LinearEasing),
            repeatMode = RepeatMode.Restart
        ),
        label = "blink"
    )

    // Precompute low-poly 3D geodesic head shell (latitude/longitude sphere vertices)
    val shellRings = remember {
        val lats = 7
        val lons = 12
        buildList {
            for (i in 1 until lats) {
                val phi = PI.toFloat() * i / lats - (PI.toFloat() / 2f)
                val r = cos(phi) * 0.78f
                val y = sin(phi) * 0.92f
                val ring = (0 until lons).map { j ->
                    val theta = (2f * PI.toFloat() * j) / lons
                    Vec3(cos(theta) * r, y, sin(theta) * r * 0.88f)
                }
                add(ring)
            }
        }
    }

    val statusLabel = when {
        isSpeaking -> "SPEAKING · 3D SYNC"
        isListening -> "LISTENING LIVE"
        isThinking -> "THINKING…"
        else -> "3D AI · DRAG TO ORBIT"
    }

    val accent = when {
        isSpeaking -> primary
        isListening -> tertiary
        isThinking -> secondary
        else -> primary
    }

    Box(
        modifier = modifier
            .fillMaxWidth()
            .height(height)
            .pointerInput(Unit) {
                detectDragGestures { change, dragAmount ->
                    change.consume()
                    userYaw += dragAmount.x * 0.012f
                    userPitch = (userPitch + dragAmount.y * 0.008f).coerceIn(-0.65f, 0.65f)
                }
            }
    ) {
        Canvas(modifier = Modifier.fillMaxSize()) {
            val w = size.width
            val h = size.height
            val cx = w / 2f
            val cy = h / 2f
            val baseScale = minOf(w, h) * 0.34f

            val hoverY = sin(orbitAngle * 2f) * 0.06f
            val yaw = userYaw + if (isThinking) orbitAngle * 0.5f else sin(orbitAngle) * 0.28f
            val pitch = userPitch + sin(orbitAngle) * 0.04f

            val speakingEnergy = when {
                isSpeaking -> (0.45f + 0.55f * abs(sin(talkPulse * 1.9f)) + audioLevel * 0.3f).coerceIn(0.25f, 1.0f)
                isListening -> (0.25f + audioLevel * 0.9f).coerceIn(0.18f, 1.0f)
                else -> 0.06f
            }

            // Atmospheric radial aura behind 3D head
            drawCircle(
                brush = Brush.radialGradient(
                    colors = listOf(
                        accent.copy(alpha = 0.26f + speakingEnergy * 0.22f),
                        secondary.copy(alpha = 0.09f),
                        Color.Transparent
                    ),
                    center = Offset(cx, cy),
                    radius = baseScale * (1.7f + speakingEnergy * 0.35f)
                ),
                center = Offset(cx, cy),
                radius = baseScale * 2.1f
            )

            // Outer tilted 3D gyroscopic ring 1
            val ringSteps = 44
            val ringPath1 = Path()
            for (i in 0..ringSteps) {
                val a = (2f * PI.toFloat() * i) / ringSteps
                var p = Vec3(cos(a) * 1.24f, sin(a) * 0.14f, sin(a) * 1.24f)
                p = rotateX(rotateY(p, orbitAngle + userYaw * 0.4f), 0.38f + pitch * 0.6f)
                p = Vec3(p.x, p.y + hoverY, p.z)
                val (pt, _) = project(p, cx, cy, baseScale)
                if (i == 0) ringPath1.moveTo(pt.x, pt.y) else ringPath1.lineTo(pt.x, pt.y)
            }
            drawPath(
                path = ringPath1,
                brush = Brush.horizontalGradient(listOf(secondary.copy(alpha = 0.45f), accent, secondary.copy(alpha = 0.45f))),
                style = Stroke(width = 2.6f + speakingEnergy * 2.4f)
            )

            // Outer tilted 3D gyroscopic ring 2
            val ringPath2 = Path()
            for (i in 0..ringSteps) {
                val a = (2f * PI.toFloat() * i) / ringSteps
                var p = Vec3(cos(a) * 1.08f, cos(a) * 0.42f, sin(a) * 1.08f)
                p = rotateX(rotateY(p, -orbitAngle * 1.2f + userYaw * 0.3f), -0.45f + pitch * 0.4f)
                p = Vec3(p.x, p.y + hoverY, p.z)
                val (pt, _) = project(p, cx, cy, baseScale)
                if (i == 0) ringPath2.moveTo(pt.x, pt.y) else ringPath2.lineTo(pt.x, pt.y)
            }
            drawPath(
                path = ringPath2,
                color = tertiary.copy(alpha = 0.38f + speakingEnergy * 0.25f),
                style = Stroke(width = 1.9f)
            )

            // Inner glowing core orb
            val coreCenter = project(Vec3(0f, hoverY, 0f), cx, cy, baseScale).first
            drawCircle(
                brush = Brush.radialGradient(
                    colors = listOf(
                        surfaceColor.copy(alpha = 0.92f),
                        accent.copy(alpha = 0.14f + speakingEnergy * 0.16f),
                        secondary.copy(alpha = 0.08f)
                    ),
                    center = coreCenter,
                    radius = baseScale * 0.96f
                ),
                center = coreCenter,
                radius = baseScale * 0.90f
            )

            // 3D wireframe latitude & longitude lattice (depth-faded)
            val transformed = shellRings.map { ring ->
                ring.map { v ->
                    val pulseScale = 1f + speakingEnergy * 0.045f * sin(talkPulse + v.y * 4f)
                    val p = rotateX(rotateY(Vec3(v.x * pulseScale, v.y * pulseScale, v.z * pulseScale), yaw), pitch)
                    project(Vec3(p.x, p.y + hoverY, p.z), cx, cy, baseScale)
                }
            }

            // Draw latitude lines
            transformed.forEach { ring ->
                for (j in ring.indices) {
                    val (p1, d1) = ring[j]
                    val (p2, d2) = ring[(j + 1) % ring.size]
                    val avgDepth = (d1 + d2) / 2f
                    val alpha = ((4.2f - avgDepth) / 1.8f).coerceIn(0.10f, 0.72f)
                    drawLine(
                        color = accent.copy(alpha = alpha * 0.65f),
                        start = p1,
                        end = p2,
                        strokeWidth = if (avgDepth < 3.1f) 1.8f else 0.9f
                    )
                }
            }

            // Draw longitude ribs
            val lonCount = transformed.firstOrNull()?.size ?: 0
            for (j in 0 until lonCount) {
                for (i in 0 until transformed.lastIndex) {
                    val (p1, d1) = transformed[i][j]
                    val (p2, d2) = transformed[i + 1][j]
                    val avgDepth = (d1 + d2) / 2f
                    val alpha = ((4.2f - avgDepth) / 1.8f).coerceIn(0.08f, 0.60f)
                    drawLine(
                        color = secondary.copy(alpha = alpha * 0.60f),
                        start = p1,
                        end = p2,
                        strokeWidth = 1.2f
                    )
                }
            }

            // Draw front-facing glowing vertex nodes
            transformed.flatten().forEach { (pt, depth) ->
                if (depth < 3.25f) {
                    val alpha = ((3.4f - depth) / 1.2f).coerceIn(0.2f, 0.95f)
                    drawCircle(
                        color = accent.copy(alpha = alpha * 0.85f),
                        radius = if (depth < 2.75f) 3.4f else 2.2f,
                        center = pt
                    )
                }
            }

            // 3D Face Visor Plate (projected onto front hemisphere)
            val visorLeftTop = rotateX(rotateY(Vec3(-0.46f, 0.25f, 0.66f), yaw), pitch)
            val visorRightBot = rotateX(rotateY(Vec3(0.46f, -0.02f, 0.66f), yaw), pitch)
            val centerFace = rotateX(rotateY(Vec3(0f, 0.14f, 0.72f), yaw), pitch)

            // Only render face features if facing camera hemisphere
            if (centerFace.z < 0.45f) {
                val blinking = blinkPhase > 0.94f && !isSpeaking
                val eyeScaleY = if (blinking) 0.18f else 1f
                val leftEye3D = rotateX(rotateY(Vec3(-0.24f, 0.16f, 0.72f), yaw), pitch)
                val rightEye3D = rotateX(rotateY(Vec3(0.24f, 0.16f, 0.72f), yaw), pitch)

                val (le, _) = project(Vec3(leftEye3D.x, leftEye3D.y + hoverY, leftEye3D.z), cx, cy, baseScale)
                val (re, _) = project(Vec3(rightEye3D.x, rightEye3D.y + hoverY, rightEye3D.z), cx, cy, baseScale)
                val eyeW = baseScale * 0.18f
                val eyeH = baseScale * (0.09f + (if (isListening) 0.03f else 0f)) * eyeScaleY

                // Glowing visor eye capsules
                listOf(le, re).forEach { eye ->
                    drawRoundRect(
                        color = accent.copy(alpha = 0.28f),
                        topLeft = Offset(eye.x - eyeW * 0.78f, eye.y - eyeH * 1.1f),
                        size = Size(eyeW * 1.56f, (eyeH * 2.2f).coerceAtLeast(4f)),
                        cornerRadius = CornerRadius(eyeW, eyeW)
                    )
                    drawRoundRect(
                        color = Color.White.copy(alpha = 0.94f),
                        topLeft = Offset(eye.x - eyeW * 0.46f, eye.y - eyeH * 0.55f),
                        size = Size(eyeW * 0.92f, (eyeH * 1.1f).coerceAtLeast(3f)),
                        cornerRadius = CornerRadius(eyeW, eyeW)
                    )
                }

                // Articulated 3D talking mouth bars (lip-sync aperture)
                val mouthBars = 9
                for (b in 0 until mouthBars) {
                    val normX = (b - (mouthBars - 1) / 2f) / ((mouthBars - 1) / 2f) // -1..1
                    val mx = normX * 0.34f
                    val my = -0.22f
                    val mz = 0.68f * cos(normX * 0.5f)
                    val mp = rotateX(rotateY(Vec3(mx, my, mz), yaw), pitch)
                    val (pt, _) = project(Vec3(mp.x, mp.y + hoverY, mp.z), cx, cy, baseScale)
                    val shapeWeight = 1f - normX * normX * 0.68f
                    val wave = abs(sin(talkPulse * 2.4f + b * 0.85f))
                    val barH = if (isSpeaking || (isListening && audioLevel > 0.08f)) {
                        baseScale * (0.04f + 0.20f * speakingEnergy * shapeWeight * (0.35f + 0.65f * wave))
                    } else if (isThinking) {
                        baseScale * (0.03f + 0.07f * shapeWeight * wave)
                    } else {
                        baseScale * (0.025f + 0.02f * shapeWeight)
                    }
                    val barW = baseScale * 0.048f
                    drawRoundRect(
                        brush = Brush.verticalGradient(
                            colors = listOf(Color.White, accent),
                            startY = pt.y - barH,
                            endY = pt.y + barH
                        ),
                        topLeft = Offset(pt.x - barW / 2f, pt.y - barH),
                        size = Size(barW, barH * 2f),
                        cornerRadius = CornerRadius(barW, barW)
                    )
                }

                // Suppress unused warning on visor bounds by using subtle brow rim
                val (vl, _) = project(Vec3(visorLeftTop.x, visorLeftTop.y + hoverY, visorLeftTop.z), cx, cy, baseScale)
                val (vr, _) = project(Vec3(visorRightBot.x, visorLeftTop.y + hoverY, visorRightBot.z), cx, cy, baseScale)
                drawLine(
                    color = accent.copy(alpha = 0.35f),
                    start = vl,
                    end = vr,
                    strokeWidth = 1.6f,
                    cap = StrokeCap.Round
                )
            }
        }

        if (showBadge) {
            Surface(
                shape = MaterialTheme.shapes.small,
                color = surfaceColor.copy(alpha = 0.82f),
                modifier = Modifier
                    .align(Alignment.BottomCenter)
                    .padding(bottom = 8.dp)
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
