package com.example.data.local

import androidx.room.Dao
import androidx.room.Insert
import androidx.room.OnConflictStrategy
import androidx.room.Query
import kotlinx.coroutines.flow.Flow

@Dao
interface WorkspaceDao {

    // Folders
    @Query("SELECT * FROM folders WHERE userId = :userId ORDER BY name ASC")
    fun observeFolders(userId: String): Flow<List<FolderEntity>>

    @Query("SELECT * FROM folders WHERE userId = :userId")
    suspend fun getFoldersOnce(userId: String): List<FolderEntity>

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsertFolder(folder: FolderEntity)

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsertFolders(folders: List<FolderEntity>)

    @Query("DELETE FROM folders WHERE id = :folderId AND userId = :userId")
    suspend fun deleteFolder(userId: String, folderId: String)

    @Query("UPDATE entries SET folderId = NULL WHERE folderId = :folderId AND userId = :userId")
    suspend fun clearFolderFromEntries(userId: String, folderId: String)

    // Entries
    @Query("SELECT * FROM entries WHERE userId = :userId ORDER BY createdAtMillis DESC")
    fun observeEntries(userId: String): Flow<List<EntryEntity>>

    @Query("SELECT * FROM entries WHERE userId = :userId AND entryType = 'QUESTION' ORDER BY createdAtMillis DESC")
    fun observeQuestions(userId: String): Flow<List<EntryEntity>>

    @Query("SELECT * FROM entries WHERE userId = :userId AND id = :entryId LIMIT 1")
    suspend fun getEntryById(userId: String, entryId: String): EntryEntity?

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsertEntry(entry: EntryEntity)

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsertEntries(entries: List<EntryEntity>)

    @Query("DELETE FROM entries WHERE id = :entryId AND userId = :userId")
    suspend fun deleteEntry(userId: String, entryId: String)

    @Query("SELECT * FROM entries WHERE userId = :userId AND syncedToCloud = 0")
    suspend fun getUnsyncedEntries(userId: String): List<EntryEntity>

    @Query("SELECT * FROM folders WHERE userId = :userId AND syncedToCloud = 0")
    suspend fun getUnsyncedFolders(userId: String): List<FolderEntity>

    // Chat Messages
    @Query("SELECT * FROM chat_messages WHERE userId = :userId AND sessionId = :sessionId ORDER BY timestampMillis ASC")
    fun observeMessages(userId: String, sessionId: String): Flow<List<ChatMessageEntity>>

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsertMessage(message: ChatMessageEntity)

    @Query("DELETE FROM chat_messages WHERE userId = :userId AND sessionId = :sessionId")
    suspend fun clearSession(userId: String, sessionId: String)
}
