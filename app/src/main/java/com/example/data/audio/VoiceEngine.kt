package com.example.data.audio

import android.annotation.SuppressLint
import android.content.Context
import android.content.Intent
import android.media.AudioFormat
import android.media.AudioRecord
import android.media.MediaRecorder
import android.os.Bundle
import android.speech.RecognitionListener
import android.speech.RecognizerIntent
import android.speech.SpeechRecognizer
import android.speech.tts.TextToSpeech
import android.speech.tts.UtteranceProgressListener
import android.speech.tts.Voice
import android.util.Log
import com.example.data.VoiceProfile
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch
import java.io.File
import java.util.Locale
import java.util.UUID
import kotlin.math.log10
import kotlin.math.sqrt

private const val TAG = "VoiceEngine"

data class VoiceCheckMetrics(
    val active: Boolean = false,
    val levelDb: Float = -60f,
    val normalizedLevel: Float = 0f,
    val peakLevel: Float = 0f,
    val statusText: String = "Tap Run Check to test microphone & voice synthesis offline.",
    val micHealthy: Boolean = false,
    val ttsReady: Boolean = false
)

data class ReaderState(
    val isReading: Boolean = false,
    val sentences: List<String> = emptyList(),
    val currentIndex: Int = 0
)

class VoiceEngine(private val context: Context) {

    private var tts: TextToSpeech? = null
    private var speechRecognizer: SpeechRecognizer? = null
    private var audioRecordJob: Job? = null
    private var readerActive = false
    private var readerSentences: List<String> = emptyList()
    private var readerRate: Float = 1.0f
    private var readerPitch: Float = 1.0f
    private var readerProfile: VoiceProfile = VoiceProfile.GIRL

    private val _ttsReady = MutableStateFlow(false)
    val ttsReady: StateFlow<Boolean> = _ttsReady.asStateFlow()

    private val _isSpeaking = MutableStateFlow(false)
    val isSpeaking: StateFlow<Boolean> = _isSpeaking.asStateFlow()

    private val _speechWordPulse = MutableStateFlow(0f)
    val speechWordPulse: StateFlow<Float> = _speechWordPulse.asStateFlow()

    private val _isListening = MutableStateFlow(false)
    val isListening: StateFlow<Boolean> = _isListening.asStateFlow()

    private val _liveTranscript = MutableStateFlow("")
    val liveTranscript: StateFlow<String> = _liveTranscript.asStateFlow()

    private val _voiceCheck = MutableStateFlow(VoiceCheckMetrics())
    val voiceCheck: StateFlow<VoiceCheckMetrics> = _voiceCheck.asStateFlow()

    private val _readerState = MutableStateFlow(ReaderState())
    val readerState: StateFlow<ReaderState> = _readerState.asStateFlow()

    private val _lastError = MutableStateFlow<String?>(null)
    val lastError: StateFlow<String?> = _lastError.asStateFlow()

    init {
        initTts()
    }

    private fun initTts() {
        try {
            tts = TextToSpeech(context.applicationContext) { status ->
                val ready = status == TextToSpeech.SUCCESS
                if (ready) {
                    tts?.language = Locale.getDefault()
                    attachDefaultProgressListener()
                }
                _ttsReady.value = ready
                _voiceCheck.value = _voiceCheck.value.copy(ttsReady = ready)
            }
        } catch (e: Exception) {
            Log.e(TAG, "TTS init failed", e)
            _ttsReady.value = false
        }
    }

    private fun attachDefaultProgressListener() {
        tts?.setOnUtteranceProgressListener(object : UtteranceProgressListener() {
            override fun onStart(utteranceId: String?) {
                _isSpeaking.value = true
                _speechWordPulse.value = 0.8f
                if (utteranceId != null && utteranceId.startsWith("rdr_")) {
                    val idx = utteranceId.removePrefix("rdr_").substringBefore("_").toIntOrNull()
                    if (idx != null) {
                        _readerState.value = _readerState.value.copy(
                            isReading = true,
                            currentIndex = idx
                        )
                    }
                }
            }

            override fun onRangeStart(utteranceId: String?, start: Int, end: Int, frame: Int) {
                super.onRangeStart(utteranceId, start, end, frame)
                val len = (end - start).coerceIn(1, 12)
                _speechWordPulse.value = (0.45f + (len / 12f) * 0.55f).coerceIn(0.45f, 1f)
            }

            override fun onDone(utteranceId: String?) {
                _speechWordPulse.value = 0f
                if (utteranceId != null && utteranceId.startsWith("rdr_") && readerActive) {
                    val idx = utteranceId.removePrefix("rdr_").substringBefore("_").toIntOrNull() ?: 0
                    val next = idx + 1
                    if (next < readerSentences.size) {
                        speakReaderSentence(next)
                    } else {
                        readerActive = false
                        _isSpeaking.value = false
                        _readerState.value = _readerState.value.copy(isReading = false)
                    }
                } else {
                    _isSpeaking.value = false
                }
            }

            @Deprecated("Deprecated in Java")
            override fun onError(utteranceId: String?) {
                _speechWordPulse.value = 0f
                _isSpeaking.value = false
                if (utteranceId != null && utteranceId.startsWith("rdr_")) {
                    readerActive = false
                    _readerState.value = _readerState.value.copy(isReading = false)
                }
            }
        })
    }

    private fun applyVoiceProfile(profile: VoiceProfile, rate: Float, pitch: Float) {
        val engine = tts ?: return
        engine.setSpeechRate(rate.coerceIn(0.6f, 2.0f))
        engine.setPitch(pitch.coerceIn(0.55f, 1.80f))
        try {
            val available: List<Voice> = engine.voices?.toList().orEmpty()
            if (available.isNotEmpty()) {
                val lang = Locale.getDefault().language.lowercase()
                val sameLang = available.filter { it.locale.language.lowercase() == lang && !it.isNetworkConnectionRequired }
                    .ifEmpty { available.filter { it.locale.language.lowercase() == lang } }
                    .ifEmpty { available }
                val femaleTokens = listOf("female", "woman", "girl", "sfg", "tpc", "iob", "samantha", "zira", "aria", "jenny", "karen", "moira", "tessa", "victoria", "eva")
                val maleTokens = listOf("male", "man", "boy", "iom", "tpd", "rjs", "david", "daniel", "alex", "mark", "guy", "fred", "oliver", "george", "arthur")
                val desiredTokens = if (profile.preferFemale) femaleTokens else maleTokens
                val oppositeTokens = if (profile.preferFemale) maleTokens else femaleTokens
                val matched = sameLang.firstOrNull { v ->
                    val name = v.name.lowercase()
                    desiredTokens.any { name.contains(it) } && oppositeTokens.none { name.contains(it) }
                } ?: sameLang.firstOrNull { v ->
                    val name = v.name.lowercase()
                    desiredTokens.any { name.contains(it) }
                } ?: sameLang.firstOrNull()
                if (matched != null) {
                    engine.voice = matched
                }
            }
        } catch (e: Exception) {
            Log.w(TAG, "Voice profile selection fallback", e)
        }
    }

    private fun chunkTextForTts(text: String): List<String> {
        val raw = text.split(Regex("(?<=[.!?\\n])\\s+"))
            .map { it.trim() }
            .filter { it.isNotEmpty() }
        val maxChunk = 3000
        return buildList {
            for (s in raw) {
                if (s.length <= maxChunk) {
                    add(s)
                } else {
                    var start = 0
                    while (start < s.length) {
                        val end = (start + maxChunk).coerceAtMost(s.length)
                        add(s.substring(start, end))
                        start = end
                    }
                }
            }
        }
    }

    fun startLongTextReader(
        text: String,
        rate: Float = 1.0f,
        pitch: Float = 1.0f,
        startIndex: Int = 0,
        profile: VoiceProfile = VoiceProfile.GIRL
    ) {
        if (!_ttsReady.value || text.isBlank()) {
            _lastError.value = if (!_ttsReady.value) "Speech engine unavailable on this device." else null
            return
        }
        val chunks = chunkTextForTts(text)
        if (chunks.isEmpty()) return
        readerSentences = chunks
        readerRate = rate.coerceIn(0.6f, 2.0f)
        readerPitch = pitch.coerceIn(0.55f, 1.80f)
        readerProfile = profile
        readerActive = true
        attachDefaultProgressListener()
        val safeIdx = startIndex.coerceIn(0, chunks.lastIndex)
        _readerState.value = ReaderState(isReading = true, sentences = chunks, currentIndex = safeIdx)
        speakReaderSentence(safeIdx)
    }

    fun jumpToReaderSentence(index: Int) {
        if (readerSentences.isEmpty()) return
        val safeIdx = index.coerceIn(0, readerSentences.lastIndex)
        readerActive = true
        attachDefaultProgressListener()
        _readerState.value = ReaderState(isReading = true, sentences = readerSentences, currentIndex = safeIdx)
        speakReaderSentence(safeIdx)
    }

    private fun speakReaderSentence(index: Int) {
        val sentence = readerSentences.getOrNull(index) ?: return
        applyVoiceProfile(readerProfile, readerRate, readerPitch)
        val uttId = "rdr_${index}_${System.currentTimeMillis()}"
        tts?.speak(sentence, TextToSpeech.QUEUE_FLUSH, null, uttId)
        _isSpeaking.value = true
    }

    fun speak(
        text: String,
        rate: Float = 1.0f,
        pitch: Float = 1.0f,
        profile: VoiceProfile = VoiceProfile.GIRL
    ) {
        if (!_ttsReady.value || text.isBlank()) {
            _lastError.value = if (!_ttsReady.value) "Speech engine unavailable on this device." else null
            return
        }
        _lastError.value = null
        readerActive = false
        attachDefaultProgressListener()
        applyVoiceProfile(profile, rate, pitch)
        val chunks = chunkTextForTts(text)
        chunks.forEachIndexed { idx, chunk ->
            val mode = if (idx == 0) TextToSpeech.QUEUE_FLUSH else TextToSpeech.QUEUE_ADD
            tts?.speak(chunk, mode, null, "spk_${UUID.randomUUID()}")
        }
        _isSpeaking.value = true
    }

    fun stopSpeaking() {
        readerActive = false
        tts?.stop()
        _isSpeaking.value = false
        _speechWordPulse.value = 0f
        _readerState.value = _readerState.value.copy(isReading = false)
    }

    fun synthesizeToWavFile(
        text: String,
        rate: Float = 1.0f,
        pitch: Float = 1.0f,
        profile: VoiceProfile = VoiceProfile.GIRL,
        onComplete: (File?) -> Unit
    ) {
        if (!_ttsReady.value || text.isBlank()) {
            onComplete(null)
            return
        }
        val dir = File(context.filesDir, "generated_media").apply { mkdirs() }
        val outFile = File(dir, "aether_voice_${System.currentTimeMillis()}.wav")
        val uttId = "wav_${UUID.randomUUID()}"
        applyVoiceProfile(profile, rate, pitch)
        tts?.setOnUtteranceProgressListener(object : UtteranceProgressListener() {
            override fun onStart(utteranceId: String?) {
                _isSpeaking.value = true
            }

            override fun onDone(utteranceId: String?) {
                _isSpeaking.value = false
                _speechWordPulse.value = 0f
                if (utteranceId == uttId) onComplete(outFile.takeIf { it.exists() })
            }

            @Deprecated("Deprecated in Java")
            override fun onError(utteranceId: String?) {
                _isSpeaking.value = false
                _speechWordPulse.value = 0f
                if (utteranceId == uttId) onComplete(null)
            }
        })
        val res = tts?.synthesizeToFile(text.take(3500), null, outFile, uttId)
        if (res != TextToSpeech.SUCCESS) {
            onComplete(null)
        }
    }

    fun startListening(onFinalResult: (String) -> Unit) {
        _lastError.value = null
        if (!SpeechRecognizer.isRecognitionAvailable(context)) {
            _lastError.value = "Speech recognition service is unavailable on this device."
            return
        }
        stopListening()
        try {
            val sr = SpeechRecognizer.createSpeechRecognizer(context)
            speechRecognizer = sr
            sr.setRecognitionListener(object : RecognitionListener {
                override fun onReadyForSpeech(params: Bundle?) {
                    _isListening.value = true
                    _liveTranscript.value = ""
                }

                override fun onBeginningOfSpeech() {}
                override fun onRmsChanged(rmsdB: Float) {
                    val norm = ((rmsdB + 2f) / 12f).coerceIn(0f, 1f)
                    _voiceCheck.value = _voiceCheck.value.copy(
                        normalizedLevel = norm,
                        levelDb = rmsdB - 45f,
                        peakLevel = maxOf(_voiceCheck.value.peakLevel, norm)
                    )
                }

                override fun onBufferReceived(buffer: ByteArray?) {}
                override fun onEndOfSpeech() {
                    _isListening.value = false
                }

                override fun onError(error: Int) {
                    _isListening.value = false
                    if (error != SpeechRecognizer.ERROR_NO_MATCH &&
                        error != SpeechRecognizer.ERROR_SPEECH_TIMEOUT
                    ) {
                        _lastError.value = "Voice input error code $error"
                    }
                }

                override fun onResults(results: Bundle?) {
                    _isListening.value = false
                    val text = results
                        ?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)
                        ?.firstOrNull()
                        .orEmpty()
                    if (text.isNotBlank()) {
                        _liveTranscript.value = text
                        onFinalResult(text)
                    }
                }

                override fun onPartialResults(partialResults: Bundle?) {
                    val text = partialResults
                        ?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)
                        ?.firstOrNull()
                        .orEmpty()
                    if (text.isNotBlank()) _liveTranscript.value = text
                }

                override fun onEvent(eventType: Int, params: Bundle?) {}
            })

            val intent = Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH).apply {
                putExtra(
                    RecognizerIntent.EXTRA_LANGUAGE_MODEL,
                    RecognizerIntent.LANGUAGE_MODEL_FREE_FORM
                )
                putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, true)
                putExtra(RecognizerIntent.EXTRA_LANGUAGE, Locale.getDefault())
            }
            sr.startListening(intent)
        } catch (e: Exception) {
            Log.e(TAG, "Failed starting SpeechRecognizer", e)
            _isListening.value = false
            _lastError.value = e.localizedMessage ?: "Could not start voice listening."
        }
    }

    fun stopListening() {
        try {
            speechRecognizer?.stopListening()
            speechRecognizer?.destroy()
        } catch (_: Exception) {
        }
        speechRecognizer = null
        _isListening.value = false
    }

    @SuppressLint("MissingPermission")
    fun startMicCheck(scope: CoroutineScope) {
        stopMicCheck()
        _lastError.value = null
        audioRecordJob = scope.launch(Dispatchers.IO) {
            val sampleRate = 16_000
            val minBuf = AudioRecord.getMinBufferSize(
                sampleRate,
                AudioFormat.CHANNEL_IN_MONO,
                AudioFormat.ENCODING_PCM_16BIT
            ).coerceAtLeast(1024)

            val recorder = try {
                AudioRecord(
                    MediaRecorder.AudioSource.MIC,
                    sampleRate,
                    AudioFormat.CHANNEL_IN_MONO,
                    AudioFormat.ENCODING_PCM_16BIT,
                    minBuf
                )
            } catch (e: Exception) {
                Log.e(TAG, "AudioRecord creation failed", e)
                _voiceCheck.value = _voiceCheck.value.copy(
                    active = false,
                    micHealthy = false,
                    statusText = "Microphone unavailable: ${e.localizedMessage ?: "Check permission"}"
                )
                return@launch
            }

            if (recorder.state != AudioRecord.STATE_INITIALIZED) {
                recorder.release()
                _voiceCheck.value = _voiceCheck.value.copy(
                    active = false,
                    micHealthy = false,
                    statusText = "Mic hardware could not initialize."
                )
                return@launch
            }

            val buffer = ShortArray(minBuf / 2)
            var peak = 0f
            try {
                recorder.startRecording()
                _voiceCheck.value = _voiceCheck.value.copy(
                    active = true,
                    peakLevel = 0f,
                    micHealthy = false,
                    statusText = "Listening locally… Speak a phrase to verify levels."
                )
                while (isActive) {
                    val read = recorder.read(buffer, 0, buffer.size)
                    if (read > 0) {
                        var sum = 0.0
                        for (i in 0 until read) {
                            val s = buffer[i].toDouble()
                            sum += s * s
                        }
                        val rms = sqrt(sum / read).coerceAtLeast(1.0)
                        val db = (20.0 * log10(rms / 32767.0)).toFloat().coerceIn(-60f, 0f)
                        val norm = ((db + 55f) / 50f).coerceIn(0f, 1f)
                        if (norm > peak) peak = norm
                        val healthy = peak > 0.22f
                        _voiceCheck.value = _voiceCheck.value.copy(
                            active = true,
                            levelDb = db,
                            normalizedLevel = norm,
                            peakLevel = peak,
                            micHealthy = healthy,
                            statusText = if (healthy) {
                                "Signal verified! Microphone and offline voice ready."
                            } else {
                                "Signal low (${db.toInt()} dB) — speak closer to mic."
                            }
                        )
                    }
                    delay(60L)
                }
            } catch (e: Exception) {
                Log.e(TAG, "Mic check loop error", e)
            } finally {
                try {
                    recorder.stop()
                } catch (_: Exception) {
                }
                recorder.release()
                _voiceCheck.value = _voiceCheck.value.copy(active = false, normalizedLevel = 0f)
            }
        }
    }

    fun stopMicCheck() {
        audioRecordJob?.cancel()
        audioRecordJob = null
        _voiceCheck.value = _voiceCheck.value.copy(active = false, normalizedLevel = 0f)
    }

    fun clearError() {
        _lastError.value = null
    }

    fun release() {
        stopMicCheck()
        stopListening()
        stopSpeaking()
        tts?.shutdown()
        tts = null
    }
}
