import { useAtomValue } from "jotai";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { tide } from "@/design/colors";
import { useAdmittedSource } from "@/design/components/CardImage";
import { TideIcon } from "@/design/components/TideIcon";
import { heroImages } from "@/features/detail/video/images";
import { apiAtom } from "@/utils/atoms/api";
import type { HeroModel } from "./cards";
import type { HomeHeroProps } from "./HomeHero";
import css from "./HomeHero.module.css";

/** Wide enough for a large window without asking for the original. */
const BACKDROP_WIDTH = 1920;
const TURN_MS = 9000;

/** The bar across the top is the header here. */
export function HomeHeader() {
  return null;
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

/** Home's top in a browser: the artwork fills the window and turns by itself until it is touched. */
export function HomeHero({ pages, onAction }: HomeHeroProps) {
  const { t } = useTranslation();
  const [index, setIndex] = useState(0);
  const [held, setHeld] = useState(false);
  const at = Math.min(index, pages.length - 1);
  const model = pages[at];
  useEffect(() => {
    if (held || pages.length < 2) return;
    const timer = setTimeout(() => setIndex((at + 1) % pages.length), TURN_MS);
    return () => clearTimeout(timer);
  }, [at, held, pages.length]);
  const { open } = model;

  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: the pointer only holds the turning
    <section
      className={css.hero}
      onMouseEnter={() => setHeld(true)}
      onMouseLeave={() => setHeld(false)}
    >
      {pages.map((page, i) => (
        <Artwork key={page.key} model={page} shown={i === at} />
      ))}
      <div className={css.shade} />
      <div className={css.text} key={model.key}>
        <p className={css.eyebrow}>{model.eyebrow}</p>
        <h1 className={css.title}>{model.title}</h1>
        <p className={css.meta}>{model.meta}</p>
        <div className={css.actions}>
          <button
            type='button'
            className={css.primary}
            onClick={() => onAction(model.action.run)}
          >
            <TideIcon
              name={model.action.icon}
              size={22}
              color={tide.onAccent}
            />
            {model.action.label}
          </button>
          {open ? (
            <button
              type='button'
              className={css.secondary}
              onClick={() => onAction({ kind: "open", href: open })}
            >
              {t("seerr.details")}
            </button>
          ) : null}
        </div>
      </div>
      {pages.length > 1 ? (
        <div className={css.dots}>
          {pages.map((page, i) => (
            <button
              key={page.key}
              type='button'
              aria-label={page.title}
              aria-current={i === at}
              className={i === at ? css.dotOn : css.dot}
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
  return <div className={css.hero} aria-hidden />;
}
