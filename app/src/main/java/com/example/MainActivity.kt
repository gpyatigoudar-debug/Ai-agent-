package com.example

import android.graphics.BitmapFactory
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.navigationBars
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawing
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.AutoAwesome
import androidx.compose.material.icons.outlined.BarChart
import androidx.compose.material.icons.outlined.Folder
import androidx.compose.material.icons.outlined.GraphicEq
import androidx.compose.material.icons.outlined.Image
import androidx.compose.material.icons.rounded.AutoAwesome
import androidx.compose.material.icons.rounded.BarChart
import androidx.compose.material.icons.rounded.Download
import androidx.compose.material.icons.rounded.Folder
import androidx.compose.material.icons.rounded.Fullscreen
import androidx.compose.material.icons.rounded.FullscreenExit
import androidx.compose.material.icons.rounded.GraphicEq
import androidx.compose.material.icons.rounded.Image
import androidx.compose.material.icons.rounded.MenuBook
import androidx.compose.material3.Button
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Scaffold
import androidx.compose.material3.SnackbarHost
import androidx.compose.material3.SnackbarHostState
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.VerticalDivider
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalView
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.WindowInsetsControllerCompat
import androidx.credentials.CredentialManager
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewmodel.compose.viewModel
import com.example.core.ExportShareHelper
import com.example.core.attemptAutoSignIn
import com.example.core.configureAppCheck
import com.example.core.findActivity
import com.example.core.onGoogleSignInClicked
import com.example.core.signOut
import com.example.data.ThemePreferences
import com.example.ui.components.ActivitySparkChart
import com.example.ui.components.Ai3DAvatar
import com.example.ui.components.DownloadExportSheet
import com.example.ui.components.LocalOpenDownload
import com.example.ui.components.SettingsThemeSheet
import com.example.ui.components.ShareLinkDialog
import com.example.ui.components.TextReaderSheet
import com.example.ui.screens.AuthScreen
import com.example.ui.screens.ChatScreen
import com.example.ui.screens.ImagineScreen
import com.example.ui.screens.InsightsScreen
import com.example.ui.screens.VaultScreen
import com.example.ui.screens.VoiceScreen
import com.example.ui.theme.AetherStudioTheme
import com.example.ui.theme.StudioThemeId
import com.example.viewmodel.TextGenState
import com.example.viewmodel.VoiceChatState
import com.example.viewmodel.WorkspaceViewModel
import com.google.firebase.Firebase
import com.google.firebase.auth.FirebaseAuth
import com.google.firebase.auth.auth
import java.io.File

enum class StudioTab(
    val label: String,
    val selectedIcon: ImageVector,
    val unselectedIcon: ImageVector
) {
    CHAT("Chat", Icons.Rounded.AutoAwesome, Icons.Outlined.AutoAwesome),
    IMAGINE("Imagine", Icons.Rounded.Image, Icons.Outlined.Image),
    VOICE("Voice", Icons.Rounded.GraphicEq, Icons.Outlined.GraphicEq),
    VAULT("Vault", Icons.Rounded.Folder, Icons.Outlined.Folder),
    INSIGHTS("Insights", Icons.Rounded.BarChart, Icons.Outlined.BarChart),
}

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        // Configure Firebase App Check with launch intent BEFORE setContent or ViewModels
        configureAppCheck(this, intent)
        enableEdgeToEdge()

        setContent {
            val context = LocalContext.current
            val themePrefs = remember(context) { ThemePreferences(context.applicationContext) }
            val appSettings by themePrefs.settingsFlow.collectAsStateWithLifecycle(
                initialValue = com.example.data.StudioSettings()
            )

            AetherStudioTheme(themeId = appSettings.themeId) {
                AetherAppRoot()
            }
        }
    }
}

@Composable
private fun AetherAppRoot() {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val credentialManager = remember(context) { CredentialManager.create(context) }

    var currentUser by remember { mutableStateOf(Firebase.auth.currentUser) }
    var guestMode by rememberSaveable { mutableStateOf(false) }

    DisposableEffect(Unit) {
        val listener = FirebaseAuth.AuthStateListener { auth ->
            currentUser = auth.currentUser
            if (auth.currentUser != null) guestMode = false
        }
        Firebase.auth.addAuthStateListener(listener)
        onDispose { Firebase.auth.removeAuthStateListener(listener) }
    }

    LaunchedEffect(Unit) {
        if (currentUser == null) {
            attemptAutoSignIn(
                context = context,
                credentialManager = credentialManager,
                onAuthSuccess = {
                    guestMode = false
                    currentUser = Firebase.auth.currentUser
                },
                onUnauthenticated = {},
                scope = scope
            )
        }
    }

    val user = currentUser
    if (user == null && !guestMode) {
        AuthScreen(
            onAuthSuccess = {
                guestMode = false
                currentUser = Firebase.auth.currentUser
            },
            onContinueAsGuest = { guestMode = true }
        )
    } else {
        val uid = user?.uid ?: ""
        val vmKey = if (uid.isBlank()) "guest_session" else uid
        key(vmKey) {
            val viewModel: WorkspaceViewModel = viewModel(
                key = vmKey,
                factory = WorkspaceViewModel.provideFactory(context, uid)
            )
            AuthenticatedWorkspace(
                viewModel = viewModel,
                userEmail = user?.email,
                isGuest = user == null,
                onRequestSignIn = {
                    onGoogleSignInClicked(
                        context = context,
                        credentialManager = credentialManager,
                        onAuthSuccess = {
                            guestMode = false
                            currentUser = Firebase.auth.currentUser
                        },
                        onAuthError = { msg ->
                            viewModel.showStatusMessage(msg)
                        },
                        scope = scope
                    )
                },
                onSignOut = {
                    signOut(
                        credentialManager = credentialManager,
                        scope = scope,
                        onBeforeSignOut = { viewModel.cancelCloudListenersForSignOut() },
                        onSignOutComplete = {
                            guestMode = false
                            currentUser = null
                        }
                    )
                }
            )
        }
    }
}

@Composable
private fun AuthenticatedWorkspace(
    viewModel: WorkspaceViewModel,
    userEmail: String?,
    isGuest: Boolean,
    onRequestSignIn: () -> Unit,
    onSignOut: () -> Unit
) {
    var activeTab by rememberSaveable { mutableStateOf(StudioTab.CHAT) }
    var showSettings by remember { mutableStateOf(false) }
    var showDownloadSheet by remember { mutableStateOf(false) }
    var isFocusFullscreen by rememberSaveable { mutableStateOf(false) }
    val snackbarHostState = remember { SnackbarHostState() }
    val view = LocalView.current
    val context = LocalContext.current

    val settings by viewModel.settings.collectAsStateWithLifecycle()
    val isOnline by viewModel.isOnline.collectAsStateWithLifecycle()
    val statusMessage by viewModel.statusMessage.collectAsStateWithLifecycle()
    val activeShareLink by viewModel.activeShareLink.collectAsStateWithLifecycle()
    val activeReader by viewModel.activeReader.collectAsStateWithLifecycle()
    val readerState by viewModel.readerState.collectAsStateWithLifecycle()
    val voiceCheck by viewModel.voiceCheck.collectAsStateWithLifecycle()
    val entries by viewModel.entries.collectAsStateWithLifecycle()
    val lastWav by viewModel.lastExportedWav.collectAsStateWithLifecycle()

    val latestImageFile = remember(entries) {
        entries.firstOrNull {
            !it.localMediaPath.isNullOrBlank() &&
                (it.localMediaPath.endsWith(".png") || it.localMediaPath.endsWith(".jpg")) &&
                File(it.localMediaPath).exists()
        }?.localMediaPath?.let { File(it) }
    }

    LaunchedEffect(statusMessage) {
        val msg = statusMessage
        if (!msg.isNullOrBlank()) {
            snackbarHostState.showSnackbar(msg)
            viewModel.clearStatusMessage()
        }
    }

    CompositionLocalProvider(
        LocalOpenDownload provides { showDownloadSheet = true }
    ) {
        BoxWithConstraints(
            modifier = Modifier
                .fillMaxSize()
                .background(MaterialTheme.colorScheme.background)
        ) {
            val useRail = maxWidth >= 600.dp
            val isDesktop = maxWidth >= 840.dp
            val hideSystemBars = isDesktop || isFocusFullscreen

            LaunchedEffect(hideSystemBars, view) {
                val window = context.findActivity()?.window ?: return@LaunchedEffect
                val controller = WindowCompat.getInsetsController(window, view)
                controller.systemBarsBehavior =
                    WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
                if (hideSystemBars) {
                    controller.hide(WindowInsetsCompat.Type.systemBars())
                } else {
                    controller.show(WindowInsetsCompat.Type.systemBars())
                }
            }

        val directDownloadWebsite: () -> Unit = {
            val result = ExportShareHelper.saveWebsiteHtmlToDownloads(context)
            result.onSuccess { path ->
                viewModel.showStatusMessage("Saved directly to $path")
            }.onFailure { err ->
                viewModel.showStatusMessage("Download failed: ${err.localizedMessage ?: "Unknown error"}")
            }
        }

        Scaffold(
            containerColor = MaterialTheme.colorScheme.background,
            contentWindowInsets = WindowInsets.safeDrawing,
            snackbarHost = { SnackbarHost(snackbarHostState) }
        ) { innerPadding ->
            Column(
                modifier = Modifier
                    .fillMaxSize()
                    .padding(innerPadding)
            ) {
                if (isFocusFullscreen) {
                    Surface(
                        color = MaterialTheme.colorScheme.surfaceContainerLow,
                        modifier = Modifier.fillMaxWidth()
                    ) {
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .padding(horizontal = 12.dp, vertical = 2.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.SpaceBetween
                        ) {
                            Text(
                                text = "Aether Studio · Fullscreen",
                                style = MaterialTheme.typography.labelMedium,
                                color = MaterialTheme.colorScheme.primary,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis
                            )
                            Row(verticalAlignment = Alignment.CenterVertically) {
                                TextButton(
                                    onClick = directDownloadWebsite,
                                    modifier = Modifier.testTag("fullscreen_download_button")
                                ) {
                                    Icon(
                                        imageVector = Icons.Rounded.Download,
                                        contentDescription = null,
                                        modifier = Modifier.size(18.dp)
                                    )
                                    Spacer(Modifier.width(6.dp))
                                    Text("Download")
                                }
                                TextButton(
                                    onClick = { isFocusFullscreen = false },
                                    modifier = Modifier.testTag("exit_fullscreen_button")
                                ) {
                                    Icon(
                                        imageVector = Icons.Rounded.FullscreenExit,
                                        contentDescription = null,
                                        modifier = Modifier.size(18.dp)
                                    )
                                    Spacer(Modifier.width(6.dp))
                                    Text("Exit Fullscreen")
                                }
                            }
                        }
                    }
                } else {
                    WebsiteTopNavBar(
                        activeTab = activeTab,
                        isDesktop = isDesktop,
                        onSelectTab = { activeTab = it },
                        onDirectDownload = directDownloadWebsite,
                        onToggleFullscreen = { isFocusFullscreen = true }
                    )
                }

                if (isGuest) {
                    Surface(
                        color = MaterialTheme.colorScheme.primaryContainer.copy(alpha = 0.72f),
                        modifier = Modifier.fillMaxWidth()
                    ) {
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .padding(horizontal = 14.dp, vertical = 4.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.SpaceBetween
                        ) {
                            Text(
                                text = "Guest Mode · No saving · Images & videos locked",
                                style = MaterialTheme.typography.labelSmall,
                                color = MaterialTheme.colorScheme.onPrimaryContainer,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis,
                                modifier = Modifier.weight(1f)
                            )
                            TextButton(onClick = onRequestSignIn) {
                                Text("Sign In", style = MaterialTheme.typography.labelMedium)
                            }
                        }
                    }
                }

                Row(modifier = Modifier.weight(1f).fillMaxWidth()) {
                    Box(modifier = Modifier.weight(1f).fillMaxHeight()) {
                        when (activeTab) {
                            StudioTab.CHAT -> ChatScreen(
                                viewModel = viewModel,
                                onOpenSettings = { showSettings = true }
                            )
                            StudioTab.IMAGINE -> ImagineScreen(
                                viewModel = viewModel,
                                onOpenSettings = { showSettings = true },
                                onRequestSignIn = onRequestSignIn
                            )
                            StudioTab.VOICE -> VoiceScreen(
                                viewModel = viewModel,
                                onOpenSettings = { showSettings = true }
                            )
                            StudioTab.VAULT -> VaultScreen(
                                viewModel = viewModel,
                                onOpenSettings = { showSettings = true },
                                onRequestSignIn = onRequestSignIn
                            )
                            StudioTab.INSIGHTS -> InsightsScreen(
                                viewModel = viewModel,
                                onOpenSettings = { showSettings = true }
                            )
                        }
                    }

                    // Desktop / Expanded Supporting Pane: live 3D AI Avatar, Live Chart & direct Download
                    if (isDesktop && !isFocusFullscreen) {
                        VerticalDivider(color = MaterialTheme.colorScheme.outlineVariant)
                        DesktopCompanionPane(
                            viewModel = viewModel,
                            onDirectDownload = directDownloadWebsite,
                            onOpenExports = { showDownloadSheet = true },
                            onToggleFullscreen = { isFocusFullscreen = true },
                            modifier = Modifier
                                .width(304.dp)
                                .fillMaxHeight()
                        )
                    }
                }
            }
        }
    }
    }

    if (showSettings) {
        SettingsThemeSheet(
            settings = settings,
            userEmail = userEmail,
            isOnline = isOnline,
            isGuest = isGuest,
            onSelectTheme = { theme: StudioThemeId -> viewModel.setTheme(theme) },
            onVoiceParamsChange = { rate, pitch -> viewModel.setVoiceParams(rate, pitch) },
            onAutoSyncChange = { viewModel.setAutoSync(it) },
            onOfflineDemoChange = { viewModel.setOfflineDemoMode(it) },
            onSyncNow = { viewModel.syncNow() },
            onSignIn = {
                showSettings = false
                onRequestSignIn()
            },
            onSignOut = {
                showSettings = false
                onSignOut()
            },
            onDismiss = { showSettings = false }
        )
    }

    activeShareLink?.let { (entry, url) ->
        ShareLinkDialog(
            entry = entry,
            shareUrl = url,
            onRevoke = { viewModel.revokeShareLink(entry) },
            onDismiss = { viewModel.dismissShareLinkDialog() }
        )
    }

    activeReader?.let { (title, text) ->
        TextReaderSheet(
            initialTitle = title,
            initialText = text,
            readerState = readerState,
            voiceRate = settings.voiceRate,
            voicePitch = settings.voicePitch,
            audioLevel = voiceCheck.normalizedLevel,
            onVoiceParamsChange = { r, p -> viewModel.setVoiceParams(r, p) },
            onStartReading = { fullText, idx -> viewModel.startTextReader(fullText, idx) },
            onStopReading = { viewModel.stopTextReader() },
            onJumpToSentence = { idx -> viewModel.jumpToReaderSentence(idx) },
            onDismiss = { viewModel.dismissTextReader() }
        )
    }

    if (showDownloadSheet) {
        DownloadExportSheet(
            entries = entries,
            latestImageFile = latestImageFile,
            latestWavFile = lastWav,
            isGuest = isGuest,
            onRequestSignIn = onRequestSignIn,
            onShowMessage = { msg -> viewModel.showStatusMessage(msg) },
            onDismiss = { showDownloadSheet = false }
        )
    }
}

@Composable
private fun WebsiteTopNavBar(
    activeTab: StudioTab,
    isDesktop: Boolean,
    onSelectTab: (StudioTab) -> Unit,
    onDirectDownload: () -> Unit,
    onToggleFullscreen: () -> Unit
) {
    Surface(
        color = MaterialTheme.colorScheme.surfaceContainerLow,
        tonalElevation = 2.dp,
        modifier = Modifier.fillMaxWidth()
    ) {
        Column(modifier = Modifier.fillMaxWidth()) {
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 14.dp, vertical = 8.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.SpaceBetween
            ) {
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(8.dp)
                ) {
                    Image(
                        painter = painterResource(id = R.drawable.ic_aether_mark),
                        contentDescription = "Aether Studio logo",
                        contentScale = ContentScale.Crop,
                        modifier = Modifier
                            .size(32.dp)
                            .clip(RoundedCornerShape(8.dp))
                    )
                    Text(
                        text = "Aether Studio",
                        style = MaterialTheme.typography.titleMedium,
                        fontWeight = FontWeight.Bold,
                        color = MaterialTheme.colorScheme.onSurface,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis
                    )
                }

                if (isDesktop) {
                    WebsiteNavPillRow(
                        activeTab = activeTab,
                        onSelectTab = onSelectTab,
                        modifier = Modifier.padding(horizontal = 12.dp)
                    )
                }

                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(4.dp)
                ) {
                    Button(
                        onClick = onDirectDownload,
                        shape = RoundedCornerShape(999.dp),
                        contentPadding = PaddingValues(horizontal = 14.dp, vertical = 8.dp),
                        modifier = Modifier
                            .heightIn(min = 48.dp)
                            .testTag("top_direct_download_button")
                    ) {
                        Icon(
                            imageVector = Icons.Rounded.Download,
                            contentDescription = null,
                            modifier = Modifier.size(18.dp)
                        )
                        Spacer(Modifier.width(6.dp))
                        Text("Download")
                    }
                    if (isDesktop) {
                        IconButton(
                            onClick = onToggleFullscreen,
                            modifier = Modifier.testTag("top_fullscreen_button")
                        ) {
                            Icon(
                                imageVector = Icons.Rounded.Fullscreen,
                                contentDescription = "Enter fullscreen mode",
                                tint = MaterialTheme.colorScheme.onSurfaceVariant
                            )
                        }
                    }
                }
            }

            if (!isDesktop) {
                HorizontalDivider(color = MaterialTheme.colorScheme.outlineVariant)
                WebsiteNavPillRow(
                    activeTab = activeTab,
                    onSelectTab = onSelectTab,
                    modifier = Modifier
                        .fillMaxWidth()
                        .horizontalScroll(rememberScrollState())
                        .padding(horizontal = 12.dp, vertical = 4.dp)
                )
            }

            HorizontalDivider(color = MaterialTheme.colorScheme.outlineVariant)
        }
    }
}

@Composable
private fun WebsiteNavPillRow(
    activeTab: StudioTab,
    onSelectTab: (StudioTab) -> Unit,
    modifier: Modifier = Modifier
) {
    Row(
        modifier = modifier,
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(6.dp)
    ) {
        StudioTab.entries.forEach { tab ->
            val selected = activeTab == tab
            Surface(
                shape = RoundedCornerShape(999.dp),
                color = if (selected) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.surfaceContainer,
                border = BorderStroke(
                    width = 1.dp,
                    color = if (selected) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.outlineVariant
                ),
                modifier = Modifier
                    .heightIn(min = 48.dp)
                    .clickable { onSelectTab(tab) }
                    .testTag("web_nav_${tab.name.lowercase()}")
            ) {
                Row(
                    modifier = Modifier.padding(horizontal = 14.dp, vertical = 10.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(6.dp)
                ) {
                    Icon(
                        imageVector = if (selected) tab.selectedIcon else tab.unselectedIcon,
                        contentDescription = null,
                        tint = if (selected) MaterialTheme.colorScheme.onPrimary else MaterialTheme.colorScheme.onSurfaceVariant,
                        modifier = Modifier.size(16.dp)
                    )
                    Text(
                        text = tab.label,
                        style = MaterialTheme.typography.labelLarge,
                        fontWeight = if (selected) FontWeight.SemiBold else FontWeight.Medium,
                        color = if (selected) MaterialTheme.colorScheme.onPrimary else MaterialTheme.colorScheme.onSurface,
                        maxLines = 1
                    )
                }
            }
        }
    }
}

@Composable
private fun DesktopCompanionPane(
    viewModel: WorkspaceViewModel,
    onDirectDownload: () -> Unit,
    onOpenExports: () -> Unit,
    onToggleFullscreen: () -> Unit,
    modifier: Modifier = Modifier
) {
    val entries by viewModel.entries.collectAsStateWithLifecycle()
    val isSpeaking by viewModel.isSpeaking.collectAsStateWithLifecycle()
    val isListening by viewModel.isListening.collectAsStateWithLifecycle()
    val chatState by viewModel.chatState.collectAsStateWithLifecycle()
    val voiceChatState by viewModel.voiceChatState.collectAsStateWithLifecycle()
    val voiceCheck by viewModel.voiceCheck.collectAsStateWithLifecycle()
    val settings by viewModel.settings.collectAsStateWithLifecycle()
    val speechWordPulse by viewModel.speechWordPulse.collectAsStateWithLifecycle()

    val isThinking = chatState is TextGenState.Loading ||
        chatState is TextGenState.Streaming ||
        voiceChatState is VoiceChatState.Thinking

    val latestImage = remember(entries) {
        entries.firstOrNull {
            !it.localMediaPath.isNullOrBlank() &&
                (it.localMediaPath.endsWith(".png") || it.localMediaPath.endsWith(".jpg")) &&
                File(it.localMediaPath).exists()
        }
    }

    val latestBmp = remember(latestImage?.localMediaPath) {
        latestImage?.localMediaPath?.let { BitmapFactory.decodeFile(it) }
    }

    val sparkPoints = remember(entries) {
        entries.reversed().map { (it.latencyMs.coerceAtLeast(150L) / 1000f) }
    }

    Column(
        modifier = modifier
            .background(MaterialTheme.colorScheme.surface)
            .verticalScroll(rememberScrollState())
            .padding(16.dp),
        verticalArrangement = Arrangement.spacedBy(14.dp)
    ) {
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically
        ) {
            Text(
                text = "DESKTOP STUDIO",
                style = MaterialTheme.typography.labelMedium,
                color = MaterialTheme.colorScheme.primary
            )
            IconButton(
                onClick = onToggleFullscreen,
                modifier = Modifier.testTag("desktop_fullscreen_button")
            ) {
                Icon(
                    imageVector = Icons.Rounded.Fullscreen,
                    contentDescription = "Expand fullscreen",
                    tint = MaterialTheme.colorScheme.primary
                )
            }
        }

        Surface(
            shape = RoundedCornerShape(20.dp),
            color = MaterialTheme.colorScheme.background,
            border = BorderStroke(1.dp, MaterialTheme.colorScheme.outlineVariant)
        ) {
            Ai3DAvatar(
                isSpeaking = isSpeaking,
                isListening = isListening || voiceCheck.active,
                isThinking = isThinking,
                audioLevel = voiceCheck.normalizedLevel,
                lipSyncEnabled = settings.avatarLipSyncMode,
                wordPulse = speechWordPulse,
                height = 200.dp
            )
        }

        Button(
            onClick = onDirectDownload,
            modifier = Modifier
                .fillMaxWidth()
                .testTag("desktop_direct_download_button")
        ) {
            Icon(Icons.Rounded.Download, contentDescription = null, modifier = Modifier.size(18.dp))
            Spacer(Modifier.width(8.dp))
            Text("Download Website Directly")
        }

        OutlinedButton(
            onClick = onOpenExports,
            modifier = Modifier
                .fillMaxWidth()
                .testTag("desktop_download_button")
        ) {
            Text("Export Saved Files")
        }

        OutlinedButton(
            onClick = {
                val latestText = entries.firstOrNull()?.outputText.orEmpty()
                viewModel.openTextReader("Live Text Reader", latestText)
            },
            modifier = Modifier.fillMaxWidth()
        ) {
            Icon(Icons.Rounded.MenuBook, contentDescription = null, modifier = Modifier.size(18.dp))
            Spacer(Modifier.width(8.dp))
            Text("Open Live Text Reader")
        }

        HorizontalDivider(color = MaterialTheme.colorScheme.outlineVariant)

        Text(
            text = "LIVE CHART & MEDIA",
            style = MaterialTheme.typography.labelSmall,
            color = MaterialTheme.colorScheme.onSurfaceVariant
        )

        Surface(
            shape = RoundedCornerShape(16.dp),
            color = MaterialTheme.colorScheme.surfaceContainerLow,
            border = BorderStroke(1.dp, MaterialTheme.colorScheme.outlineVariant)
        ) {
            Column(
                modifier = Modifier.padding(12.dp),
                verticalArrangement = Arrangement.spacedBy(10.dp)
            ) {
                ActivitySparkChart(
                    points = sparkPoints,
                    modifier = Modifier.height(110.dp)
                )
                if (latestBmp != null && latestImage != null) {
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(10.dp)
                    ) {
                        Image(
                            bitmap = latestBmp.asImageBitmap(),
                            contentDescription = latestImage.title,
                            contentScale = ContentScale.Crop,
                            modifier = Modifier
                                .size(52.dp)
                                .clip(RoundedCornerShape(10.dp))
                        )
                        Column(modifier = Modifier.weight(1f)) {
                            Text(
                                latestImage.title,
                                style = MaterialTheme.typography.labelLarge,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis
                            )
                            Text(
                                "Latest image in chart",
                                style = MaterialTheme.typography.labelSmall,
                                color = MaterialTheme.colorScheme.primary
                            )
                        }
                    }
                }
            }
        }
    }
}
