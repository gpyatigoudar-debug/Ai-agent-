package com.example.data

import android.content.Context
import android.graphics.Bitmap
import com.example.data.local.AetherDatabase
import com.example.data.local.ChatMessageEntity
import com.example.data.local.EntryEntity
import com.example.data.local.EntryStatus
import com.example.data.local.FolderEntity
import com.example.data.remote.CloudSyncRepository
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.withContext
import java.io.File
import java.io.FileOutputStream
import java.util.UUID

class WorkspaceRepository(
    private val context: Context,
    private val userId: String,
    private val cloudSync: CloudSyncRepository = CloudSyncRepository(context)
) {
    private val dao = AetherDatabase.getInstance(context).workspaceDao()

    fun observeFolders(): Flow<List<FolderEntity>> = dao.observeFolders(userId)

    fun observeEntries(): Flow<List<EntryEntity>> = dao.observeEntries(userId)

    fun observeMessages(sessionId: String): Flow<List<ChatMessageEntity>> =
        dao.observeMessages(userId, sessionId)

    fun observeCloudFolders() = cloudSync.observeFolders(userId)

    fun observeCloudEntries() = cloudSync.observeEntries(userId)

    suspend fun mergeCloudFolders(remote: List<com.example.data.remote.FirestoreFolder>) {
        if (remote.isEmpty()) return
        val entities = remote.filter { it.id.isNotBlank() }.map { f ->
            FolderEntity(
                id = f.id,
                userId = userId,
                name = f.name,
                colorHex = f.colorHex,
                createdAtMillis = f.createdAt?.toDate()?.time ?: System.currentTimeMillis(),
                updatedAtMillis = f.updatedAt?.toDate()?.time ?: System.currentTimeMillis(),
                syncedToCloud = true
            )
        }
        dao.upsertFolders(entities)
    }

    suspend fun mergeCloudEntries(remote: List<com.example.data.remote.FirestoreEntry>) {
        if (remote.isEmpty()) return
        val entities = remote.filter { it.id.isNotBlank() }.map { e ->
            val localExisting = dao.getEntryById(userId, e.id)
            EntryEntity(
                id = e.id,
                userId = userId,
                entryType = e.entryType,
                title = e.title,
                prompt = e.prompt,
                outputText = e.outputText,
                modelUsed = e.modelUsed,
                folderId = e.folderId,
                tagsCsv = e.tags.joinToString(","),
                category = e.category,
                localMediaPath = localExisting?.localMediaPath,
                aspectRatio = e.aspectRatio,
                imageSize = e.imageSize,
                latencyMs = e.latencyMs,
                shareId = e.shareId,
                starred = e.starred,
                status = e.status,
                createdAtMillis = e.createdAt?.toDate()?.time ?: System.currentTimeMillis(),
                updatedAtMillis = e.updatedAt?.toDate()?.time ?: System.currentTimeMillis(),
                syncedToCloud = true
            )
        }
        dao.upsertEntries(entities)
    }

    suspend fun createFolder(name: String, colorHex: String, syncCloud: Boolean): FolderEntity {
        val now = System.currentTimeMillis()
        val id = "fld_${UUID.randomUUID().toString().replace("-", "").take(12)}"
        val entity = FolderEntity(
            id = id,
            userId = userId,
            name = name.trim().take(48).ifBlank { "Untitled" },
            colorHex = colorHex,
            createdAtMillis = now,
            updatedAtMillis = now,
            syncedToCloud = false
        )
        dao.upsertFolder(entity)
        if (syncCloud) {
            val res = cloudSync.upsertFolder(entity, isNew = true)
            if (res.isSuccess) dao.upsertFolder(entity.copy(syncedToCloud = true))
        }
        return entity
    }

    suspend fun deleteFolder(folderId: String, syncCloud: Boolean) {
        dao.clearFolderFromEntries(userId, folderId)
        dao.deleteFolder(userId, folderId)
        if (syncCloud) {
            cloudSync.deleteFolder(folderId)
        }
    }

    suspend fun saveEntry(
        entryType: String,
        title: String,
        prompt: String,
        outputText: String,
        modelUsed: String,
        folderId: String? = null,
        tags: List<String> = emptyList(),
        category: String = "General",
        localMediaPath: String? = null,
        aspectRatio: String? = null,
        imageSize: String? = null,
        latencyMs: Long = 0L,
        status: EntryStatus = EntryStatus.ANSWERED,
        syncCloud: Boolean = true
    ): EntryEntity {
        val now = System.currentTimeMillis()
        val id = "ent_${UUID.randomUUID().toString().replace("-", "").take(14)}"
        val safeTags = tags.map { it.trim().lowercase().take(32) }.filter { it.isNotEmpty() }.distinct().take(10)
        val entity = EntryEntity(
            id = id,
            userId = userId,
            entryType = entryType,
            title = title.trim().take(120).ifBlank { "Untitled Output" },
            prompt = prompt.take(8000),
            outputText = outputText.take(60000),
            modelUsed = modelUsed.take(80).ifBlank { "gemini-4-hydrogen" },
            folderId = folderId?.takeIf { it.isNotBlank() },
            tagsCsv = safeTags.joinToString(","),
            category = category.trim().take(40).ifBlank { "General" },
            localMediaPath = localMediaPath,
            aspectRatio = aspectRatio,
            imageSize = imageSize,
            latencyMs = latencyMs.coerceAtLeast(0L),
            starred = false,
            status = status.name,
            createdAtMillis = now,
            updatedAtMillis = now,
            syncedToCloud = false
        )
        dao.upsertEntry(entity)
        if (syncCloud) {
            val res = cloudSync.upsertEntry(entity)
            if (res.isSuccess) dao.upsertEntry(entity.copy(syncedToCloud = true))
        }
        return entity
    }

    suspend fun updateEntry(entry: EntryEntity, syncCloud: Boolean) {
        val updated = entry.copy(
            updatedAtMillis = System.currentTimeMillis(),
            syncedToCloud = false
        )
        dao.upsertEntry(updated)
        if (syncCloud) {
            val res = cloudSync.upsertEntry(updated)
            if (res.isSuccess) dao.upsertEntry(updated.copy(syncedToCloud = true))
        }
    }

    suspend fun deleteEntry(entry: EntryEntity, syncCloud: Boolean) {
        entry.localMediaPath?.let { path ->
            try {
                File(path).delete()
            } catch (_: Exception) {
            }
        }
        dao.deleteEntry(userId, entry.id)
        if (syncCloud) {
            cloudSync.deleteEntry(entry.id)
        }
    }

    suspend fun createShareLink(entry: EntryEntity): Result<String> {
        val shareId = entry.shareId?.takeIf { it.isNotBlank() }
            ?: "shr_${UUID.randomUUID().toString().replace("-", "").take(16)}"
        val result = cloudSync.createSharedOutput(shareId, entry, validDays = 7)
        if (result.isSuccess) {
            updateEntry(entry.copy(shareId = shareId), syncCloud = true)
        }
        return result
    }

    suspend fun revokeShareLink(entry: EntryEntity): Result<Unit> {
        val sid = entry.shareId ?: return Result.success(Unit)
        val res = cloudSync.setShareRevoked(sid, true)
        if (res.isSuccess) {
            updateEntry(entry.copy(shareId = null), syncCloud = true)
        }
        return res
    }

    suspend fun flushPendingSync(): Int {
        var count = 0
        dao.getUnsyncedFolders(userId).forEach { folder ->
            if (cloudSync.upsertFolder(folder, isNew = false).isSuccess) {
                dao.upsertFolder(folder.copy(syncedToCloud = true))
                count++
            }
        }
        dao.getUnsyncedEntries(userId).forEach { entry ->
            if (cloudSync.upsertEntry(entry).isSuccess) {
                dao.upsertEntry(entry.copy(syncedToCloud = true))
                count++
            }
        }
        return count
    }

    suspend fun saveMessage(message: ChatMessageEntity) {
        dao.upsertMessage(message)
    }

    suspend fun clearChatSession(sessionId: String) {
        dao.clearSession(userId, sessionId)
    }

    suspend fun persistBitmapToMedia(bitmap: Bitmap, prefix: String = "aether_img"): String =
        withContext(Dispatchers.IO) {
            val dir = File(context.filesDir, "generated_media").apply { mkdirs() }
            val file = File(dir, "${prefix}_${System.currentTimeMillis()}.png")
            FileOutputStream(file).use { out ->
                bitmap.compress(Bitmap.CompressFormat.PNG, 95, out)
            }
            file.absolutePath
        }
}
