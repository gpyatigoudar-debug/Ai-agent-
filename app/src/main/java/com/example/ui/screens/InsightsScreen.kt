package com.example.ui.screens

import android.graphics.BitmapFactory
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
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
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.Send
import androidx.compose.material.icons.rounded.BarChart
import androidx.compose.material.icons.rounded.CheckCircle
import androidx.compose.material.icons.rounded.Download
import androidx.compose.material.icons.rounded.Image
import androidx.compose.material.icons.rounded.MenuBook
import androidx.compose.material.icons.rounded.QuestionAnswer
import androidx.compose.material.icons.rounded.Share
import androidx.compose.material.icons.rounded.VolumeUp
import androidx.compose.material3.Button
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.FilterChip
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.example.core.ExportFormat
import com.example.core.ExportShareHelper
import com.example.data.local.EntryStatus
import com.example.ui.components.CategoryBarChart
import com.example.ui.components.ChartSlice
import com.example.ui.components.ImagePinnedLiveChart
import com.example.ui.components.LiveChartPoint
import com.example.ui.components.ModalityBreakdownChart
import com.example.ui.components.StudioTopHeader
import com.example.viewmodel.WorkspaceViewModel
import java.io.File

@Composable
fun InsightsScreen(
    viewModel: WorkspaceViewModel,
    onOpenSettings: () -> Unit,
    modifier: Modifier = Modifier
) {
    val context = LocalContext.current
    val entries by viewModel.entries.collectAsStateWithLifecycle()
    val qaLoading by viewModel.qaLoading.collectAsStateWithLifecycle()
    val isOnline by viewModel.isOnline.collectAsStateWithLifecycle()
    val isGuest = viewModel.isGuest

    var questionInput by remember { mutableStateOf("") }

    val textCount = remember(entries) { entries.count { it.entryType == "TEXT" } }
    val imageCount = remember(entries) { entries.count { it.entryType == "IMAGE" } }
    val voiceCount = remember(entries) { entries.count { it.entryType == "VOICE" } }
    val questions = remember(entries) { entries.filter { it.entryType == "QUESTION" } }

    val avgLatencySec = remember(entries) {
        val valid = entries.map { it.latencyMs }.filter { it > 0L }
        if (valid.isEmpty()) 0f else (valid.average() / 1000.0).toFloat()
    }

    val chartPoints = remember(entries) {
        entries.reversed().map { e ->
            LiveChartPoint(
                id = e.id,
                label = e.title,
                type = e.entryType,
                value = (e.latencyMs.coerceAtLeast(150L) / 1000f),
                imagePath = e.localMediaPath?.takeIf {
                    (it.endsWith(".png") || it.endsWith(".jpg")) && File(it).exists()
                },
                subtitle = "${e.modelUsed} · ${String.format("%.1f", e.latencyMs / 1000f)}s"
            )
        }
    }

    var selectedPointIdx by remember(chartPoints.size) {
        mutableIntStateOf((chartPoints.lastIndex).coerceAtLeast(0))
    }

    val selectedEntry = remember(selectedPointIdx, chartPoints, entries) {
        val pt = chartPoints.getOrNull(selectedPointIdx)
        pt?.let { p -> entries.firstOrNull { it.id == p.id } }
    }

    val selectedImageBmp = remember(selectedEntry?.localMediaPath) {
        selectedEntry?.localMediaPath
            ?.takeIf { (it.endsWith(".png") || it.endsWith(".jpg")) && File(it).exists() }
            ?.let { BitmapFactory.decodeFile(it) }
    }

    val categoryCounts = remember(entries) {
        entries.groupingBy { it.category.ifBlank { "General" } }
            .eachCount()
            .entries
            .sortedByDescending { it.value }
            .map { it.key to it.value }
    }

    Column(modifier = modifier.fillMaxSize()) {
        StudioTopHeader(
            title = "Live Insights",
            subtitle = "Live chart with embedded images · Text Reader · Q&A",
            isOnline = isOnline,
            onOpenSettings = onOpenSettings,
            trailingAction = {
                IconButton(
                    onClick = {
                        viewModel.openTextReader(
                            title = "Live Text Reader",
                            text = selectedEntry?.outputText.orEmpty()
                        )
                    },
                    modifier = Modifier.testTag("insights_open_reader_button")
                ) {
                    Icon(
                        imageVector = Icons.Rounded.MenuBook,
                        contentDescription = "Open Live Text Reader",
                        tint = MaterialTheme.colorScheme.primary
                    )
                }
                if (questions.isNotEmpty() && !isGuest) {
                    IconButton(
                        onClick = {
                            ExportShareHelper.exportFile(
                                context,
                                "customer_questions",
                                ExportShareHelper.formatBundle(questions, ExportFormat.CSV),
                                ExportFormat.CSV
                            )
                        }
                    ) {
                        Icon(
                            imageVector = Icons.Rounded.Download,
                            contentDescription = "Export customer Q&A as CSV",
                            tint = MaterialTheme.colorScheme.onSurfaceVariant
                        )
                    }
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
            // Live KPI row
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(10.dp)
            ) {
                MetricTile("Total", entries.size.toString(), Modifier.weight(1f))
                MetricTile("Images", imageCount.toString(), Modifier.weight(1f))
                MetricTile("Questions", questions.size.toString(), Modifier.weight(1f))
                MetricTile("Latency", "${String.format("%.1f", avgLatencySec)}s", Modifier.weight(1f))
            }

            // Live Activity & Embedded Images Chart
            Surface(
                shape = RoundedCornerShape(20.dp),
                color = MaterialTheme.colorScheme.surfaceContainerLow,
                border = BorderStroke(1.dp, MaterialTheme.colorScheme.outlineVariant),
                modifier = Modifier.fillMaxWidth()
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
                        Row(
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(8.dp)
                        ) {
                            Icon(Icons.Rounded.BarChart, contentDescription = null, tint = MaterialTheme.colorScheme.primary)
                            Text("Live Chart & Visual Feed", style = MaterialTheme.typography.titleMedium)
                        }
                        Text(
                            if (chartPoints.isEmpty()) "READY" else "${chartPoints.size} RUNS",
                            style = MaterialTheme.typography.labelSmall,
                            color = MaterialTheme.colorScheme.primary
                        )
                    }

                    ImagePinnedLiveChart(
                        points = chartPoints,
                        selectedIndex = selectedPointIdx,
                        onSelectIndex = { selectedPointIdx = it }
                    )

                    // Embedded image & output spotlight inside the Live Chart card
                    if (selectedEntry != null) {
                        Surface(
                            shape = RoundedCornerShape(14.dp),
                            color = MaterialTheme.colorScheme.surfaceContainer,
                            border = BorderStroke(1.dp, MaterialTheme.colorScheme.primary.copy(alpha = 0.35f)),
                            modifier = Modifier.fillMaxWidth()
                        ) {
                            Row(
                                modifier = Modifier.padding(12.dp),
                                horizontalArrangement = Arrangement.spacedBy(12.dp),
                                verticalAlignment = Alignment.CenterVertically
                            ) {
                                if (selectedImageBmp != null) {
                                    Image(
                                        bitmap = selectedImageBmp.asImageBitmap(),
                                        contentDescription = selectedEntry.title,
                                        contentScale = ContentScale.Crop,
                                        modifier = Modifier
                                            .size(84.dp)
                                            .clip(RoundedCornerShape(12.dp))
                                    )
                                } else {
                                    Box(
                                        modifier = Modifier
                                            .size(64.dp)
                                            .clip(RoundedCornerShape(12.dp))
                                            .background(MaterialTheme.colorScheme.surfaceContainerHigh),
                                        contentAlignment = Alignment.Center
                                    ) {
                                        Icon(
                                            imageVector = if (selectedEntry.entryType == "IMAGE") Icons.Rounded.Image else Icons.Rounded.BarChart,
                                            contentDescription = null,
                                            tint = MaterialTheme.colorScheme.primary
                                        )
                                    }
                                }
                                Column(
                                    modifier = Modifier.weight(1f),
                                    verticalArrangement = Arrangement.spacedBy(4.dp)
                                ) {
                                    Text(
                                        text = selectedEntry.title,
                                        style = MaterialTheme.typography.titleSmall,
                                        maxLines = 1,
                                        overflow = TextOverflow.Ellipsis
                                    )
                                    Text(
                                        text = "${selectedEntry.entryType} · ${selectedEntry.modelUsed} · ${String.format("%.1f", selectedEntry.latencyMs / 1000f)}s",
                                        style = MaterialTheme.typography.labelSmall,
                                        color = MaterialTheme.colorScheme.primary
                                    )
                                    Text(
                                        text = selectedEntry.outputText,
                                        style = MaterialTheme.typography.bodySmall,
                                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                                        maxLines = 2,
                                        overflow = TextOverflow.Ellipsis
                                    )
                                }
                                IconButton(
                                    onClick = {
                                        viewModel.openTextReader(selectedEntry.title, selectedEntry.outputText)
                                    }
                                ) {
                                    Icon(
                                        imageVector = Icons.Rounded.VolumeUp,
                                        contentDescription = "Read output aloud",
                                        tint = MaterialTheme.colorScheme.primary
                                    )
                                }
                            }
                        }
                    }

                    // Horizontal live timeline thumbnails (shows ALL generated images directly inside chart card)
                    if (chartPoints.isNotEmpty()) {
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .horizontalScroll(rememberScrollState()),
                            horizontalArrangement = Arrangement.spacedBy(8.dp)
                        ) {
                            chartPoints.forEachIndexed { idx, pt ->
                                val thumbBmp = remember(pt.imagePath) {
                                    pt.imagePath?.let { BitmapFactory.decodeFile(it) }
                                }
                                val isSel = idx == selectedPointIdx
                                Surface(
                                    shape = RoundedCornerShape(12.dp),
                                    color = if (isSel) MaterialTheme.colorScheme.primaryContainer else MaterialTheme.colorScheme.surfaceContainer,
                                    border = BorderStroke(
                                        if (isSel) 1.5.dp else 1.dp,
                                        if (isSel) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.outlineVariant
                                    ),
                                    modifier = Modifier
                                        .width(96.dp)
                                        .clickable { selectedPointIdx = idx }
                                ) {
                                    Column(modifier = Modifier.padding(6.dp)) {
                                        if (thumbBmp != null) {
                                            Image(
                                                bitmap = thumbBmp.asImageBitmap(),
                                                contentDescription = pt.label,
                                                contentScale = ContentScale.Crop,
                                                modifier = Modifier
                                                    .fillMaxWidth()
                                                    .height(54.dp)
                                                    .clip(RoundedCornerShape(8.dp))
                                            )
                                        } else {
                                            Box(
                                                modifier = Modifier
                                                    .fillMaxWidth()
                                                    .height(34.dp)
                                                    .clip(RoundedCornerShape(8.dp))
                                                    .background(MaterialTheme.colorScheme.background),
                                                contentAlignment = Alignment.Center
                                            ) {
                                                Text(
                                                    "${String.format("%.1f", pt.value)}s",
                                                    style = MaterialTheme.typography.labelSmall,
                                                    color = MaterialTheme.colorScheme.primary
                                                )
                                            }
                                        }
                                        Spacer(Modifier.height(4.dp))
                                        Text(
                                            text = pt.label,
                                            style = MaterialTheme.typography.labelSmall,
                                            maxLines = 1,
                                            overflow = TextOverflow.Ellipsis
                                        )
                                    }
                                }
                            }
                        }
                    }
                }
            }

            // Modality breakdown donut
            Surface(
                shape = RoundedCornerShape(20.dp),
                color = MaterialTheme.colorScheme.surfaceContainerLow,
                border = BorderStroke(1.dp, MaterialTheme.colorScheme.outlineVariant),
                modifier = Modifier.fillMaxWidth()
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
                        Text("Modality Mix", style = MaterialTheme.typography.titleMedium)
                        OutlinedButton(
                            onClick = { viewModel.openTextReader("Live Text Reader", "") }
                        ) {
                            Icon(Icons.Rounded.MenuBook, contentDescription = null, modifier = Modifier.size(16.dp))
                            Spacer(Modifier.width(6.dp))
                            Text("Open Reader")
                        }
                    }
                    ModalityBreakdownChart(
                        slices = listOf(
                            ChartSlice("Text Chat", textCount, MaterialTheme.colorScheme.primary),
                            ChartSlice("Images", imageCount, MaterialTheme.colorScheme.secondary),
                            ChartSlice("Voice", voiceCount, MaterialTheme.colorScheme.tertiary),
                            ChartSlice("Customer Q&A", questions.size, MaterialTheme.colorScheme.primary.copy(alpha = 0.5f))
                        )
                    )
                }
            }

            if (categoryCounts.isNotEmpty()) {
                Surface(
                    shape = RoundedCornerShape(20.dp),
                    color = MaterialTheme.colorScheme.surfaceContainerLow,
                    border = BorderStroke(1.dp, MaterialTheme.colorScheme.outlineVariant),
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Column(
                        modifier = Modifier.padding(16.dp),
                        verticalArrangement = Arrangement.spacedBy(10.dp)
                    ) {
                        Text("Topic Distribution", style = MaterialTheme.typography.titleMedium)
                        CategoryBarChart(items = categoryCounts)
                    }
                }
            }

            // Customer Questions Live Composer
            Surface(
                shape = RoundedCornerShape(20.dp),
                color = MaterialTheme.colorScheme.surfaceContainer,
                border = BorderStroke(1.dp, MaterialTheme.colorScheme.primary.copy(alpha = 0.35f)),
                modifier = Modifier.fillMaxWidth()
            ) {
                Column(
                    modifier = Modifier.padding(16.dp),
                    verticalArrangement = Arrangement.spacedBy(10.dp)
                ) {
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(8.dp)
                    ) {
                        Icon(Icons.Rounded.QuestionAnswer, contentDescription = null, tint = MaterialTheme.colorScheme.primary)
                        Text("Customer Questions Desk", style = MaterialTheme.typography.titleMedium)
                    }
                    Text(
                        if (isGuest) {
                            "Ask customer questions during this session — Gemini answers live in memory without saving data."
                        } else {
                            "Ask unlimited customer questions — Gemini answers, classifies, tags, and updates the live chart immediately."
                        },
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant
                    )
                    OutlinedTextField(
                        value = questionInput,
                        onValueChange = { questionInput = it },
                        placeholder = { Text("e.g. How do I export my voice clips and share them offline?") },
                        minLines = 2,
                        maxLines = 4,
                        shape = RoundedCornerShape(14.dp),
                        modifier = Modifier
                            .fillMaxWidth()
                            .testTag("customer_question_input")
                    )
                    Button(
                        onClick = {
                            viewModel.askCustomerQuestion(questionInput)
                            questionInput = ""
                        },
                        enabled = questionInput.isNotBlank() && !qaLoading,
                        modifier = Modifier
                            .fillMaxWidth()
                            .height(48.dp)
                            .testTag("submit_customer_question_button")
                    ) {
                        if (qaLoading) {
                            CircularProgressIndicator(
                                modifier = Modifier.size(18.dp),
                                color = MaterialTheme.colorScheme.onPrimary,
                                strokeWidth = 2.dp
                            )
                            Spacer(Modifier.width(8.dp))
                            Text("Analyzing & answering…")
                        } else {
                            Icon(Icons.AutoMirrored.Rounded.Send, contentDescription = null, modifier = Modifier.size(18.dp))
                            Spacer(Modifier.width(8.dp))
                            Text(if (isGuest) "Ask Question (Session Only)" else "Answer & Log Question")
                        }
                    }
                }
            }

            // Full Customer Questions feed (no item cap)
            if (questions.isNotEmpty()) {
                Text(
                    "ALL CUSTOMER Q&A (${questions.size})",
                    style = MaterialTheme.typography.labelMedium,
                    color = MaterialTheme.colorScheme.onSurfaceVariant
                )
                questions.forEach { q ->
                    Surface(
                        shape = RoundedCornerShape(16.dp),
                        color = MaterialTheme.colorScheme.surfaceContainerLow,
                        border = BorderStroke(1.dp, MaterialTheme.colorScheme.outlineVariant),
                        modifier = Modifier.fillMaxWidth()
                    ) {
                        Column(
                            modifier = Modifier.padding(14.dp),
                            verticalArrangement = Arrangement.spacedBy(8.dp)
                        ) {
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.SpaceBetween,
                                verticalAlignment = Alignment.CenterVertically
                            ) {
                                Text(
                                    q.category.uppercase(),
                                    style = MaterialTheme.typography.labelSmall,
                                    color = MaterialTheme.colorScheme.primary
                                )
                                FilterChip(
                                    selected = q.statusEnum() == EntryStatus.ANSWERED,
                                    onClick = {
                                        val next = if (q.statusEnum() == EntryStatus.ANSWERED) EntryStatus.ARCHIVED else EntryStatus.ANSWERED
                                        viewModel.updateQuestionStatus(q, next)
                                    },
                                    label = { Text(q.status) },
                                    leadingIcon = {
                                        Icon(Icons.Rounded.CheckCircle, contentDescription = null, modifier = Modifier.size(14.dp))
                                    }
                                )
                            }
                            Text(q.prompt, style = MaterialTheme.typography.titleSmall)
                            Text(
                                q.outputText,
                                style = MaterialTheme.typography.bodySmall,
                                color = MaterialTheme.colorScheme.onSurfaceVariant
                            )
                            Row(horizontalArrangement = Arrangement.End, modifier = Modifier.fillMaxWidth()) {
                                IconButton(onClick = { viewModel.openTextReader(q.title, q.outputText) }) {
                                    Icon(Icons.Rounded.VolumeUp, contentDescription = "Read answer aloud", tint = MaterialTheme.colorScheme.primary, modifier = Modifier.size(18.dp))
                                }
                                IconButton(onClick = { viewModel.generateSecureShareLink(q) }) {
                                    Icon(Icons.Rounded.Share, contentDescription = "Share Q&A link", tint = MaterialTheme.colorScheme.primary, modifier = Modifier.size(18.dp))
                                }
                                IconButton(onClick = {
                                    if (isGuest) {
                                        viewModel.requireSignInForSaving("export Q&A")
                                    } else {
                                        ExportShareHelper.exportFile(
                                            context,
                                            q.title,
                                            ExportShareHelper.formatEntry(q, ExportFormat.MARKDOWN),
                                            ExportFormat.MARKDOWN
                                        )
                                    }
                                }) {
                                    Icon(Icons.Rounded.Download, contentDescription = "Export Q&A", tint = MaterialTheme.colorScheme.onSurfaceVariant, modifier = Modifier.size(18.dp))
                                }
                            }
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun MetricTile(label: String, value: String, modifier: Modifier = Modifier) {
    Surface(
        shape = RoundedCornerShape(16.dp),
        color = MaterialTheme.colorScheme.surfaceContainerLow,
        border = BorderStroke(1.dp, MaterialTheme.colorScheme.outlineVariant),
        modifier = modifier
    ) {
        Column(
            modifier = Modifier.padding(12.dp),
            verticalArrangement = Arrangement.spacedBy(2.dp)
        ) {
            Text(
                text = value,
                style = MaterialTheme.typography.titleLarge,
                fontWeight = FontWeight.Bold,
                color = MaterialTheme.colorScheme.primary
            )
            Text(
                text = label,
                style = MaterialTheme.typography.labelSmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
                maxLines = 1
            )
        }
    }
}
