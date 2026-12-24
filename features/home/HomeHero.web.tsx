import { useIsFocused } from "expo-router";
import { useAtomValue } from "jotai";
import { type FocusEvent, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { HOME_HERO_DWELL_MS } from "@/constants/Home";
import { tide } from "@/design/colors";
import { useAdmittedSource } from "@/design/components/CardImage";
import { TideIcon } from "@/design/components/TideIcon";
import { useReduceMotion } from "@/design/useReduceMotion";
import { heroImages } from "@/features/detail/video/images";
import { WebLink } from "@/features/shell/WebLink";
import { useAppActive } from "@/hooks/useAppActive";
import { apiAtom } from "@/utils/atoms/api";
import type { HeroModel } from "./cards";
import type { HomeHeroProps } from "./HomeHero";
import css from "./HomeHero.module.css";

/** Wide enough for a large window without asking for the original. */
const BACKDROP_WIDTH = 1920;

/** Without a hero: room for the bar across the top, which is the header here. */
export function HomeHeader() {
  return <div className={css.noHero} />;
}

function Artwork({ model, shown }: { model: HeroModel; shown: boolean }) {
  const api = useAtomValue(apiAtom);
  const { entry } = model;
  const image =
    (entry.source === "jellyfin"
      ? heroImages(api, entry.item, false, BACKDROP_WIDTH).backdrop
      : undefined) ?? model.image;
  const { source } = useAdmittedSource(image);
  // A manhwa has only its cover: sharp on the right, blurred behind the page.
  const portrait = image.aspect < 1;
  if (!source) return null;
  return (
    <div className={`${css.art} ${shown ? css.shown : ""}`} aria-hidden>
      {portrait ? <img className={css.blur} src={source.uri} alt='' /> : null}
      <img
        className={portrait ? css.cover : css.wide}
        src={source.uri}
        alt=''
      />
    </div>
  );
}

/** Home's top in a browser: the artwork fills the window and turns by itself, except under the pointer. */
export function HomeHero({ pages, onAction, onMenu }: HomeHeroProps) {
  const { t } = useTranslation();
  const [index, setIndex] = useState(0);
  const [pointed, setPointed] = useState(false);
  const [entered, setEntered] = useState(false);
  const focused = useIsFocused();
  const active = useAppActive();
  const reduceMotion = useReduceMotion();
  const count = pages.length;
  const at = Math.min(index, count - 1);
  const model = pages[at];
  const next = (at + 1) % count;
  const still =
    pointed || entered || reduceMotion || !focused || !active || count < 2;
  useEffect(() => {
    if (still) return;
    const timer = setTimeout(() => setIndex(next), HOME_HERO_DWELL_MS);
    return () => clearTimeout(timer);
  }, [still, next]);
  // Artwork is fetched one page ahead, not for every page at once.
  const drawn = useRef(new Set<string>());
  drawn.current.add(model.key).add(pages[next].key);

  const { open, continuing } = model;
  const menu =
    onMenu && continuing
      ? () =>
          onMenu(
            continuing,
            model.title,
            // New for another reason, it stands here all the same.
            continuing.key !== model.entry.key,
          )
      : undefined;
  const { run } = model.action;
  const label = (
    <>
      <TideIcon name={model.action.icon} size={22} color={tide.onAccent} />
      {model.action.label}
    </>
  );

  return (
    <section
      className={css.hero}
      aria-label={t("adafin.home.featured")}
      onMouseEnter={() => setPointed(true)}
      onMouseLeave={() => setPointed(false)}
      // A click leaves the focus here too: only the keyboard's holds the page.
      onFocus={(event) => setEntered(event.target.matches(":focus-visible"))}
      onBlur={(event: FocusEvent<HTMLElement>) => {
        if (!event.currentTarget.contains(event.relatedTarget)) {
          setEntered(false);
        }
      }}
      onContextMenu={
        menu
          ? (event) => {
              event.preventDefault();
              menu();
            }
          : undefined
      }
    >
      {pages.map((page, i) =>
        drawn.current.has(page.key) ? (
          <Artwork key={page.key} model={page} shown={i === at} />
        ) : null,
      )}
      <div className={css.shade} />
      <div className={css.text} key={model.key}>
        <p className={css.eyebrow}>{model.eyebrow}</p>
        <h1 className={css.title}>{model.title}</h1>
        <p className={css.meta}>{model.meta}</p>
        <div className={css.actions}>
          {run.kind === "open" ? (
            <WebLink
              href={run.href}
              classes={css.primary}
              onPress={() => onAction(run)}
            >
              {label}
            </WebLink>
          ) : (
            <button
              type='button'
              className={css.primary}
              onClick={() => onAction(run)}
            >
              {label}
            </button>
          )}
          {open ? (
            <WebLink
              href={open}
              classes={css.secondary}
              onPress={() => onAction({ kind: "open", href: open })}
            >
              {t("seerr.details")}
            </WebLink>
          ) : null}
          {menu ? (
            <button
              type='button'
              className={`${css.secondary} ${css.round}`}
              aria-label={`${t("adafin.detail.more_options")}: ${model.title}`}
              onClick={menu}
            >
              <TideIcon name='more' size={22} color={tide.text} />
            </button>
          ) : null}
        </div>
      </div>
      {count > 1 ? (
        <div className={css.dots}>
          {pages.map((page, i) => (
            <button
              key={page.key}
              type='button'
              aria-label={page.title}
              aria-current={i === at}
              className={css.dot}
              onClick={() => setIndex(i)}
            />
          ))}
        </div>
      ) : null}
    </section>
  );
}

/** The hero's place while Home loads. */
export function HomeHeroSkeleton() {
  return (
    <div className={`${css.hero} ${css.loading}`} aria-hidden>
      <div className={css.text}>
        <span className={css.line} style={{ width: 120 }} />
        <span className={`${css.line} ${css.lineTitle}`} />
        <span className={css.line} style={{ width: 200 }} />
        <span className={`${css.line} ${css.lineButton}`} />
      </div>
    </div>
  );
}
