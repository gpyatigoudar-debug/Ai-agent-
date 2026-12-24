package com.example.viewmodel

import android.content.Context
import android.graphics.Bitmap
import android.util.Log
import androidx.lifecycle.ViewModel
import androidx.lifecycle.ViewModelProvider
import androidx.lifecycle.viewModelScope
import androidx.lifecycle.viewmodel.initializer
import androidx.lifecycle.viewmodel.viewModelFactory
import com.example.core.NetworkMonitor
import com.example.data.StudioSettings
import com.example.data.ThemePreferences
import com.example.data.VoiceProfile
import com.example.data.WorkspaceRepository
import com.example.data.ai.ChatModelMode
import com.example.data.ai.ChatTurn
import com.example.data.ai.GeminiStudioService
import com.example.data.ai.StudioAspectRatio
import com.example.data.ai.StudioImageSize
import com.example.data.ai.StudioPersona
import com.example.data.audio.ReaderState
import com.example.data.audio.VoiceCheckMetrics
import com.example.data.audio.VoiceEngine
import com.example.data.local.ChatMessageEntity
import com.example.data.local.EntryEntity
import com.example.data.local.EntryStatus
import com.example.data.local.EntryType
import com.example.data.local.FolderEntity
import com.example.ui.theme.StudioThemeId
import com.google.firebase.firestore.FirebaseFirestoreException
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Job
import kotlinx.coroutines.TimeoutCancellationException
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.catch
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.launch
import java.io.File
import java.util.UUID

private const val TAG = "WorkspaceViewModel"

sealed interface ImageGenState {
    data object Idle : ImageGenState
    data object Loading : ImageGenState
    data class Success(val bitmap: Bitmap, val savedEntry: EntryEntity) : ImageGenState
    data class Error(val message: String) : ImageGenState
}

sealed interface TextGenState {
    data object Idle : TextGenState
    data object Loading : TextGenState
    data class Streaming(val partialText: String) : TextGenState
    data class Error(val message: String) : TextGenState
}

sealed interface VoiceChatState {
    data object Idle : VoiceChatState
    data object Listening : VoiceChatState
    data object Thinking : VoiceChatState
    data object Speaking : VoiceChatState
    data class Error(val message: String) : VoiceChatState
}

class WorkspaceViewModel(
    appContext: Context,
    private val userId: String,
    private val repository: WorkspaceRepository?,
    private val aiService: GeminiStudioService,
    private val themePrefs: ThemePreferences,
    private val networkMonitor: NetworkMonitor,
    val voiceEngine: VoiceEngine
) : ViewModel() {

    private val defaultSessionId = "studio_main"
    val isGuest: Boolean = userId.isBlank() || repository == null

    private val _guestEntries = MutableStateFlow<List<EntryEntity>>(emptyList())
    private val _guestChatMessages = MutableStateFlow<List<ChatMessageEntity>>(emptyList())

    val isOnline: StateFlow<Boolean> = networkMonitor.isOnline

    val settings: StateFlow<StudioSettings> = themePrefs.settingsFlow
        .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5000L), StudioSettings())

    val folders: StateFlow<List<FolderEntity>> = if (isGuest || repository == null) {
        MutableStateFlow(emptyList<FolderEntity>()).asStateFlow()
    } else {
        repository.observeFolders()
            .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5000L), emptyList())
    }

    val entries: StateFlow<List<EntryEntity>> = if (isGuest || repository == null) {
        _guestEntries.asStateFlow()
    } else {
        repository.observeEntries()
            .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5000L), emptyList())
    }

    val chatMessages: StateFlow<List<ChatMessageEntity>> = if (isGuest || repository == null) {
        _guestChatMessages.asStateFlow()
    } else {
        repository.observeMessages(defaultSessionId)
            .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5000L), emptyList())
    }

    val ttsReady: StateFlow<Boolean> = voiceEngine.ttsReady
    val isSpeaking: StateFlow<Boolean> = voiceEngine.isSpeaking
    val speechWordPulse: StateFlow<Float> = voiceEngine.speechWordPulse
    val isListening: StateFlow<Boolean> = voiceEngine.isListening
    val liveTranscript: StateFlow<String> = voiceEngine.liveTranscript
    val voiceCheck: StateFlow<VoiceCheckMetrics> = voiceEngine.voiceCheck
    val readerState: StateFlow<ReaderState> = voiceEngine.readerState

    private val _activeReader = MutableStateFlow<Pair<String, String>?>(null)
    val activeReader: StateFlow<Pair<String, String>?> = _activeReader.asStateFlow()

    private val _chatState = MutableStateFlow<TextGenState>(TextGenState.Idle)
    val chatState: StateFlow<TextGenState> = _chatState.asStateFlow()

    private val _selectedModelMode = MutableStateFlow(ChatModelMode.BALANCED)
    val selectedModelMode: StateFlow<ChatModelMode> = _selectedModelMode.asStateFlow()

    private val _selectedPersona = MutableStateFlow(StudioPersona.GENERAL)
    val selectedPersona: StateFlow<StudioPersona> = _selectedPersona.asStateFlow()

    private val _imageGenState = MutableStateFlow<ImageGenState>(ImageGenState.Idle)
    val imageGenState: StateFlow<ImageGenState> = _imageGenState.asStateFlow()

    private val _voiceChatState = MutableStateFlow<VoiceChatState>(VoiceChatState.Idle)
    val voiceChatState: StateFlow<VoiceChatState> = _voiceChatState.asStateFlow()

    private val _voiceChatLog = MutableStateFlow<List<Pair<String, String>>>(emptyList())
    val voiceChatLog: StateFlow<List<Pair<String, String>>> = _voiceChatLog.asStateFlow()

    private val _qaLoading = MutableStateFlow(false)
    val qaLoading: StateFlow<Boolean> = _qaLoading.asStateFlow()

    private val _statusMessage = MutableStateFlow<String?>(null)
    val statusMessage: StateFlow<String?> = _statusMessage.asStateFlow()

    private val _activeShareLink = MutableStateFlow<Pair<EntryEntity, String>?>(null)
    val activeShareLink: StateFlow<Pair<EntryEntity, String>?> = _activeShareLink.asStateFlow()

    private val _lastExportedWav = MutableStateFlow<File?>(null)
    val lastExportedWav: StateFlow<File?> = _lastExportedWav.asStateFlow()

    private var syncJobFolders: Job? = null
    private var syncJobEntries: Job? = null

    init {
        startCloudListeners()
    }

    private fun startCloudListeners() {
        syncJobFolders?.cancel()
        syncJobEntries?.cancel()
        val repo = repository ?: return
        if (isGuest) return

        syncJobFolders = viewModelScope.launch {
            repo.observeCloudFolders()
                .catch { error ->
                    val fsErr = generateSequence(error) { it.cause }
                        .filterIsInstance<FirebaseFirestoreException>()
                        .firstOrNull()
                    if (fsErr == null && error is CancellationException) throw error
                    Log.w(TAG, "Cloud folder sync paused: ${fsErr?.message ?: error.message}")
                }
                .collect { remoteFolders ->
                    repo.mergeCloudFolders(remoteFolders)
                }
        }

        syncJobEntries = viewModelScope.launch {
            repo.observeCloudEntries()
                .catch { error ->
                    val fsErr = generateSequence(error) { it.cause }
                        .filterIsInstance<FirebaseFirestoreException>()
                        .firstOrNull()
                    if (fsErr == null && error is CancellationException) throw error
                    Log.w(TAG, "Cloud entry sync paused: ${fsErr?.message ?: error.message}")
                }
                .collect { remoteEntries ->
                    repo.mergeCloudEntries(remoteEntries)
                }
        }
    }

    fun cancelCloudListenersForSignOut() {
        syncJobFolders?.cancel()
        syncJobEntries?.cancel()
        voiceEngine.stopMicCheck()
        voiceEngine.stopListening()
        voiceEngine.stopSpeaking()
    }

    fun showStatusMessage(message: String) {
        _statusMessage.value = message
    }

    fun clearStatusMessage() {
        _statusMessage.value = null
    }

    fun openTextReader(title: String = "Live Text Reader", text: String = "") {
        _activeReader.value = title to text
    }

    fun dismissTextReader() {
        voiceEngine.stopSpeaking()
        _activeReader.value = null
    }

    fun startTextReader(text: String, startIndex: Int = 0) {
        val cfg = settings.value
        voiceEngine.startLongTextReader(text, cfg.voiceRate, cfg.voicePitch, startIndex, cfg.voiceProfile)
    }

    fun jumpToReaderSentence(index: Int) {
        voiceEngine.jumpToReaderSentence(index)
    }

    fun stopTextReader() {
        voiceEngine.stopSpeaking()
    }

    fun dismissShareLinkDialog() {
        _activeShareLink.value = null
    }

    fun setTheme(themeId: StudioThemeId) {
        viewModelScope.launch { themePrefs.setTheme(themeId) }
    }

    fun setVoiceProfile(profile: VoiceProfile, previewSpeak: Boolean = true) {
        viewModelScope.launch {
            themePrefs.setVoiceProfile(profile)
            if (previewSpeak) {
                voiceEngine.speak(profile.sampleText, profile.defaultRate, profile.defaultPitch, profile)
            }
        }
    }

    fun setVoiceParams(rate: Float, pitch: Float) {
        viewModelScope.launch { themePrefs.setVoiceParams(rate, pitch) }
    }

    fun setAvatarLipSyncMode(enabled: Boolean) {
        viewModelScope.launch { themePrefs.setAvatarLipSyncMode(enabled) }
    }

    fun setAutoSync(enabled: Boolean) {
        if (isGuest) {
            _statusMessage.value = "Sign in with Google to enable cloud sync."
            return
        }
        viewModelScope.launch {
            themePrefs.setAutoSync(enabled)
            val repo = repository
            if (enabled && isOnline.value && repo != null) {
                val flushed = repo.flushPendingSync()
                if (flushed > 0) _statusMessage.value = "Synced $flushed pending item(s) to cloud."
            }
        }
    }

    fun setOfflineDemoMode(enabled: Boolean) {
        viewModelScope.launch { themePrefs.setOfflineDemoMode(enabled) }
    }

    fun setModelMode(mode: ChatModelMode) {
        _selectedModelMode.value = mode
    }

    fun setPersona(persona: StudioPersona) {
        _selectedPersona.value = persona
    }

    fun sendChatMessage(
        prompt: String,
        attachedImage: Bitmap? = null,
        folderId: String? = null
    ) {
        val clean = prompt.trim()
        if (clean.isBlank() && attachedImage == null) return
        if (!isOnline.value) {
            _chatState.value = TextGenState.Error("You are offline. Local history, Voice Check & TTS stay active.")
            return
        }
        viewModelScope.launch {
            val startMs = System.currentTimeMillis()
            val mode = _selectedModelMode.value
            val persona = _selectedPersona.value
            val repo = repository
            val imgPath = if (!isGuest && repo != null) {
                attachedImage?.let {
                    try { repo.persistBitmapToMedia(it, "chat_attach") } catch (_: Exception) { null }
                }
            } else null
            val userMsg = ChatMessageEntity(
                id = "msg_${UUID.randomUUID().toString().replace("-", "").take(12)}",
                sessionId = defaultSessionId,
                userId = userId,
                role = "user",
                text = clean.ifBlank { "Analyze this image." },
                localImagePath = imgPath,
                timestampMillis = startMs
            )
            if (isGuest || repo == null) {
                _guestChatMessages.value = _guestChatMessages.value + userMsg
            } else {
                repo.saveMessage(userMsg)
            }
            _chatState.value = TextGenState.Loading

            val priorHistory = chatMessages.value.map { ChatTurn(it.role, it.text) }
            try {
                val (reply, modelUsed) = aiService.streamChat(
                    history = priorHistory,
                    prompt = userMsg.text,
                    attachedImage = attachedImage,
                    mode = mode,
                    persona = persona,
                    onChunk = { partial ->
                        _chatState.value = TextGenState.Streaming(partial)
                    }
                )
                val latency = System.currentTimeMillis() - startMs
                val modelMsg = ChatMessageEntity(
                    id = "msg_${UUID.randomUUID().toString().replace("-", "").take(12)}",
                    sessionId = defaultSessionId,
                    userId = userId,
                    role = "model",
                    text = reply,
                    modelUsed = modelUsed,
                    latencyMs = latency,
                    isThinking = mode == ChatModelMode.DEEP,
                    timestampMillis = System.currentTimeMillis()
                )
                if (isGuest || repo == null) {
                    _guestChatMessages.value = _guestChatMessages.value + modelMsg
                    val sessionEntry = EntryEntity(
                        id = "gst_${UUID.randomUUID().toString().replace("-", "").take(10)}",
                        userId = "",
                        entryType = EntryType.TEXT.name,
                        title = userMsg.text.take(64),
                        prompt = userMsg.text,
                        outputText = reply,
                        modelUsed = modelUsed,
                        tagsCsv = "${persona.label.lowercase().split(" ").first()},${mode.label.lowercase()}",
                        category = persona.label,
                        latencyMs = latency,
                        createdAtMillis = System.currentTimeMillis()
                    )
                    _guestEntries.value = listOf(sessionEntry) + _guestEntries.value
                } else {
                    repo.saveMessage(modelMsg)
                    repo.saveEntry(
                        entryType = EntryType.TEXT.name,
                        title = userMsg.text.take(64),
                        prompt = userMsg.text,
                        outputText = reply,
                        modelUsed = modelUsed,
                        folderId = folderId,
                        tags = listOf(persona.label.lowercase().split(" ").first(), mode.label.lowercase()),
                        category = persona.label,
                        localMediaPath = imgPath,
                        latencyMs = latency,
                        syncCloud = settings.value.autoSyncCloud
                    )
                }
                _chatState.value = TextGenState.Idle
            } catch (e: TimeoutCancellationException) {
                Log.e(TAG, "Chat generation timed out", e)
                _chatState.value = TextGenState.Error("Generation timed out. Please try again.")
            } catch (e: CancellationException) {
                throw e
            } catch (e: Exception) {
                Log.e(TAG, "Chat generation failed", e)
                _chatState.value = TextGenState.Error(e.localizedMessage ?: "Generation failed.")
            }
        }
    }

    fun clearChatThread() {
        viewModelScope.launch {
            if (isGuest || repository == null) {
                _guestChatMessages.value = emptyList()
                _chatState.value = TextGenState.Idle
                _statusMessage.value = "Guest chat cleared."
            } else {
                repository.clearChatSession(defaultSessionId)
                _chatState.value = TextGenState.Idle
                _statusMessage.value = "Chat thread cleared (saved history remains in Vault)."
            }
        }
    }

    fun generateImage(
        prompt: String,
        aspectRatio: StudioAspectRatio,
        imageSize: StudioImageSize,
        referenceBitmap: Bitmap? = null,
        folderId: String? = null,
        tags: List<String> = emptyList()
    ) {
        if (isGuest || repository == null) {
            _imageGenState.value = ImageGenState.Error("Sign in with Google to create images or videos.")
            _statusMessage.value = "Sign in required to create images or videos."
            return
        }
        val clean = prompt.trim()
        if (clean.isBlank()) return
        if (!isOnline.value) {
            _imageGenState.value = ImageGenState.Error("Offline — reconnect to generate AI images.")
            return
        }
        viewModelScope.launch {
            _imageGenState.value = ImageGenState.Loading
            try {
                val res = aiService.generateImage(
                    prompt = clean,
                    aspectRatio = aspectRatio,
                    imageSize = imageSize,
                    referenceBitmap = referenceBitmap
                )
                val path = repository.persistBitmapToMedia(res.bitmap, "aether_art")
                val entry = repository.saveEntry(
                    entryType = EntryType.IMAGE.name,
                    title = clean.take(64),
                    prompt = clean,
                    outputText = "Generated ${aspectRatio.label} image at ${imageSize.label} resolution.",
                    modelUsed = res.modelUsed,
                    folderId = folderId,
                    tags = (tags + listOf(aspectRatio.label, imageSize.label.lowercase())).distinct(),
                    category = "Visuals",
                    localMediaPath = path,
                    aspectRatio = aspectRatio.label,
                    imageSize = imageSize.label,
                    latencyMs = res.latencyMs,
                    syncCloud = settings.value.autoSyncCloud
                )
                _imageGenState.value = ImageGenState.Success(res.bitmap, entry)
            } catch (e: TimeoutCancellationException) {
                Log.e(TAG, "Image generation timed out", e)
                _imageGenState.value = ImageGenState.Error("Image generation timed out after 60 seconds.")
            } catch (e: CancellationException) {
                throw e
            } catch (e: Exception) {
                Log.e(TAG, "Image generation failed", e)
                _imageGenState.value = ImageGenState.Error(e.localizedMessage ?: "Image generation failed.")
            }
        }
    }

    fun synthesizeAndSaveVoice(
        script: String,
        title: String,
        polishWithAi: Boolean,
        folderId: String? = null
    ) {
        val raw = script.trim()
        if (raw.isBlank()) return
        viewModelScope.launch {
            val startMs = System.currentTimeMillis()
            var finalScript = raw
            var modelUsed = "device-tts"
            if (polishWithAi && isOnline.value) {
                try {
                    val (polished, model) = aiService.rewriteForVoiceScript(raw)
                    if (polished.isNotBlank()) {
                        finalScript = polished
                        modelUsed = model
                    }
                } catch (e: CancellationException) {
                    throw e
                } catch (e: Exception) {
                    Log.w(TAG, "AI script polish failed, speaking raw script", e)
                }
            }
            val cfg = settings.value
            voiceEngine.speak(finalScript, cfg.voiceRate, cfg.voicePitch, cfg.voiceProfile)
            val repo = repository
            if (isGuest || repo == null) {
                _statusMessage.value = "Speaking now (guest mode — sign in to save WAV & history)."
                return@launch
            }
            voiceEngine.synthesizeToWavFile(finalScript, cfg.voiceRate, cfg.voicePitch, cfg.voiceProfile) { file ->
                _lastExportedWav.value = file
                viewModelScope.launch {
                    repo.saveEntry(
                        entryType = EntryType.VOICE.name,
                        title = title.ifBlank { finalScript.take(50) },
                        prompt = raw,
                        outputText = finalScript,
                        modelUsed = modelUsed,
                        folderId = folderId,
                        tags = listOf("voice", "tts"),
                        category = "Audio",
                        localMediaPath = file?.absolutePath,
                        latencyMs = System.currentTimeMillis() - startMs,
                        syncCloud = settings.value.autoSyncCloud
                    )
                    _statusMessage.value = if (file != null) {
                        "Voice synthesized & saved as WAV in Vault."
                    } else {
                        "Speaking now (saved script to Vault)."
                    }
                }
            }
        }
    }

    fun startVoiceChatTurn() {
        val isDemo = settings.value.offlineDemoMode || !isOnline.value
        if (isDemo) {
            _voiceChatState.value = VoiceChatState.Listening
            voiceEngine.startListening { spoken ->
                _voiceChatLog.value = _voiceChatLog.value + ("You" to spoken)
                val reply = "Demo Voice Check heard: \"$spoken\". Your microphone and speech playback are working offline."
                _voiceChatLog.value = _voiceChatLog.value + ("Demo Check" to reply)
                _voiceChatState.value = VoiceChatState.Speaking
                val cfg = settings.value
                voiceEngine.speak(reply, cfg.voiceRate, cfg.voicePitch, cfg.voiceProfile)
            }
            return
        }

        _voiceChatState.value = VoiceChatState.Listening
        voiceEngine.startListening { spoken ->
            _voiceChatLog.value = _voiceChatLog.value + ("You" to spoken)
            _voiceChatState.value = VoiceChatState.Thinking
            viewModelScope.launch {
                val startMs = System.currentTimeMillis()
                try {
                    val (reply, modelUsed) = aiService.streamChat(
                        history = emptyList(),
                        prompt = spoken,
                        attachedImage = null,
                        mode = ChatModelMode.FAST,
                        persona = StudioPersona.GENERAL,
                        onChunk = {}
                    )
                    _voiceChatLog.value = _voiceChatLog.value + ("Aether" to reply)
                    _voiceChatState.value = VoiceChatState.Speaking
                    val cfg = settings.value
                    voiceEngine.speak(reply, cfg.voiceRate, cfg.voicePitch, cfg.voiceProfile)
                    val repo = repository
                    if (!isGuest && repo != null) {
                        repo.saveEntry(
                            entryType = EntryType.VOICE.name,
                            title = "Voice: ${spoken.take(48)}",
                            prompt = spoken,
                            outputText = reply,
                            modelUsed = modelUsed,
                            tags = listOf("voice-chat"),
                            category = "Audio",
                            latencyMs = System.currentTimeMillis() - startMs,
                            syncCloud = settings.value.autoSyncCloud
                        )
                    }
                } catch (e: CancellationException) {
                    throw e
                } catch (e: Exception) {
                    _voiceChatState.value = VoiceChatState.Error(
                        e.localizedMessage ?: "Voice response failed."
                    )
                }
            }
        }
    }

    fun stopVoiceChatTurn() {
        voiceEngine.stopListening()
        voiceEngine.stopSpeaking()
        _voiceChatState.value = VoiceChatState.Idle
    }

    fun startMicDemoCheck() {
        voiceEngine.startMicCheck(viewModelScope)
    }

    fun stopMicDemoCheck() {
        voiceEngine.stopMicCheck()
    }

    fun testSampleVoicePlayback() {
        val cfg = settings.value
        voiceEngine.speak(cfg.voiceProfile.sampleText, cfg.voiceRate, cfg.voicePitch, cfg.voiceProfile)
    }

    fun askCustomerQuestion(question: String, folderId: String? = null) {
        val clean = question.trim()
        if (clean.isBlank()) return
        viewModelScope.launch {
            _qaLoading.value = true
            val repo = repository
            if (!isOnline.value) {
                if (isGuest || repo == null) {
                    _statusMessage.value = "Offline — sign in to save questions locally."
                } else {
                    repo.saveEntry(
                        entryType = EntryType.QUESTION.name,
                        title = clean.take(64),
                        prompt = clean,
                        outputText = "Saved offline — pending AI response when back online.",
                        modelUsed = "offline-queue",
                        folderId = folderId,
                        tags = listOf("offline", "pending"),
                        category = "Support",
                        status = EntryStatus.OPEN,
                        syncCloud = false
                    )
                    _statusMessage.value = "Question saved locally in offline queue."
                }
                _qaLoading.value = false
                return@launch
            }
            try {
                val res = aiService.answerCustomerQuestion(clean)
                if (isGuest || repo == null) {
                    val tempEntry = EntryEntity(
                        id = "gstq_${UUID.randomUUID().toString().replace("-", "").take(10)}",
                        userId = "",
                        entryType = EntryType.QUESTION.name,
                        title = clean.take(64),
                        prompt = clean,
                        outputText = res.answer,
                        modelUsed = res.modelUsed,
                        tagsCsv = res.tags.joinToString(","),
                        category = res.category,
                        latencyMs = res.latencyMs,
                        status = EntryStatus.ANSWERED.name,
                        createdAtMillis = System.currentTimeMillis()
                    )
                    _guestEntries.value = listOf(tempEntry) + _guestEntries.value
                    _statusMessage.value = "Answered (guest session only — not saved)."
                } else {
                    repo.saveEntry(
                        entryType = EntryType.QUESTION.name,
                        title = clean.take(64),
                        prompt = clean,
                        outputText = res.answer,
                        modelUsed = res.modelUsed,
                        folderId = folderId,
                        tags = res.tags,
                        category = res.category,
                        latencyMs = res.latencyMs,
                        status = EntryStatus.ANSWERED,
                        syncCloud = settings.value.autoSyncCloud
                    )
                    _statusMessage.value = "Answered & categorized as ${res.category}."
                }
            } catch (e: CancellationException) {
                throw e
            } catch (e: Exception) {
                Log.e(TAG, "Customer Q&A failed", e)
                _statusMessage.value = "Q&A error: ${e.localizedMessage ?: "Failed to answer"}"
            } finally {
                _qaLoading.value = false
            }
        }
    }

    fun requireSignInForSaving(actionLabel: String = "save or export data") {
        _statusMessage.value = "Sign in with Google to $actionLabel."
    }

    fun createFolder(name: String, colorHex: String) {
        if (isGuest || repository == null) {
            requireSignInForSaving("create folders")
            return
        }
        if (name.isBlank()) return
        viewModelScope.launch {
            repository.createFolder(name, colorHex, syncCloud = settings.value.autoSyncCloud)
            _statusMessage.value = "Folder \"$name\" created."
        }
    }

    fun deleteFolder(folderId: String) {
        if (isGuest || repository == null) {
            requireSignInForSaving("manage folders")
            return
        }
        viewModelScope.launch {
            repository.deleteFolder(folderId, syncCloud = settings.value.autoSyncCloud)
            _statusMessage.value = "Folder removed."
        }
    }

    fun toggleStar(entry: EntryEntity) {
        if (isGuest || repository == null) {
            requireSignInForSaving("star and save items")
            return
        }
        viewModelScope.launch {
            repository.updateEntry(entry.copy(starred = !entry.starred), settings.value.autoSyncCloud)
        }
    }

    fun moveEntryToFolder(entry: EntryEntity, folderId: String?) {
        if (isGuest || repository == null) {
            requireSignInForSaving("organize items into folders")
            return
        }
        viewModelScope.launch {
            repository.updateEntry(entry.copy(folderId = folderId), settings.value.autoSyncCloud)
            _statusMessage.value = if (folderId == null) "Moved to Unfiled." else "Moved to folder."
        }
    }

    fun updateEntryTags(entry: EntryEntity, tags: List<String>) {
        if (isGuest || repository == null) {
            requireSignInForSaving("edit tags")
            return
        }
        val clean = tags.map { it.trim().lowercase().take(24) }.filter { it.isNotEmpty() }.distinct().take(10)
        viewModelScope.launch {
            repository.updateEntry(
                entry.copy(tagsCsv = clean.joinToString(",")),
                settings.value.autoSyncCloud
            )
        }
    }

    fun updateQuestionStatus(entry: EntryEntity, status: EntryStatus) {
        if (isGuest || repository == null) {
            _guestEntries.value = _guestEntries.value.map {
                if (it.id == entry.id) it.copy(status = status.name) else it
            }
            return
        }
        viewModelScope.launch {
            repository.updateEntry(entry.copy(status = status.name), settings.value.autoSyncCloud)
        }
    }

    fun deleteEntry(entry: EntryEntity) {
        if (isGuest || repository == null) {
            _guestEntries.value = _guestEntries.value.filterNot { it.id == entry.id }
            return
        }
        viewModelScope.launch {
            repository.deleteEntry(entry, settings.value.autoSyncCloud)
            _statusMessage.value = "Deleted from Vault."
        }
    }

    fun generateSecureShareLink(entry: EntryEntity) {
        if (isGuest || repository == null) {
            requireSignInForSaving("create secure share links")
            return
        }
        if (!isOnline.value) {
            _statusMessage.value = "Reconnect to create a secure cloud share link."
            return
        }
        viewModelScope.launch {
            val res = repository.createShareLink(entry)
            res.onSuccess { url ->
                _activeShareLink.value = entry.copy(shareId = url.substringAfterLast("/")) to url
            }.onFailure { err ->
                _statusMessage.value = "Share link failed: ${err.localizedMessage ?: "Permission denied"}"
            }
        }
    }

    fun revokeShareLink(entry: EntryEntity) {
        if (isGuest || repository == null) return
        viewModelScope.launch {
            val res = repository.revokeShareLink(entry)
            if (res.isSuccess) {
                _statusMessage.value = "Share link revoked."
                _activeShareLink.value = null
            } else {
                _statusMessage.value = "Could not revoke link."
            }
        }
    }

    fun syncNow() {
        if (isGuest || repository == null) {
            requireSignInForSaving("sync to cloud")
            return
        }
        if (!isOnline.value) {
            _statusMessage.value = "Currently offline — changes stay queued locally."
            return
        }
        viewModelScope.launch {
            val count = repository.flushPendingSync()
            _statusMessage.value = if (count > 0) "Synced $count item(s) to cloud." else "All items already synced."
        }
    }

    override fun onCleared() {
        super.onCleared()
        cancelCloudListenersForSignOut()
        voiceEngine.release()
        networkMonitor.unregister()
    }

    companion object {
        fun provideFactory(
            context: Context,
            userId: String
        ): ViewModelProvider.Factory = viewModelFactory {
            initializer {
                val app = context.applicationContext
                val repo = if (userId.isBlank()) null else WorkspaceRepository(app, userId)
                WorkspaceViewModel(
                    appContext = app,
                    userId = userId,
                    repository = repo,
                    aiService = GeminiStudioService(),
                    themePrefs = ThemePreferences(app),
                    networkMonitor = NetworkMonitor(app),
                    voiceEngine = VoiceEngine(app)
                )
            }
        }
    }
}
