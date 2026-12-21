package com.example.ui.screens

import android.graphics.BitmapFactory
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Add
import androidx.compose.material.icons.rounded.CloudDone
import androidx.compose.material.icons.rounded.CloudQueue
import androidx.compose.material.icons.rounded.CreateNewFolder
import androidx.compose.material.icons.rounded.Delete
import androidx.compose.material.icons.rounded.Download
import androidx.compose.material.icons.rounded.Folder
import androidx.compose.material.icons.rounded.GraphicEq
import androidx.compose.material.icons.rounded.Image
import androidx.compose.material.icons.rounded.Lock
import androidx.compose.material.icons.rounded.QuestionAnswer
import androidx.compose.material.icons.rounded.Search
import androidx.compose.material.icons.rounded.Share
import androidx.compose.material.icons.rounded.Star
import androidx.compose.material.icons.rounded.StarBorder
import androidx.compose.material.icons.rounded.Tag
import androidx.compose.material.icons.rounded.TextSnippet
import androidx.compose.material.icons.rounded.VolumeUp
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.FilterChip
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.minimumInteractiveComponentSize
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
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
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.example.R
import com.example.core.ExportShareHelper
import com.example.data.local.EntryEntity
import com.example.data.local.FolderEntity
import com.example.ui.components.ExportFormatSheet
import com.example.ui.components.StudioTopHeader
import com.example.ui.theme.FolderPaletteHexes
import com.example.ui.theme.parseHexColor
import com.example.viewmodel.WorkspaceViewModel
import java.io.File
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

@Composable
fun VaultScreen(
    viewModel: WorkspaceViewModel,
    onOpenSettings: () -> Unit,
    onRequestSignIn: () -> Unit = {},
    modifier: Modifier = Modifier
) {
    val context = LocalContext.current
    val entries by viewModel.entries.collectAsStateWithLifecycle()
    val folders by viewModel.folders.collectAsStateWithLifecycle()
    val isOnline by viewModel.isOnline.collectAsStateWithLifecycle()
    val isGuest = viewModel.isGuest

    var searchQuery by remember { mutableStateOf("") }
    var selectedFolderId by remember { mutableStateOf<String?>(null) } // null = All
    var selectedType by remember { mutableStateOf("ALL") }
    var selectedTag by remember { mutableStateOf<String?>(null) }

    var showNewFolderDialog by remember { mutableStateOf(false) }
    var showBulkExportSheet by remember { mutableStateOf(false) }
    var detailEntry by remember { mutableStateOf<EntryEntity?>(null) }
    var exportSingleEntry by remember { mutableStateOf<EntryEntity?>(null) }

    val allTags = remember(entries) {
        entries.flatMap { it.tagsList() }.distinct().sorted()
    }

    val filtered = remember(entries, searchQuery, selectedFolderId, selectedType, selectedTag) {
        entries.filter { entry ->
            val matchFolder = selectedFolderId == null || entry.folderId == selectedFolderId
            val matchType = selectedType == "ALL" || entry.entryType == selectedType
            val matchTag = selectedTag == null || entry.tagsList().contains(selectedTag)
            val q = searchQuery.trim().lowercase()
            val matchQuery = q.isEmpty() ||
                entry.title.lowercase().contains(q) ||
                entry.prompt.lowercase().contains(q) ||
                entry.outputText.lowercase().contains(q) ||
                entry.tagsCsv.lowercase().contains(q)
            matchFolder && matchType && matchTag && matchQuery
        }
    }

    Column(modifier = modifier.fillMaxSize()) {
        StudioTopHeader(
            title = "Local Vault",
            subtitle = if (isGuest) {
                "Saving disabled in Guest Mode"
            } else {
                "${entries.size} saved · ${folders.size} folder(s) · Offline-ready"
            },
            isOnline = isOnline,
            onOpenSettings = onOpenSettings,
            trailingAction = {
                if (!isGuest) {
                    IconButton(
                        onClick = { showNewFolderDialog = true },
                        modifier = Modifier.testTag("create_folder_button")
                    ) {
                        Icon(
                            imageVector = Icons.Rounded.CreateNewFolder,
                            contentDescription = "Create folder",
                            tint = MaterialTheme.colorScheme.onSurfaceVariant
                        )
                    }
                    if (filtered.isNotEmpty()) {
                        IconButton(
                            onClick = { showBulkExportSheet = true },
                            modifier = Modifier.testTag("bulk_export_button")
                        ) {
                            Icon(
                                imageVector = Icons.Rounded.Download,
                                contentDescription = "Export filtered history",
                                tint = MaterialTheme.colorScheme.primary
                            )
                        }
                    }
                }
            }
        )

        if (isGuest) {
            Box(
                modifier = Modifier
                    .fillMaxSize()
                    .padding(20.dp),
                contentAlignment = Alignment.Center
            ) {
                Surface(
                    shape = RoundedCornerShape(24.dp),
                    color = MaterialTheme.colorScheme.surfaceContainerLow,
                    border = BorderStroke(1.dp, MaterialTheme.colorScheme.outlineVariant),
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Column(
                        modifier = Modifier.padding(24.dp),
                        horizontalAlignment = Alignment.CenterHorizontally,
                        verticalArrangement = Arrangement.spacedBy(14.dp)
                    ) {
                        Box(
                            modifier = Modifier
                                .size(56.dp)
                                .clip(RoundedCornerShape(16.dp))
                                .background(MaterialTheme.colorScheme.primaryContainer),
                            contentAlignment = Alignment.Center
                        ) {
                            Icon(
                                imageVector = Icons.Rounded.Lock,
                                contentDescription = "Saving locked",
                                tint = MaterialTheme.colorScheme.primary,
                                modifier = Modifier.size(28.dp)
                            )
                        }
                        Text(
                            text = "Sign in to save your history",
                            style = MaterialTheme.typography.titleLarge,
                            fontWeight = FontWeight.SemiBold
                        )
                        Text(
                            text = "In Guest mode, chats and Q&A stay strictly in memory for this session and are never saved. Sign in with Google to save items, organize folders & tags, export files, and create share links.",
                            style = MaterialTheme.typography.bodyMedium,
                            color = MaterialTheme.colorScheme.onSurfaceVariant
                        )
                        Button(
                            onClick = onRequestSignIn,
                            shape = RoundedCornerShape(14.dp),
                            modifier = Modifier
                                .fillMaxWidth()
                                .height(50.dp)
                                .testTag("vault_guest_signin_button")
                        ) {
                            Text("Sign in with Google", fontWeight = FontWeight.SemiBold)
                        }
                    }
                }
            }
            return@Column
        }

        // Search input
        OutlinedTextField(
            value = searchQuery,
            onValueChange = { searchQuery = it },
            placeholder = { Text("Search chats, images, tags…") },
            leadingIcon = { Icon(Icons.Rounded.Search, contentDescription = null) },
            singleLine = true,
            shape = RoundedCornerShape(16.dp),
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 16.dp)
                .testTag("vault_search_input")
        )

        Spacer(Modifier.height(10.dp))

        // Folders row
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .horizontalScroll(rememberScrollState())
                .padding(horizontal = 16.dp),
            horizontalArrangement = Arrangement.spacedBy(8.dp)
        ) {
            FilterChip(
                selected = selectedFolderId == null,
                onClick = { selectedFolderId = null },
                label = { Text("All Folders") }
            )
            folders.forEach { folder ->
                val color = parseHexColor(folder.colorHex)
                FilterChip(
                    selected = selectedFolderId == folder.id,
                    onClick = {
                        selectedFolderId = if (selectedFolderId == folder.id) null else folder.id
                    },
                    label = { Text(folder.name) },
                    leadingIcon = {
                        Icon(
                            Icons.Rounded.Folder,
                            contentDescription = null,
                            tint = color,
                            modifier = Modifier.size(16.dp)
                        )
                    },
                    trailingIcon = if (selectedFolderId == folder.id) {
                        {
                            IconButton(
                                onClick = {
                                    viewModel.deleteFolder(folder.id)
                                    selectedFolderId = null
                                }
                            ) {
                                Icon(
                                    Icons.Rounded.Delete,
                                    contentDescription = "Delete ${folder.name} folder",
                                    modifier = Modifier.size(15.dp)
                                )
                            }
                        }
                    } else null
                )
            }
        }

        // Type & tag filter strip
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .horizontalScroll(rememberScrollState())
                .padding(horizontal = 16.dp),
            horizontalArrangement = Arrangement.spacedBy(6.dp)
        ) {
            listOf("ALL" to "All", "TEXT" to "Text", "IMAGE" to "Images", "VOICE" to "Voice", "QUESTION" to "Q&A").forEach { (key, label) ->
                FilterChip(
                    selected = selectedType == key,
                    onClick = { selectedType = key },
                    label = { Text(label) }
                )
            }
        }

        if (allTags.isNotEmpty()) {
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .horizontalScroll(rememberScrollState())
                    .padding(horizontal = 16.dp, vertical = 2.dp),
                horizontalArrangement = Arrangement.spacedBy(6.dp)
            ) {
                allTags.forEach { tag ->
                    val active = selectedTag == tag
                    Surface(
                        shape = RoundedCornerShape(999.dp),
                        color = if (active) MaterialTheme.colorScheme.primaryContainer else MaterialTheme.colorScheme.surfaceContainerLow,
                        border = BorderStroke(
                            1.dp,
                            if (active) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.outlineVariant
                        ),
                        modifier = Modifier
                            .minimumInteractiveComponentSize()
                            .clickable {
                                selectedTag = if (active) null else tag
                            }
                    ) {
                        Text(
                            text = "#$tag",
                            style = MaterialTheme.typography.labelSmall,
                            color = if (active) MaterialTheme.colorScheme.onPrimaryContainer else MaterialTheme.colorScheme.onSurfaceVariant,
                            modifier = Modifier.padding(horizontal = 10.dp, vertical = 6.dp)
                        )
                    }
                }
            }
        }

        LazyColumn(
            modifier = Modifier
                .weight(1f)
                .fillMaxWidth(),
            contentPadding = PaddingValues(16.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp)
        ) {
            if (filtered.isEmpty()) {
                item {
                    Column(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(vertical = 28.dp),
                        horizontalAlignment = Alignment.CenterHorizontally,
                        verticalArrangement = Arrangement.spacedBy(12.dp)
                    ) {
                        Image(
                            painter = painterResource(id = R.drawable.img_empty_vault),
                            contentDescription = "Empty vault illustration",
                            contentScale = ContentScale.Fit,
                            modifier = Modifier
                                .fillMaxWidth(0.75f)
                                .height(160.dp)
                                .clip(RoundedCornerShape(18.dp))
                        )
                        Text(
                            "No saved items match yet",
                            style = MaterialTheme.typography.titleMedium
                        )
                        Text(
                            "Generate chats, images, voice clips, or customer Q&A — everything stores locally and organizes into folders with tags.",
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant
                        )
                    }
                }
            } else {
                items(filtered, key = { it.id }) { entry ->
                    VaultEntryCard(
                        entry = entry,
                        folder = folders.firstOrNull { it.id == entry.folderId },
                        onClick = { detailEntry = entry },
                        onToggleStar = { viewModel.toggleStar(entry) },
                        onShareLink = { viewModel.generateSecureShareLink(entry) },
                        onExport = { exportSingleEntry = entry }
                    )
                }
            }
        }
    }

    if (showNewFolderDialog) {
        CreateFolderDialog(
            onCreate = { name, hex ->
                viewModel.createFolder(name, hex)
                showNewFolderDialog = false
            },
            onDismiss = { showNewFolderDialog = false }
        )
    }

    if (showBulkExportSheet) {
        ExportFormatSheet(
            title = "${filtered.size} Vault Items",
            onSelectFormat = { fmt ->
                ExportShareHelper.exportFile(
                    context,
                    "aether_vault_bundle",
                    ExportShareHelper.formatBundle(filtered, fmt),
                    fmt
                )
            },
            onDismiss = { showBulkExportSheet = false }
        )
    }

    exportSingleEntry?.let { entry ->
        ExportFormatSheet(
            title = entry.title.take(28),
            onSelectFormat = { fmt ->
                ExportShareHelper.exportFile(
                    context,
                    entry.title,
                    ExportShareHelper.formatEntry(entry, fmt),
                    fmt
                )
            },
            onDismiss = { exportSingleEntry = null }
        )
    }

    detailEntry?.let { selected ->
        val fresh = entries.firstOrNull { it.id == selected.id } ?: selected
        EntryDetailSheet(
            entry = fresh,
            folders = folders,
            onMoveFolder = { fid -> viewModel.moveEntryToFolder(fresh, fid) },
            onUpdateTags = { tags -> viewModel.updateEntryTags(fresh, tags) },
            onCreateShareLink = { viewModel.generateSecureShareLink(fresh) },
            onReadAloud = { viewModel.openTextReader(fresh.title, fresh.outputText) },
            onExport = { exportSingleEntry = fresh },
            onDelete = {
                viewModel.deleteEntry(fresh)
                detailEntry = null
            },
            onDismiss = { detailEntry = null }
        )
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun VaultEntryCard(
    entry: EntryEntity,
    folder: FolderEntity?,
    onClick: () -> Unit,
    onToggleStar: () -> Unit,
    onShareLink: () -> Unit,
    onExport: () -> Unit
) {
    val icon = when (entry.entryType) {
        "IMAGE" -> Icons.Rounded.Image
        "VOICE" -> Icons.Rounded.GraphicEq
        "QUESTION" -> Icons.Rounded.QuestionAnswer
        else -> Icons.Rounded.TextSnippet
    }
    val dateStr = remember(entry.createdAtMillis) {
        SimpleDateFormat("MMM d · HH:mm", Locale.US).format(Date(entry.createdAtMillis))
    }

    Surface(
        shape = RoundedCornerShape(18.dp),
        color = MaterialTheme.colorScheme.surfaceContainerLow,
        border = BorderStroke(1.dp, MaterialTheme.colorScheme.outlineVariant),
        modifier = Modifier
            .fillMaxWidth()
            .clickable(onClick = onClick)
    ) {
        Column(
            modifier = Modifier.padding(14.dp),
            verticalArrangement = Arrangement.spacedBy(8.dp)
        ) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.SpaceBetween
            ) {
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                    modifier = Modifier.weight(1f)
                ) {
                    Icon(
                        imageVector = icon,
                        contentDescription = entry.entryType,
                        tint = MaterialTheme.colorScheme.primary,
                        modifier = Modifier.size(18.dp)
                    )
                    Text(
                        text = entry.title,
                        style = MaterialTheme.typography.titleSmall,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis
                    )
                }
                Icon(
                    imageVector = if (entry.syncedToCloud) Icons.Rounded.CloudDone else Icons.Rounded.CloudQueue,
                    contentDescription = if (entry.syncedToCloud) "Synced" else "Local only",
                    tint = if (entry.syncedToCloud) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.onSurfaceVariant,
                    modifier = Modifier.size(16.dp)
                )
            }

            Text(
                text = entry.outputText,
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
                maxLines = 2,
                overflow = TextOverflow.Ellipsis
            )

            FlowRow(
                horizontalArrangement = Arrangement.spacedBy(6.dp),
                verticalArrangement = Arrangement.spacedBy(4.dp)
            ) {
                if (folder != null) {
                    val col = parseHexColor(folder.colorHex)
                    Surface(
                        shape = RoundedCornerShape(6.dp),
                        color = col.copy(alpha = 0.16f)
                    ) {
                        Text(
                            folder.name,
                            style = MaterialTheme.typography.labelSmall,
                            color = col,
                            modifier = Modifier.padding(horizontal = 7.dp, vertical = 2.dp)
                        )
                    }
                }
                entry.tagsList().forEach { tag ->
                    Surface(
                        shape = RoundedCornerShape(6.dp),
                        color = MaterialTheme.colorScheme.surfaceContainerHigh
                    ) {
                        Text(
                            "#$tag",
                            style = MaterialTheme.typography.labelSmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                            modifier = Modifier.padding(horizontal = 7.dp, vertical = 2.dp)
                        )
                    }
                }
            }

            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically
            ) {
                Text(
                    "$dateStr · ${entry.modelUsed}",
                    style = MaterialTheme.typography.labelSmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                    modifier = Modifier.weight(1f)
                )
                Row {
                    IconButton(onClick = onToggleStar) {
                        Icon(
                            imageVector = if (entry.starred) Icons.Rounded.Star else Icons.Rounded.StarBorder,
                            contentDescription = "Star item",
                            tint = if (entry.starred) MaterialTheme.colorScheme.tertiary else MaterialTheme.colorScheme.onSurfaceVariant,
                            modifier = Modifier.size(18.dp)
                        )
                    }
                    IconButton(onClick = onShareLink) {
                        Icon(
                            imageVector = Icons.Rounded.Share,
                            contentDescription = "Create secure share link",
                            tint = MaterialTheme.colorScheme.primary,
                            modifier = Modifier.size(18.dp)
                        )
                    }
                    IconButton(onClick = onExport) {
                        Icon(
                            imageVector = Icons.Rounded.Download,
                            contentDescription = "Export item",
                            tint = MaterialTheme.colorScheme.onSurfaceVariant,
                            modifier = Modifier.size(18.dp)
                        )
                    }
                }
            }
        }
    }
}

@Composable
private fun CreateFolderDialog(
    onCreate: (String, String) -> Unit,
    onDismiss: () -> Unit
) {
    var name by remember { mutableStateOf("") }
    var colorHex by remember { mutableStateOf(FolderPaletteHexes.first()) }
    AlertDialog(
        onDismissRequest = onDismiss,
        containerColor = MaterialTheme.colorScheme.surfaceContainer,
        title = { Text("New Folder") },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
                OutlinedTextField(
                    value = name,
                    onValueChange = { name = it },
                    label = { Text("Folder name") },
                    singleLine = true,
                    modifier = Modifier.fillMaxWidth()
                )
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(8.dp)
                ) {
                    FolderPaletteHexes.take(6).forEach { hex ->
                        val c = parseHexColor(hex)
                        val sel = hex == colorHex
                        Box(
                            modifier = Modifier
                                .minimumInteractiveComponentSize()
                                .size(30.dp)
                                .clip(CircleShape)
                                .background(c)
                                .border(
                                    width = if (sel) 2.5.dp else 0.dp,
                                    color = MaterialTheme.colorScheme.onSurface,
                                    shape = CircleShape
                                )
                                .clickable { colorHex = hex }
                        )
                    }
                }
            }
        },
        confirmButton = {
            Button(
                onClick = { onCreate(name, colorHex) },
                enabled = name.isNotBlank()
            ) { Text("Create") }
        },
        dismissButton = {
            TextButton(onClick = onDismiss) { Text("Cancel") }
        }
    )
}

@OptIn(ExperimentalMaterial3Api::class, ExperimentalLayoutApi::class)
@Composable
private fun EntryDetailSheet(
    entry: EntryEntity,
    folders: List<FolderEntity>,
    onMoveFolder: (String?) -> Unit,
    onUpdateTags: (List<String>) -> Unit,
    onCreateShareLink: () -> Unit,
    onReadAloud: () -> Unit,
    onExport: () -> Unit,
    onDelete: () -> Unit,
    onDismiss: () -> Unit
) {
    val sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true)
    var newTag by remember { mutableStateOf("") }
    val tags = entry.tagsList()
    val localBmp = remember(entry.localMediaPath) {
        entry.localMediaPath?.takeIf { it.endsWith(".png") || it.endsWith(".jpg") }?.let {
            if (File(it).exists()) BitmapFactory.decodeFile(it) else null
        }
    }

    ModalBottomSheet(
        onDismissRequest = onDismiss,
        sheetState = sheetState,
        containerColor = MaterialTheme.colorScheme.surfaceContainerLow
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .verticalScroll(rememberScrollState())
                .padding(horizontal = 20.dp)
                .padding(bottom = 28.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp)
        ) {
            Text(entry.title, style = MaterialTheme.typography.titleLarge)

            if (localBmp != null) {
                Image(
                    bitmap = localBmp.asImageBitmap(),
                    contentDescription = entry.title,
                    contentScale = ContentScale.Fit,
                    modifier = Modifier
                        .fillMaxWidth()
                        .height(220.dp)
                        .clip(RoundedCornerShape(14.dp))
                )
            }

            Text("PROMPT", style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.primary)
            Text(entry.prompt, style = MaterialTheme.typography.bodyMedium)

            Text("OUTPUT", style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.primary)
            Surface(
                shape = RoundedCornerShape(12.dp),
                color = MaterialTheme.colorScheme.surfaceContainer,
                modifier = Modifier.fillMaxWidth()
            ) {
                Text(
                    entry.outputText,
                    style = MaterialTheme.typography.bodyMedium,
                    modifier = Modifier.padding(12.dp)
                )
            }

            Text("FOLDER", style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.primary)
            Row(
                modifier = Modifier.horizontalScroll(rememberScrollState()),
                horizontalArrangement = Arrangement.spacedBy(6.dp)
            ) {
                FilterChip(
                    selected = entry.folderId == null,
                    onClick = { onMoveFolder(null) },
                    label = { Text("Unfiled") }
                )
                folders.forEach { f ->
                    FilterChip(
                        selected = entry.folderId == f.id,
                        onClick = { onMoveFolder(f.id) },
                        label = { Text(f.name) }
                    )
                }
            }

            Text("TAGS", style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.primary)
            FlowRow(
                horizontalArrangement = Arrangement.spacedBy(6.dp),
                verticalArrangement = Arrangement.spacedBy(6.dp)
            ) {
                tags.forEach { t ->
                    FilterChip(
                        selected = true,
                        onClick = { onUpdateTags(tags - t) },
                        label = { Text("#$t ×") }
                    )
                }
            }
            Row(
                horizontalArrangement = Arrangement.spacedBy(8.dp),
                verticalAlignment = Alignment.CenterVertically
            ) {
                OutlinedTextField(
                    value = newTag,
                    onValueChange = { newTag = it },
                    placeholder = { Text("Add tag") },
                    singleLine = true,
                    leadingIcon = { Icon(Icons.Rounded.Tag, contentDescription = null, modifier = Modifier.size(16.dp)) },
                    modifier = Modifier.weight(1f)
                )
                Button(
                    onClick = {
                        if (newTag.isNotBlank()) {
                            onUpdateTags(tags + newTag.trim())
                            newTag = ""
                        }
                    }
                ) {
                    Icon(Icons.Rounded.Add, contentDescription = "Add tag")
                }
            }

            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(8.dp)
            ) {
                OutlinedButton(onClick = onReadAloud, modifier = Modifier.weight(1f)) {
                    Icon(Icons.Rounded.VolumeUp, contentDescription = null, modifier = Modifier.size(16.dp))
                    Spacer(Modifier.width(6.dp))
                    Text("Read")
                }
                OutlinedButton(onClick = onExport, modifier = Modifier.weight(1f)) {
                    Icon(Icons.Rounded.Download, contentDescription = null, modifier = Modifier.size(16.dp))
                    Spacer(Modifier.width(6.dp))
                    Text("Export")
                }
                Button(onClick = onCreateShareLink, modifier = Modifier.weight(1f)) {
                    Icon(Icons.Rounded.Share, contentDescription = null, modifier = Modifier.size(16.dp))
                    Spacer(Modifier.width(6.dp))
                    Text("Share")
                }
            }

            TextButton(
                onClick = onDelete,
                colors = ButtonDefaults.textButtonColors(contentColor = MaterialTheme.colorScheme.error),
                modifier = Modifier.align(Alignment.End)
            ) {
                Icon(Icons.Rounded.Delete, contentDescription = null, modifier = Modifier.size(18.dp))
                Spacer(Modifier.width(4.dp))
                Text("Delete Entry")
            }
        }
    }
}
