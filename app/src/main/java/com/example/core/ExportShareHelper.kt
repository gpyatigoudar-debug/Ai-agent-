package com.example.core

import android.content.ClipData
import android.content.ClipboardManager
import android.content.ContentValues
import android.content.Context
import android.content.Intent
import android.os.Build
import android.os.Environment
import android.provider.MediaStore
import androidx.core.content.FileProvider
import com.example.data.local.EntryEntity
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

enum class ExportFormat(val extension: String, val mimeType: String, val label: String) {
    MARKDOWN("md", "text/markdown", "Markdown"),
    TEXT("txt", "text/plain", "Plain Text"),
    JSON("json", "application/json", "JSON"),
    CSV("csv", "text/csv", "CSV"),
}

object ExportShareHelper {

    private fun exportsDir(context: Context): File =
        File(context.cacheDir, "exports").apply { mkdirs() }

    private fun safeFileName(title: String, ext: String): String {
        val slug = title.lowercase(Locale.US)
            .replace(Regex("[^a-z0-9]+"), "_")
            .trim('_')
            .take(40)
            .ifBlank { "aether_export" }
        val ts = SimpleDateFormat("yyyyMMdd_HHmmss", Locale.US).format(Date())
        return "${slug}_$ts.$ext"
    }

    fun copyToClipboard(context: Context, label: String, text: String) {
        val cm = context.getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager
        cm.setPrimaryClip(ClipData.newPlainText(label, text))
    }

    fun shareText(context: Context, subject: String, text: String) {
        val intent = Intent(Intent.ACTION_SEND).apply {
            type = "text/plain"
            putExtra(Intent.EXTRA_SUBJECT, subject)
            putExtra(Intent.EXTRA_TEXT, text)
        }
        context.startActivity(Intent.createChooser(intent, "Share via"))
    }

    fun exportFile(context: Context, title: String, content: String, format: ExportFormat) {
        val file = File(exportsDir(context), safeFileName(title, format.extension))
        file.writeText(content)
        val uri = FileProvider.getUriForFile(
            context,
            "${context.packageName}.fileprovider",
            file
        )
        val intent = Intent(Intent.ACTION_SEND).apply {
            type = format.mimeType
            putExtra(Intent.EXTRA_SUBJECT, title)
            putExtra(Intent.EXTRA_STREAM, uri)
            addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
        }
        context.startActivity(Intent.createChooser(intent, "Export ${format.label}"))
    }

    fun shareExistingFile(context: Context, file: File, mimeType: String, title: String) {
        if (!file.exists()) return
        val uri = FileProvider.getUriForFile(
            context,
            "${context.packageName}.fileprovider",
            file
        )
        val intent = Intent(Intent.ACTION_SEND).apply {
            type = mimeType
            putExtra(Intent.EXTRA_SUBJECT, title)
            putExtra(Intent.EXTRA_STREAM, uri)
            addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
        }
        context.startActivity(Intent.createChooser(intent, "Export $title"))
    }

    fun saveTextToDownloads(
        context: Context,
        title: String,
        content: String,
        format: ExportFormat
    ): Result<String> = saveBytesToDownloads(
        context = context,
        fileName = safeFileName(title, format.extension),
        mimeType = format.mimeType,
        bytes = content.toByteArray(Charsets.UTF_8)
    )

    fun saveExistingFileToDownloads(
        context: Context,
        sourceFile: File,
        mimeType: String,
        title: String,
        extension: String
    ): Result<String> {
        if (!sourceFile.exists()) {
            return Result.failure(IllegalStateException("File not found."))
        }
        return saveBytesToDownloads(
            context = context,
            fileName = safeFileName(title, extension),
            mimeType = mimeType,
            bytes = sourceFile.readBytes()
        )
    }

    /**
     * Combines the bundled web/ HTML, CSS, JS, and SVG icon into a single self-contained
     * website file and writes it directly into Downloads/AetherStudio/ with zero extra steps.
     */
    fun saveWebsiteHtmlToDownloads(context: Context): Result<String> = runCatching {
        val html = context.assets.open("index.html").bufferedReader(Charsets.UTF_8).use { it.readText() }
        val css = context.assets.open("styles.css").bufferedReader(Charsets.UTF_8).use { it.readText() }
        val js = context.assets.open("app.js").bufferedReader(Charsets.UTF_8).use { it.readText() }
        val proJs = runCatching {
            context.assets.open("studio_pro.js").bufferedReader(Charsets.UTF_8).use { it.readText() }
        }.getOrDefault("")
        val songJs = runCatching {
            context.assets.open("song_voices.js").bufferedReader(Charsets.UTF_8).use { it.readText() }
        }.getOrDefault("")
        val songAiJs = runCatching {
            context.assets.open("song_ai_models.js").bufferedReader(Charsets.UTF_8).use { it.readText() }
        }.getOrDefault("")
        val s3dJs = runCatching {
            context.assets.open("studio_3d.js").bufferedReader(Charsets.UTF_8).use { it.readText() }
        }.getOrDefault("")
        val s3dAiJs = runCatching {
            context.assets.open("studio_3d_ai.js").bufferedReader(Charsets.UTF_8).use { it.readText() }
        }.getOrDefault("")
        val gameGenJs = runCatching {
            context.assets.open("game_gen.js").bufferedReader(Charsets.UTF_8).use { it.readText() }
        }.getOrDefault("")
        val svg = runCatching {
            context.assets.open("icon.svg").bufferedReader(Charsets.UTF_8).use { it.readText() }
        }.getOrDefault("")
        val bustBytes = runCatching {
            context.assets.open("avatar_bust.png").use { it.readBytes() }
        }.getOrNull()
        val jsWithAvatar = if (bustBytes != null) {
            val b64 = android.util.Base64.encodeToString(bustBytes, android.util.Base64.NO_WRAP)
            js.replace("./avatar_bust.png", "data:image/png;base64,$b64")
        } else {
            js
        }

        var combined = html
            .replace("""<link rel="stylesheet" href="./styles.css" />""", "<style>\n$css\n</style>")
            .replace("""<link rel="stylesheet" href="./styles.css">""", "<style>\n$css\n</style>")
            .replace("""<link rel="manifest" href="./manifest.json" />""", "")
            .replace("""<link rel="manifest" href="./manifest.json">""", "")
            .replace("""<script src="./app.js"></script>""", "<script>\n$jsWithAvatar\n</script>")
            .replace("""<script src="./studio_pro.js"></script>""", if (proJs.isNotBlank()) "<script>\n$proJs\n</script>" else "")
            .replace("""<script src="./song_voices.js"></script>""", if (songJs.isNotBlank()) "<script>\n$songJs\n</script>" else "")
            .replace("""<script src="./song_ai_models.js"></script>""", if (songAiJs.isNotBlank()) "<script>\n$songAiJs\n</script>" else "")
            .replace("""<script src="./studio_3d.js"></script>""", if (s3dJs.isNotBlank()) "<script>\n$s3dJs\n</script>" else "")
            .replace("""<script src="./studio_3d_ai.js"></script>""", if (s3dAiJs.isNotBlank()) "<script>\n$s3dAiJs\n</script>" else "")
            .replace("""<script src="./game_gen.js"></script>""", if (gameGenJs.isNotBlank()) "<script>\n$gameGenJs\n</script>" else "")

        if (svg.isNotBlank()) {
            val encoded = android.util.Base64.encodeToString(
                svg.toByteArray(Charsets.UTF_8),
                android.util.Base64.NO_WRAP
            )
            combined = combined.replace("./icon.svg", "data:image/svg+xml;base64,$encoded")
        }

        val fileName = safeFileName("AetherStudio_Website", "html")
        saveBytesToDownloads(
            context = context,
            fileName = fileName,
            mimeType = "text/html",
            bytes = combined.toByteArray(Charsets.UTF_8)
        ).getOrThrow()
    }

    private fun saveBytesToDownloads(
        context: Context,
        fileName: String,
        mimeType: String,
        bytes: ByteArray
    ): Result<String> = runCatching {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            val values = ContentValues().apply {
                put(MediaStore.Downloads.DISPLAY_NAME, fileName)
                put(MediaStore.Downloads.MIME_TYPE, mimeType)
                put(MediaStore.Downloads.RELATIVE_PATH, "${Environment.DIRECTORY_DOWNLOADS}/AetherStudio")
                put(MediaStore.Downloads.IS_PENDING, 1)
            }
            val resolver = context.contentResolver
            val uri = resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values)
                ?: error("Could not create file in Downloads.")
            resolver.openOutputStream(uri)?.use { out ->
                out.write(bytes)
                out.flush()
            } ?: error("Could not open Downloads output stream.")
            values.clear()
            values.put(MediaStore.Downloads.IS_PENDING, 0)
            resolver.update(uri, values, null, null)
            "Downloads/AetherStudio/$fileName"
        } else {
            val dir = File(
                context.getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS) ?: context.filesDir,
                "AetherStudio"
            ).apply { mkdirs() }
            val outFile = File(dir, fileName)
            outFile.writeBytes(bytes)
            outFile.absolutePath
        }
    }

    fun formatEntry(entry: EntryEntity, format: ExportFormat): String {
        val dateStr = SimpleDateFormat("yyyy-MM-dd HH:mm", Locale.US).format(Date(entry.createdAtMillis))
        val tags = entry.tagsCsv.split(",").map { it.trim() }.filter { it.isNotEmpty() }
        return when (format) {
            ExportFormat.MARKDOWN -> buildString {
                appendLine("# ${entry.title}")
                appendLine()
                appendLine("- **Type:** ${entry.entryType}")
                appendLine("- **Model:** `${entry.modelUsed}`")
                appendLine("- **Category:** ${entry.category}")
                appendLine("- **Created:** $dateStr")
                if (tags.isNotEmpty()) appendLine("- **Tags:** ${tags.joinToString(", ") { "#$it" }}")
                if (!entry.shareId.isNullOrBlank()) {
                    appendLine("- **Share Link:** https://aether.studio/s/${entry.shareId}")
                }
                appendLine()
                appendLine("## Prompt")
                appendLine(entry.prompt)
                appendLine()
                appendLine("## Output")
                appendLine(entry.outputText)
            }
            ExportFormat.TEXT -> buildString {
                appendLine("${entry.title} (${entry.entryType})")
                appendLine("Date: $dateStr | Model: ${entry.modelUsed}")
                if (tags.isNotEmpty()) appendLine("Tags: ${tags.joinToString(", ")}")
                appendLine("--- PROMPT ---")
                appendLine(entry.prompt)
                appendLine("--- OUTPUT ---")
                appendLine(entry.outputText)
            }
            ExportFormat.JSON -> JSONObject().apply {
                put("id", entry.id)
                put("entryType", entry.entryType)
                put("title", entry.title)
                put("prompt", entry.prompt)
                put("outputText", entry.outputText)
                put("modelUsed", entry.modelUsed)
                put("category", entry.category)
                put("tags", JSONArray(tags))
                put("status", entry.status)
                put("latencyMs", entry.latencyMs)
                put("shareLink", entry.shareId?.let { "https://aether.studio/s/$it" } ?: JSONObject.NULL)
                put("createdAt", dateStr)
            }.toString(2)
            ExportFormat.CSV -> {
                fun esc(v: String) = "\"${v.replace("\"", "\"\"").replace("\n", " ")}\""
                buildString {
                    appendLine("id,type,title,category,tags,model,status,latencyMs,prompt,output,createdAt")
                    appendLine(
                        listOf(
                            entry.id, entry.entryType, entry.title, entry.category,
                            tags.joinToString(";"), entry.modelUsed, entry.status,
                            entry.latencyMs.toString(), entry.prompt, entry.outputText, dateStr
                        ).joinToString(",") { esc(it) }
                    )
                }
            }
        }
    }

    fun formatBundle(entries: List<EntryEntity>, format: ExportFormat): String {
        return when (format) {
            ExportFormat.JSON -> JSONArray().apply {
                entries.forEach { entry ->
                    put(JSONObject(formatEntry(entry, ExportFormat.JSON)))
                }
            }.toString(2)
            ExportFormat.CSV -> {
                fun esc(v: String) = "\"${v.replace("\"", "\"\"").replace("\n", " ")}\""
                buildString {
                    appendLine("id,type,title,category,tags,model,status,latencyMs,prompt,output,createdAt")
                    entries.forEach { entry ->
                        val dateStr = SimpleDateFormat("yyyy-MM-dd HH:mm", Locale.US)
                            .format(Date(entry.createdAtMillis))
                        appendLine(
                            listOf(
                                entry.id, entry.entryType, entry.title, entry.category,
                                entry.tagsCsv, entry.modelUsed, entry.status,
                                entry.latencyMs.toString(), entry.prompt, entry.outputText, dateStr
                            ).joinToString(",") { esc(it) }
                        )
                    }
                }
            }
            ExportFormat.MARKDOWN -> entries.joinToString("\n\n---\n\n") {
                formatEntry(it, ExportFormat.MARKDOWN)
            }
            ExportFormat.TEXT -> entries.joinToString("\n\n========================\n\n") {
                formatEntry(it, ExportFormat.TEXT)
            }
        }
    }
}
