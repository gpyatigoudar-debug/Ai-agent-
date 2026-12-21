package com.example.data.remote

import androidx.annotation.Keep
import com.google.firebase.Timestamp
import com.google.firebase.firestore.DocumentId
import com.google.firebase.firestore.IgnoreExtraProperties
import com.google.firebase.firestore.ServerTimestamp

@Keep
@IgnoreExtraProperties
data class FirestoreFolder(
    @DocumentId val id: String = "",
    val userId: String = "",
    val name: String = "",
    val colorHex: String = "#22D3EE",
    @ServerTimestamp val createdAt: Timestamp? = null,
    @ServerTimestamp val updatedAt: Timestamp? = null
)

@Keep
@IgnoreExtraProperties
data class FirestoreEntry(
    @DocumentId val id: String = "",
    val userId: String = "",
    val entryType: String = "TEXT",
    val title: String = "",
    val prompt: String = "",
    val outputText: String = "",
    val modelUsed: String = "",
    val folderId: String? = null,
    val tags: List<String> = emptyList(),
    val category: String = "General",
    val aspectRatio: String? = null,
    val imageSize: String? = null,
    val latencyMs: Long = 0L,
    val shareId: String? = null,
    val starred: Boolean = false,
    val status: String = "ANSWERED",
    @ServerTimestamp val createdAt: Timestamp? = null,
    @ServerTimestamp val updatedAt: Timestamp? = null
)

@Keep
@IgnoreExtraProperties
data class FirestoreSharedOutput(
    @DocumentId val id: String = "",
    val ownerId: String = "",
    val entryType: String = "TEXT",
    val title: String = "",
    val prompt: String = "",
    val contentPreview: String = "",
    val tags: List<String> = emptyList(),
    val revoked: Boolean = false,
    val expiresAt: Timestamp? = null,
    @ServerTimestamp val createdAt: Timestamp? = null,
    @ServerTimestamp val updatedAt: Timestamp? = null
)
