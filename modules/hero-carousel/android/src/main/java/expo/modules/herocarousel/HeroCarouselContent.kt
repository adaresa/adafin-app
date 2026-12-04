package expo.modules.herocarousel

import android.graphics.Bitmap
import android.os.Build
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.spring
import androidx.compose.animation.core.tween
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsPressedAsState
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.requiredSize
import androidx.compose.foundation.layout.requiredWidth
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.layout.wrapContentWidth
import androidx.compose.foundation.pager.HorizontalPager
import androidx.compose.foundation.pager.PagerState
import androidx.compose.foundation.pager.rememberPagerState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.AutoAwesome
import androidx.compose.material.icons.filled.FastForward
import androidx.compose.material.icons.filled.PlayArrow
import androidx.compose.material.icons.filled.Star
import androidx.compose.material3.Icon
import androidx.compose.material3.LocalTextStyle
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.darkColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.BlurredEdgeTreatment
import androidx.compose.ui.draw.blur
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.clipToBounds
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Density
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.TextUnit
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.util.lerp
import kotlinx.coroutines.Job
import kotlinx.coroutines.launch
import java.util.Locale
import kotlin.math.abs

/** The Compose twin of `HeroCarouselView.swift`: same payload, geometry and card; the paging differs (see [HeroPager]). */

internal object HeroLayout {
  /** Horizontal inset of the snapped card. Neighbors peek through it. */
  val PageMargin = 36.dp
  val CardSpacing = 12.dp
  val CardCorner = 28.dp
  val PanelCorner = 20.dp
  val CardPadding = 12.dp
  /** Extra backdrop width on each side, consumed by the parallax pan. */
  val Parallax = 36.dp
  /** Vertical space reserved under the cards for the page dots. */
  val DotsArea = 24.dp
  val CardElevation = 12.dp
  val PanelBlur = 24.dp
  /** The filter button, on the snapped card's top-right content corner. */
  val FilterButtonSize = 32.dp
  /** Room the label chip leaves before the filter button. */
  val LabelButtonGap = 8.dp
}

/** `Modifier.blur` is a no-op below Android 12: the glass panel gets a heavier flat tint there instead. */
private val BlurSupported = Build.VERSION.SDK_INT >= Build.VERSION_CODES.S

private val PlaceholderBrush = Brush.linearGradient(
  listOf(Color(0xFF292929), Color(0xFF1A1A1A))
)

/** Scrim so the glass panel and label stay legible on bright art. */
private val CardScrimBrush = Brush.verticalGradient(
  0f to Color.Black.copy(alpha = 0.25f),
  0.3f to Color.Transparent,
  0.45f to Color.Transparent,
  1f to Color.Black.copy(alpha = 0.65f)
)

private val PanelSheenBrush = Brush.verticalGradient(
  listOf(Color.White.copy(alpha = 0.10f), Color.White.copy(alpha = 0.04f))
)

private val TextPrimary = Color.White
private val TextSecondary = Color.White.copy(alpha = 0.9f)
private val TextTertiary = Color.White.copy(alpha = 0.75f)
internal val HairlineColor = Color.White.copy(alpha = 0.15f)

@Composable
internal fun HeroCarouselRoot(
  payload: HeroPayload,
  onItemPress: (String) -> Unit,
  onFilterToggle: (String) -> Unit
) {
  // Dark whatever the system setting, so the filter menu is too (iOS forces `colorScheme` as well).
  MaterialTheme(colorScheme = HeroColorScheme) {
    Box(Modifier.fillMaxSize()) {
      if (payload.items.isEmpty()) {
        HeroSkeleton()
      } else {
        // The cards follow the payload's font scale cap; the filter menu keeps the system's. They drop
        // MaterialTheme's 24sp line height, which made the 10 to 12sp chips half again as tall as on iOS.
        val density = LocalDensity.current
        CompositionLocalProvider(
          LocalDensity provides Density(
            density.density,
            cardFontScale(density.fontScale, payload.maxFontScale)
          ),
          LocalTextStyle provides LocalTextStyle.current.copy(lineHeight = TextUnit.Unspecified)
        ) {
          HeroPager(
            items = payload.items,
            headers = payload.imageHeaders,
            onItemPress = onItemPress
          )
        }
      }

      // Over the carousel, not in a card: neighbours' slivers would show half-clipped copies, and
      // filtering down to zero items must leave a way back over the skeleton.
      if (payload.filterSections.isNotEmpty()) {
        HeroFilterMenu(
          sections = payload.filterSections,
          label = payload.filterLabel,
          onToggle = onFilterToggle,
          modifier = Modifier
            .align(Alignment.TopEnd)
            .padding(top = HeroLayout.CardPadding, end = HeroLayout.PageMargin + HeroLayout.CardPadding)
        )
      }
    }
  }
}

private val HeroColorScheme = darkColorScheme(
  surface = Color(0xFF1C1C1E),
  surfaceContainer = Color(0xFF1C1C1E),
  onSurface = Color.White,
  onSurfaceVariant = Color.White.copy(alpha = 0.7f)
)

/**
 * Wrap-around paging without SwiftUI's sentinel clones: `Int.MAX_VALUE` pages indexed modulo the
 * count, starting in the middle, so there is no teleport to hide.
 */
@Composable
private fun HeroPager(
  items: List<HeroItem>,
  headers: Map<String, String>,
  onItemPress: (String) -> Unit
) {
  val count = items.size
  val pagerState = rememberPagerState(initialPage = infiniteStartPage(count)) {
    if (count > 1) Int.MAX_VALUE else count
  }
  // A new count means the page index names another item: back to the start. Same count keeps the position.
  LaunchedEffect(count) { pagerState.scrollToPage(infiniteStartPage(count)) }

  val scope = rememberCoroutineScope()
  var scrollJob by remember { mutableStateOf<Job?>(null) }

  Column(Modifier.fillMaxSize()) {
    HorizontalPager(
      state = pagerState,
      modifier = Modifier
        .fillMaxWidth()
        .weight(1f),
      // A neighbour sliver on each side, as iOS `contentMargins`.
      contentPadding = PaddingValues(horizontal = HeroLayout.PageMargin),
      pageSpacing = HeroLayout.CardSpacing,
      beyondViewportPageCount = 1,
      key = { page -> page }
    ) { page ->
      val item = items[Math.floorMod(page, count)]
      BoxWithConstraints(Modifier.fillMaxSize()) {
        HeroCard(
          item = item,
          headers = headers,
          cardWidth = maxWidth,
          cardHeight = maxHeight,
          // A lambda read in the draw phase, so a swipe does not recompose three cards per frame.
          pageOffset = { pagerState.offsetForPage(page) },
          onPress = { onItemPress(item.id) }
        )
      }
    }

    if (count > 1) {
      val activeIndex = Math.floorMod(pagerState.currentPage, count)
      HeroPageDots(
        count = count,
        activeIndex = activeIndex,
        modifier = Modifier
          .fillMaxWidth()
          .height(HeroLayout.DotsArea)
      ) { index ->
        // Scrubbing outpaces the page animation: drop the previous fly-through.
        scrollJob?.cancel()
        scrollJob = scope.launch {
          pagerState.animateScrollToPage(nearestPage(pagerState.currentPage, index, count))
        }
      }
    }
  }
}

private fun infiniteStartPage(count: Int): Int =
  if (count > 1) (Int.MAX_VALUE / 2) - (Int.MAX_VALUE / 2) % count else 0

/** The page carrying [index] that is fewest swipes away in either direction. */
private fun nearestPage(currentPage: Int, index: Int, count: Int): Int {
  val forward = Math.floorMod(index - Math.floorMod(currentPage, count), count)
  val delta = if (forward > count / 2) forward - count else forward
  return currentPage + delta
}

/** [page]'s distance from the snap, in pages (+1 right), with the sign of SwiftUI's `ScrollTransitionPhase.value`. */
private fun PagerState.offsetForPage(page: Int): Float =
  ((currentPage - page) + currentPageOffsetFraction) * -1f

@Composable
private fun HeroCard(
  item: HeroItem,
  headers: Map<String, String>,
  cardWidth: Dp,
  cardHeight: Dp,
  pageOffset: () -> Float,
  onPress: () -> Unit
) {
  val shape = RoundedCornerShape(HeroLayout.CardCorner)
  val interactionSource = remember { MutableInteractionSource() }
  val pressed by interactionSource.collectIsPressedAsState()
  val pressScale = animateFloatAsState(
    targetValue = if (pressed) 0.97f else 1f,
    animationSpec = spring(dampingRatio = 0.7f, stiffness = 400f),
    label = "heroCardPress"
  )
  val parallaxPx = with(LocalDensity.current) { HeroLayout.Parallax.toPx() }
  val backdrop = rememberHeroImage(item.backdropUrl, headers)

  Box(
    Modifier
      .fillMaxSize()
      .graphicsLayer {
        val offset = pageOffset().coerceIn(-1f, 1f)
        val scale = lerp(0.95f, 1f, 1f - abs(offset)) * pressScale.value
        scaleX = scale
        scaleY = scale
      }
      .shadow(HeroLayout.CardElevation, shape, clip = false)
      .clip(shape)
      .border(1.dp, Color.White.copy(alpha = 0.12f), shape)
      .clickable(
        interactionSource = interactionSource,
        indication = null,
        onClick = onPress
      )
  ) {
    HeroBackdrop(
      image = backdrop,
      cardWidth = cardWidth,
      cardHeight = cardHeight,
      parallaxPx = parallaxPx,
      pageOffset = pageOffset
    )
    Box(Modifier.matchParentSize().background(CardScrimBrush))

    Column(Modifier.fillMaxSize().padding(HeroLayout.CardPadding)) {
      val label = item.label
      if (!label.isNullOrEmpty()) {
        // Ends short of the filter button sharing this row on the snapped card.
        HeroLabelChip(
          label = label,
          iconName = item.labelIcon,
          modifier = Modifier.padding(end = HeroLayout.FilterButtonSize + HeroLayout.LabelButtonGap)
        )
      }
      Spacer(Modifier.weight(1f))
      HeroInfoPanel(
        item = item,
        headers = headers,
        backdrop = backdrop,
        cardWidth = cardWidth,
        cardHeight = cardHeight,
        parallaxPx = parallaxPx,
        pageOffset = pageOffset
      )
    }
  }
}

/**
 * The card art, wider than the card so the parallax never shows an edge. Takes the card's geometry
 * because the info panel draws it too, offset and blurred, as its material.
 */
@Composable
private fun HeroBackdrop(
  image: ImageBitmap?,
  cardWidth: Dp,
  cardHeight: Dp,
  parallaxPx: Float,
  pageOffset: () -> Float,
  modifier: Modifier = Modifier
) {
  val fade = animateFloatAsState(
    targetValue = if (image != null) 1f else 0f,
    animationSpec = tween(durationMillis = 250),
    label = "heroBackdropFade"
  )
  Box(
    modifier
      .requiredSize(cardWidth, cardHeight)
      .clipToBounds()
      .background(PlaceholderBrush),
    contentAlignment = Alignment.Center
  ) {
    if (image != null) {
      Image(
        bitmap = image,
        contentDescription = null,
        contentScale = ContentScale.Crop,
        modifier = Modifier
          // `width` would be coerced back to the card's bounds.
          .requiredWidth(cardWidth + HeroLayout.Parallax * 2)
          .fillMaxHeight()
          .graphicsLayer {
            translationX = pageOffset().coerceIn(-1f, 1f) * parallaxPx
            alpha = fade.value
          }
      )
    }
  }
}

@Composable
private fun HeroLabelChip(label: String, iconName: String?, modifier: Modifier = Modifier) {
  val icon = sfSymbolIcon(iconName)
  Row(
    modifier = modifier
      .clip(CircleShape)
      .background(Color.Black.copy(alpha = 0.42f))
      .border(0.5.dp, HairlineColor, CircleShape)
      .padding(horizontal = 10.dp, vertical = 6.dp),
    verticalAlignment = Alignment.CenterVertically,
    horizontalArrangement = Arrangement.spacedBy(4.dp)
  ) {
    if (icon != null) {
      Icon(
        imageVector = icon,
        contentDescription = null,
        tint = Color.White.copy(alpha = 0.95f),
        modifier = Modifier.size(11.dp)
      )
    }
    Text(
      text = label.uppercase(),
      color = Color.White.copy(alpha = 0.95f),
      fontSize = 10.sp,
      fontWeight = FontWeight.Black,
      letterSpacing = 0.8.sp,
      maxLines = 1,
      overflow = TextOverflow.Ellipsis
    )
  }
}

/** JS sends SF Symbol names, the payload's one iOS-shaped field. */
private fun sfSymbolIcon(name: String?): ImageVector? = when (name) {
  "play.fill" -> Icons.Filled.PlayArrow
  "forward.fill" -> Icons.Filled.FastForward
  "sparkles" -> Icons.Filled.AutoAwesome
  else -> null
}

@Composable
private fun HeroInfoPanel(
  item: HeroItem,
  headers: Map<String, String>,
  backdrop: ImageBitmap?,
  cardWidth: Dp,
  cardHeight: Dp,
  parallaxPx: Float,
  pageOffset: () -> Float
) {
  val shape = RoundedCornerShape(HeroLayout.PanelCorner)
  Box(
    Modifier
      .fillMaxWidth()
      .clip(shape)
      .border(1.dp, Color.White.copy(alpha = 0.1f), shape)
  ) {
    if (BlurSupported) {
      // Compose has no `.ultraThinMaterial`: the card art again, blurred, pinned by the card's
      // bottom-left corner (one padding out and down) so it lines up with the art, parallax included.
      Box(Modifier.matchParentSize()) {
        HeroBackdrop(
          image = backdrop,
          cardWidth = cardWidth,
          cardHeight = cardHeight,
          parallaxPx = parallaxPx,
          pageOffset = pageOffset,
          modifier = Modifier
            .align(Alignment.BottomStart)
            .offset(x = -HeroLayout.CardPadding, y = HeroLayout.CardPadding)
            .blur(HeroLayout.PanelBlur, BlurredEdgeTreatment.Unbounded)
        )
      }
    }
    Box(
      Modifier
        .matchParentSize()
        .background(Color.Black.copy(alpha = if (BlurSupported) 0.38f else 0.62f))
    )
    Box(Modifier.matchParentSize().background(PanelSheenBrush))

    Column(
      modifier = Modifier.padding(HeroLayout.CardPadding),
      verticalArrangement = Arrangement.spacedBy(10.dp)
    ) {
      Row(
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(12.dp)
      ) {
        if (!item.posterUrl.isNullOrEmpty()) {
          val poster = rememberHeroImage(item.posterUrl, headers)
          val posterShape = RoundedCornerShape(10.dp)
          Box(
            Modifier
              .size(62.dp, 93.dp)
              .clip(posterShape)
              .background(PlaceholderBrush)
              .border(0.5.dp, HairlineColor, posterShape)
          ) {
            if (poster != null) {
              Image(
                bitmap = poster,
                contentDescription = null,
                contentScale = ContentScale.Crop,
                modifier = Modifier.fillMaxSize()
              )
            }
          }
        }

        Column(
          modifier = Modifier.weight(1f),
          verticalArrangement = Arrangement.spacedBy(4.dp)
        ) {
          HeroLogo(item.logoUrl, headers, item.title)

          val subtitle = item.subtitle
          if (!subtitle.isNullOrEmpty()) {
            Text(
              text = subtitle,
              color = TextSecondary,
              fontSize = 12.sp,
              fontWeight = FontWeight.SemiBold,
              maxLines = 1,
              overflow = TextOverflow.Ellipsis
            )
          }

          if (item.overview.isNotEmpty()) {
            Text(
              text = item.overview,
              color = TextTertiary,
              fontSize = 12.sp,
              lineHeight = 16.sp,
              maxLines = 2,
              overflow = TextOverflow.Ellipsis
            )
          }
        }
      }

      HeroBadges(item)

      val progress = item.progress
      if (progress != null && progress > 0.01f) {
        HeroProgressBar(progress)
      }
    }
  }
}

/** The title until the logo loads, so an item without a logo still has a heading. */
@Composable
private fun HeroLogo(url: String?, headers: Map<String, String>, title: String) {
  val logo = rememberHeroImage(url, headers)
  if (logo != null) {
    Image(
      bitmap = logo,
      contentDescription = title,
      contentScale = ContentScale.Fit,
      alignment = Alignment.CenterStart,
      modifier = Modifier
        .fillMaxWidth()
        .height(32.dp)
    )
  } else {
    Text(
      text = title,
      color = TextPrimary,
      fontSize = 17.sp,
      fontWeight = FontWeight.Bold,
      maxLines = 1,
      overflow = TextOverflow.Ellipsis
    )
  }
}

@Composable
private fun HeroBadges(item: HeroItem) {
  if (item.communityRating == null && item.badges.isEmpty()) return
  Row(
    // Full-size chips; a rare overflow clips at the panel edge rather than every chip ellipsizing.
    modifier = Modifier
      .fillMaxWidth()
      .clipToBounds()
      .wrapContentWidth(Alignment.Start, unbounded = true),
    verticalAlignment = Alignment.CenterVertically,
    horizontalArrangement = Arrangement.spacedBy(6.dp)
  ) {
    item.communityRating?.let { rating ->
      HeroBadgeChip {
        Row(
          verticalAlignment = Alignment.CenterVertically,
          horizontalArrangement = Arrangement.spacedBy(3.dp)
        ) {
          Icon(
            imageVector = Icons.Filled.Star,
            contentDescription = null,
            tint = Color(0xFFFFD60A),
            modifier = Modifier.size(10.dp)
          )
          Text(
            text = String.format(Locale.getDefault(), "%.1f", rating),
            color = TextSecondary,
            fontSize = 11.sp,
            fontWeight = FontWeight.SemiBold,
            maxLines = 1
          )
        }
      }
    }
    for (badge in item.badges) {
      HeroBadgeChip {
        Text(
          text = badge,
          color = TextSecondary,
          fontSize = 11.sp,
          fontWeight = FontWeight.SemiBold,
          maxLines = 1,
          softWrap = false
        )
      }
    }
  }
}

@Composable
private fun HeroBadgeChip(content: @Composable () -> Unit) {
  Box(
    modifier = Modifier
      .clip(CircleShape)
      .background(Color.White.copy(alpha = 0.14f))
      .padding(horizontal = 8.dp, vertical = 4.dp)
  ) {
    content()
  }
}

@Composable
private fun HeroProgressBar(progress: Float) {
  Box(
    Modifier
      .fillMaxWidth()
      .height(3.dp)
      .clip(CircleShape)
      .background(Color.White.copy(alpha = 0.2f))
  ) {
    Box(
      Modifier
        .fillMaxWidth(progress.coerceIn(0f, 1f))
        .widthIn(min = 4.dp)
        .fillMaxHeight()
        .clip(CircleShape)
        .background(Color.White.copy(alpha = 0.9f))
    )
  }
}

/** The cache is served synchronously, so a card paging back into view does not fade in again. */
@Composable
private fun rememberHeroImage(url: String?, headers: Map<String, String>): ImageBitmap? {
  var bitmap by remember(url) {
    mutableStateOf(url?.takeIf { it.isNotEmpty() }?.let(HeroImageLoader::cached))
  }
  LaunchedEffect(url, headers) {
    if (bitmap == null && !url.isNullOrEmpty()) {
      bitmap = HeroImageLoader.load(url, headers)
    }
  }
  return rememberImageBitmap(bitmap)
}

@Composable
private fun rememberImageBitmap(bitmap: Bitmap?): ImageBitmap? =
  remember(bitmap) { bitmap?.asImageBitmap() }
