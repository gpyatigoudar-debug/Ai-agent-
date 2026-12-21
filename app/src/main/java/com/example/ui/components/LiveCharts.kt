package com.example.ui.components

import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.tween
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import kotlin.math.PI
import kotlin.math.sin

data class ChartSlice(val label: String, val value: Int, val color: Color)

@Composable
fun ActivitySparkChart(
    points: List<Float>,
    accentColor: Color = MaterialTheme.colorScheme.primary,
    secondaryColor: Color = MaterialTheme.colorScheme.secondary,
    modifier: Modifier = Modifier
) {
    val gridColor = MaterialTheme.colorScheme.outlineVariant
    val safePoints = if (points.size >= 2) points else listOf(0.2f, 0.35f, 0.3f, 0.55f, 0.45f, 0.7f, 0.65f)
    val maxVal = safePoints.maxOrNull()?.coerceAtLeast(1f) ?: 1f

    Canvas(
        modifier = modifier
            .fillMaxWidth()
            .height(148.dp)
    ) {
        val w = size.width
        val h = size.height
        val padTop = 12f
        val padBottom = 14f
        val drawH = (h - padTop - padBottom).coerceAtLeast(10f)

        // Subtle horizontal grid lines
        for (i in 0..3) {
            val y = padTop + drawH * (i / 3f)
            drawLine(
                color = gridColor.copy(alpha = 0.55f),
                start = Offset(0f, y),
                end = Offset(w, y),
                strokeWidth = 1.2f
            )
        }

        val stepX = w / (safePoints.size - 1).coerceAtLeast(1)
        val coords = safePoints.mapIndexed { idx, value ->
            val x = idx * stepX
            val norm = (value / maxVal).coerceIn(0f, 1f)
            val y = padTop + drawH * (1f - norm)
            Offset(x, y)
        }

        val linePath = Path().apply {
            moveTo(coords.first().x, coords.first().y)
            for (i in 1 until coords.size) {
                val prev = coords[i - 1]
                val curr = coords[i]
                val cx = (prev.x + curr.x) / 2f
                cubicTo(cx, prev.y, cx, curr.y, curr.x, curr.y)
            }
        }

        val areaPath = Path().apply {
            addPath(linePath)
            lineTo(coords.last().x, h - padBottom)
            lineTo(coords.first().x, h - padBottom)
            close()
        }

        drawPath(
            path = areaPath,
            brush = Brush.verticalGradient(
                colors = listOf(
                    accentColor.copy(alpha = 0.34f),
                    secondaryColor.copy(alpha = 0.08f),
                    Color.Transparent
                ),
                startY = padTop,
                endY = h
            )
        )

        drawPath(
            path = linePath,
            brush = Brush.horizontalGradient(listOf(secondaryColor, accentColor)),
            style = Stroke(width = 5f, cap = StrokeCap.Round)
        )

        coords.forEachIndexed { idx, pt ->
            val isLast = idx == coords.lastIndex
            drawCircle(
                color = if (isLast) accentColor else secondaryColor,
                radius = if (isLast) 8f else 4.5f,
                center = pt
            )
            if (isLast) {
                drawCircle(
                    color = accentColor.copy(alpha = 0.28f),
                    radius = 16f,
                    center = pt
                )
            }
        }
    }
}

data class LiveChartPoint(
    val id: String,
    val label: String,
    val type: String,
    val value: Float,
    val imagePath: String? = null,
    val subtitle: String = ""
)

@Composable
fun ImagePinnedLiveChart(
    points: List<LiveChartPoint>,
    selectedIndex: Int,
    onSelectIndex: (Int) -> Unit,
    accentColor: Color = MaterialTheme.colorScheme.primary,
    secondaryColor: Color = MaterialTheme.colorScheme.secondary,
    modifier: Modifier = Modifier
) {
    val gridColor = MaterialTheme.colorScheme.outlineVariant
    val safePoints = if (points.size >= 2) points else points.ifEmpty {
        listOf(
            LiveChartPoint("seed1", "Ready", "TEXT", 0.4f),
            LiveChartPoint("seed2", "Live", "IMAGE", 0.8f)
        )
    }
    val maxVal = safePoints.maxOfOrNull { it.value }?.coerceAtLeast(0.5f) ?: 1f

    Column(
        modifier = modifier.fillMaxWidth(),
        verticalArrangement = Arrangement.spacedBy(10.dp)
    ) {
        Canvas(
            modifier = Modifier
                .fillMaxWidth()
                .height(144.dp)
        ) {
            val w = size.width
            val h = size.height
            val padTop = 18f
            val padBottom = 16f
            val drawH = (h - padTop - padBottom).coerceAtLeast(10f)

            for (i in 0..3) {
                val y = padTop + drawH * (i / 3f)
                drawLine(
                    color = gridColor.copy(alpha = 0.5f),
                    start = Offset(0f, y),
                    end = Offset(w, y),
                    strokeWidth = 1.2f
                )
            }

            val stepX = if (safePoints.size > 1) w / (safePoints.size - 1) else w / 2f
            val coords = safePoints.mapIndexed { idx, p ->
                val x = if (safePoints.size > 1) idx * stepX else w / 2f
                val norm = (p.value / maxVal).coerceIn(0.05f, 1f)
                val y = padTop + drawH * (1f - norm)
                Offset(x, y)
            }

            val linePath = Path().apply {
                moveTo(coords.first().x, coords.first().y)
                for (i in 1 until coords.size) {
                    val prev = coords[i - 1]
                    val curr = coords[i]
                    val cx = (prev.x + curr.x) / 2f
                    cubicTo(cx, prev.y, cx, curr.y, curr.x, curr.y)
                }
            }

            val areaPath = Path().apply {
                addPath(linePath)
                lineTo(coords.last().x, h - padBottom)
                lineTo(coords.first().x, h - padBottom)
                close()
            }

            drawPath(
                path = areaPath,
                brush = Brush.verticalGradient(
                    colors = listOf(
                        accentColor.copy(alpha = 0.34f),
                        secondaryColor.copy(alpha = 0.08f),
                        Color.Transparent
                    ),
                    startY = padTop,
                    endY = h
                )
            )
            drawPath(
                path = linePath,
                brush = Brush.horizontalGradient(listOf(secondaryColor, accentColor)),
                style = Stroke(width = 4.5f, cap = StrokeCap.Round)
            )

            coords.forEachIndexed { idx, pt ->
                val isImage = safePoints[idx].imagePath != null || safePoints[idx].type == "IMAGE"
                val isSelected = idx == selectedIndex
                if (isSelected) {
                    drawLine(
                        color = accentColor.copy(alpha = 0.45f),
                        start = Offset(pt.x, padTop),
                        end = Offset(pt.x, h - padBottom),
                        strokeWidth = 2f
                    )
                    drawCircle(
                        color = accentColor.copy(alpha = 0.28f),
                        radius = 18f,
                        center = pt
                    )
                }
                drawCircle(
                    color = if (isImage) secondaryColor else accentColor,
                    radius = if (isSelected) 9f else if (isImage) 7.5f else 5f,
                    center = pt
                )
                if (isImage) {
                    drawCircle(
                        color = Color.White,
                        radius = 2.8f,
                        center = pt
                    )
                }
            }
        }

        // Scrollable selector indicators pinned under the chart
        if (points.isNotEmpty()) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(6.dp)
            ) {
                val windowStart = (points.size - 6).coerceAtLeast(0)
                points.subList(windowStart, points.size).forEachIndexed { relIdx, pt ->
                    val actualIdx = windowStart + relIdx
                    val selected = actualIdx == selectedIndex
                    Box(
                        modifier = Modifier
                            .weight(1f)
                            .height(6.dp)
                            .clip(RoundedCornerShape(3.dp))
                            .background(
                                when {
                                    selected -> accentColor
                                    pt.imagePath != null -> secondaryColor.copy(alpha = 0.7f)
                                    else -> MaterialTheme.colorScheme.outlineVariant
                                }
                            )
                    )
                }
            }
        }
    }
}

@Composable
fun ModalityBreakdownChart(
    slices: List<ChartSlice>,
    modifier: Modifier = Modifier
) {
    val total = slices.sumOf { it.value }.coerceAtLeast(1)
    val trackColor = MaterialTheme.colorScheme.outlineVariant

    Row(
        modifier = modifier.fillMaxWidth(),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(20.dp)
    ) {
        Box(
            modifier = Modifier.size(116.dp),
            contentAlignment = Alignment.Center
        ) {
            Canvas(modifier = Modifier.size(116.dp)) {
                val strokeWidth = 22f
                val inset = strokeWidth / 2f
                val arcSize = Size(size.width - strokeWidth, size.height - strokeWidth)
                drawArc(
                    color = trackColor,
                    startAngle = 0f,
                    sweepAngle = 360f,
                    useCenter = false,
                    topLeft = Offset(inset, inset),
                    size = arcSize,
                    style = Stroke(width = strokeWidth)
                )

                val sumReal = slices.sumOf { it.value }
                if (sumReal > 0) {
                    var start = -90f
                    slices.filter { it.value > 0 }.forEach { slice ->
                        val sweep = (slice.value.toFloat() / total) * 360f
                        drawArc(
                            color = slice.color,
                            startAngle = start,
                            sweepAngle = (sweep - 3f).coerceAtLeast(1f),
                            useCenter = false,
                            topLeft = Offset(inset, inset),
                            size = arcSize,
                            style = Stroke(width = strokeWidth, cap = StrokeCap.Round)
                        )
                        start += sweep
                    }
                }
            }
            Column(horizontalAlignment = Alignment.CenterHorizontally) {
                Text(
                    text = slices.sumOf { it.value }.toString(),
                    style = MaterialTheme.typography.titleLarge,
                    fontWeight = FontWeight.Bold,
                    color = MaterialTheme.colorScheme.onSurface
                )
                Text(
                    text = "TOTAL",
                    style = MaterialTheme.typography.labelSmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant
                )
            }
        }

        Column(
            modifier = Modifier.weight(1f),
            verticalArrangement = Arrangement.spacedBy(8.dp)
        ) {
            slices.forEach { slice ->
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.SpaceBetween
                ) {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Box(
                            modifier = Modifier
                                .size(9.dp)
                                .clip(CircleShape)
                                .background(slice.color)
                        )
                        Spacer(Modifier.width(8.dp))
                        Text(
                            text = slice.label,
                            style = MaterialTheme.typography.bodyMedium,
                            color = MaterialTheme.colorScheme.onSurface
                        )
                    }
                    Text(
                        text = slice.value.toString(),
                        style = MaterialTheme.typography.labelMedium,
                        color = MaterialTheme.colorScheme.onSurfaceVariant
                    )
                }
            }
        }
    }
}

@Composable
fun CategoryBarChart(
    items: List<Pair<String, Int>>,
    barColor: Color = MaterialTheme.colorScheme.primary,
    modifier: Modifier = Modifier
) {
    val maxVal = items.maxOfOrNull { it.second }?.coerceAtLeast(1) ?: 1
    Column(
        modifier = modifier.fillMaxWidth(),
        verticalArrangement = Arrangement.spacedBy(10.dp)
    ) {
        items.forEach { (label, count) ->
            val ratio = (count.toFloat() / maxVal).coerceIn(0f, 1f)
            Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween
                ) {
                    Text(
                        text = label,
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurface
                    )
                    Text(
                        text = "$count",
                        style = MaterialTheme.typography.labelMedium,
                        color = barColor
                    )
                }
                Box(
                    modifier = Modifier
                        .fillMaxWidth()
                        .height(8.dp)
                        .clip(RoundedCornerShape(4.dp))
                        .background(MaterialTheme.colorScheme.outlineVariant)
                ) {
                    Box(
                        modifier = Modifier
                            .fillMaxWidth(ratio.coerceAtLeast(0.03f))
                            .height(8.dp)
                            .clip(RoundedCornerShape(4.dp))
                            .background(
                                Brush.horizontalGradient(
                                    listOf(barColor.copy(alpha = 0.7f), barColor)
                                )
                            )
                    )
                }
            }
        }
    }
}

@Composable
fun VoiceWaveformCanvas(
    active: Boolean,
    level: Float,
    color: Color = MaterialTheme.colorScheme.primary,
    secondaryColor: Color = MaterialTheme.colorScheme.secondary,
    modifier: Modifier = Modifier
) {
    val transition = rememberInfiniteTransition(label = "waveform")
    val phase by transition.animateFloat(
        initialValue = 0f,
        targetValue = (2f * PI).toFloat(),
        animationSpec = infiniteRepeatable(
            animation = tween(durationMillis = 1200, easing = LinearEasing),
            repeatMode = RepeatMode.Restart
        ),
        label = "wavePhase"
    )

    Canvas(
        modifier = modifier
            .fillMaxWidth()
            .height(72.dp)
    ) {
        val barCount = 28
        val spacing = size.width / barCount
        val barWidth = spacing * 0.54f
        val centerY = size.height / 2f
        val effectiveAmp = when {
            active && level > 0.05f -> level.coerceIn(0.25f, 1f)
            active -> 0.58f
            else -> 0.14f
        }

        for (i in 0 until barCount) {
            val t = i.toFloat() / barCount
            val wave = sin(t * 2.5f * PI.toFloat() + phase).toFloat()
            val envelope = sin(t * PI.toFloat()).toFloat()
            val barHeight = (size.height * (0.12f + 0.78f * effectiveAmp * envelope * (0.5f + 0.5f * wave)))
                .coerceIn(6f, size.height * 0.92f)
            val x = i * spacing + (spacing - barWidth) / 2f
            drawRoundRect(
                brush = Brush.verticalGradient(
                    listOf(color, secondaryColor),
                    startY = centerY - barHeight / 2f,
                    endY = centerY + barHeight / 2f
                ),
                topLeft = Offset(x, centerY - barHeight / 2f),
                size = Size(barWidth, barHeight),
                cornerRadius = CornerRadius(barWidth / 2f, barWidth / 2f),
                alpha = if (active) 0.95f else 0.4f
            )
        }
    }
}
