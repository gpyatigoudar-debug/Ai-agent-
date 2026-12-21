package com.example.ui.theme

import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Shapes
import androidx.compose.material3.darkColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.unit.dp

val LocalStudioTheme = staticCompositionLocalOf { StudioThemeId.OBSIDIAN_CYAN }

val AetherShapes = Shapes(
    small = RoundedCornerShape(10.dp),
    medium = RoundedCornerShape(16.dp),
    large = RoundedCornerShape(22.dp),
    extraLarge = RoundedCornerShape(28.dp),
)

@Composable
fun AetherStudioTheme(
    themeId: StudioThemeId = StudioThemeId.OBSIDIAN_CYAN,
    content: @Composable () -> Unit
) {
    val colorScheme = darkColorScheme(
        primary = themeId.primary,
        onPrimary = themeId.onPrimary,
        primaryContainer = themeId.primaryContainer,
        onPrimaryContainer = themeId.onPrimaryContainer,
        secondary = themeId.secondary,
        onSecondary = themeId.onSecondary,
        secondaryContainer = themeId.secondaryContainer,
        onSecondaryContainer = themeId.onSurface,
        tertiary = themeId.tertiary,
        background = themeId.background,
        onBackground = themeId.onSurface,
        surface = themeId.surface,
        onSurface = themeId.onSurface,
        surfaceVariant = themeId.surfaceContainer,
        onSurfaceVariant = themeId.onSurfaceVariant,
        surfaceContainerLowest = themeId.background,
        surfaceContainerLow = themeId.surfaceContainerLow,
        surfaceContainer = themeId.surfaceContainer,
        surfaceContainerHigh = themeId.surfaceContainerHigh,
        surfaceContainerHighest = themeId.surfaceContainerHigh,
        outline = themeId.outline,
        outlineVariant = themeId.outlineVariant,
        error = themeId.error,
        onError = themeId.onError,
    )

    CompositionLocalProvider(LocalStudioTheme provides themeId) {
        MaterialTheme(
            colorScheme = colorScheme,
            typography = AppTypography,
            shapes = AetherShapes,
            content = content
        )
    }
}
