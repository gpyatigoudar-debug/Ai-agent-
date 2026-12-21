package com.example.ui.theme

import androidx.compose.ui.graphics.Color

enum class StudioThemeId(
    val displayName: String,
    val subtitle: String,
    val previewHex: String,
    val background: Color,
    val surface: Color,
    val surfaceContainerLow: Color,
    val surfaceContainer: Color,
    val surfaceContainerHigh: Color,
    val primary: Color,
    val onPrimary: Color,
    val primaryContainer: Color,
    val onPrimaryContainer: Color,
    val secondary: Color,
    val onSecondary: Color,
    val secondaryContainer: Color,
    val tertiary: Color,
    val outline: Color,
    val outlineVariant: Color,
    val onSurface: Color,
    val onSurfaceVariant: Color,
    val error: Color = Color(0xFFFF6B6B),
    val onError: Color = Color(0xFF280507),
    val success: Color = Color(0xFF34D399),
    val warning: Color = Color(0xFFFBBF24),
) {
    OBSIDIAN_CYAN(
        displayName = "Obsidian Cyan",
        subtitle = "Deep midnight with electric cyan accents",
        previewHex = "#22D3EE",
        background = Color(0xFF070B14),
        surface = Color(0xFF0B111E),
        surfaceContainerLow = Color(0xFF0F1627),
        surfaceContainer = Color(0xFF141D32),
        surfaceContainerHigh = Color(0xFF1B2742),
        primary = Color(0xFF22D3EE),
        onPrimary = Color(0xFF031B20),
        primaryContainer = Color(0xFF0B3A47),
        onPrimaryContainer = Color(0xFF9BF0FF),
        secondary = Color(0xFF818CF8),
        onSecondary = Color(0xFF10133C),
        secondaryContainer = Color(0xFF242B61),
        tertiary = Color(0xFFF472B6),
        outline = Color(0xFF334155),
        outlineVariant = Color(0xFF1E293B),
        onSurface = Color(0xFFF1F5F9),
        onSurfaceVariant = Color(0xFF94A3B8)
    ),
    CARBON_AMBER(
        displayName = "Carbon Amber",
        subtitle = "Warm studio carbon with luminous gold",
        previewHex = "#F59E0B",
        background = Color(0xFF0C0A08),
        surface = Color(0xFF14110D),
        surfaceContainerLow = Color(0xFF1A1611),
        surfaceContainer = Color(0xFF221C15),
        surfaceContainerHigh = Color(0xFF2D251C),
        primary = Color(0xFFF59E0B),
        onPrimary = Color(0xFF241400),
        primaryContainer = Color(0xFF472C00),
        onPrimaryContainer = Color(0xFFFFE0A3),
        secondary = Color(0xFFFB7185),
        onSecondary = Color(0xFF3A0410),
        secondaryContainer = Color(0xFF5A1623),
        tertiary = Color(0xFF38BDF8),
        outline = Color(0xFF44392E),
        outlineVariant = Color(0xFF2A231C),
        onSurface = Color(0xFFF7F2EA),
        onSurfaceVariant = Color(0xFFAFA291)
    ),
    GRAPHITE_EMERALD(
        displayName = "Graphite Emerald",
        subtitle = "Precision dark emerald & crisp sky tones",
        previewHex = "#10B981",
        background = Color(0xFF060E0B),
        surface = Color(0xFF0B1612),
        surfaceContainerLow = Color(0xFF0F1E18),
        surfaceContainer = Color(0xFF152720),
        surfaceContainerHigh = Color(0xFF1C332A),
        primary = Color(0xFF10B981),
        onPrimary = Color(0xFF022117),
        primaryContainer = Color(0xFF083E2C),
        onPrimaryContainer = Color(0xFF9DF7D6),
        secondary = Color(0xFF38BDF8),
        onSecondary = Color(0xFF021C2B),
        secondaryContainer = Color(0xFF0C3A52),
        tertiary = Color(0xFFFBBF24),
        outline = Color(0xFF2A453B),
        outlineVariant = Color(0xFF1A2D26),
        onSurface = Color(0xFFEDF7F3),
        onSurfaceVariant = Color(0xFF8EB0A3)
    ),
    NEBULA_VIOLET(
        displayName = "Nebula Violet",
        subtitle = "Deep cosmos with soft ultraviolet glow",
        previewHex = "#A78BFA",
        background = Color(0xFF0A0712),
        surface = Color(0xFF110D1E),
        surfaceContainerLow = Color(0xFF171128),
        surfaceContainer = Color(0xFF1F1736),
        surfaceContainerHigh = Color(0xFF2A2047),
        primary = Color(0xFFA78BFA),
        onPrimary = Color(0xFF1E0B4A),
        primaryContainer = Color(0xFF3A2470),
        onPrimaryContainer = Color(0xFFE7DDFF),
        secondary = Color(0xFFF472B6),
        onSecondary = Color(0xFF380420),
        secondaryContainer = Color(0xFF5D133A),
        tertiary = Color(0xFF22D3EE),
        outline = Color(0xFF3D315C),
        outlineVariant = Color(0xFF261E3B),
        onSurface = Color(0xFFF4F0FF),
        onSurfaceVariant = Color(0xFFA79CC4)
    ),
    TITANIUM_SLATE(
        displayName = "Titanium Slate",
        subtitle = "Monochrome graphite with steel blue accents",
        previewHex = "#60A5FA",
        background = Color(0xFF090B0E),
        surface = Color(0xFF10141A),
        surfaceContainerLow = Color(0xFF151A22),
        surfaceContainer = Color(0xFF1C222D),
        surfaceContainerHigh = Color(0xFF242C3A),
        primary = Color(0xFF60A5FA),
        onPrimary = Color(0xFF031936),
        primaryContainer = Color(0xFF13335E),
        onPrimaryContainer = Color(0xFFD1E5FF),
        secondary = Color(0xFFE2E8F0),
        onSecondary = Color(0xFF0F172A),
        secondaryContainer = Color(0xFF2C3645),
        tertiary = Color(0xFF34D399),
        outline = Color(0xFF384152),
        outlineVariant = Color(0xFF232A36),
        onSurface = Color(0xFFF1F5F9),
        onSurfaceVariant = Color(0xFF94A3B8)
    );

    companion object {
        fun fromName(raw: String?): StudioThemeId =
            entries.firstOrNull { it.name == raw } ?: OBSIDIAN_CYAN
    }
}

val FolderPaletteHexes = listOf(
    "#22D3EE",
    "#6366F1",
    "#10B981",
    "#F59E0B",
    "#F472B6",
    "#A78BFA",
    "#38BDF8",
    "#FB7185"
)

fun parseHexColor(hex: String, fallback: Color = Color(0xFF22D3EE)): Color = try {
    Color(android.graphics.Color.parseColor(hex))
} catch (_: Exception) {
    fallback
}
