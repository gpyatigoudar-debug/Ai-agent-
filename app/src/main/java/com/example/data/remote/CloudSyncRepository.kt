package com.example.data.remote

import android.content.Context
import com.example.R
import com.example.core.OperationType
import com.example.core.handleFirestoreError
import com.example.data.local.EntryEntity
import com.example.data.local.FolderEntity
import com.google.firebase.Firebase
import com.google.firebase.Timestamp
import com.google.firebase.auth.auth
import com.google.firebase.firestore.DocumentSnapshot
import com.google.firebase.firestore.FieldValue
import com.google.firebase.firestore.FirebaseFirestore
import com.google.firebase.firestore.FirebaseFirestoreException
import com.google.firebase.firestore.snapshots
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.catch
import kotlinx.coroutines.flow.emitAll
import kotlinx.coroutines.flow.flow
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.tasks.await
import java.util.Date

class CloudSyncRepository(private val db: FirebaseFirestore) {

    constructor(context: Context) : this(
        FirebaseFirestore.getInstance(
            context.applicationContext.getString(R.string.firestore_database_id)
        )
    )

    private val auth = Firebase.auth

    private fun requireUserId(): String =
        auth.currentUser?.uid
            ?: throw IllegalStateException("User must be signed in with Google before accessing Firestore.")

    fun observeFolders(uid: String): Flow<List<FirestoreFolder>> = flow {
        if (uid.isBlank()) return@flow
        val path = "users/$uid/folders"
        emitAll(
            db.collection("users").document(uid).collection("folders")
                .snapshots()
                .map { snapshot ->
                    snapshot.toObjects(
                        FirestoreFolder::class.java,
                        DocumentSnapshot.ServerTimestampBehavior.ESTIMATE
                    )
                }
                .catch { error ->
                    val fsError = generateSequence(error) { it.cause }
                        .filterIsInstance<FirebaseFirestoreException>()
                        .firstOrNull()
                    if (fsError == null && error is CancellationException) throw error
                    if (auth.currentUser?.uid == uid) {
                        handleFirestoreError(fsError ?: error, OperationType.LIST, path)
                    }
                    throw error
                }
        )
    }

    fun observeEntries(uid: String): Flow<List<FirestoreEntry>> = flow {
        if (uid.isBlank()) return@flow
        val path = "users/$uid/entries"
        emitAll(
            db.collection("users").document(uid).collection("entries")
                .snapshots()
                .map { snapshot ->
                    snapshot.toObjects(
                        FirestoreEntry::class.java,
                        DocumentSnapshot.ServerTimestampBehavior.ESTIMATE
                    )
                }
                .catch { error ->
                    val fsError = generateSequence(error) { it.cause }
                        .filterIsInstance<FirebaseFirestoreException>()
                        .firstOrNull()
                    if (fsError == null && error is CancellationException) throw error
                    if (auth.currentUser?.uid == uid) {
                        handleFirestoreError(fsError ?: error, OperationType.LIST, path)
                    }
                    throw error
                }
        )
    }

    suspend fun upsertFolder(folder: FolderEntity, isNew: Boolean): Result<Unit> {
        var docPath = "users/${auth.currentUser?.uid ?: "unauthenticated"}/folders/${folder.id}"
        return try {
            val uid = requireUserId()
            val safeName = folder.name.trim().take(48).ifBlank { "Untitled" }
            val safeColor = folder.colorHex.takeIf { it.matches(Regex("^#[0-9a-fA-F]{6,8}$")) } ?: "#22D3EE"
            val docRef = db.collection("users").document(uid).collection("folders").document(folder.id)
            docPath = docRef.path
            if (isNew) {
                val payload = mapOf(
                    "userId" to uid,
                    "name" to safeName,
                    "colorHex" to safeColor,
                    "createdAt" to FieldValue.serverTimestamp(),
                    "updatedAt" to FieldValue.serverTimestamp()
                )
                docRef.set(payload).await()
            } else {
                val existing = docRef.get().await()
                if (existing.exists()) {
                    docRef.update(
                        mapOf(
                            "name" to safeName,
                            "colorHex" to safeColor,
                            "updatedAt" to FieldValue.serverTimestamp()
                        )
                    ).await()
                } else {
                    docRef.set(
                        mapOf(
                            "userId" to uid,
                            "name" to safeName,
                            "colorHex" to safeColor,
                            "createdAt" to FieldValue.serverTimestamp(),
                            "updatedAt" to FieldValue.serverTimestamp()
                        )
                    ).await()
                }
            }
            Result.success(Unit)
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            handleFirestoreError(e, OperationType.WRITE, docPath)
            Result.failure(e)
        }
    }

    suspend fun deleteFolder(folderId: String): Result<Unit> {
        var docPath = "users/${auth.currentUser?.uid ?: "unauthenticated"}/folders/$folderId"
        return try {
            val uid = requireUserId()
            val docRef = db.collection("users").document(uid).collection("folders").document(folderId)
            docPath = docRef.path
            docRef.delete().await()
            Result.success(Unit)
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            handleFirestoreError(e, OperationType.DELETE, docPath)
            Result.failure(e)
        }
    }

    suspend fun upsertEntry(entry: EntryEntity): Result<Unit> {
        var docPath = "users/${auth.currentUser?.uid ?: "unauthenticated"}/entries/${entry.id}"
        return try {
            val uid = requireUserId()
            val docRef = db.collection("users").document(uid).collection("entries").document(entry.id)
            docPath = docRef.path
            val safeTags = entry.tagsList().map { it.take(32) }.filter { it.isNotEmpty() }.take(10)
            val safeType = entry.entryType.takeIf { it in setOf("TEXT", "IMAGE", "VOICE", "QUESTION") } ?: "TEXT"
            val safeStatus = entry.status.takeIf { it in setOf("OPEN", "ANSWERED", "ARCHIVED") } ?: "ANSWERED"
            val existing = docRef.get().await()
            if (existing.exists()) {
                val updates = mutableMapOf<String, Any?>(
                    "title" to entry.title.trim().take(120).ifBlank { "Untitled" },
                    "prompt" to entry.prompt.take(8000),
                    "outputText" to entry.outputText.take(60000),
                    "tags" to safeTags,
                    "category" to entry.category.trim().take(40).ifBlank { "General" },
                    "starred" to entry.starred,
                    "status" to safeStatus,
                    "updatedAt" to FieldValue.serverTimestamp()
                )
                entry.folderId?.takeIf { it.isNotBlank() }?.let { updates["folderId"] = it.take(128) }
                entry.shareId?.takeIf { it.isNotBlank() }?.let { updates["shareId"] = it.take(128) }
                docRef.update(updates.filterValues { it != null }).await()
            } else {
                val payload = mutableMapOf<String, Any?>(
                    "userId" to uid,
                    "entryType" to safeType,
                    "title" to entry.title.trim().take(120).ifBlank { "Untitled" },
                    "prompt" to entry.prompt.take(8000),
                    "outputText" to entry.outputText.take(60000),
                    "modelUsed" to entry.modelUsed.trim().take(80).ifBlank { "gemini-4-hydrogen" },
                    "tags" to safeTags,
                    "category" to entry.category.trim().take(40).ifBlank { "General" },
                    "latencyMs" to entry.latencyMs.coerceIn(0L, 600_000L),
                    "starred" to entry.starred,
                    "status" to safeStatus,
                    "createdAt" to FieldValue.serverTimestamp(),
                    "updatedAt" to FieldValue.serverTimestamp()
                )
                entry.folderId?.takeIf { it.isNotBlank() }?.let { payload["folderId"] = it.take(128) }
                entry.aspectRatio?.takeIf { it.isNotBlank() }?.let { payload["aspectRatio"] = it.take(16) }
                entry.imageSize?.takeIf { it.isNotBlank() }?.let { payload["imageSize"] = it.take(16) }
                entry.shareId?.takeIf { it.isNotBlank() }?.let { payload["shareId"] = it.take(128) }
                docRef.set(payload.filterValues { it != null }).await()
            }
            Result.success(Unit)
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            handleFirestoreError(e, OperationType.WRITE, docPath)
            Result.failure(e)
        }
    }

    suspend fun deleteEntry(entryId: String): Result<Unit> {
        var docPath = "users/${auth.currentUser?.uid ?: "unauthenticated"}/entries/$entryId"
        return try {
            val uid = requireUserId()
            val docRef = db.collection("users").document(uid).collection("entries").document(entryId)
            docPath = docRef.path
            docRef.delete().await()
            Result.success(Unit)
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            handleFirestoreError(e, OperationType.DELETE, docPath)
            Result.failure(e)
        }
    }

    suspend fun createSharedOutput(
        shareId: String,
        entry: EntryEntity,
        validDays: Int = 7
    ): Result<String> {
        val docPath = "sharedOutputs/$shareId"
        return try {
            val uid = requireUserId()
            val expiresAt = Timestamp(Date(System.currentTimeMillis() + validDays.toLong() * 86_400_000L))
            val safeTags = entry.tagsList().map { it.take(32) }.filter { it.isNotEmpty() }.take(10)
            val safeType = entry.entryType.takeIf { it in setOf("TEXT", "IMAGE", "VOICE", "QUESTION") } ?: "TEXT"
            val payload = mapOf(
                "ownerId" to uid,
                "entryType" to safeType,
                "title" to entry.title.trim().take(120).ifBlank { "Shared Output" },
                "prompt" to entry.prompt.take(8000),
                "contentPreview" to entry.outputText.take(60000),
                "tags" to safeTags,
                "revoked" to false,
                "expiresAt" to expiresAt,
                "createdAt" to FieldValue.serverTimestamp(),
                "updatedAt" to FieldValue.serverTimestamp()
            )
            db.collection("sharedOutputs").document(shareId).set(payload).await()
            Result.success("https://aether.studio/s/$shareId")
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            handleFirestoreError(e, OperationType.CREATE, docPath)
            Result.failure(e)
        }
    }

    suspend fun setShareRevoked(shareId: String, revoked: Boolean): Result<Unit> {
        val docPath = "sharedOutputs/$shareId"
        return try {
            requireUserId()
            db.collection("sharedOutputs").document(shareId).update(
                mapOf(
                    "revoked" to revoked,
                    "updatedAt" to FieldValue.serverTimestamp()
                )
            ).await()
            Result.success(Unit)
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            handleFirestoreError(e, OperationType.UPDATE, docPath)
            Result.failure(e)
        }
    }
}
