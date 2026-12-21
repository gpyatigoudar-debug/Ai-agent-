package com.example.data.local

import androidx.room.Entity
import androidx.room.Index
import androidx.room.PrimaryKey

enum class EntryType { TEXT, IMAGE, VOICE, QUESTION }

enum class EntryStatus { OPEN, ANSWERED, ARCHIVED }

@Entity(tableName = "folders")
data class FolderEntity(
    @PrimaryKey val id: String,
    val userId: String,
    val name: String,
    val colorHex: String,
    val createdAtMillis: Long = System.currentTimeMillis(),
    val updatedAtMillis: Long = System.currentTimeMillis(),
    val syncedToCloud: Boolean = false
)

@Entity(
    tableName = "entries",
    indices = [
        Index(value = ["userId", "createdAtMillis"]),
        Index(value = ["folderId"]),
        Index(value = ["entryType"])
    ]
)
data class EntryEntity(
    @PrimaryKey val id: String,
    val userId: String,
    val entryType: String,
    val title: String,
    val prompt: String,
    val outputText: String,
    val modelUsed: String,
    val folderId: String? = null,
    val tagsCsv: String = "",
    val category: String = "General",
    val localMediaPath: String? = null,
    val aspectRatio: String? = null,
    val imageSize: String? = null,
    val latencyMs: Long = 0L,
    val shareId: String? = null,
    val starred: Boolean = false,
    val status: String = EntryStatus.ANSWERED.name,
    val createdAtMillis: Long = System.currentTimeMillis(),
    val updatedAtMillis: Long = System.currentTimeMillis(),
    val syncedToCloud: Boolean = false
) {
    fun tagsList(): List<String> =
        tagsCsv.split(",").map { it.trim() }.filter { it.isNotEmpty() }.take(10)

    fun typeEnum(): EntryType =
        EntryType.entries.firstOrNull { it.name == entryType } ?: EntryType.TEXT

    fun statusEnum(): EntryStatus =
        EntryStatus.entries.firstOrNull { it.name == status } ?: EntryStatus.ANSWERED
}

@Entity(
    tableName = "chat_messages",
    indices = [Index(value = ["sessionId", "timestampMillis"])]
)
data class ChatMessageEntity(
    @PrimaryKey val id: String,
    val sessionId: String,
    val userId: String,
    val role: String, // "user" or "model"
    val text: String,
    val modelUsed: String = "",
    val localImagePath: String? = null,
    val latencyMs: Long = 0L,
    val isThinking: Boolean = false,
    val timestampMillis: Long = System.currentTimeMillis()
)
