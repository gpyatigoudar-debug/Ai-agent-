package com.example.data

import android.content.Context
import androidx.datastore.core.DataStore
import androidx.datastore.preferences.core.Preferences
import androidx.datastore.preferences.core.booleanPreferencesKey
import androidx.datastore.preferences.core.edit
import androidx.datastore.preferences.core.floatPreferencesKey
import androidx.datastore.preferences.core.stringPreferencesKey
import androidx.datastore.preferences.preferencesDataStore
import com.example.ui.theme.StudioThemeId
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.map

private val Context.studioDataStore: DataStore<Preferences> by preferencesDataStore(
    name = "aether_studio_prefs"
)

data class StudioSettings(
    val themeId: StudioThemeId = StudioThemeId.OBSIDIAN_CYAN,
    val voiceRate: Float = 1.0f,
    val voicePitch: Float = 1.0f,
    val autoSyncCloud: Boolean = true,
    val offlineDemoMode: Boolean = false,
)

class ThemePreferences(private val context: Context) {
    private object Keys {
        val THEME_ID = stringPreferencesKey("theme_id")
        val VOICE_RATE = floatPreferencesKey("voice_rate")
        val VOICE_PITCH = floatPreferencesKey("voice_pitch")
        val AUTO_SYNC = booleanPreferencesKey("auto_sync_cloud")
        val OFFLINE_DEMO = booleanPreferencesKey("offline_demo_mode")
    }

    val settingsFlow: Flow<StudioSettings> = context.studioDataStore.data.map { prefs ->
        StudioSettings(
            themeId = StudioThemeId.fromName(prefs[Keys.THEME_ID]),
            voiceRate = (prefs[Keys.VOICE_RATE] ?: 1.0f).coerceIn(0.6f, 2.0f),
            voicePitch = (prefs[Keys.VOICE_PITCH] ?: 1.0f).coerceIn(0.7f, 1.5f),
            autoSyncCloud = prefs[Keys.AUTO_SYNC] ?: true,
            offlineDemoMode = prefs[Keys.OFFLINE_DEMO] ?: false,
        )
    }

    suspend fun setTheme(themeId: StudioThemeId) {
        context.studioDataStore.edit { it[Keys.THEME_ID] = themeId.name }
    }

    suspend fun setVoiceParams(rate: Float, pitch: Float) {
        context.studioDataStore.edit {
            it[Keys.VOICE_RATE] = rate.coerceIn(0.6f, 2.0f)
            it[Keys.VOICE_PITCH] = pitch.coerceIn(0.7f, 1.5f)
        }
    }

    suspend fun setAutoSync(enabled: Boolean) {
        context.studioDataStore.edit { it[Keys.AUTO_SYNC] = enabled }
    }

    suspend fun setOfflineDemoMode(enabled: Boolean) {
        context.studioDataStore.edit { it[Keys.OFFLINE_DEMO] = enabled }
    }
}
