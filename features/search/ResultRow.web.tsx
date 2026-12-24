import { tide } from "@/design/colors";
import { CardImage } from "@/design/components/CardImage";
import { TideIcon } from "@/design/components/TideIcon";
import { aspect, radii } from "@/design/space";
import { WebLink } from "@/features/shell/WebLink";
import type { ResultRowProps } from "./ResultRow";
import css from "./ResultRow.module.css";

export type { ResultRowProps } from "./ResultRow";

export const RESULT_ROW_IMAGE_WIDTH = 60;

/** A result with more to say than a poster has room for: a request, an episode, a person. */
export function ResultRow({
  title,
  detail,
  icon,
  progress,
  image,
  round,
  trailing,
  onPress,
  href,
  accessibilityLabel,
  testID,
}: ResultRowProps) {
  const body = (
    <>
      <span className={css.image}>
        <CardImage
          image={{ ...image, aspect: round ? 1 : aspect.poster }}
          placeholder={title}
          radius={round ? RESULT_ROW_IMAGE_WIDTH / 2 : radii.imageSmall}
        />
      </span>
      <span className={css.text}>
        <span className={css.title} title={title}>
          {title}
        </span>
        {detail ? (
          <span className={css.detail}>
            {icon ? (
              <TideIcon name={icon} size={13} color={tide.text2} />
            ) : null}
            <span>{detail}</span>
          </span>
        ) : null}
        {progress === undefined ? null : (
          <span className={css.track}>
            <span style={{ width: `${progress * 100}%` }} />
          </span>
        )}
      </span>
    </>
  );
  return (
    <div className={css.row}>
      {href ? (
        <WebLink
          href={href}
          classes={css.main}
          onPress={onPress}
          aria-label={accessibilityLabel}
          data-testid={testID}
        >
          {body}
        </WebLink>
      ) : (
        <button
          type='button'
          className={css.main}
          onClick={onPress}
          disabled={!onPress}
          aria-label={accessibilityLabel}
          data-testid={testID}
        >
          {body}
        </button>
      )}
      {trailing ? <div className={css.trailing}>{trailing}</div> : null}
    </div>
  );
}

/** Rows stand apart in their grid. */
export const ResultSeparator = () => null;
