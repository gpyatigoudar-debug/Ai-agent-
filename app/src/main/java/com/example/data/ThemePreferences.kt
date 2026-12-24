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

enum class VoiceProfile(
    val id: String,
    val label: String,
    val shortDesc: String,
    val defaultRate: Float,
    val defaultPitch: Float,
    val sampleText: String,
    val preferFemale: Boolean
) {
    GIRL(
        id = "girl",
        label = "Girl",
        shortDesc = "Warm female",
        defaultRate = 1.00f,
        defaultPitch = 1.24f,
        sampleText = "Hi! I am the Girl voice. Watch my mouth move as I talk with you.",
        preferFemale = true
    ),
    BOY(
        id = "boy",
        label = "Boy",
        shortDesc = "Clear male",
        defaultRate = 0.98f,
        defaultPitch = 0.88f,
        sampleText = "Hey there! I am the Boy voice. Ready to chat and help with your work.",
        preferFemale = false
    ),
    CHILD(
        id = "child",
        label = "Child",
        shortDesc = "Light kid",
        defaultRate = 1.12f,
        defaultPitch = 1.62f,
        sampleText = "Hello friend! I am the Child voice, excited to play and create together!",
        preferFemale = true
    ),
    ELDER(
        id = "elder",
        label = "Elder",
        shortDesc = "Deep older",
        defaultRate = 0.80f,
        defaultPitch = 0.62f,
        sampleText = "Greetings. I am the Elder voice — calm, steady, and wise.",
        preferFemale = false
    );

    companion object {
        fun fromId(value: String?): VoiceProfile =
            entries.firstOrNull { it.id.equals(value, ignoreCase = true) || it.name.equals(value, ignoreCase = true) }
                ?: GIRL
    }
}

data class StudioSettings(
    val themeId: StudioThemeId = StudioThemeId.OBSIDIAN_CYAN,
    val voiceProfile: VoiceProfile = VoiceProfile.GIRL,
    val voiceRate: Float = 1.0f,
    val voicePitch: Float = 1.24f,
    val avatarLipSyncMode: Boolean = true,
    val autoSyncCloud: Boolean = true,
    val offlineDemoMode: Boolean = false,
)

class ThemePreferences(private val context: Context) {
    private object Keys {
        val THEME_ID = stringPreferencesKey("theme_id")
        val VOICE_PROFILE = stringPreferencesKey("voice_profile")
        val VOICE_RATE = floatPreferencesKey("voice_rate")
        val VOICE_PITCH = floatPreferencesKey("voice_pitch")
        val AVATAR_LIP_SYNC = booleanPreferencesKey("avatar_lip_sync")
        val AUTO_SYNC = booleanPreferencesKey("auto_sync_cloud")
        val OFFLINE_DEMO = booleanPreferencesKey("offline_demo_mode")
    }

    val settingsFlow: Flow<StudioSettings> = context.studioDataStore.data.map { prefs ->
        val profile = VoiceProfile.fromId(prefs[Keys.VOICE_PROFILE])
        StudioSettings(
            themeId = StudioThemeId.fromName(prefs[Keys.THEME_ID]),
            voiceProfile = profile,
            voiceRate = (prefs[Keys.VOICE_RATE] ?: profile.defaultRate).coerceIn(0.6f, 2.0f),
            voicePitch = (prefs[Keys.VOICE_PITCH] ?: profile.defaultPitch).coerceIn(0.55f, 1.80f),
            avatarLipSyncMode = prefs[Keys.AVATAR_LIP_SYNC] ?: true,
            autoSyncCloud = prefs[Keys.AUTO_SYNC] ?: true,
            offlineDemoMode = prefs[Keys.OFFLINE_DEMO] ?: false,
        )
    }

    suspend fun setTheme(themeId: StudioThemeId) {
        context.studioDataStore.edit { it[Keys.THEME_ID] = themeId.name }
    }

    suspend fun setVoiceProfile(profile: VoiceProfile) {
        context.studioDataStore.edit {
            it[Keys.VOICE_PROFILE] = profile.id
            it[Keys.VOICE_RATE] = profile.defaultRate
            it[Keys.VOICE_PITCH] = profile.defaultPitch
        }
    }

    suspend fun setVoiceParams(rate: Float, pitch: Float) {
        context.studioDataStore.edit {
            it[Keys.VOICE_RATE] = rate.coerceIn(0.6f, 2.0f)
            it[Keys.VOICE_PITCH] = pitch.coerceIn(0.55f, 1.80f)
        }
    }

    suspend fun setAvatarLipSyncMode(enabled: Boolean) {
        context.studioDataStore.edit { it[Keys.AVATAR_LIP_SYNC] = enabled }
    }

    suspend fun setAutoSync(enabled: Boolean) {
        context.studioDataStore.edit { it[Keys.AUTO_SYNC] = enabled }
    }

    suspend fun setOfflineDemoMode(enabled: Boolean) {
        context.studioDataStore.edit { it[Keys.OFFLINE_DEMO] = enabled }
    }
}
