package expo.modules.herocarousel

import androidx.compose.animation.core.animateDpAsState
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.spring
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.awaitEachGesture
import androidx.compose.foundation.gestures.awaitFirstDown
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Check
import androidx.compose.material.icons.filled.FilterList
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp

// The carousel's controls around the cards: the page dots, the filter menu and the loading skeleton.

/** iOS `.destructive` red, so both platforms flag the same row the same way. */
private val DestructiveColor = Color(0xFFFF453A)

/** Tap to jump to a dot's page, drag across the strip to fly through the carousel. */
@Composable
internal fun HeroPageDots(
  count: Int,
  activeIndex: Int,
  modifier: Modifier = Modifier,
  onSelect: (Int) -> Unit
) {
  val haptics = LocalHapticFeedback.current
  // A holder, not a key: keying the gesture detector on it would end a scrub each time its page lands.
  val currentActiveIndex = rememberUpdatedState(activeIndex)

  Box(modifier, contentAlignment = Alignment.Center) {
    Row(
      modifier = Modifier
        .fillMaxHeight()
        .padding(horizontal = 12.dp)
        .pointerInput(count) {
          awaitEachGesture {
            var lastIndex = currentActiveIndex.value
            val step = size.width / count.toFloat()

            fun selectAt(x: Float) {
              if (step <= 0f) return
              val index = (x / step).toInt().coerceIn(0, count - 1)
              if (index != lastIndex) {
                lastIndex = index
                haptics.performHapticFeedback(HapticFeedbackType.TextHandleMove)
                onSelect(index)
              }
            }

            // Not consumed: the RN scroll view around the hero still wins vertical pans.
            val down = awaitFirstDown(requireUnconsumed = false)
            selectAt(down.position.x)
            do {
              val event = awaitPointerEvent()
              for (change in event.changes) {
                if (change.pressed) {
                  selectAt(change.position.x)
                }
              }
            } while (event.changes.any { it.pressed })
          }
        },
      verticalAlignment = Alignment.CenterVertically,
      horizontalArrangement = Arrangement.spacedBy(6.dp, Alignment.CenterHorizontally)
    ) {
      repeat(count) { index ->
        val active = index == activeIndex
        val width by animateDpAsState(
          targetValue = if (active) 18.dp else 6.dp,
          animationSpec = spring(dampingRatio = 0.8f, stiffness = 350f),
          label = "heroDotWidth"
        )
        val alpha by animateFloatAsState(
          targetValue = if (active) 0.9f else 0.3f,
          animationSpec = spring(dampingRatio = 0.8f, stiffness = 350f),
          label = "heroDotAlpha"
        )
        Box(
          Modifier
            .width(width)
            .height(6.dp)
            .clip(CircleShape)
            .background(Color.White.copy(alpha = alpha))
        )
      }
    }
  }
}

/** A glass button opening a dropdown; an enabled row carries a checkmark, as iOS's Toggle rows read. */
@Composable
internal fun HeroFilterMenu(
  sections: List<HeroFilterSection>,
  label: String,
  onToggle: (String) -> Unit,
  modifier: Modifier = Modifier
) {
  var expanded by remember { mutableStateOf(false) }

  Box(modifier) {
    Box(
      modifier = Modifier
        .size(HeroLayout.FilterButtonSize)
        .clip(CircleShape)
        .background(Color.Black.copy(alpha = 0.45f))
        .border(0.5.dp, HairlineColor, CircleShape)
        .clickable { expanded = true },
      contentAlignment = Alignment.Center
    ) {
      Icon(
        imageVector = Icons.Filled.FilterList,
        contentDescription = label.takeIf { it.isNotEmpty() },
        tint = Color.White.copy(alpha = 0.95f),
        modifier = Modifier.size(17.dp)
      )
    }

    DropdownMenu(expanded = expanded, onDismissRequest = { expanded = false }) {
      sections.forEachIndexed { sectionIndex, section ->
        if (sectionIndex > 0) {
          HorizontalDivider(color = Color.White.copy(alpha = 0.12f))
        }
        val title = section.title
        if (!title.isNullOrEmpty()) {
          Text(
            text = title,
            color = Color.White.copy(alpha = 0.6f),
            fontSize = 12.sp,
            fontWeight = FontWeight.SemiBold,
            modifier = Modifier.padding(horizontal = 12.dp, vertical = 8.dp)
          )
        }
        for (option in section.options) {
          DropdownMenuItem(
            text = {
              Text(
                text = option.label,
                color = if (option.destructive) DestructiveColor else Color.White
              )
            },
            trailingIcon = {
              // A destructive row is a one-way action, shown only while what it turns off is on.
              if (!option.destructive && option.enabled) {
                Icon(
                  imageVector = Icons.Filled.Check,
                  contentDescription = null,
                  tint = Color.White
                )
              }
            },
            onClick = {
              expanded = false
              onToggle(option.key)
            }
          )
        }
      }
    }
  }
}

@Composable
internal fun HeroSkeleton() {
  val shape = RoundedCornerShape(HeroLayout.CardCorner)
  Column(Modifier.fillMaxSize()) {
    Box(
      Modifier
        .fillMaxWidth()
        .weight(1f)
        .padding(horizontal = HeroLayout.PageMargin)
        .clip(shape)
        .background(Color.White.copy(alpha = 0.06f))
        .border(1.dp, Color.White.copy(alpha = 0.08f), shape)
    )
    Spacer(Modifier.height(HeroLayout.DotsArea))
  }
}
