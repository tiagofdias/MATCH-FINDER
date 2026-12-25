package com.tiagofdias.matchfinder

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.LocalContentColor
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.Typography
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.remember
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.ExperimentalTextApi
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.Font
import androidx.compose.ui.text.rememberTextMeasurer
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontVariation
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Density
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp

/** The website's look: white page, navy ink, flat pale sky surfaces. No gradients, no shadows. */
object Ink {
    val text = Color(0xFF1D2550)
    val quiet = Color(0xFF545D86)
    val surface = Color(0xFFE9F1FB)
    val sky = Color(0xFFCFE3F8)
    val line = Color(0xFFD5DEEC)
    val mine = Color(0xFF2150CF)
    val live = Color(0xFFBF3620)
    /** Channels that show a game for free. */
    val free = Color(0xFFBFEBCB)
    val freeText = Color(0xFF0E5130)
}

@OptIn(ExperimentalTextApi::class)
private val Urbanist = FontFamily(listOf(500, 600, 700).map {
    Font(R.font.urbanist, FontWeight(it), variationSettings = FontVariation.Settings(FontVariation.weight(it)))
})

private fun style(size: Int, line: Int, weight: Int, tracking: Double = 0.0) =
    TextStyle(fontFamily = Urbanist, fontSize = size.sp, lineHeight = line.sp, fontWeight = FontWeight(weight), letterSpacing = tracking.sp)

private val type = Typography(
    displaySmall = style(34, 40, 700, -0.8), headlineSmall = style(26, 32, 700, -0.4), titleLarge = style(21, 27, 700, -0.2),
    titleMedium = style(17, 23, 600), titleSmall = style(15, 20, 600),
    bodyLarge = style(17, 26, 500), bodyMedium = style(16, 23, 500), bodySmall = style(14, 20, 500),
    labelLarge = style(16, 21, 600), labelMedium = style(13, 17, 600), labelSmall = style(12, 16, 600),
)

/** What a quiet button is painted with: pale sky on the page, white on a pale sky block. */
private val LocalButton = staticCompositionLocalOf { Ink.surface }
val LocalWords = staticCompositionLocalOf<Words> { error("No words") }

@Composable
fun MatchFinderTheme(words: Words, textScale: Float, content: @Composable () -> Unit) {
    val density = LocalDensity.current
    MaterialTheme(
        colorScheme = lightColorScheme(
            primary = Ink.text, onPrimary = Color.White, background = Color.White, onBackground = Ink.text, surface = Color.White, onSurface = Ink.text,
            surfaceContainerLow = Color.White, surfaceContainer = Color.White, surfaceContainerHigh = Ink.surface, surfaceContainerHighest = Ink.surface,
            surfaceVariant = Ink.surface, onSurfaceVariant = Ink.quiet, secondaryContainer = Ink.sky, onSecondaryContainer = Ink.text, outline = Ink.quiet, outlineVariant = Ink.line,
        ),
        typography = type,
    ) {
        CompositionLocalProvider(
            LocalWords provides words, LocalContentColor provides Ink.text,
            LocalDensity provides Density(density.density, density.fontScale * textScale), content = content,
        )
    }
}

/** Text this large needs rows that stack instead of sitting side by side. */
@Composable fun bigText() = LocalDensity.current.fontScale > 1.25f

@Composable fun Glyph(icon: Int, size: Int = 22, tint: Color = LocalContentColor.current, description: String? = null, modifier: Modifier = Modifier) =
    Icon(painterResource(icon), description, modifier.size(size.dp), tint)

@Composable fun IconAction(icon: Int, label: String, onClick: () -> Unit, modifier: Modifier = Modifier) =
    IconButton(onClick, modifier.size(48.dp)) { Glyph(icon, 23, description = label) }

/** A button: filled navy for the main action or a chosen option, pale sky otherwise. */
@Composable
fun Action(text: String, onClick: () -> Unit, modifier: Modifier = Modifier, icon: Int? = null, strong: Boolean = false, centered: Boolean = true) {
    val ink = if (strong) Color.White else Ink.text
    Row(
        modifier.clip(RoundedCornerShape(16.dp)).background(if (strong) Ink.text else LocalButton.current).clickable(role = Role.Button, onClick = onClick)
            .heightIn(min = 52.dp).padding(horizontal = 18.dp, vertical = 8.dp),
        if (centered) Arrangement.spacedBy(10.dp, Alignment.CenterHorizontally) else Arrangement.spacedBy(12.dp), Alignment.CenterVertically,
    ) {
        if (icon != null) Glyph(icon, 20, ink)
        Text(text, color = ink, style = MaterialTheme.typography.labelLarge)
    }
}

/** One of a few options side by side. */
@Composable
fun Choice(text: String, chosen: Boolean, onClick: () -> Unit, modifier: Modifier = Modifier) {
    Box(
        modifier.clip(RoundedCornerShape(50)).background(if (chosen) Ink.text else Ink.surface)
            .clickable(role = Role.RadioButton, onClick = onClick).semantics { selected = chosen }
            .heightIn(min = 48.dp).padding(horizontal = 18.dp, vertical = 8.dp),
        Alignment.Center,
    ) { Text(text, color = if (chosen) Color.White else Ink.text, style = MaterialTheme.typography.labelLarge) }
}

/** One line that gets smaller when it is too long, so "Wednesday" is never cut on a narrow phone. */
@Composable
private fun FittedTitle(title: String, style: TextStyle) = BoxWithConstraints {
    val measurer = rememberTextMeasurer()
    val size = remember(title, style, constraints.maxWidth, LocalDensity.current) {
        generateSequence(1f) { it - .05f }.takeWhile { it > .55f }.map { style.fontSize * it }
            .run { firstOrNull { measurer.measure(title, style.copy(fontSize = it), softWrap = false, maxLines = 1).size.width <= constraints.maxWidth } ?: last() }
    }
    Text(title, Modifier.semantics { heading() }, style = style.copy(fontSize = size), maxLines = 1, overflow = TextOverflow.Ellipsis)
}

/** The page title with its line below, and the page's buttons on the right. The title gives way, never the buttons. */
@Composable
fun PageTitle(title: String, below: String?, modifier: Modifier = Modifier, actions: @Composable () -> Unit = {}) {
    Row(modifier.fillMaxWidth().padding(top = 6.dp, bottom = 12.dp), verticalAlignment = Alignment.CenterVertically) {
        Column(Modifier.weight(1f)) {
            FittedTitle(title, if (bigText()) MaterialTheme.typography.headlineSmall else MaterialTheme.typography.displaySmall)
            if (below != null) Text(below, color = Ink.quiet, style = MaterialTheme.typography.bodyMedium)
        }
        Row(verticalAlignment = Alignment.CenterVertically) { actions() }
    }
}

@Composable
fun SectionTitle(text: String, modifier: Modifier = Modifier, color: Color = Ink.text) =
    Text(text, modifier.padding(top = 22.dp, bottom = 10.dp).semantics { heading() }, color = color, style = MaterialTheme.typography.titleLarge)

/** A message for when there is nothing to list, with what to do about it. */
@Composable
fun Nothing(title: String, detail: String? = null, modifier: Modifier = Modifier, actions: @Composable () -> Unit = {}) {
    Column(modifier.fillMaxWidth().clip(RoundedCornerShape(26.dp)).background(Ink.surface).padding(22.dp), Arrangement.spacedBy(12.dp)) {
        Text(title, style = MaterialTheme.typography.titleLarge)
        if (detail != null) Text(detail, color = Ink.quiet, style = MaterialTheme.typography.bodyMedium)
        CompositionLocalProvider(LocalButton provides Color.White) { actions() }
    }
}

val PagePadding = PaddingValues(start = 16.dp, end = 16.dp, bottom = 28.dp)
