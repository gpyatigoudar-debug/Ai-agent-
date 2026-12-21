package com.example.data.ai

import android.graphics.Bitmap
import android.util.Log
import com.google.firebase.Firebase
import com.google.firebase.ai.GenerativeModel
import com.google.firebase.ai.ai
import com.google.firebase.ai.type.AspectRatio
import com.google.firebase.ai.type.ImageConfig
import com.google.firebase.ai.type.ImagePart
import com.google.firebase.ai.type.ImageSize
import com.google.firebase.ai.type.QuotaExceededException
import com.google.firebase.ai.type.RequestTimeoutException
import com.google.firebase.ai.type.ResponseModality
import com.google.firebase.ai.type.Schema
import com.google.firebase.ai.type.ServerException
import com.google.firebase.ai.type.ThinkingLevel
import com.google.firebase.ai.type.content
import com.google.firebase.ai.type.generationConfig
import com.google.firebase.ai.type.thinkingConfig
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.TimeoutCancellationException
import kotlinx.coroutines.currentCoroutineContext
import kotlinx.coroutines.ensureActive
import kotlinx.coroutines.withTimeout
import org.json.JSONObject

private const val TAG = "GeminiStudioService"
private const val PRIMARY_TIMEOUT_MS = 25_000L
private const val FALLBACK_TIMEOUT_MS = 35_000L
private const val IMAGE_TIMEOUT_MS = 60_000L

private val TRANSIENT_HTTP_REGEX = Regex("\\b(?:429|503|504)\\b")
private val NON_TRANSIENT_HTTP_REGEX = Regex("\\b(?:400|401|403)\\b")
private val TRANSIENT_PHRASES = listOf(
    "unavailable",
    "overloaded",
    "high demand",
    "resource exhausted",
    "resource_exhausted",
    "quota",
    "rate limit",
    "too many requests",
    "deadline exceeded",
)

enum class ChatModelMode(
    val label: String,
    val subtitle: String,
    val modelName: String,
    val thinkingLevel: ThinkingLevel
) {
    BALANCED("Balanced", "Gemini Hydrogen · Low", "gemini-4-hydrogen", ThinkingLevel.LOW),
    DEEP("Deep Think", "Gemini Hydrogen · High", "gemini-4-hydrogen", ThinkingLevel.HIGH),
    FAST("Fast", "Flash-Lite · Minimal", "gemini-3.5-flash-lite", ThinkingLevel.MINIMAL),
}

enum class StudioPersona(val label: String, val systemInstruction: String) {
    GENERAL(
        "Studio Assistant",
        "You are Aether Studio, a crisp, helpful multimodal AI workspace assistant. Give structured, clear, concise answers."
    ),
    ARCHITECT(
        "Code Architect",
        "You are a senior software architect. Respond with modular, production-ready guidance, crisp trade-offs, and clean code."
    ),
    CREATIVE(
        "Creative Director",
        "You are a creative director and visual storyteller. Craft vivid concepts, hooks, scripts, and art direction prompts."
    ),
    SUPPORT(
        "Customer Lead",
        "You are a calm, empathetic customer support specialist. Answer questions directly with clear actionable steps."
    ),
    ANALYST(
        "Concise Analyst",
        "You are a sharp analytical strategist. Use bullet points, metrics, and executive summaries without fluff."
    ),
}

enum class StudioAspectRatio(val label: String, val apiValue: AspectRatio) {
    R_1_1("1:1", AspectRatio.SQUARE_1x1),
    R_2_3("2:3", AspectRatio.PORTRAIT_2x3),
    R_3_2("3:2", AspectRatio.LANDSCAPE_3x2),
    R_3_4("3:4", AspectRatio.PORTRAIT_3x4),
    R_4_3("4:3", AspectRatio.LANDSCAPE_4x3),
    R_9_16("9:16", AspectRatio.PORTRAIT_9x16),
    R_16_9("16:9", AspectRatio.LANDSCAPE_16x9),
    R_21_9("21:9", AspectRatio.LANDSCAPE_21x9),
}

enum class StudioImageSize(val label: String, val apiValue: ImageSize) {
    S_1K("1K", ImageSize.SIZE_1K),
    S_2K("2K", ImageSize.SIZE_2K),
    S_4K("4K", ImageSize.SIZE_4K),
}

data class ChatTurn(val role: String, val text: String)

data class CustomerAnswerResult(
    val answer: String,
    val category: String,
    val tags: List<String>,
    val modelUsed: String,
    val latencyMs: Long
)

data class ImageGenResult(
    val bitmap: Bitmap,
    val caption: String,
    val modelUsed: String,
    val latencyMs: Long
)

class GeminiStudioService {

    private fun buildTextModel(
        modelName: String,
        level: ThinkingLevel,
        systemInstruction: String
    ): GenerativeModel = Firebase.ai.generativeModel(
        modelName = modelName,
        generationConfig = generationConfig {
            thinkingConfig = thinkingConfig {
                thinkingLevel = level
            }
        },
        systemInstruction = content { text(systemInstruction) }
    )

    private fun isTransientFailure(e: Exception): Boolean {
        if (e is RequestTimeoutException || e is QuotaExceededException) return true
        if (e is ServerException) {
            val msg = e.message.orEmpty().lowercase()
            if ("app check" in msg || NON_TRANSIENT_HTTP_REGEX.containsMatchIn(msg)) return false
            return TRANSIENT_HTTP_REGEX.containsMatchIn(msg) ||
                TRANSIENT_PHRASES.any { it in msg }
        }
        return false
    }

    private suspend fun <T> runWithFallback(
        primary: GenerativeModel,
        fallback: GenerativeModel,
        primaryTimeoutMs: Long = PRIMARY_TIMEOUT_MS,
        block: suspend (GenerativeModel, String) -> T,
        primaryName: String,
        fallbackName: String
    ): Pair<T, String> {
        try {
            val result = withTimeout(primaryTimeoutMs) { block(primary, primaryName) }
            return result to primaryName
        } catch (e: TimeoutCancellationException) {
            currentCoroutineContext().ensureActive()
            Log.w(TAG, "Primary $primaryName timed out; falling back to $fallbackName", e)
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            if (!isTransientFailure(e)) throw e
            Log.w(TAG, "Primary $primaryName hit transient error; falling back to $fallbackName", e)
        }
        val result = withTimeout(FALLBACK_TIMEOUT_MS) { block(fallback, fallbackName) }
        return result to fallbackName
    }

    suspend fun streamChat(
        history: List<ChatTurn>,
        prompt: String,
        attachedImage: Bitmap?,
        mode: ChatModelMode,
        persona: StudioPersona,
        onChunk: (String) -> Unit
    ): Pair<String, String> {
        val primary = buildTextModel(mode.modelName, mode.thinkingLevel, persona.systemInstruction)
        val fallback = buildTextModel(
            "gemini-3.5-flash-lite",
            ThinkingLevel.MINIMAL,
            persona.systemInstruction
        )
        val sdkHistory = history.map { turn ->
            content(turn.role) { text(turn.text) }
        }
        val messageContent = content("user") {
            if (attachedImage != null) {
                image(scaleBitmapSafe(attachedImage, 1280))
            }
            text(prompt)
        }

        val timeoutMs = if (mode == ChatModelMode.DEEP) 45_000L else PRIMARY_TIMEOUT_MS
        val (fullText, modelUsed) = runWithFallback(
            primary = primary,
            fallback = fallback,
            primaryTimeoutMs = timeoutMs,
            primaryName = mode.modelName,
            fallbackName = "gemini-3.5-flash-lite",
            block = { model, _ ->
                val chat = model.startChat(history = sdkHistory)
                val sb = StringBuilder()
                chat.sendMessageStream(messageContent).collect { chunk ->
                    val delta = chunk.text
                    if (!delta.isNullOrEmpty()) {
                        sb.append(delta)
                        onChunk(sb.toString())
                    }
                }
                sb.toString()
            }
        )
        if (fullText.isBlank()) {
            throw IllegalStateException("Model returned an empty response.")
        }
        return fullText to modelUsed
    }

    suspend fun generateImage(
        prompt: String,
        aspectRatio: StudioAspectRatio,
        imageSize: StudioImageSize,
        referenceBitmap: Bitmap? = null
    ): ImageGenResult {
        val startMs = System.currentTimeMillis()
        val modelName = "gemini-nano-banana-2.1"
        val config = generationConfig {
            responseModalities = listOf(ResponseModality.IMAGE)
            imageConfig = ImageConfig.builder()
                .setAspectRatio(aspectRatio.apiValue)
                .setImageSize(imageSize.apiValue)
                .build()
        }
        val model = Firebase.ai.generativeModel(
            modelName = modelName,
            generationConfig = config
        )

        val response = withTimeout(IMAGE_TIMEOUT_MS) {
            if (referenceBitmap != null) {
                model.generateContent(
                    content {
                        image(scaleBitmapSafe(referenceBitmap, 1024))
                        text(prompt)
                    }
                )
            } else {
                model.generateContent(prompt)
            }
        }
        val imagePart = response.candidates.firstOrNull()
            ?.content?.parts?.filterIsInstance<ImagePart>()
            ?.firstOrNull()
        val bitmap = imagePart?.image
            ?: throw IllegalStateException("No image was returned by the model.")
        val latency = System.currentTimeMillis() - startMs
        return ImageGenResult(
            bitmap = bitmap,
            caption = prompt.trim().take(180),
            modelUsed = modelName,
            latencyMs = latency
        )
    }

    suspend fun answerCustomerQuestion(question: String): CustomerAnswerResult {
        val startMs = System.currentTimeMillis()
        val schema = Schema.obj(
            properties = mapOf(
                "answer" to Schema.string(description = "Clear, helpful, direct answer for the customer"),
                "category" to Schema.enumeration(
                    values = listOf("Product", "Billing", "Technical", "Security", "Onboarding"),
                    description = "Best matching support category"
                ),
                "tags" to Schema.array(
                    items = Schema.string(),
                    description = "2 to 4 short lowercase keyword tags"
                )
            )
        )
        fun qaConfig(level: ThinkingLevel) = generationConfig {
            responseMimeType = "application/json"
            responseSchema = schema
            maxOutputTokens = 4096
            thinkingConfig = thinkingConfig {
                thinkingLevel = level
            }
        }
        val primary = Firebase.ai.generativeModel(
            modelName = "gemini-4-hydrogen",
            generationConfig = qaConfig(ThinkingLevel.LOW)
        )
        val fallback = Firebase.ai.generativeModel(
            modelName = "gemini-3.5-flash-lite",
            generationConfig = qaConfig(ThinkingLevel.MINIMAL)
        )
        val prompt = "Answer this customer question clearly and classify it:\n$question"
        val (jsonStr, usedModel) = runWithFallback(
            primary = primary,
            fallback = fallback,
            primaryName = "gemini-4-hydrogen",
            fallbackName = "gemini-3.5-flash-lite",
            block = { model, _ ->
                val buffer = StringBuilder()
                model.generateContentStream(prompt).collect { chunk ->
                    buffer.append(chunk.text.orEmpty())
                }
                buffer.toString()
            }
        )
        if (jsonStr.isBlank()) {
            throw IllegalStateException("Model returned empty structured answer.")
        }
        val obj = JSONObject(jsonStr)
        val answer = obj.optString("answer", "").ifBlank { jsonStr }
        val category = obj.optString("category", "Product").ifBlank { "Product" }
        val tagsArr = obj.optJSONArray("tags")
        val tags = buildList {
            if (tagsArr != null) {
                for (i in 0 until minOf(tagsArr.length(), 4)) {
                    val t = tagsArr.optString(i).trim().lowercase().take(24)
                    if (t.isNotEmpty()) add(t)
                }
            }
        }
        return CustomerAnswerResult(
            answer = answer,
            category = category,
            tags = tags.ifEmpty { listOf("support") },
            modelUsed = usedModel,
            latencyMs = System.currentTimeMillis() - startMs
        )
    }

    suspend fun rewriteForVoiceScript(text: String): Pair<String, String> {
        val primary = buildTextModel(
            "gemini-4-hydrogen",
            ThinkingLevel.LOW,
            "Rewrite the input into a natural, expressive spoken narration script without markdown symbols."
        )
        val fallback = buildTextModel(
            "gemini-3.5-flash-lite",
            ThinkingLevel.MINIMAL,
            "Rewrite the input into a natural, expressive spoken narration script without markdown symbols."
        )
        return runWithFallback(
            primary = primary,
            fallback = fallback,
            primaryName = "gemini-4-hydrogen",
            fallbackName = "gemini-3.5-flash-lite",
            block = { model, _ ->
                val sb = StringBuilder()
                model.generateContentStream(text).collect { chunk ->
                    sb.append(chunk.text.orEmpty())
                }
                sb.toString()
            }
        )
    }

    private fun scaleBitmapSafe(bitmap: Bitmap, maxDim: Int): Bitmap {
        val largest = maxOf(bitmap.width, bitmap.height)
        if (largest <= maxDim) return bitmap
        val ratio = maxDim.toFloat() / largest.toFloat()
        val w = (bitmap.width * ratio).toInt().coerceAtLeast(1)
        val h = (bitmap.height * ratio).toInt().coerceAtLeast(1)
        return Bitmap.createScaledBitmap(bitmap, w, h, true)
    }
}
