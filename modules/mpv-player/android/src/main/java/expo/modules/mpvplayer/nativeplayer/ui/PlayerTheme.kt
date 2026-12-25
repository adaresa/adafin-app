package expo.modules.mpvplayer.nativeplayer.ui

import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Shapes
import androidx.compose.material3.darkColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.unit.dp

// The app's accent, `accent`, `accentText` and `onAccent` of design/colors.ts
// (nativeAccent.test.ts holds them together). Fills and progress:
val PlayerAccentColor = Color(0xFF2CC9D6)
// Text and glyphs on dark:
val PlayerAccentTextColor = Color(0xFF5FDDE8)
// Text and glyphs on an accent fill:
val PlayerOnAccentColor = Color(0xFF04191C)

private val DarkColorScheme = darkColorScheme(
    primary = Color.White,
    secondary = PlayerAccentColor,
    background = Color.Black,
    surface = Color(0xFF181818),
    // What a DropdownMenu is drawn on: Tide's `surface2`, not Material's tinted grey.
    surfaceContainer = Color(0xFF222125),
    onPrimary = Color.Black,
    onSecondary = PlayerOnAccentColor,
    onBackground = Color.White,
    onSurface = Color.White,
)

// Menus take extraSmall, 4 dp by default: all but square.
private val PlayerShapes = Shapes(extraSmall = RoundedCornerShape(16.dp))

@Composable
fun PlayerTheme(content: @Composable () -> Unit) {
    MaterialTheme(
        colorScheme = DarkColorScheme,
        shapes = PlayerShapes,
        content = content
    )
}
