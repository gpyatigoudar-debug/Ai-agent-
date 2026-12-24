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
import androidx.compose.material3.NavigationBar
import androidx.compose.material3.NavigationBarItem
import androidx.compose.material3.NavigationRail
import androidx.compose.material3.NavigationRailItem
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
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.WindowInsetsControllerCompat
import androidx.credentials.CredentialManager
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewmodel.compose.viewModel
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

        Scaffold(
            containerColor = MaterialTheme.colorScheme.background,
            contentWindowInsets = WindowInsets.safeDrawing,
            snackbarHost = { SnackbarHost(snackbarHostState) },
            bottomBar = {
                if (!useRail) {
                    NavigationBar(
                        containerColor = MaterialTheme.colorScheme.surfaceContainerLow,
                        windowInsets = WindowInsets.navigationBars
                    ) {
                        StudioTab.entries.forEach { tab ->
                            val selected = activeTab == tab
                            NavigationBarItem(
                                selected = selected,
                                onClick = { activeTab = tab },
                                icon = {
                                    Icon(
                                        imageVector = if (selected) tab.selectedIcon else tab.unselectedIcon,
                                        contentDescription = tab.label
                                    )
                                },
                                label = { Text(tab.label) }
                            )
                        }
                    }
                }
            }
        ) { innerPadding ->
            Row(
                modifier = Modifier
                    .fillMaxSize()
                    .padding(innerPadding)
            ) {
                if (useRail && !isFocusFullscreen) {
                    NavigationRail(
                        containerColor = MaterialTheme.colorScheme.surfaceContainerLow
                    ) {
                        StudioTab.entries.forEach { tab ->
                            val selected = activeTab == tab
                            NavigationRailItem(
                                selected = selected,
                                onClick = { activeTab = tab },
                                icon = {
                                    Icon(
                                        imageVector = if (selected) tab.selectedIcon else tab.unselectedIcon,
                                        contentDescription = tab.label
                                    )
                                },
                                label = { Text(tab.label) }
                            )
                        }
                        Spacer(Modifier.weight(1f))
                        IconButton(
                            onClick = { showDownloadSheet = true },
                            modifier = Modifier.testTag("rail_download_button")
                        ) {
                            Icon(
                                imageVector = Icons.Rounded.Download,
                                contentDescription = "Download for PC and mobile",
                                tint = MaterialTheme.colorScheme.primary
                            )
                        }
                        if (isDesktop) {
                            IconButton(
                                onClick = { isFocusFullscreen = true },
                                modifier = Modifier.testTag("rail_fullscreen_button")
                            ) {
                                Icon(
                                    imageVector = Icons.Rounded.Fullscreen,
                                    contentDescription = "Enter fullscreen mode",
                                    tint = MaterialTheme.colorScheme.onSurfaceVariant
                                )
                            }
                        }
                        Spacer(Modifier.height(8.dp))
                    }
                }

                Column(modifier = Modifier.weight(1f).fillMaxSize()) {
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
                                    IconButton(
                                        onClick = { showDownloadSheet = true },
                                        modifier = Modifier.testTag("fullscreen_download_button")
                                    ) {
                                        Icon(
                                            imageVector = Icons.Rounded.Download,
                                            contentDescription = "Download for PC and mobile",
                                            tint = MaterialTheme.colorScheme.primary
                                        )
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
                    }

                    if (isGuest) {
                        Surface(
                            color = MaterialTheme.colorScheme.primaryContainer.copy(alpha = 0.72f),
                            modifier = Modifier.fillMaxWidth()
                        ) {
                            Row(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .padding(horizontal = 14.dp, vertical = 6.dp),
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
                                TextButton(
                                    onClick = onRequestSignIn
                                ) {
                                    Text("Sign In", style = MaterialTheme.typography.labelMedium)
                                }
                            }
                        }
                    }

                    Box(modifier = Modifier.weight(1f).fillMaxWidth()) {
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
                }

                // Desktop / Expanded Supporting Pane: live 3D AI Avatar, Live Chart with image & Text Reader
                if (isDesktop && !isFocusFullscreen) {
                    VerticalDivider(color = MaterialTheme.colorScheme.outlineVariant)
                    DesktopCompanionPane(
                        viewModel = viewModel,
                        onOpenDownload = { showDownloadSheet = true },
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
private fun DesktopCompanionPane(
    viewModel: WorkspaceViewModel,
    onOpenDownload: () -> Unit,
    onToggleFullscreen: () -> Unit,
    modifier: Modifier = Modifier
) {
    val entries by viewModel.entries.collectAsStateWithLifecycle()
    val isSpeaking by viewModel.isSpeaking.collectAsStateWithLifecycle()
    val isListening by viewModel.isListening.collectAsStateWithLifecycle()
    val chatState by viewModel.chatState.collectAsStateWithLifecycle()
    val voiceChatState by viewModel.voiceChatState.collectAsStateWithLifecycle()
    val voiceCheck by viewModel.voiceCheck.collectAsStateWithLifecycle()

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
                height = 200.dp
            )
        }

        Button(
            onClick = onOpenDownload,
            modifier = Modifier
                .fillMaxWidth()
                .testTag("desktop_download_button")
        ) {
            Icon(Icons.Rounded.Download, contentDescription = null, modifier = Modifier.size(18.dp))
            Spacer(Modifier.width(8.dp))
            Text("Download (PC & Mobile)")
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
