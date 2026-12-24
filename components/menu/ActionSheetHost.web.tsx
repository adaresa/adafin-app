import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Alert, type AlertButton } from "react-native";
import {
  type AppActionSheetOptions,
  setActionSheetPresenter,
} from "@/hooks/useActionSheet";
import { Dialog } from "./web/Dialog";
import { Menu, type MenuAnchor } from "./web/Menu";
import "@/web/theme";
import css from "./web/Question.module.css";
import { sheetGroups } from "./web/sheetGroups";

type Answer = (index?: number) => void | Promise<void>;

interface Sheet {
  sheet: AppActionSheetOptions;
  answer: Answer;
  anchor: MenuAnchor;
}
interface Question {
  title: string;
  message?: string;
  buttons: AlertButton[];
  onDismiss?: () => void;
}

/** Taller than this it is a card, whose menu opens where the pointer is. */
const BUTTON_MAX_HEIGHT = 64;

/** What the last click or key press was on, which is what asked for the menu. */
const useLastAnchor = () => {
  const last = useRef<MenuAnchor>({ x: 0, y: 0 });
  useEffect(() => {
    const onPointer = (event: MouseEvent) => {
      const target = event.target instanceof Element ? event.target : null;
      const button = target?.closest("button, a, [role], [tabindex]");
      const { clientX: x, clientY: y } = event;
      // A click made with the keyboard has no place of its own.
      const byKey = event.type === "click" && event.detail === 0;
      const small =
        event.type === "click" &&
        button &&
        button.getBoundingClientRect().height <= BUTTON_MAX_HEIGHT;
      last.current = button && (byKey || small) ? button : { x, y };
    };
    // `pointerdown` for a long press, which opens its menu before any click.
    const events = ["pointerdown", "contextmenu", "click"] as const;
    for (const name of events) window.addEventListener(name, onPointer, true);
    return () => {
      for (const name of events)
        window.removeEventListener(name, onPointer, true);
    };
  }, []);
  return last;
};

function QuestionDialog({
  question: { title, message, buttons, onDismiss },
  onDone,
}: {
  question: Question;
  onDone: () => void;
}) {
  const cancel = buttons.find(({ style }) => style === "cancel");
  // One answer: closing it any way is that answer, as on a phone.
  const closing = cancel ?? (buttons.length === 1 ? buttons[0] : undefined);
  const main = buttons.findLast(({ style }) => style !== "cancel");
  // Enter must not delete anything by itself.
  const first = main?.style === "destructive" ? (cancel ?? main) : main;
  const firstButton = useRef<HTMLButtonElement>(null);
  // After the dialog's own, which goes to whatever comes first in it.
  useEffect(() => firstButton.current?.focus(), []);
  const answer = (button?: AlertButton) => {
    onDone();
    if (button) button.onPress?.();
    else onDismiss?.();
  };
  return (
    <Dialog
      role='alertdialog'
      label={title}
      classes={css.question}
      onClose={() => answer(closing)}
    >
      <div className={css.body}>
        <h2>{title}</h2>
        {message ? <p>{message}</p> : null}
        <div className={css.answers}>
          {[...buttons]
            .sort((a, b) => Number(b === cancel) - Number(a === cancel))
            .map((button, index) => (
              <button
                key={`${index}-${button.text}`}
                type='button'
                ref={button === first ? firstButton : undefined}
                className={
                  button.style === "destructive"
                    ? css.destructive
                    : button === main
                      ? css.main
                      : undefined
                }
                onClick={() => answer(button)}
              >
                {button.text}
              </button>
            ))}
        </div>
      </div>
    </Dialog>
  );
}

/**
 * Draws `useActionSheet`'s sheets as a menu beside what opened them, and
 * `Alert.alert`, which does nothing in react-native-web, as a dialog.
 */
export function ActionSheetHost() {
  const { t } = useTranslation();
  const lastAnchor = useLastAnchor();
  const [open, setOpen] = useState<Sheet | null>(null);
  const [questions, setQuestions] = useState<Question[]>([]);

  useEffect(() => {
    const ask = (question: Question) =>
      setQuestions((waiting) => [...waiting, question]);
    setActionSheetPresenter((sheet, answer) => {
      const { groups, isQuestion } = sheetGroups(sheet);
      if (!isQuestion) {
        setOpen({ sheet, answer, anchor: lastAnchor.current });
        return;
      }
      const cancel = sheet.cancelButtonIndex;
      ask({
        title: sheet.title ?? sheet.message ?? "",
        message: sheet.title ? sheet.message : undefined,
        buttons: [
          ...groups.flat().map(({ index, label, destructive }) => ({
            text: label,
            style: destructive ? ("destructive" as const) : undefined,
            onPress: () => void answer(index),
          })),
          ...(cancel === undefined
            ? []
            : [
                {
                  text: sheet.options[cancel],
                  style: "cancel" as const,
                  onPress: () => void answer(cancel),
                },
              ]),
        ],
        onDismiss: () => void answer(cancel),
      });
    });
    const { alert } = Alert;
    Alert.alert = (title, message, buttons, options) =>
      ask({
        title: title ?? "",
        message: message ?? undefined,
        buttons: buttons?.length ? buttons : [{ text: t("common.ok") }],
        onDismiss: options?.onDismiss,
      });
    return () => {
      setActionSheetPresenter(null);
      Alert.alert = alert;
    };
  }, [t, lastAnchor]);

  return (
    <>
      <Menu
        anchor={open?.anchor ?? null}
        title={open?.sheet.title}
        groups={
          open
            ? sheetGroups(open.sheet).groups.map((group) =>
                group.map(({ index, ...item }) => ({
                  ...item,
                  key: String(index),
                  onSelect: () => void open.answer(index),
                })),
              )
            : []
        }
        onClose={(picked) => {
          setOpen(null);
          if (!picked) void open?.answer(open.sheet.cancelButtonIndex);
        }}
      />
      {questions[0] ? (
        <QuestionDialog
          key={questions.length}
          question={questions[0]}
          onDone={() => setQuestions((waiting) => waiting.slice(1))}
        />
      ) : null}
    </>
  );
}
